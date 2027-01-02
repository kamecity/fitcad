import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  evaluateFileCreationQuotaForProject,
  hasCadLicenseRole,
  recalculateTenantAndUserUsage,
} from "@/lib/quota";
import { createStealth404Response } from "@/lib/stealth-404";
import type { CadDocument } from "@/lib/cad/types";
import { normalizeDrawingViews } from "@/lib/cad/drawing-views";
import {
  AUTO_BACKUP_RETENTION_DAYS,
  countProtectedRevisions,
  createDrawingRevisionRecord,
  getActiveSharedRevisionNumbers,
  pruneDrawingRevisions,
} from "@/lib/cad/revisions";
import { readRevisionPayload } from "@/lib/revision-storage";
import { resolveTargetProjectWithAccess } from "@/lib/projects-access";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();

  const { drawingId } = await context.params;
  const drawing = await prisma.drawing.findFirst({
    where: { id: drawingId, tenantId: ctx.tenant.id, deletedAt: null },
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

  // 取得時に自動整理を実行（7日経過 AUTO_BACKUP / 上限超過非保護版を削除）
  await pruneDrawingRevisions(drawing.id, ctx.planEntitlements).catch((err) => {
    console.warn("[revisions GET] prune warning:", err);
  });

  const [revisions, activeSharedRevNos, protectedCount] = await Promise.all([
    prisma.drawingRevision.findMany({
      where: { drawingId: drawing.id },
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
      orderBy: [{ revisionNo: "desc" }],
    }),
    getActiveSharedRevisionNumbers(drawing.id),
    countProtectedRevisions(drawing.id),
  ]);

  const items = revisions.map((r) => ({
    id: r.id,
    revisionNo: r.revisionNo,
    kind: r.kind,
    triggerType: r.triggerType,
    label: r.label,
    comment: r.comment,
    isProtected: r.isProtected,
    isPinnedByActiveShare: activeSharedRevNos.has(r.revisionNo),
    storageBackend: r.storageBackend,
    compressedBytes: r.compressedBytes,
    dataSizeBytes: r.dataSizeBytes,
    expiresAt: r.expiresAt,
    authorName: r.createdBy?.displayName ?? "",
    createdAt: r.createdAt,
  }));

  return NextResponse.json({
    currentRevisionNo: drawing.currentRevisionNo,
    limits: {
      normalMaxCount: ctx.planEntitlements.revisionNormalMaxCount,
      normalRetentionDays: ctx.planEntitlements.revisionNormalRetentionDays,
      protectedMaxCount: ctx.planEntitlements.revisionProtectedMaxCount,
      autoBackupRetentionDays: AUTO_BACKUP_RETENTION_DAYS,
    },
    protectedCount,
    revisions: items,
    manualAndMilestones: items.filter((r) => r.kind !== "AUTO_BACKUP"),
    autoBackups: items.filter((r) => r.kind === "AUTO_BACKUP"),
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin" || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーはリビジョンを操作できません。" },
      { status: 403 }
    );
  }

  const { drawingId } = await context.params;
  const drawing = await prisma.drawing.findFirst({
    where: { id: drawingId, tenantId: ctx.tenant.id, deletedAt: null },
  });
  if (!drawing) return createStealth404Response();

  const projInfo = await resolveTargetProjectWithAccess(
    ctx.tenant.id,
    drawing.projectId,
    { ...ctx.user, appRole: ctx.appRole }
  );
  if (!projInfo || !projInfo.access.canEditCad) {
    return createStealth404Response();
  }

  const body = (await request.json().catch(() => ({}))) as {
    action?: "manual_snapshot" | "milestone_export" | "restore" | "extract_copy";
    revisionNo?: number;
    revisionId?: string;
    label?: string;
    comment?: string;
    newTitle?: string;
    exportFormat?: string;
  };

  // 後方互換: action 未指定かつ revisionNo 指定なら restore として扱う
  const action = body.action || (typeof body.revisionNo === "number" ? "restore" : "manual_snapshot");

  if (action === "manual_snapshot") {
    const label = (body.label || body.comment || "").trim().slice(0, 80);
    const result = await createDrawingRevisionRecord({
      tenantId: ctx.tenant.id,
      drawingId: drawing.id,
      createdById: ctx.user.id,
      kind: "MANUAL_SNAPSHOT",
      triggerType: "MANUAL",
      label: label || "手動保存",
      comment: label || "手動スナップショット",
      isProtected: true,
      cadData: drawing.cadData as unknown as CadDocument,
      drawingViewsJson: drawing.drawingViewsJson,
      entitlements: ctx.planEntitlements,
    });

    if (!result.ok) {
      const protectedItems = await prisma.drawingRevision.findMany({
        where: { drawingId: drawing.id, isProtected: true },
        select: {
          id: true,
          revisionNo: true,
          label: true,
          comment: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
      });
      return NextResponse.json(
        {
          error:
            result.limit === 0
              ? "現在のプランでは保護スナップショットを保存できません。"
              : `保護スナップショットの上限（${result.limit}件）に達しています。既存の保護を解除するか削除してから再度お試しください。`,
          code: "PROTECTED_LIMIT_REACHED",
          limit: result.limit,
          currentCount: result.currentCount,
          protectedItems,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      ok: true,
      revision: result.revision,
    });
  }

  if (action === "milestone_export") {
    const fmt = (body.exportFormat || "PDF").toUpperCase().slice(0, 12);
    const result = await createDrawingRevisionRecord({
      tenantId: ctx.tenant.id,
      drawingId: drawing.id,
      createdById: ctx.user.id,
      kind: "MILESTONE",
      triggerType: "BEFORE_EXPORT",
      label: `${fmt}出力前`,
      comment: `${fmt}出力前の節目保存`,
      isProtected: false,
      cadData: drawing.cadData as unknown as CadDocument,
      drawingViewsJson: drawing.drawingViewsJson,
      entitlements: ctx.planEntitlements,
    });
    return NextResponse.json({
      ok: true,
      revision: result.ok ? result.revision : null,
      skipped: result.ok ? Boolean(result.skipped) : false,
    });
  }

  // restore / extract_copy 共通の対象リビジョン取得
  const targetRev = body.revisionId
    ? await prisma.drawingRevision.findFirst({
        where: { id: body.revisionId, drawingId: drawing.id },
      })
    : typeof body.revisionNo === "number"
      ? await prisma.drawingRevision.findUnique({
          where: {
            drawingId_revisionNo: {
              drawingId: drawing.id,
              revisionNo: body.revisionNo,
            },
          },
        })
      : null;

  if (!targetRev) {
    return NextResponse.json(
      { error: "指定されたリビジョンが存在しません。" },
      { status: 404 }
    );
  }

  const payload = await readRevisionPayload(targetRev);
  if (!payload || !payload.cadData) {
    return NextResponse.json(
      { error: "過去版データの読み込みに失敗しました。" },
      { status: 500 }
    );
  }

  if (action === "extract_copy") {
    // 別ファイルとして取り出す場合はファイル上限枠を 1 枠消費
    const quotaCheck = await evaluateFileCreationQuotaForProject(
      ctx.tenant,
      ctx.user,
      projInfo.project.id,
      1
    );
    if (!quotaCheck.allowed) {
      return NextResponse.json(
        { error: quotaCheck.message },
        { status: 400 }
      );
    }

    const newTitle = (
      body.newTitle || `${drawing.title} (Rev.${targetRev.revisionNo})`
    )
      .trim()
      .slice(0, 120);
    const jsonBytes = Buffer.byteLength(JSON.stringify(payload.cadData), "utf8");
    const contentHash = crypto
      .createHash("sha256")
      .update(JSON.stringify(payload.cadData))
      .digest("hex");

    const copied = await prisma.drawing.create({
      data: {
        tenantId: ctx.tenant.id,
        projectId: projInfo.project.id,
        folderId: drawing.folderId,
        createdByUserId: ctx.user.id,
        title: newTitle,
        drawingTitle: drawing.drawingTitle || "",
        drawingNumber: drawing.drawingNumber,
        scale: drawing.scale,
        paperSize: drawing.paperSize,
        currentRevisionNo: 1,
        isProtected: false,
        drawingKind: drawing.drawingKind,
        discipline: drawing.discipline,
        floorLabel: drawing.floorLabel,
        baseElevationMm: drawing.baseElevationMm,
        extrusionHeightMm: drawing.extrusionHeightMm,
        originX: drawing.originX,
        originY: drawing.originY,
        drawingViewsJson: Array.isArray(payload.drawingViewsJson)
          ? (payload.drawingViewsJson as object)
          : [],
        cadData: payload.cadData as unknown as object,
        dataSizeBytes: jsonBytes,
        contentHash,
      },
      select: {
        id: true,
        title: true,
        projectId: true,
        folderId: true,
      },
    });

    await recalculateTenantAndUserUsage(ctx.tenant.id, ctx.user.id);

    return NextResponse.json({
      ok: true,
      extractedDrawing: copied,
      sourceRevisionNo: targetRev.revisionNo,
    });
  }

  // action === "restore": 2D図面とモデルパーツ定義のみ上書き復元（工程メモは一切触らない）
  if (drawing.isProtected) {
    return NextResponse.json(
      { error: "この図面は保護（ロック）中のため復元できません。" },
      { status: 403 }
    );
  }

  // 復元直前の状態を節目保存（BEFORE_RESTORE）として退避
  await createDrawingRevisionRecord({
    tenantId: ctx.tenant.id,
    drawingId: drawing.id,
    createdById: ctx.user.id,
    kind: "MILESTONE",
    triggerType: "BEFORE_RESTORE",
    label: "復元前の退避",
    comment: `第${targetRev.revisionNo}版へ復元する前の退避`,
    isProtected: false,
    cadData: drawing.cadData as unknown as CadDocument,
    drawingViewsJson: drawing.drawingViewsJson,
    entitlements: ctx.planEntitlements,
  }).catch((err) => {
    console.warn("[revisions restore] pre-restore milestone warning:", err);
  });

  const restoredBytes = Buffer.byteLength(
    JSON.stringify(payload.cadData),
    "utf8"
  );
  const hash = crypto
    .createHash("sha256")
    .update(JSON.stringify(payload.cadData))
    .digest("hex");
  const nextViews =
    Array.isArray(payload.drawingViewsJson) &&
    payload.drawingViewsJson.length > 0
      ? normalizeDrawingViews(
          payload.drawingViewsJson,
          drawing.id,
          drawing.scale
        )
      : normalizeDrawingViews(
          drawing.drawingViewsJson,
          drawing.id,
          drawing.scale
        );

  const updated = await prisma.drawing.update({
    where: { id: drawing.id },
    data: {
      cadData: payload.cadData as unknown as object,
      drawingViewsJson: nextViews as unknown as object,
      dataSizeBytes: restoredBytes,
      contentHash: hash,
      syncVersion: { increment: 1 },
      clientUpdatedAt: new Date(),
    },
    select: {
      currentRevisionNo: true,
      syncVersion: true,
      updatedAt: true,
    },
  });

  await recalculateTenantAndUserUsage(ctx.tenant.id, ctx.user.id);

  return NextResponse.json({
    ok: true,
    restoredFrom: targetRev.revisionNo,
    currentRevisionNo: updated.currentRevisionNo,
    cadData: payload.cadData,
    drawingViews: nextViews,
    syncVersion: updated.syncVersion,
    updatedAt: updated.updatedAt,
  });
}
