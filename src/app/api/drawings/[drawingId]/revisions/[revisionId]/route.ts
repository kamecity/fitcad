import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { hasCadLicenseRole } from "@/lib/quota";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  countProtectedRevisions,
  getActiveSharedRevisionNumbers,
  pruneDrawingRevisions,
} from "@/lib/cad/revisions";
import { deleteRevisionBlob } from "@/lib/revision-storage";
import { resolveTargetProjectWithAccess } from "@/lib/projects-access";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ drawingId: string; revisionId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin" || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーはリビジョンを変更できません。" },
      { status: 403 }
    );
  }

  const { drawingId, revisionId } = await context.params;
  const drawing = await prisma.drawing.findFirst({
    where: { id: drawingId, tenantId: ctx.tenant.id, deletedAt: null },
    select: { id: true, projectId: true },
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

  const rev = await prisma.drawingRevision.findFirst({
    where: { id: revisionId, drawingId: drawing.id },
  });
  if (!rev) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    isProtected?: boolean;
    label?: string;
  };

  let nextProtected = rev.isProtected;
  if (typeof body.isProtected === "boolean") {
    if (rev.kind === "AUTO_BACKUP" && body.isProtected) {
      return NextResponse.json(
        { error: "自動退避（保険）の版は保護できません。" },
        { status: 400 }
      );
    }
    if (body.isProtected && !rev.isProtected) {
      const limit = ctx.planEntitlements.revisionProtectedMaxCount;
      if (limit !== null) {
        const currentCount = await countProtectedRevisions(drawing.id);
        if (currentCount >= limit) {
          return NextResponse.json(
            {
              error:
                limit === 0
                  ? "現在のプランでは保護スナップショットを設定できません。"
                  : `保護スナップショットの上限（${limit}件）に達しています。先に既存の保護を解除してください。`,
              code: "PROTECTED_LIMIT_REACHED",
              limit,
              currentCount,
            },
            { status: 409 }
          );
        }
      }
    }
    nextProtected = body.isProtected;
  }

  const nextLabel =
    typeof body.label === "string"
      ? body.label.trim().slice(0, 80)
      : rev.label;

  const updated = await prisma.drawingRevision.update({
    where: { id: rev.id },
    data: {
      isProtected: nextProtected,
      label: nextLabel,
      ...(typeof body.label === "string" && nextLabel
        ? { comment: nextLabel }
        : {}),
    },
    select: {
      id: true,
      revisionNo: true,
      kind: true,
      label: true,
      comment: true,
      isProtected: true,
    },
  });

  if (rev.isProtected && !updated.isProtected) {
    await pruneDrawingRevisions(drawing.id, ctx.planEntitlements).catch(
      () => {}
    );
  }

  return NextResponse.json({ ok: true, revision: updated });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ drawingId: string; revisionId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin" || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーはリビジョンを削除できません。" },
      { status: 403 }
    );
  }

  const { drawingId, revisionId } = await context.params;
  const drawing = await prisma.drawing.findFirst({
    where: { id: drawingId, tenantId: ctx.tenant.id, deletedAt: null },
    select: { id: true, projectId: true },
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

  const rev = await prisma.drawingRevision.findFirst({
    where: { id: revisionId, drawingId: drawing.id },
    select: {
      id: true,
      revisionNo: true,
      storageBackend: true,
      storageKey: true,
    },
  });
  if (!rev) return createStealth404Response();

  const activeShared = await getActiveSharedRevisionNumbers(drawing.id);
  if (activeShared.has(rev.revisionNo)) {
    return NextResponse.json(
      {
        error:
          "有効な共有リンクが参照中のため、この版は削除できません。先に共有を停止してください。",
      },
      { status: 409 }
    );
  }

  await prisma.drawingRevision.delete({ where: { id: rev.id } });
  await deleteRevisionBlob(rev);

  return NextResponse.json({ ok: true, deletedId: rev.id });
}
