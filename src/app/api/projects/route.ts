import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { computeEffectiveQuota, hasCadLicenseRole } from "@/lib/quota";
import { createStealth404Response } from "@/lib/stealth-404";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const [folders, drawings, quota] = await Promise.all([
    prisma.folder.findMany({
      where: { tenantId: ctx.tenant.id, deletedAt: null },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.drawing.findMany({
      where: { tenantId: ctx.tenant.id, deletedAt: null },
      include: {
        createdBy: { select: { displayName: true } },
        _count: { select: { revisions: true, shareLinks: true } },
      },
      orderBy: { updatedAt: "desc" },
    }),
    computeEffectiveQuota(ctx.tenant, ctx.user),
  ]);

  return NextResponse.json({
    hasCadAccess: hasCadLicenseRole(ctx.user.tenantRole),
    folders: folders.map((f) => ({
      id: f.id,
      parentId: f.parentId,
      name: f.name,
      sortOrder: f.sortOrder,
    })),
    drawings: drawings.map((d) => ({
      id: d.id,
      folderId: d.folderId,
      title: d.title,
      drawingNumber: d.drawingNumber,
      scale: d.scale,
      paperSize: d.paperSize,
      currentRevisionNo: d.currentRevisionNo,
      dataSizeBytes: d.dataSizeBytes,
      authorName: d.createdBy.displayName,
      revisionCount: d._count.revisions,
      shareCount: d._count.shareLinks,
      updatedAt: d.updatedAt,
    })),
    quota,
  });
}
