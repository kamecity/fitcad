import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  computeEffectiveQuota,
  hasCadLicenseRole,
  recalculateTenantAndUserUsage,
} from "@/lib/quota";
import { resolveTargetProjectWithAccess } from "@/lib/projects-access";
import { createStealth404Response } from "@/lib/stealth-404";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }

  const { drawingId } = await context.params;
  const source = await prisma.drawing.findFirst({
    where: { id: drawingId, tenantId: ctx.tenant.id, deletedAt: null },
  });
  if (!source) return createStealth404Response();

  const srcProj = await resolveTargetProjectWithAccess(
    ctx.tenant.id,
    source.projectId,
    ctx.user
  );
  if (!srcProj || !srcProj.access.canView) {
    return createStealth404Response();
  }

  const quota = await computeEffectiveQuota(ctx.tenant, ctx.user);
  if (
    quota.tenantUsedDrawings >= quota.tenantMaxDrawings ||
    quota.userUsedDrawings >= quota.userEffectiveMaxDrawings
  ) {
    return NextResponse.json(
      { error: "図面登録数の上限に達しているため複製できません。" },
      { status: 400 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    targetProjectId?: string | null;
    targetFolderId?: string | null;
    newTitle?: string;
    newDrawingTitle?: string;
  };

  let targetFolderId =
    body.targetFolderId !== undefined ? body.targetFolderId : source.folderId;
  let targetProjectId =
    body.targetProjectId !== undefined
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
      { error: "複製先プロジェクトの編集権限がありません。" },
      { status: 403 }
    );
  }

  const newTitle = (body.newTitle || `${source.title} (コピー)`).trim();
  const newDrawingTitle =
    body.newDrawingTitle !== undefined
      ? body.newDrawingTitle.trim()
      : source.drawingTitle || "";

  const dataSizeBytes = source.dataSizeBytes;
  const contentHash =
    source.contentHash ||
    crypto
      .createHash("sha256")
      .update(JSON.stringify(source.cadData))
      .digest("hex");

  const copied = await prisma.$transaction(async (tx) => {
    const d = await tx.drawing.create({
      data: {
        tenantId: ctx.tenant.id,
        projectId: dstProj.project.id,
        folderId: targetFolderId,
        createdByUserId: ctx.user.id,
        title: newTitle,
        drawingTitle: newDrawingTitle,
        drawingNumber: source.drawingNumber,
        scale: source.scale,
        paperSize: source.paperSize,
        currentRevisionNo: 1,
        cadData: source.cadData as object,
        dataSizeBytes,
        contentHash,
      },
    });
    await tx.drawingRevision.create({
      data: {
        drawingId: d.id,
        revisionNo: 1,
        comment: `「${source.title}」からコピー作成`,
        cadData: source.cadData as object,
        dataSizeBytes,
        createdById: ctx.user.id,
      },
    });
    return d;
  });

  await recalculateTenantAndUserUsage(ctx.tenant.id, ctx.user.id);

  return NextResponse.json({
    ok: true,
    drawing: {
      id: copied.id,
      title: copied.title,
      projectId: copied.projectId,
      folderId: copied.folderId,
    },
  });
}
