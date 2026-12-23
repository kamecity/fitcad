import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  loadModelDrawingsForSet,
  normalizeStringArray,
  reconcileExcludedDrawingIds,
  resolveLinkedDrawingIds,
  serializeModelComment,
} from "@/lib/model-set-helper";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ modelId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { modelId } = await context.params;
  const modelSet = await prisma.modelSet.findFirst({
    where: { id: modelId, tenantId: ctx.tenant.id, deletedAt: null },
    include: {
      comments: {
        include: { replies: { orderBy: { createdAt: "asc" } } },
        orderBy: { pinNo: "asc" },
      },
    },
  });
  if (!modelSet) return createStealth404Response();

  const drawings = await loadModelDrawingsForSet(ctx.tenant.id, modelSet);

  return NextResponse.json({
    modelSet: {
      id: modelSet.id,
      name: modelSet.name,
      projectId: modelSet.projectId,
      folderId: modelSet.folderId,
      drawingIds: normalizeStringArray(modelSet.drawingIdsJson),
      excludedDrawingIds: normalizeStringArray(modelSet.excludedDrawingIdsJson),
      clashCount: Array.isArray(modelSet.clashSummaryJson)
        ? modelSet.clashSummaryJson.length
        : 0,
      lastClashCheckedAt: modelSet.lastClashCheckedAt,
      isProtected: modelSet.isProtected,
      shareToken: modelSet.shareToken,
      shareActive: modelSet.shareActive,
      allowComments: modelSet.allowComments,
      updatedAt: modelSet.updatedAt,
    },
    drawings,
    comments: modelSet.comments.map(serializeModelComment),
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ modelId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { modelId } = await context.params;
  const modelSet = await prisma.modelSet.findFirst({
    where: { id: modelId, tenantId: ctx.tenant.id, deletedAt: null },
  });
  if (!modelSet) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    drawingIds?: unknown;
    excludedDrawingIds?: unknown;
    isProtected?: boolean;
    allowComments?: boolean;
  };

  const hasNonProtectEdit =
    body.name !== undefined ||
    body.drawingIds !== undefined ||
    body.excludedDrawingIds !== undefined ||
    body.allowComments !== undefined;

  if (modelSet.isProtected && hasNonProtectEdit) {
    return NextResponse.json(
      { error: "このモデルセットは保護（ロック）中のため編集できません。" },
      { status: 403 }
    );
  }

  const nextData: {
    name?: string;
    drawingIdsJson?: string[];
    excludedDrawingIdsJson?: string[];
    isProtected?: boolean;
    allowComments?: boolean;
  } = {};

  if (typeof body.name === "string" && body.name.trim()) {
    nextData.name = body.name.trim().slice(0, 120);
  }
  if (Array.isArray(body.drawingIds)) {
    const raw = normalizeStringArray(body.drawingIds);
    const valid =
      raw.length > 0
        ? await prisma.drawing.findMany({
            where: { tenantId: ctx.tenant.id, deletedAt: null, id: { in: raw } },
            select: { id: true },
          })
        : [];
    const linkedIds = resolveLinkedDrawingIds(
      raw,
      new Set(valid.map((d) => d.id))
    );
    nextData.drawingIdsJson = linkedIds;
    const baseExcluded = Array.isArray(body.excludedDrawingIds)
      ? body.excludedDrawingIds
      : modelSet.excludedDrawingIdsJson;
    nextData.excludedDrawingIdsJson = reconcileExcludedDrawingIds(
      baseExcluded,
      linkedIds
    );
  } else if (Array.isArray(body.excludedDrawingIds)) {
    nextData.excludedDrawingIdsJson = normalizeStringArray(
      body.excludedDrawingIds
    );
  }
  if (typeof body.isProtected === "boolean") {
    nextData.isProtected = body.isProtected;
  }
  if (typeof body.allowComments === "boolean") {
    nextData.allowComments = body.allowComments;
  }

  const updated = await prisma.modelSet.update({
    where: { id: modelSet.id },
    data: nextData,
  });

  return NextResponse.json({
    ok: true,
    modelSet: {
      id: updated.id,
      name: updated.name,
      projectId: updated.projectId,
      folderId: updated.folderId,
      drawingIds: normalizeStringArray(updated.drawingIdsJson),
      excludedDrawingIds: normalizeStringArray(updated.excludedDrawingIdsJson),
      clashCount: Array.isArray(updated.clashSummaryJson)
        ? updated.clashSummaryJson.length
        : 0,
      lastClashCheckedAt: updated.lastClashCheckedAt,
      isProtected: updated.isProtected,
      shareToken: updated.shareToken,
      shareActive: updated.shareActive,
      allowComments: updated.allowComments,
      updatedAt: updated.updatedAt,
    },
  });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ modelId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { modelId } = await context.params;
  const modelSet = await prisma.modelSet.findFirst({
    where: { id: modelId, tenantId: ctx.tenant.id, deletedAt: null },
  });
  if (!modelSet) return createStealth404Response();

  if (modelSet.isProtected) {
    return NextResponse.json(
      { error: "保護（ロック）中のモデルセットは削除できません。" },
      { status: 403 }
    );
  }

  await prisma.modelSet.update({
    where: { id: modelSet.id },
    data: { deletedAt: new Date(), shareActive: false },
  });

  return NextResponse.json({ ok: true });
}
