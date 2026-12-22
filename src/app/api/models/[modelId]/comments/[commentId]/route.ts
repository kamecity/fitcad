import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ modelId: string; commentId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { modelId, commentId } = await context.params;
  const comment = await prisma.modelComment.findFirst({
    where: { id: commentId, modelSetId: modelId, tenantId: ctx.tenant.id },
  });
  if (!comment) return createStealth404Response();

  const payload = (await request.json().catch(() => ({}))) as { body?: unknown };
  const replyText = typeof payload.body === "string" ? payload.body.trim() : "";
  if (!replyText) {
    return NextResponse.json(
      { error: "返信内容を入力してください。" },
      { status: 400 }
    );
  }

  const [reply, updatedComment] = await prisma.$transaction([
    prisma.modelCommentReply.create({
      data: {
        commentId: comment.id,
        body: replyText.slice(0, 2000),
        authorId: ctx.user.id,
        authorName: ctx.commentAuthorName,
      },
    }),
    prisma.modelComment.update({
      where: { id: comment.id },
      data: { status: "ANSWERED", resolvedAt: null, resolvedByName: null },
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
      isGuestAuthor: false,
      authorName: reply.authorName,
      createdAt: reply.createdAt,
    },
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ modelId: string; commentId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { modelId, commentId } = await context.params;
  const comment = await prisma.modelComment.findFirst({
    where: { id: commentId, modelSetId: modelId, tenantId: ctx.tenant.id },
    include: { modelSet: { select: { isProtected: true } } },
  });
  if (!comment) return createStealth404Response();

  const payload = (await request.json().catch(() => ({}))) as {
    status?: "OPEN" | "ANSWERED" | "RESOLVED";
    worldX?: unknown;
    worldY?: unknown;
    worldZ?: unknown;
  };

  const hasCoords =
    payload.worldX !== undefined ||
    payload.worldY !== undefined ||
    payload.worldZ !== undefined;

  if (hasCoords) {
    if (comment.modelSet.isProtected) {
      return NextResponse.json(
        { error: "保護中のモデルセットでは既存ピンの移動はできません。" },
        { status: 403 }
      );
    }
    if (
      typeof payload.worldX !== "number" ||
      typeof payload.worldY !== "number" ||
      typeof payload.worldZ !== "number" ||
      !Number.isFinite(payload.worldX) ||
      !Number.isFinite(payload.worldY) ||
      !Number.isFinite(payload.worldZ)
    ) {
      return NextResponse.json(
        { error: "空間座標が不正です。" },
        { status: 400 }
      );
    }
  }

  const data: {
    status?: "OPEN" | "ANSWERED" | "RESOLVED";
    resolvedAt?: Date | null;
    resolvedByName?: string | null;
    worldX?: number;
    worldY?: number;
    worldZ?: number;
  } = {};

  if (
    payload.status === "OPEN" ||
    payload.status === "ANSWERED" ||
    payload.status === "RESOLVED"
  ) {
    data.status = payload.status;
    data.resolvedAt = payload.status === "RESOLVED" ? new Date() : null;
    data.resolvedByName =
      payload.status === "RESOLVED" ? ctx.commentAuthorName : null;
  }
  if (hasCoords) {
    data.worldX = Math.round((payload.worldX as number) * 10) / 10;
    data.worldY = Math.round((payload.worldY as number) * 10) / 10;
    data.worldZ = Math.round((payload.worldZ as number) * 10) / 10;
  }

  const updated = await prisma.modelComment.update({
    where: { id: comment.id },
    data,
  });

  return NextResponse.json({
    ok: true,
    id: updated.id,
    worldX: updated.worldX,
    worldY: updated.worldY,
    worldZ: updated.worldZ,
    status: updated.status,
    resolvedAt: updated.resolvedAt,
    resolvedByName: updated.resolvedByName,
  });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ modelId: string; commentId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { modelId, commentId } = await context.params;
  const comment = await prisma.modelComment.findFirst({
    where: { id: commentId, modelSetId: modelId, tenantId: ctx.tenant.id },
  });
  if (!comment) return createStealth404Response();

  await prisma.modelComment.delete({ where: { id: comment.id } });
  return NextResponse.json({ ok: true });
}
