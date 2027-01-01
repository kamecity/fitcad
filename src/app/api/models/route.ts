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
import {
  normalizeDrawingViews,
  type DrawingViewDefinition,
} from "@/lib/cad/drawing-views";
import {
  cloneLibraryPartForModel,
  parseModelSetPartsPayload,
  serializeModelSetPartsPayload,
} from "@/lib/cad/model-parts-isolation";
import { getCurrentJstMonthKey } from "@/lib/plans";
import {
  computeEffectiveQuota,
  evaluateFileCreationQuota,
  recalculateTenantAndUserUsage,
} from "@/lib/quota";
import { appendTenantAuditLog } from "@/lib/plan-entitlements";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();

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
        scale: true,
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

  const catalogDrawings = drawings.map((d) => {
    const normalizedViews = normalizeDrawingViews(
      d.drawingViewsJson,
      d.id,
      d.scale
    );
    return {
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
      partCount: normalizedViews.length,
      libraryParts: normalizedViews.map((v) => ({
        id: v.id,
        label: v.label,
        kind: v.kind,
        discipline: v.discipline,
        partStatus: v.partStatus,
      })),
      updatedAt: d.updatedAt,
    };
  });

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
      const payload = parseModelSetPartsPayload(m.drawingIdsJson);
      return {
        id: m.id,
        name: m.name,
        projectId: m.projectId,
        folderId: m.folderId,
        drawingIds: payload.drawingIds,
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
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーは3Dモデルを作成できません。" },
      { status: 403 }
    );
  }

  const quota = await computeEffectiveQuota(ctx.tenant, ctx.user);
  const fileLimitCheck = evaluateFileCreationQuota(quota, 1);
  if (!fileLimitCheck.allowed) {
    return NextResponse.json(
      { error: fileLimitCheck.message },
      { status: 400 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    projectId?: string | null;
    folderId?: string | null;
    drawingIds?: unknown;
    selectedParts?: unknown;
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
  const rawSelectedParts = Array.isArray(body.selectedParts)
    ? body.selectedParts
        .filter(
          (item): item is { drawingId: string; partId: string } =>
            Boolean(item) &&
            typeof item === "object" &&
            typeof (item as { drawingId?: unknown }).drawingId === "string" &&
            typeof (item as { partId?: unknown }).partId === "string"
        )
        .map((item) => ({
          drawingId: item.drawingId.trim(),
          partId: item.partId.trim(),
        }))
        .filter((item) => item.drawingId.length > 0 && item.partId.length > 0)
    : [];

  let drawingIds: string[] = [];
  let drawingCount = 0;
  const initialPartsByDrawing: Record<string, DrawingViewDefinition[]> = {};

  if (rawIds.length > 0) {
    const found = await prisma.drawing.findMany({
      where: { tenantId: ctx.tenant.id, deletedAt: null, id: { in: rawIds } },
      select: { id: true, scale: true, drawingViewsJson: true },
    });
    const validSet = new Set(found.map((d) => d.id));
    drawingIds = resolveLinkedDrawingIds(rawIds, validSet);
    const byId = new Map(found.map((d) => [d.id, d] as const));
    drawingCount = drawingIds.length;

    const seenPartKeys = new Set<string>();
    for (const sel of rawSelectedParts) {
      if (!validSet.has(sel.drawingId)) continue;
      const key = `${sel.drawingId}::${sel.partId}`;
      if (seenPartKeys.has(key)) continue;
      seenPartKeys.add(key);
      const row = byId.get(sel.drawingId);
      if (!row) continue;
      const libViews = normalizeDrawingViews(
        row.drawingViewsJson,
        row.id,
        row.scale
      );
      const sourcePart = libViews.find((v) => v.id === sel.partId);
      if (!sourcePart) continue;
      const bucket = initialPartsByDrawing[sel.drawingId] || [];
      bucket.push(cloneLibraryPartForModel(sourcePart));
      initialPartsByDrawing[sel.drawingId] = bucket;
    }
  } else if (validFolderId || validProjectId) {
    const scoped = await prisma.drawing.findMany({
      where: {
        tenantId: ctx.tenant.id,
        deletedAt: null,
        ...(validFolderId ? { folderId: validFolderId } : { projectId: validProjectId }),
      },
      select: { id: true },
      take: 80,
    });
    drawingCount = scoped.length;
  }

  let partCount = 0;
  for (const list of Object.values(initialPartsByDrawing)) {
    partCount += list.length;
  }

  const scopedPayload = serializeModelSetPartsPayload(
    drawingIds,
    initialPartsByDrawing
  );

  const created = await prisma.modelSet.create({
    data: {
      tenantId: ctx.tenant.id,
      projectId: validProjectId,
      folderId: validFolderId,
      name: name.slice(0, 120),
      drawingIdsJson: scopedPayload as unknown as object,
      excludedDrawingIdsJson: [],
      createdByUserId: ctx.user.id,
    },
  });

  await recalculateTenantAndUserUsage(ctx.tenant.id, ctx.user.id);
  await appendTenantAuditLog(ctx.tenant.id, {
    actorUserId: ctx.user.id,
    actorEmail: ctx.user.email,
    actorName: ctx.user.displayName,
    action: "MODEL_CREATE",
    targetType: "model",
    targetId: created.id,
    summary: `3Dモデル「${created.name}」を作成`,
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
