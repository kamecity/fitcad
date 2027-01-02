import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  buildQuotaExceededMessage,
  computeEffectiveQuota,
  hasCadLicenseRole,
  recalculateTenantAndUserUsage,
} from "@/lib/quota";
import {
  applyDynamicFrameMetadata,
  cadDocumentHasImageEntities,
  resolveEffectiveDrawingTitle,
  type CadDocument,
  type PaperSize,
} from "@/lib/cad/types";
import { resolveTargetProjectWithAccess } from "@/lib/projects-access";
import { appendTenantAuditLog } from "@/lib/plan-entitlements";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  isValidDiscipline,
  isValidDrawingKind,
  type DrawingDiscipline,
  type DrawingKind,
} from "@/lib/cad/model-25d";
import { normalizeDrawingViews } from "@/lib/cad/drawing-views";
import {
  createDrawingRevisionRecord,
  maybeCreateAutoBackupRevision,
} from "@/lib/cad/revisions";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();

  const { drawingId } = await context.params;
  const drawing = await prisma.drawing.findFirst({
    where: { id: drawingId, tenantId: ctx.tenant.id, deletedAt: null },
    include: {
      createdBy: { select: { displayName: true } },
      revisions: {
        select: {
          id: true,
          revisionNo: true,
          kind: true,
          triggerType: true,
          label: true,
          comment: true,
          isProtected: true,
          storageBackend: true,
          compressedBytes: true,
          dataSizeBytes: true,
          expiresAt: true,
          createdAt: true,
          createdBy: { select: { displayName: true } },
        },
        orderBy: { revisionNo: "desc" },
      },
      shareLinks: {
        orderBy: { createdAt: "desc" },
      },
    },
  });
  if (!drawing) return createStealth404Response();

  const projInfo = await resolveTargetProjectWithAccess(
    ctx.tenant.id,
    drawing.projectId,
    { ...ctx.user, appRole: ctx.appRole }
  );
  if (!projInfo || !projInfo.access.canView) {
    return createStealth404Response();
  }

  const hydratedCadData = applyDynamicFrameMetadata(
    drawing.cadData as unknown as CadDocument,
    {
      fileName: drawing.title,
      drawingTitle: drawing.drawingTitle,
      drawingNumber: drawing.drawingNumber,
      scale: drawing.scale,
      paperSize: (drawing.paperSize as PaperSize) || "A3",
      companyName: ctx.tenant.name,
      projectName: projInfo.project.name,
      authorName: drawing.createdBy?.displayName || ctx.user.displayName,
      updatedAt: drawing.updatedAt,
    }
  );

  return NextResponse.json({
    drawing: {
      id: drawing.id,
      projectId: projInfo.project.id,
      projectName: projInfo.project.name,
      folderId: drawing.folderId,
      title: drawing.title,
      drawingTitle: drawing.drawingTitle || "",
      drawingNumber: drawing.drawingNumber,
      scale: drawing.scale,
      paperSize: drawing.paperSize,
      currentRevisionNo: drawing.currentRevisionNo,
      isProtected: drawing.isProtected,
      drawingKind: drawing.drawingKind,
      discipline: drawing.discipline,
      floorLabel: drawing.floorLabel,
      baseElevationMm: drawing.baseElevationMm,
      extrusionHeightMm: drawing.extrusionHeightMm,
      originX: drawing.originX,
      originY: drawing.originY,
      drawingViews: normalizeDrawingViews(
        drawing.drawingViewsJson,
        drawing.id,
        drawing.scale
      ),
      canToggleProtect:
        ctx.user.tenantRole === "ADMIN_AND_USER" ||
        ctx.user.tenantRole === "ADMIN_ONLY" ||
        drawing.createdByUserId === ctx.user.id ||
        projInfo.access.canManageProject,
      cadData: hydratedCadData,
      syncVersion: drawing.syncVersion,
      canEditCad: projInfo.access.canEditCad,
      canComment: projInfo.access.canComment,
      updatedAt: drawing.updatedAt,
      revisions: drawing.revisions.map((r) => ({
        id: r.id,
        revisionNo: r.revisionNo,
        kind: r.kind,
        triggerType: r.triggerType,
        label: r.label,
        comment: r.comment,
        isProtected: r.isProtected,
        storageBackend: r.storageBackend,
        compressedBytes: r.compressedBytes,
        dataSizeBytes: r.dataSizeBytes,
        expiresAt: r.expiresAt,
        authorName: r.createdBy?.displayName ?? "",
        createdAt: r.createdAt,
      })),
      shareLinks: drawing.shareLinks.map((s) => ({
        id: s.id,
        token: s.token,
        label: s.label,
        pinnedRevisionNo: s.pinnedRevisionNo,
        hasPasscode: Boolean(s.passcodeHash),
        expiresAt: s.expiresAt,
        isActive: s.isActive,
        accessCount: s.accessCount,
      })),
    },
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") {
    return createStealth404Response();
  }
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーはファイルを編集できません。" },
      { status: 403 }
    );
  }

  const { drawingId } = await context.params;
  const drawing = await prisma.drawing.findFirst({
    where: { id: drawingId, tenantId: ctx.tenant.id, deletedAt: null },
  });
  if (!drawing) return createStealth404Response();

  const srcProj = await resolveTargetProjectWithAccess(
    ctx.tenant.id,
    drawing.projectId,
    { ...ctx.user, appRole: ctx.appRole }
  );
  if (!srcProj) {
    return createStealth404Response();
  }

  const body = (await request.json().catch(() => ({}))) as {
    title?: string;
    drawingTitle?: string;
    drawingNumber?: string;
    projectId?: string | null;
    folderId?: string | null;
    cadData?: CadDocument;
    saveAsNewRevision?: boolean;
    revisionComment?: string;
    isProtected?: boolean;
    drawingKind?: DrawingKind;
    drawingViews?: unknown;
    discipline?: DrawingDiscipline;
    floorLabel?: string;
    baseElevationMm?: number;
    extrusionHeightMm?: number;
    originX?: number;
    originY?: number;
  };

  const hasModelMetaFields =
    body.drawingKind !== undefined ||
    body.discipline !== undefined ||
    body.floorLabel !== undefined ||
    body.baseElevationMm !== undefined ||
    body.extrusionHeightMm !== undefined ||
    body.originX !== undefined ||
    body.originY !== undefined;

  const hasEditFields =
    body.title !== undefined ||
    body.drawingTitle !== undefined ||
    body.drawingNumber !== undefined ||
    body.projectId !== undefined ||
    body.folderId !== undefined ||
    body.cadData !== undefined ||
    body.saveAsNewRevision !== undefined ||
    hasModelMetaFields;

  const isProtectToggleOnly =
    typeof body.isProtected === "boolean" && !hasEditFields;

  const canToggleProtect =
    ctx.user.tenantRole === "ADMIN_AND_USER" ||
    ctx.user.tenantRole === "ADMIN_ONLY" ||
    drawing.createdByUserId === ctx.user.id ||
    srcProj.access.canManageProject;

  if (isProtectToggleOnly) {
    if (!canToggleProtect) {
      return NextResponse.json(
        { error: "この図面の保護設定を変更する権限がありません。" },
        { status: 403 }
      );
    }
    const updated = await prisma.$transaction(async (tx) => {
      const d = await tx.drawing.update({
        where: { id: drawing.id },
        data: {
          isProtected: body.isProtected,
          syncVersion: { increment: 1 },
        },
      });
      await tx.syncChangeLog.create({
        data: {
          tenantId: ctx.tenant.id,
          entityType: "DRAWING",
          entityId: d.id,
          operation: "UPSERT",
          syncVersion: d.syncVersion,
        },
      });
      return d;
    });
    return NextResponse.json({
      ok: true,
      isProtected: updated.isProtected,
      syncVersion: updated.syncVersion,
      updatedAt: updated.updatedAt,
    });
  }

  if (!hasCadLicenseRole(ctx.user.tenantRole) || !srcProj.access.canEditCad) {
    return createStealth404Response();
  }

  if (drawing.isProtected) {
    return NextResponse.json(
      {
        error:
          "この図面は保護（ロック）中のため編集・保存できません。保護を解除するか「複製」して編集してください。",
      },
      { status: 403 }
    );
  }

  if (body.title !== undefined && !body.title.trim()) {
    return NextResponse.json(
      { error: "ファイル名を入力してください。" },
      { status: 400 }
    );
  }

  let nextProjectId = srcProj.project.id;
  let nextProjectName = srcProj.project.name;
  let nextFolderId =
    body.folderId !== undefined ? body.folderId : drawing.folderId;

  if (body.folderId) {
    const folder = await prisma.folder.findFirst({
      where: {
        id: body.folderId,
        tenantId: ctx.tenant.id,
        deletedAt: null,
      },
      select: { id: true, projectId: true },
    });
    if (!folder) {
      return NextResponse.json(
        { error: "指定フォルダが見つかりません。" },
        { status: 404 }
      );
    }
    nextProjectId = folder.projectId || srcProj.project.id;
  } else if (body.projectId !== undefined) {
    const dstProj = await resolveTargetProjectWithAccess(
      ctx.tenant.id,
      body.projectId,
      ctx.user
    );
    if (!dstProj || !dstProj.access.canEditCad) {
      return NextResponse.json(
        { error: "移動先プロジェクトの編集権限がありません。" },
        { status: 403 }
      );
    }
    nextProjectId = dstProj.project.id;
    nextProjectName = dstProj.project.name;
    if (body.folderId === undefined && drawing.projectId !== nextProjectId) {
      nextFolderId = null;
    }
  }

  if (nextProjectId !== srcProj.project.id) {
    const dstProj = await resolveTargetProjectWithAccess(
      ctx.tenant.id,
      nextProjectId,
      ctx.user
    );
    if (!dstProj || !dstProj.access.canEditCad) {
      return NextResponse.json(
        { error: "移動先プロジェクトの編集権限がありません。" },
        { status: 403 }
      );
    }
    nextProjectName = dstProj.project.name;
  }

  const nextTitle =
    body.title !== undefined ? body.title.trim() : drawing.title;
  const nextDrawingTitle =
    body.drawingTitle !== undefined
      ? body.drawingTitle.trim()
      : drawing.drawingTitle || "";
  const nextDrawingNumber =
    body.drawingNumber !== undefined
      ? body.drawingNumber.trim() || "-"
      : drawing.drawingNumber;

  const baseCad = body.cadData ?? (drawing.cadData as unknown as CadDocument);
  if (
    body.cadData &&
    cadDocumentHasImageEntities(body.cadData) &&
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
  const nextCad: CadDocument = {
    ...baseCad,
    titleBlock: baseCad.titleBlock
      ? {
          ...baseCad.titleBlock,
          projectName: nextProjectName,
          drawingTitle: resolveEffectiveDrawingTitle(
            nextTitle,
            nextDrawingTitle
          ),
          drawingNumber: nextDrawingNumber,
        }
      : baseCad.titleBlock,
  };
  const nextBytes = Buffer.byteLength(JSON.stringify(nextCad), "utf8");

  const quota = await computeEffectiveQuota(ctx.tenant, ctx.user);
  const deltaBytes = nextBytes - drawing.dataSizeBytes;

  if (
    deltaBytes > 0 &&
    quota.tenantUsedDbBytes + deltaBytes > quota.tenantMaxDbBytes
  ) {
    return NextResponse.json(
      {
        error: buildQuotaExceededMessage(
          "storage",
          `${quota.storageLimitMb}MB`
        ),
      },
      { status: 400 }
    );
  }

  const contentHash = crypto
    .createHash("sha256")
    .update(JSON.stringify(nextCad))
    .digest("hex");

  // 通常保存・自動保存は常に最新版を上書き（リビジョン番号は増やさない）
  const nextRevNo = drawing.currentRevisionNo;

  const nextDrawingKind =
    body.drawingKind !== undefined && isValidDrawingKind(body.drawingKind)
      ? body.drawingKind
      : drawing.drawingKind;
  const nextDiscipline =
    body.discipline !== undefined && isValidDiscipline(body.discipline)
      ? body.discipline
      : drawing.discipline;
  const nextFloorLabel =
    typeof body.floorLabel === "string"
      ? body.floorLabel.trim().slice(0, 32) || "1F"
      : drawing.floorLabel;
  const nextBaseElevationMm =
    typeof body.baseElevationMm === "number" &&
    Number.isFinite(body.baseElevationMm)
      ? body.baseElevationMm
      : drawing.baseElevationMm;
  const nextExtrusionHeightMm =
    typeof body.extrusionHeightMm === "number" &&
    Number.isFinite(body.extrusionHeightMm)
      ? body.extrusionHeightMm
      : drawing.extrusionHeightMm;
  const nextOriginX =
    typeof body.originX === "number" && Number.isFinite(body.originX)
      ? body.originX
      : drawing.originX;
  const nextOriginY =
    typeof body.originY === "number" && Number.isFinite(body.originY)
      ? body.originY
      : drawing.originY;

  const hasDrawingViewsOnlyUpdate =
    body.drawingViews !== undefined &&
    body.cadData === undefined &&
    body.title === undefined &&
    body.drawingTitle === undefined &&
    body.drawingNumber === undefined &&
    body.projectId === undefined &&
    body.folderId === undefined &&
    body.saveAsNewRevision === undefined &&
    body.drawingKind === undefined;

  if (hasDrawingViewsOnlyUpdate) {
    // 元の cadData / contentHash / リビジョンを一切書き換えず、ビュー定義JSONのみ保存する
    const normalizedViews = normalizeDrawingViews(
      body.drawingViews,
      drawing.id,
      drawing.scale
    );
    const updatedViews = await prisma.drawing.update({
      where: { id: drawing.id },
      data: {
        drawingViewsJson: normalizedViews as unknown as object,
        syncVersion: { increment: 1 },
      },
      select: {
        drawingViewsJson: true,
        syncVersion: true,
        updatedAt: true,
      },
    });
    return NextResponse.json({
      ok: true,
      drawingViews: normalizeDrawingViews(
        updatedViews.drawingViewsJson,
        drawing.id,
        drawing.scale
      ),
      syncVersion: updatedViews.syncVersion,
      updatedAt: updatedViews.updatedAt,
    });
  }

  const nextDrawingViews =
    body.drawingViews !== undefined
      ? (normalizeDrawingViews(
          body.drawingViews,
          drawing.id,
          drawing.scale
        ) as unknown as object)
      : undefined;

  const updated = await prisma.$transaction(async (tx) => {
    const d = await tx.drawing.update({
      where: { id: drawing.id },
      data: {
        title: nextTitle,
        drawingTitle: nextDrawingTitle,
        drawingNumber: nextDrawingNumber,
        projectId: nextProjectId,
        folderId: nextFolderId,
        drawingKind: nextDrawingKind,
        discipline: nextDiscipline,
        floorLabel: nextFloorLabel,
        baseElevationMm: nextBaseElevationMm,
        extrusionHeightMm: nextExtrusionHeightMm,
        originX: nextOriginX,
        originY: nextOriginY,
        ...(nextDrawingViews !== undefined
          ? { drawingViewsJson: nextDrawingViews }
          : {}),
        cadData: nextCad as unknown as object,
        scale: nextCad.titleBlock?.scale || drawing.scale,
        paperSize: nextCad.titleBlock?.paperSize || drawing.paperSize,
        dataSizeBytes: nextBytes,
        contentHash,
        currentRevisionNo: nextRevNo,
        syncVersion: { increment: 1 },
        clientUpdatedAt: new Date(),
      },
    });

    await tx.syncChangeLog.create({
      data: {
        tenantId: ctx.tenant.id,
        entityType: "DRAWING",
        entityId: d.id,
        operation: "UPSERT",
        syncVersion: d.syncVersion,
      },
    });

    return d;
  });

  let savedRevisionNo = updated.currentRevisionNo;
  if (body.saveAsNewRevision && body.cadData) {
    const res = await createDrawingRevisionRecord({
      tenantId: ctx.tenant.id,
      drawingId: drawing.id,
      createdById: ctx.user.id,
      kind: "MANUAL_SNAPSHOT",
      triggerType: "MANUAL",
      label: (body.revisionComment || "").trim().slice(0, 80) || "手動保存",
      comment: (body.revisionComment || "手動スナップショット").trim(),
      isProtected: true,
      cadData: nextCad,
      drawingViewsJson: nextDrawingViews ?? drawing.drawingViewsJson,
      entitlements: ctx.planEntitlements,
    });
    if (res.ok) {
      savedRevisionNo = res.revision.revisionNo;
    }
  } else if (body.cadData) {
    // 通常保存時は1時間経過＋内容変更時のみ AUTO_BACKUP（保険）を作成
    await maybeCreateAutoBackupRevision({
      tenantId: ctx.tenant.id,
      drawingId: drawing.id,
      createdById: ctx.user.id,
      cadData: nextCad,
      drawingViewsJson: nextDrawingViews ?? drawing.drawingViewsJson,
      entitlements: ctx.planEntitlements,
    });
  }

  await recalculateTenantAndUserUsage(ctx.tenant.id, ctx.user.id);

  // Propagate latest drawing data to all "同期" (isSynced: true) collaborators automatically
  const syncedCollabs = await prisma.drawingCollaborator.findMany({
    where: { drawingId: drawing.id, isSynced: true },
    select: {
      id: true,
      user: { select: { id: true, tenantId: true } },
    },
  });
  if (syncedCollabs.length > 0) {
    await prisma.drawingCollaborator.updateMany({
      where: { drawingId: drawing.id, isSynced: true },
      data: {
        syncedTitle: updated.title,
        syncedDrawingTitle: updated.drawingTitle,
        syncedDrawingNumber: updated.drawingNumber,
        syncedScale: updated.scale,
        syncedPaperSize: updated.paperSize,
        syncedRevisionNo: updated.currentRevisionNo,
        syncedCadData: updated.cadData as unknown as object,
        syncedDataSizeBytes: updated.dataSizeBytes,
        syncedAt: new Date(),
        sourceDeleted: false,
      },
    });
    const seen = new Set<string>();
    for (const sc of syncedCollabs) {
      const k = `${sc.user.tenantId}:${sc.user.id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      await recalculateTenantAndUserUsage(sc.user.tenantId, sc.user.id);
    }
  }

  return NextResponse.json({
    ok: true,
    currentRevisionNo: savedRevisionNo,
    drawingViews: normalizeDrawingViews(
      updated.drawingViewsJson,
      drawing.id,
      updated.scale
    ),
    syncVersion: updated.syncVersion,
    updatedAt: updated.updatedAt,
  });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin" || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーはファイルを削除できません。" },
      { status: 403 }
    );
  }

  const { drawingId } = await context.params;
  const drawing = await prisma.drawing.findFirst({
    where: { id: drawingId, tenantId: ctx.tenant.id, deletedAt: null },
  });
  if (!drawing) return createStealth404Response();

  const srcProj = await resolveTargetProjectWithAccess(
    ctx.tenant.id,
    drawing.projectId,
    { ...ctx.user, appRole: ctx.appRole }
  );
  if (!srcProj || !srcProj.access.canEditCad) {
    return createStealth404Response();
  }

  if (drawing.isProtected) {
    return NextResponse.json(
      {
        error:
          "この図面は保護（ロック）中のため削除できません。削除するには先に保護を解除してください。",
      },
      { status: 403 }
    );
  }

  await prisma.$transaction(async (tx) => {
    const syncedCount = await tx.drawingCollaborator.count({
      where: { drawingId: drawing.id, isSynced: true },
    });

    await tx.drawingRevision.deleteMany({
      where: { drawingId: drawing.id },
    });
    await tx.shareLink.deleteMany({
      where: { drawingId: drawing.id },
    });

    // Reference-only collaborators disappear when source is deleted; Synced collaborators retain their copy + comments
    await tx.drawingCollaborator.deleteMany({
      where: { drawingId: drawing.id, isSynced: false },
    });
    if (syncedCount > 0) {
      await tx.drawingCollaborator.updateMany({
        where: { drawingId: drawing.id, isSynced: true },
        data: { sourceDeleted: true },
      });
    } else {
      await tx.drawingComment.deleteMany({
        where: { drawingId: drawing.id },
      });
    }

    const d = await tx.drawing.update({
      where: { id: drawing.id },
      data: {
        deletedAt: new Date(),
        dataSizeBytes: 0,
        cadData: {},
        syncVersion: { increment: 1 },
      },
    });
    await tx.syncChangeLog.create({
      data: {
        tenantId: ctx.tenant.id,
        entityType: "DRAWING",
        entityId: d.id,
        operation: "DELETE",
        syncVersion: d.syncVersion,
      },
    });
  });

  const affectedUsers = Array.from(
    new Set([drawing.createdByUserId, ctx.user.id])
  );
  for (const uid of affectedUsers) {
    await recalculateTenantAndUserUsage(ctx.tenant.id, uid);
  }

  await appendTenantAuditLog(ctx.tenant.id, {
    actorUserId: ctx.user.id,
    actorEmail: ctx.user.email,
    actorName: ctx.user.displayName,
    action: "DRAWING_DELETE",
    targetType: "drawing",
    targetId: drawing.id,
    summary: `2D図面「${drawing.title}」を削除`,
  });

  return NextResponse.json({ ok: true });
}
