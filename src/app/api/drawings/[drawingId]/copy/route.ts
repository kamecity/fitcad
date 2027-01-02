import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  buildQuotaExceededMessage,
  evaluateFileCreationQuotaForProject,
  hasCadLicenseRole,
  recalculateTenantAndUserUsage,
} from "@/lib/quota";
import { resolveAuthenticatedDrawingAccess } from "@/lib/drawing-access";
import { resolveTargetProjectWithAccess } from "@/lib/projects-access";
import { createStealth404Response } from "@/lib/stealth-404";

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
      { error: "閲覧ユーザーはファイルを複製できません。" },
      { status: 403 }
    );
  }

  const { drawingId } = await context.params;
  const srcAccess = await resolveAuthenticatedDrawingAccess(drawingId, {
    ...ctx.user,
    appRole: ctx.appRole,
  });
  if (!srcAccess || !srcAccess.access.canView) {
    return createStealth404Response();
  }

  const source = srcAccess.drawing;
  const isCrossTenantCopy = source.tenantId !== ctx.tenant.id;
  const dataSizeBytes = source.dataSizeBytes || 0;

  // 他ワークスペースの共有図面で「複製禁止」が有効な場合はブロック
  if (isCrossTenantCopy) {
    const blockedShare = await prisma.shareLink.findFirst({
      where: {
        drawingId: source.id,
        isActive: true,
        disableCopy: true,
      },
      select: { id: true },
    });
    if (blockedShare) {
      return NextResponse.json(
        { error: "共有元の設定により、この図面の複製は禁止されています。" },
        { status: 403 }
      );
    }
  }

  const body = (await request.json().catch(() => ({}))) as {
    targetProjectId?: string | null;
    targetFolderId?: string | null;
    newTitle?: string;
    newDrawingTitle?: string;
    protectCopy?: boolean;
  };

  let targetFolderId: string | null = isCrossTenantCopy
    ? null
    : body.targetFolderId !== undefined
      ? body.targetFolderId
      : source.folderId;
  let targetProjectId: string | null = isCrossTenantCopy
    ? body.targetProjectId || null
    : body.targetProjectId !== undefined
      ? body.targetProjectId
      : source.projectId;

  if (targetFolderId) {
    const folder = await prisma.folder.findFirst({
      where: {
        id: targetFolderId,
        tenantId: ctx.tenant.id,
        deletedAt: null,
      },
      select: { id: true, projectId: true },
    });
    if (!folder) {
      targetFolderId = null;
    } else {
      targetProjectId = folder.projectId;
    }
  }

  const dstProj = await resolveTargetProjectWithAccess(
    ctx.tenant.id,
    targetProjectId,
    ctx.user
  );
  if (!dstProj || !dstProj.access.canEditCad) {
    return NextResponse.json(
      { error: "コピー先プロジェクトの編集権限がありません。" },
      { status: 403 }
    );
  }

  const fileLimitCheck = await evaluateFileCreationQuotaForProject(
    ctx.tenant,
    ctx.user,
    dstProj.project.id,
    1
  );
  if (!fileLimitCheck.allowed) {
    return NextResponse.json(
      { error: fileLimitCheck.message },
      { status: 400 }
    );
  }
  const quota = fileLimitCheck.quota;
  if (
    quota.tenantUsedDbBytes + dataSizeBytes > quota.tenantMaxDbBytes ||
    quota.userUsedDbBytes + dataSizeBytes > quota.userEffectiveMaxDbBytes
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

  const newTitle = (body.newTitle || `${source.title} (コピー)`).trim();
  const newDrawingTitle =
    body.newDrawingTitle !== undefined
      ? body.newDrawingTitle.trim()
      : source.drawingTitle || "";

  const contentHash =
    source.contentHash ||
    crypto
      .createHash("sha256")
      .update(JSON.stringify(source.cadData))
      .digest("hex");

  // 他者共有図面からのコピー、または既に同期共有コピーの複製は sourceDrawingId を記録して「同期共有」区分にする
  const nextSourceDrawingId = isCrossTenantCopy
    ? source.id
    : source.sourceDrawingId || null;

  const copied = await prisma.$transaction(async (tx) => {
    const d = await tx.drawing.create({
      data: {
        tenantId: ctx.tenant.id,
        projectId: dstProj.project.id,
        folderId: targetFolderId,
        sourceDrawingId: nextSourceDrawingId,
        createdByUserId: ctx.user.id,
        title: newTitle,
        drawingTitle: newDrawingTitle,
        drawingNumber: source.drawingNumber,
        scale: source.scale,
        paperSize: source.paperSize,
        currentRevisionNo: 1,
        isProtected: Boolean(body.protectCopy),
        cadData: source.cadData as object,
        dataSizeBytes,
        contentHash,
      },
    });
    await tx.drawingRevision.create({
      data: {
        drawingId: d.id,
        revisionNo: 1,
        kind: "MANUAL_SNAPSHOT",
        triggerType: "MANUAL",
        label: isCrossTenantCopy ? "取込初期版" : "複製初期版",
        comment: isCrossTenantCopy
          ? `他者共有「${source.title}」から自アカウントへ独立コピー`
          : `「${source.title}」からコピー作成`,
        isProtected: false,
        cadData: source.cadData as object,
        storageBackend: "LEGACY_JSON",
        dataSizeBytes,
        createdById: ctx.user.id,
      },
    });
    return d;
  });

  await recalculateTenantAndUserUsage(ctx.tenant.id, ctx.user.id);

  return NextResponse.json({
    ok: true,
    ownershipKind: copied.sourceDrawingId ? "DUPLICATED" : "OWNER",
    drawing: {
      id: copied.id,
      title: copied.title,
      projectId: copied.projectId,
      folderId: copied.folderId,
      isProtected: copied.isProtected,
      dataSizeBytes: copied.dataSizeBytes,
    },
  });
}
