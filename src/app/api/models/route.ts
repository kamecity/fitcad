import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { normalizeStringArray } from "@/lib/model-set-helper";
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

  return NextResponse.json({
    clashQuota: {
      month: currentMonth,
      usedCount: clashUsedCount,
      monthlyLimit: ctx.tenant.clashCheckMonthlyLimit,
    },
    projects,
    folders,
    drawings,
    modelSets: modelSets.map((m) => ({
      id: m.id,
      name: m.name,
      projectId: m.projectId,
      folderId: m.folderId,
      drawingIds: normalizeStringArray(m.drawingIdsJson),
      excludedDrawingIds: normalizeStringArray(m.excludedDrawingIdsJson),
      isProtected: m.isProtected,
      shareToken: m.shareToken,
      shareActive: m.shareActive,
      allowComments: m.allowComments,
      commentCount: m._count.comments,
      updatedAt: m.updatedAt,
    })),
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
      { error: "モデルセット名を入力してください。" },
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
  if (rawIds.length > 0) {
    const found = await prisma.drawing.findMany({
      where: { tenantId: ctx.tenant.id, deletedAt: null, id: { in: rawIds } },
      select: { id: true },
    });
    drawingIds = found.map((d) => d.id);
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
      isProtected: created.isProtected,
      shareToken: created.shareToken,
      shareActive: created.shareActive,
      allowComments: created.allowComments,
      commentCount: 0,
      updatedAt: created.updatedAt,
    },
  });
}
