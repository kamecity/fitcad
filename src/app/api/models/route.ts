import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  computeModelSetMetrics,
  normalizeStringArray,
  resolveLinkedDrawingIds,
} from "@/lib/model-set-helper";
import { getCurrentJstMonthKey } from "@/lib/plans";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const [projects, folders, drawings, modelSets] = await Promise.all([
    prisma.project.findMany({
      where: { tenantId: ctx.tenant.id, deletedAt: null },
      select: { id: true, name: true, isDefaultWork: true },
      orderBy: [{ isDefaultWork: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
    }),
    prisma.folder.findMany({
      where: { tenantId: ctx.tenant.id, deletedAt: null },
      select: { id: true, name: true, projectId: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    }),
    prisma.drawing.findMany({
      where: { tenantId: ctx.tenant.id, deletedAt: null },
      select: {
        id: true,
        title: true,
        drawingNumber: true,
        projectId: true,
        folderId: true,
        drawingKind: true,
        discipline: true,
        floorLabel: true,
        baseElevationMm: true,
        extrusionHeightMm: true,
        originX: true,
        originY: true,
        isProtected: true,
        drawingViewsJson: true,
        updatedAt: true,
      },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.modelSet.findMany({
      where: { tenantId: ctx.tenant.id, deletedAt: null },
      include: {
        _count: { select: { comments: true } },
      },
      orderBy: { updatedAt: "desc" },
    }),
  ]);

  const currentMonth = getCurrentJstMonthKey();
  const clashUsedCount =
    ctx.tenant.clashCheckUsedMonth === currentMonth
      ? ctx.tenant.clashCheckUsedCount
      : 0;

  const catalogDrawings = drawings.map((d) => ({
    id: d.id,
    title: d.title,
    drawingNumber: d.drawingNumber,
    projectId: d.projectId,
    folderId: d.folderId,
    drawingKind: d.drawingKind,
    discipline: d.discipline,
    floorLabel: d.floorLabel,
    baseElevationMm: d.baseElevationMm,
    extrusionHeightMm: d.extrusionHeightMm,
    originX: d.originX,
    originY: d.originY,
    isProtected: d.isProtected,
    partCount: Array.isArray(d.drawingViewsJson) ? d.drawingViewsJson.length : 0,
    updatedAt: d.updatedAt,
  }));

  return NextResponse.json({
    clashQuota: {
      month: currentMonth,
      usedCount: clashUsedCount,
      monthlyLimit: ctx.tenant.clashCheckMonthlyLimit,
    },
    projects,
    folders,
    drawings: catalogDrawings,
    modelSets: modelSets.map((m) => {
      const metrics = computeModelSetMetrics(m, catalogDrawings);
      return {
        id: m.id,
        name: m.name,
        projectId: m.projectId,
        folderId: m.folderId,
        drawingIds: normalizeStringArray(m.drawingIdsJson),
        excludedDrawingIds: normalizeStringArray(m.excludedDrawingIdsJson),
        drawingCount: metrics.drawingCount,
        partCount: metrics.partCount,
        clashCount: metrics.clashCount,
        lastClashCheckedAt: m.lastClashCheckedAt,
        isProtected: m.isProtected,
        shareToken: m.shareToken,
        shareActive: m.shareActive,
        allowComments: m.allowComments,
        commentCount: m._count.comments,
        updatedAt: m.updatedAt,
      };
    }),
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    projectId?: string | null;
    folderId?: string | null;
    drawingIds?: unknown;
  };

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) {
    return NextResponse.json(
      { error: "モデル名を入力してください。" },
      { status: 400 }
    );
  }

  let validProjectId: string | null = null;
  let validFolderId: string | null = null;

  if (typeof body.folderId === "string" && body.folderId) {
    const folder = await prisma.folder.findFirst({
      where: { id: body.folderId, tenantId: ctx.tenant.id, deletedAt: null },
      select: { id: true, projectId: true },
    });
    if (folder) {
      validFolderId = folder.id;
      validProjectId = folder.projectId;
    }
  } else if (typeof body.projectId === "string" && body.projectId) {
    const project = await prisma.project.findFirst({
      where: { id: body.projectId, tenantId: ctx.tenant.id, deletedAt: null },
      select: { id: true },
    });
    if (project) validProjectId = project.id;
  }

  const rawIds = normalizeStringArray(body.drawingIds);
  let drawingIds: string[] = [];
  let partCount = 0;
  let drawingCount = 0;
  if (rawIds.length > 0) {
    const found = await prisma.drawing.findMany({
      where: { tenantId: ctx.tenant.id, deletedAt: null, id: { in: rawIds } },
      select: { id: true, drawingViewsJson: true },
    });
    const validSet = new Set(found.map((d) => d.id));
    drawingIds = resolveLinkedDrawingIds(rawIds, validSet);
    const byId = new Map(found.map((d) => [d.id, d] as const));
    drawingCount = drawingIds.length;
    for (const id of drawingIds) {
      const row = byId.get(id);
      if (row && Array.isArray(row.drawingViewsJson)) {
        partCount += row.drawingViewsJson.length;
      }
    }
  } else if (validFolderId || validProjectId) {
    const scoped = await prisma.drawing.findMany({
      where: {
        tenantId: ctx.tenant.id,
        deletedAt: null,
        ...(validFolderId ? { folderId: validFolderId } : { projectId: validProjectId }),
      },
      select: { id: true, drawingViewsJson: true },
      take: 80,
    });
    drawingCount = scoped.length;
    for (const row of scoped) {
      if (Array.isArray(row.drawingViewsJson)) {
        partCount += row.drawingViewsJson.length;
      }
    }
  }

  const created = await prisma.modelSet.create({
    data: {
      tenantId: ctx.tenant.id,
      projectId: validProjectId,
      folderId: validFolderId,
      name: name.slice(0, 120),
      drawingIdsJson: drawingIds,
      excludedDrawingIdsJson: [],
      createdByUserId: ctx.user.id,
    },
  });

  return NextResponse.json({
    ok: true,
    modelSet: {
      id: created.id,
      name: created.name,
      projectId: created.projectId,
      folderId: created.folderId,
      drawingIds,
      excludedDrawingIds: [],
      drawingCount,
      partCount,
      clashCount: 0,
      lastClashCheckedAt: null,
      isProtected: created.isProtected,
      shareToken: created.shareToken,
      shareActive: created.shareActive,
      allowComments: created.allowComments,
      commentCount: 0,
      updatedAt: created.updatedAt,
    },
  });
}
