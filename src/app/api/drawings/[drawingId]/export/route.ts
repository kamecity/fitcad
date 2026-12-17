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

  const format = (
    request.nextUrl.searchParams.get("format") || "dxf"
  ).toLowerCase();
  const brand = (ctx.tenant.brandSettings as Record<string, unknown>) || {};
  const doc = applyDynamicFrameMetadata(
    drawing.cadData as unknown as CadDocument,
    {
      drawingTitle: drawing.title,
      drawingNumber: drawing.drawingNumber,
      scale: drawing.scale,
      paperSize: (drawing.paperSize as PaperSize) || "A3",
      companyName: ctx.tenant.name,
      defaultProjectName: String(brand.defaultProjectName || "").trim(),
      authorName: drawing.createdBy?.displayName || ctx.user.displayName,
      updatedAt: drawing.updatedAt,
    }
  );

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
