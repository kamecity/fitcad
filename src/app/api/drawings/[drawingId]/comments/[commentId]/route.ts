import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { resolveTargetProjectWithAccess } from "@/lib/projects-access";
import { createStealth404Response } from "@/lib/stealth-404";

/**
 * ピン留めコメントへの返信追加（POST）、解決済/未解決ステータス切替（PATCH）、削除（DELETE）
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ drawingId: string; commentId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { drawingId, commentId } = await context.params;
  const comment = await prisma.drawingComment.findFirst({
    where: {
      id: commentId,
      drawingId,
      tenantId: ctx.tenant.id,
      drawing: { deletedAt: null },
    },
    include: {
      drawing: { select: { projectId: true } },
    },
  });
  if (!comment) return createStealth404Response();

  const projInfo = await resolveTargetProjectWithAccess(
    ctx.tenant.id,
    comment.drawing.projectId,
    ctx.user
  );
  if (!projInfo || !projInfo.access.canComment) {
    return createStealth404Response();
  }

  const payload = (await request.json().catch(() => ({}))) as {
    body?: unknown;
  };
  const replyText =
    typeof payload.body === "string" ? payload.body.trim() : "";

  if (!replyText) {
    return NextResponse.json(
      { error: "返信内容を入力してください。" },
      { status: 400 }
    );
  }
  if (replyText.length > 2000) {
    return NextResponse.json(
      { error: "返信は2,000文字以内で入力してください。" },
      { status: 400 }
    );
  }

  const reply = await prisma.drawingCommentReply.create({
    data: {
      commentId: comment.id,
      body: replyText,
      authorId: ctx.user.id,
      authorName: ctx.user.displayName,
    },
  });

  return NextResponse.json({
    ok: true,
    reply: {
      id: reply.id,
      body: reply.body,
      authorId: reply.authorId,
      authorName: reply.authorName,
      createdAt: reply.createdAt,
    },
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ drawingId: string; commentId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { drawingId, commentId } = await context.params;
  const comment = await prisma.drawingComment.findFirst({
    where: {
      id: commentId,
      drawingId,
      tenantId: ctx.tenant.id,
      drawing: { deletedAt: null },
    },
    include: {
      drawing: { select: { projectId: true } },
    },
  });
  if (!comment) return createStealth404Response();

  const projInfo = await resolveTargetProjectWithAccess(
    ctx.tenant.id,
    comment.drawing.projectId,
    ctx.user
  );
  if (!projInfo || !projInfo.access.canView) {
    return createStealth404Response();
  }

  // 解決切替は CAD編集権限保持者 または コメント投稿者本人に許可
  if (!projInfo.access.canEditCad && comment.authorId !== ctx.user.id) {
    return NextResponse.json(
      { error: "コメントの解決ステータスを変更する権限がありません。" },
      { status: 403 }
    );
  }

  const payload = (await request.json().catch(() => ({}))) as {
    status?: "OPEN" | "RESOLVED";
  };

  const nextStatus: "OPEN" | "RESOLVED" =
    payload.status === "OPEN" || payload.status === "RESOLVED"
      ? payload.status
      : comment.status === "OPEN"
        ? "RESOLVED"
        : "OPEN";

  const updated = await prisma.drawingComment.update({
    where: { id: comment.id },
    data: {
      status: nextStatus,
      resolvedAt: nextStatus === "RESOLVED" ? new Date() : null,
      resolvedByName:
        nextStatus === "RESOLVED" ? ctx.user.displayName : null,
    },
  });

  return NextResponse.json({
    ok: true,
    status: updated.status,
    resolvedAt: updated.resolvedAt,
    resolvedByName: updated.resolvedByName,
  });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ drawingId: string; commentId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { drawingId, commentId } = await context.params;
  const comment = await prisma.drawingComment.findFirst({
    where: {
      id: commentId,
      drawingId,
      tenantId: ctx.tenant.id,
      drawing: { deletedAt: null },
    },
    include: {
      drawing: { select: { projectId: true } },
    },
  });
  if (!comment) return createStealth404Response();

  const projInfo = await resolveTargetProjectWithAccess(
    ctx.tenant.id,
    comment.drawing.projectId,
    ctx.user
  );
  if (!projInfo || !projInfo.access.canView) {
    return createStealth404Response();
  }

  if (!projInfo.access.canEditCad && comment.authorId !== ctx.user.id) {
    return NextResponse.json(
      { error: "コメントを削除する権限がありません。" },
      { status: 403 }
    );
  }

  await prisma.drawingComment.delete({
    where: { id: comment.id },
  });

  return NextResponse.json({ ok: true });
}
