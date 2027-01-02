import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  applyDynamicFrameMetadata,
  type CadDocument,
  type PaperSize,
} from "@/lib/cad/types";
import { exportCadToDxfBuffer, exportCadToJwwBuffer } from "@/lib/cad/jww-dxf";
import { resolveTargetProjectWithAccess } from "@/lib/projects-access";
import { createDrawingRevisionRecord } from "@/lib/cad/revisions";

const VALID_A_PAPERS: PaperSize[] = ["A1", "A2", "A3", "A4"];

function resolveExportPaperSize(
  requested: string | null,
  userDefault: string | null,
  drawingDefault: string | null
): PaperSize {
  for (const candidate of [requested, userDefault, drawingDefault]) {
    if (candidate && VALID_A_PAPERS.includes(candidate as PaperSize)) {
      return candidate as PaperSize;
    }
  }
  return "A3";
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { drawingId } = await context.params;
  const drawing = await prisma.drawing.findFirst({
    where: { id: drawingId, tenantId: ctx.tenant.id, deletedAt: null },
    include: { createdBy: { select: { displayName: true } } },
  });
  if (!drawing) return createStealth404Response();

  const projInfo = await resolveTargetProjectWithAccess(
    ctx.tenant.id,
    drawing.projectId,
    ctx.user
  );
  if (!projInfo || !projInfo.access.canView) {
    return createStealth404Response();
  }

  const format = (
    request.nextUrl.searchParams.get("format") || "dxf"
  ).toLowerCase();

  // ファイル出力（DXF / JWW）直前に節目保存（MILESTONE）を作成（失敗しても出力は阻害しない）
  if (ctx.appRole !== "viewer" && ctx.appRole !== "admin") {
    await createDrawingRevisionRecord({
      tenantId: ctx.tenant.id,
      drawingId: drawing.id,
      createdById: ctx.user.id,
      kind: "MILESTONE",
      triggerType: "BEFORE_EXPORT",
      label: `${format.toUpperCase()}出力前`,
      comment: `${format.toUpperCase()}出力前の節目保存`,
      isProtected: false,
      cadData: drawing.cadData as unknown as CadDocument,
      drawingViewsJson: drawing.drawingViewsJson,
      entitlements: ctx.planEntitlements,
    }).catch((err) => {
      console.warn("[export] milestone revision warning:", err);
    });
  }

  // JWWダウンロード時ダイアログの一時指定（または個人設定の既定出力用紙・縮尺）を適用
  const requestedPaper = request.nextUrl.searchParams.get("paperSize");
  const requestedScale = request.nextUrl.searchParams.get("scale")?.trim() || null;

  const effectivePaperSize = resolveExportPaperSize(
    requestedPaper,
    ctx.user.defaultOutputPaperSize,
    drawing.paperSize
  );
  const effectiveScale =
    requestedScale ||
    ctx.user.defaultOutputScale ||
    drawing.scale ||
    "1:100";

  const doc = applyDynamicFrameMetadata(
    drawing.cadData as unknown as CadDocument,
    {
      fileName: drawing.title,
      drawingTitle: drawing.drawingTitle,
      drawingNumber: drawing.drawingNumber,
      scale: effectiveScale,
      paperSize: effectivePaperSize,
      companyName: ctx.tenant.name,
      projectName: projInfo.project.name,
      authorName: drawing.createdBy?.displayName || ctx.user.displayName,
      updatedAt: drawing.updatedAt,
    }
  );

  // A系（横長 √2:1）フレームで出力設定を同期（コメントピンはDB別テーブルのためCAD要素には一切混入しない）
  doc.titleBlock.orientation = "landscape";
  if (doc.printConfig) {
    doc.printConfig = {
      ...doc.printConfig,
      paperSize: effectivePaperSize,
      orientation: "landscape",
      scale: effectiveScale,
      scaleMode: "fixed",
    };
  }

  const safeBase = `${drawing.drawingNumber}_${drawing.title}`
    .replace(/[\\/:*?"<>|]/g, "_")
    .slice(0, 80);

  if (format === "jww") {
    const buf = exportCadToJwwBuffer(doc);
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(safeBase + ".jww")}`,
      },
    });
  }

  const buf = exportCadToDxfBuffer(doc, "cp932");
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": "application/dxf",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(safeBase + ".dxf")}`,
    },
  });
}
