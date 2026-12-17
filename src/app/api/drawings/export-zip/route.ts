import JSZip from "jszip";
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

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json()) as {
    drawingIds?: string[];
    folderId?: string | null;
    format?: "dxf" | "jww" | "both";
  };

  const format = body.format || "both";
  const allFolders = await prisma.folder.findMany({
    where: { tenantId: ctx.tenant.id, deletedAt: null },
  });
  const folderMap = new Map(allFolders.map((f) => [f.id, f]));

  const resolveFolderPath = (fId: string | null): string => {
    if (!fId) return "";
    const names: string[] = [];
    let cur = folderMap.get(fId);
    let depth = 0;
    while (cur && depth < 15) {
      names.unshift(cur.name.replace(/[\\/:*?"<>|]/g, "_"));
      cur = cur.parentId ? folderMap.get(cur.parentId) : undefined;
      depth++;
    }
    return names.join("/");
  };

  // Collect recursive descendant folder IDs when exporting by folderId
  let targetFolderIds: string[] | undefined;
  if (body.folderId) {
    const collected = new Set<string>([body.folderId]);
    let added = true;
    while (added) {
      added = false;
      for (const f of allFolders) {
        if (f.parentId && collected.has(f.parentId) && !collected.has(f.id)) {
          collected.add(f.id);
          added = true;
        }
      }
    }
    targetFolderIds = Array.from(collected);
  }

  const drawings = await prisma.drawing.findMany({
    where: {
      tenantId: ctx.tenant.id,
      deletedAt: null,
      ...(body.drawingIds && body.drawingIds.length > 0
        ? { id: { in: body.drawingIds } }
        : targetFolderIds
          ? { folderId: { in: targetFolderIds } }
          : {}),
    },
    include: { createdBy: { select: { displayName: true } } },
    orderBy: { drawingNumber: "asc" },
  });

  if (drawings.length === 0) {
    return NextResponse.json(
      { error: "出力対象の図面がありません" },
      { status: 400 }
    );
  }

  const zip = new JSZip();
  const brand = (ctx.tenant.brandSettings as Record<string, unknown>) || {};
  const defaultProjectName = String(brand.defaultProjectName || "").trim();

  for (const d of drawings) {
    const doc = applyDynamicFrameMetadata(d.cadData as unknown as CadDocument, {
      drawingTitle: d.title,
      drawingNumber: d.drawingNumber,
      scale: d.scale,
      paperSize: (d.paperSize as PaperSize) || "A3",
      companyName: ctx.tenant.name,
      defaultProjectName,
      authorName: d.createdBy?.displayName || ctx.user.displayName,
      updatedAt: d.updatedAt,
    });
    const dir = resolveFolderPath(d.folderId);
    const baseName = `${d.drawingNumber}_${d.title}`
      .replace(/[\\/:*?"<>|]/g, "_")
      .slice(0, 70);
    const prefix = dir ? `${dir}/${baseName}` : baseName;

    if (format === "dxf" || format === "both") {
      zip.file(`${prefix}.dxf`, exportCadToDxfBuffer(doc, "cp932"));
    }
    if (format === "jww" || format === "both") {
      zip.file(`${prefix}.jww`, exportCadToJwwBuffer(doc));
    }
  }

  const zipBuffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
  });

  return new NextResponse(new Uint8Array(zipBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="fitcad_drawings_${Date.now()}.zip"`,
    },
  });
}
