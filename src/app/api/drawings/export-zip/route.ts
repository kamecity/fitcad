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
import {
  ensureTenantWorkProject,
  resolveProjectAccess,
} from "@/lib/projects-access";

const VALID_A_PAPERS: PaperSize[] = ["A1", "A2", "A3", "A4"];

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    drawingIds?: string[];
    projectId?: string | null;
    folderId?: string | null;
    format?: "dxf" | "jww" | "both";
    paperSize?: PaperSize;
    scale?: string;
  };

  const format = body.format || "both";
  const workProject = await ensureTenantWorkProject(ctx.tenant.id);

  const [allProjects, allFolders] = await Promise.all([
    prisma.project.findMany({
      where: { tenantId: ctx.tenant.id, deletedAt: null },
      include: { members: { select: { userId: true, role: true } } },
    }),
    prisma.folder.findMany({
      where: { tenantId: ctx.tenant.id, deletedAt: null },
    }),
  ]);

  const viewableProjects = new Map<string, { name: string; isDefaultWork: boolean }>();
  for (const p of allProjects) {
    const access = resolveProjectAccess(p, ctx.user);
    if (access.canView) {
      viewableProjects.set(p.id, { name: p.name, isDefaultWork: p.isDefaultWork });
    }
  }

  const folderMap = new Map(allFolders.map((f) => [f.id, f]));

  const resolveFolderPath = (pId: string | null, fId: string | null): string => {
    const proj = viewableProjects.get(pId || workProject.id);
    const projSegment = proj
      ? proj.name.replace(/[\\/:*?"<>|]/g, "_")
      : "work";
    if (!fId) return projSegment;
    const names: string[] = [];
    let cur = folderMap.get(fId);
    let depth = 0;
    while (cur && depth < 15) {
      names.unshift(cur.name.replace(/[\\/:*?"<>|]/g, "_"));
      cur = cur.parentId ? folderMap.get(cur.parentId) : undefined;
      depth++;
    }
    return [projSegment, ...names].join("/");
  };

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

  const drawingsRaw = await prisma.drawing.findMany({
    where: {
      tenantId: ctx.tenant.id,
      deletedAt: null,
      ...(body.drawingIds && body.drawingIds.length > 0
        ? { id: { in: body.drawingIds } }
        : targetFolderIds
          ? { folderId: { in: targetFolderIds } }
          : body.projectId
            ? { projectId: body.projectId }
            : {}),
    },
    include: { createdBy: { select: { displayName: true } } },
    orderBy: { drawingNumber: "asc" },
  });

  const drawings = drawingsRaw.filter((d) =>
    viewableProjects.has(d.projectId || workProject.id)
  );

  if (drawings.length === 0) {
    return NextResponse.json(
      { error: "出力対象の図面がありません" },
      { status: 400 }
    );
  }

  const overridePaper =
    body.paperSize && VALID_A_PAPERS.includes(body.paperSize)
      ? body.paperSize
      : VALID_A_PAPERS.includes(ctx.user.defaultOutputPaperSize as PaperSize)
        ? (ctx.user.defaultOutputPaperSize as PaperSize)
        : null;
  const overrideScale =
    body.scale?.trim() || ctx.user.defaultOutputScale || null;

  const zip = new JSZip();
  const brand = (ctx.tenant.brandSettings as Record<string, unknown>) || {};
  const tenantDefaultProjName = String(brand.defaultProjectName || "").trim();

  for (const d of drawings) {
    const pMeta = viewableProjects.get(d.projectId || workProject.id);
    const defaultProjectName =
      pMeta && !pMeta.isDefaultWork ? pMeta.name : tenantDefaultProjName;
    const paperSize =
      overridePaper || ((d.paperSize as PaperSize) || "A3");
    const scale = overrideScale || d.scale || "1:100";

    const doc = applyDynamicFrameMetadata(d.cadData as unknown as CadDocument, {
      drawingTitle: d.title,
      drawingNumber: d.drawingNumber,
      scale,
      paperSize,
      companyName: ctx.tenant.name,
      defaultProjectName,
      authorName: d.createdBy?.displayName || ctx.user.displayName,
      updatedAt: d.updatedAt,
    });
    doc.titleBlock.orientation = "landscape";

    const dir = resolveFolderPath(d.projectId, d.folderId);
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
