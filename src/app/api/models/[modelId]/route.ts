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
import {
  normalizeDrawingViews,
  type DrawingViewDefinition,
} from "@/lib/cad/drawing-views";
import {
  appendUniqueLibraryTemplates,
  buildLibraryTemplateFromPart,
  parseModelSetPartsPayload,
  serializeModelSetPartsPayload,
} from "@/lib/cad/model-parts-isolation";

import { recalculateTenantAndUserUsage } from "@/lib/quota";
import { appendTenantAuditLog } from "@/lib/plan-entitlements";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ modelId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();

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
  const payload = parseModelSetPartsPayload(modelSet.drawingIdsJson);

  return NextResponse.json({
    modelSet: {
      id: modelSet.id,
      name: modelSet.name,
      projectId: modelSet.projectId,
      folderId: modelSet.folderId,
      drawingIds: payload.drawingIds,
      isScopedParts: payload.mode === "scoped",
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
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーは3Dモデルを編集できません。" },
      { status: 403 }
    );
  }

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
    partsByDrawing?: unknown;
    registerLibraryPartsByDrawing?: unknown;
    imageAttachments?: unknown;
  };

  if (
    Array.isArray(body.imageAttachments) &&
    body.imageAttachments.length > 0 &&
    !ctx.planEntitlements.imageInsertAllowed
  ) {
    return NextResponse.json(
      {
        error: "画像挿入機能はPersonal以上のプランで利用できます。",
        code: "PLAN_IMAGE_INSERT_RESTRICTED",
      },
      { status: 403 }
    );
  }

  const hasNonProtectEdit =
    body.name !== undefined ||
    body.drawingIds !== undefined ||
    body.excludedDrawingIds !== undefined ||
    body.allowComments !== undefined ||
    body.partsByDrawing !== undefined ||
    body.registerLibraryPartsByDrawing !== undefined;

  if (modelSet.isProtected && hasNonProtectEdit) {
    return NextResponse.json(
      { error: "このモデルセットは保護（ロック）中のため編集できません。" },
      { status: 403 }
    );
  }

  const prevPayload = parseModelSetPartsPayload(modelSet.drawingIdsJson);
  let nextDrawingIds = prevPayload.drawingIds;

  const nextData: {
    name?: string;
    drawingIdsJson?: string[] | object;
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
    nextDrawingIds = resolveLinkedDrawingIds(
      raw,
      new Set(valid.map((d) => d.id))
    );
    const baseExcluded = Array.isArray(body.excludedDrawingIds)
      ? body.excludedDrawingIds
      : modelSet.excludedDrawingIdsJson;
    nextData.excludedDrawingIdsJson = reconcileExcludedDrawingIds(
      baseExcluded,
      nextDrawingIds
    );
    if (body.partsByDrawing === undefined) {
      nextData.drawingIdsJson =
        prevPayload.mode === "scoped"
          ? (serializeModelSetPartsPayload(
              nextDrawingIds,
              prevPayload.partsByDrawing
            ) as unknown as object)
          : nextDrawingIds;
    }
  } else if (Array.isArray(body.excludedDrawingIds)) {
    nextData.excludedDrawingIdsJson = normalizeStringArray(
      body.excludedDrawingIds
    );
  }

  let savedPartsByDrawing: Record<string, DrawingViewDefinition[]> | undefined;
  if (
    body.partsByDrawing &&
    typeof body.partsByDrawing === "object" &&
    !Array.isArray(body.partsByDrawing)
  ) {
    const rawMap = body.partsByDrawing as Record<string, unknown>;
    const candidateIds = Array.from(
      new Set([...nextDrawingIds, ...Object.keys(rawMap)])
    ).filter((id) => id.trim().length > 0);
    const rows =
      candidateIds.length > 0
        ? await prisma.drawing.findMany({
            where: {
              tenantId: ctx.tenant.id,
              deletedAt: null,
              id: { in: candidateIds },
            },
            select: { id: true, scale: true },
          })
        : [];
    const scaleById = new Map(rows.map((r) => [r.id, r.scale] as const));
    const normalizedMap: Record<string, DrawingViewDefinition[]> = {};
    for (const [dId, rawList] of Object.entries(rawMap)) {
      if (!scaleById.has(dId)) continue;
      normalizedMap[dId] = normalizeDrawingViews(
        rawList,
        dId,
        scaleById.get(dId)
      );
    }
    const mergedDrawingIds =
      nextDrawingIds.length > 0
        ? nextDrawingIds
        : Object.keys(normalizedMap);
    nextData.drawingIdsJson = serializeModelSetPartsPayload(
      mergedDrawingIds,
      normalizedMap
    ) as unknown as object;
    savedPartsByDrawing = normalizedMap;
  }

  if (
    body.registerLibraryPartsByDrawing &&
    typeof body.registerLibraryPartsByDrawing === "object" &&
    !Array.isArray(body.registerLibraryPartsByDrawing)
  ) {
    const regMap = body.registerLibraryPartsByDrawing as Record<string, unknown>;
    const regIds = Object.keys(regMap).filter((id) => id.trim().length > 0);
    if (regIds.length > 0) {
      const regRows = await prisma.drawing.findMany({
        where: {
          tenantId: ctx.tenant.id,
          deletedAt: null,
          id: { in: regIds },
        },
        select: { id: true, scale: true, drawingViewsJson: true },
      });
      for (const row of regRows) {
        const rawAdditions = regMap[row.id];
        if (!Array.isArray(rawAdditions) || rawAdditions.length === 0) continue;
        const normalizedNew = normalizeDrawingViews(
          rawAdditions,
          row.id,
          row.scale
        );
        if (normalizedNew.length === 0) continue;
        const existingLib = normalizeDrawingViews(
          row.drawingViewsJson,
          row.id,
          row.scale
        );
        const templates = normalizedNew.map((p) =>
          buildLibraryTemplateFromPart(p, modelSet.id)
        );
        const mergedLib = appendUniqueLibraryTemplates(existingLib, templates);
        if (mergedLib.length > existingLib.length) {
          await prisma.drawing.update({
            where: { id: row.id },
            data: { drawingViewsJson: mergedLib as unknown as object },
          });
        }
      }
    }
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
  const updatedPayload = parseModelSetPartsPayload(updated.drawingIdsJson);

  return NextResponse.json({
    ok: true,
    modelSet: {
      id: updated.id,
      name: updated.name,
      projectId: updated.projectId,
      folderId: updated.folderId,
      drawingIds: updatedPayload.drawingIds,
      isScopedParts: updatedPayload.mode === "scoped",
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
    ...(savedPartsByDrawing ? { savedPartsByDrawing } : {}),
  });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ modelId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーは3Dモデルを削除できません。" },
      { status: 403 }
    );
  }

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

  await recalculateTenantAndUserUsage(ctx.tenant.id, ctx.user.id);
  await appendTenantAuditLog(ctx.tenant.id, {
    actorUserId: ctx.user.id,
    actorEmail: ctx.user.email,
    actorName: ctx.user.displayName,
    action: "MODEL_DELETE",
    targetType: "model",
    targetId: modelSet.id,
    summary: `3Dモデル「${modelSet.name}」を削除`,
  });

  return NextResponse.json({ ok: true });
}
