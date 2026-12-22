import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { resolveAuthenticatedDrawingAccess } from "@/lib/drawing-access";
import { createStealth404Response } from "@/lib/stealth-404";

/**
 * ピン留めコメントへのスレッド返信追加（POST: 自動で ANSWERED=回答あり へ遷移）、
 * 3ステータス切替（PATCH: OPEN/ANSWERED/RESOLVED）、削除（DELETE）
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ drawingId: string; commentId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { drawingId, commentId } = await context.params;
  const accessInfo = await resolveAuthenticatedDrawingAccess(drawingId, ctx.user);
  if (!accessInfo || !accessInfo.access.canComment) {
    return createStealth404Response();
  }

  const comment = await prisma.drawingComment.findFirst({
    where: {
      id: commentId,
      drawingId: accessInfo.drawing.id,
    },
  });
  if (!comment) return createStealth404Response();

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

  // 返信が付いた時点で自動的に「回答あり（ANSWERED）」へ遷移させる（クローズ済でも再回答時は確認待ちへ戻す）
  const nextStatus = "ANSWERED" as const;

  const [reply, updatedComment] = await prisma.$transaction([
    prisma.drawingCommentReply.create({
      data: {
        commentId: comment.id,
        body: replyText,
        authorId: ctx.user.id,
        authorName: ctx.user.displayName,
      },
    }),
    prisma.drawingComment.update({
      where: { id: comment.id },
      data: {
        status: nextStatus,
        resolvedAt: null,
        resolvedByName: null,
      },
      select: { status: true, updatedAt: true },
    }),
  ]);

  return NextResponse.json({
    ok: true,
    commentStatus: updatedComment.status,
    commentUpdatedAt: updatedComment.updatedAt,
    reply: {
      id: reply.id,
      body: reply.body,
      authorId: reply.authorId,
      authorName: reply.authorName,
      isGuestAuthor: false,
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
  const accessInfo = await resolveAuthenticatedDrawingAccess(drawingId, ctx.user);
  if (!accessInfo || !accessInfo.access.canView) {
    return createStealth404Response();
  }

  const comment = await prisma.drawingComment.findFirst({
    where: {
      id: commentId,
      drawingId: accessInfo.drawing.id,
    },
  });
  if (!comment) return createStealth404Response();

  // クローズ/ステータス変更は 図面オーナー（自テナントCAD編集権限者）または コメント作成者本人
  if (!accessInfo.access.canEditCad && comment.authorId !== ctx.user.id) {
    return NextResponse.json(
      { error: "コメントのステータスを変更する権限がありません。" },
      { status: 403 }
    );
  }

  const payload = (await request.json().catch(() => ({}))) as {
    status?: "OPEN" | "ANSWERED" | "RESOLVED";
  };

  let nextStatus: "OPEN" | "ANSWERED" | "RESOLVED";
  if (
    payload.status === "OPEN" ||
    payload.status === "ANSWERED" ||
    payload.status === "RESOLVED"
  ) {
    nextStatus = payload.status;
  } else {
    nextStatus = comment.status === "RESOLVED" ? "OPEN" : "RESOLVED";
  }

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
    updatedAt: updated.updatedAt,
  });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ drawingId: string; commentId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { drawingId, commentId } = await context.params;
  const accessInfo = await resolveAuthenticatedDrawingAccess(drawingId, ctx.user);
  if (!accessInfo || !accessInfo.access.canView) {
    return createStealth404Response();
  }

  const comment = await prisma.drawingComment.findFirst({
    where: {
      id: commentId,
      drawingId: accessInfo.drawing.id,
    },
  });
  if (!comment) return createStealth404Response();

  if (!accessInfo.access.canEditCad && comment.authorId !== ctx.user.id) {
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
