import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { formatGuestCommentAuthor } from "@/lib/comment-author";
import {
  attachGuestCookie,
  findGuestDeviceByToken,
  getOrCreateGuestDevice,
  GUEST_COOKIE_NAME,
} from "@/lib/guest-device";
import { createStealth404Response } from "@/lib/stealth-404";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string; commentId: string }> }
) {
  const { token, commentId } = await context.params;
  const modelSet = await prisma.modelSet.findUnique({
    where: { shareToken: token },
    include: { tenant: { select: { isActive: true } } },
  });
  if (
    !modelSet ||
    !modelSet.shareActive ||
    modelSet.deletedAt !== null ||
    !modelSet.tenant.isActive
  ) {
    return createStealth404Response();
  }
  if (!modelSet.allowComments) {
    return NextResponse.json(
      { error: "このモデル共有ではコメント投稿が無効化されています。" },
      { status: 403 }
    );
  }

  const comment = await prisma.modelComment.findFirst({
    where: { id: commentId, modelSetId: modelSet.id },
  });
  if (!comment) return createStealth404Response();

  const payload = (await request.json().catch(() => ({}))) as {
    body?: unknown;
    guestName?: unknown;
    guestTitle?: unknown;
  };
  const replyText = typeof payload.body === "string" ? payload.body.trim() : "";
  if (!replyText) {
    return NextResponse.json(
      { error: "返信内容を入力してください。" },
      { status: 400 }
    );
  }

  const ctx = await getAuthenticatedContext();
  let authorId: string | null = null;
  let guestDeviceId: string | null = null;
  let authorName = "ゲスト";
  let newGuestToken: string | null = null;
  let nextRawName = "";
  let nextRawTitle = "";

  if (ctx) {
    authorId = ctx.user.id;
    authorName = ctx.commentAuthorName;
  } else {
    const guest = await getOrCreateGuestDevice(
      request.cookies.get(GUEST_COOKIE_NAME)?.value
    );
    const hasExplicitInputs =
      payload.guestName !== undefined || payload.guestTitle !== undefined;
    nextRawName = hasExplicitInputs
      ? typeof payload.guestName === "string"
        ? payload.guestName.trim().slice(0, 60)
        : ""
      : guest.displayName || "";
    nextRawTitle = hasExplicitInputs
      ? typeof payload.guestTitle === "string"
        ? payload.guestTitle.trim().slice(0, 60)
        : ""
      : guest.guestTitle || "";

    authorName = formatGuestCommentAuthor({
      guestName: nextRawName,
      guestTitle: nextRawTitle,
    });

    if (
      nextRawName !== (guest.displayName || "") ||
      nextRawTitle !== (guest.guestTitle || "")
    ) {
      await prisma.guestDevice.update({
        where: { id: guest.id },
        data: {
          displayName: nextRawName,
          guestTitle: nextRawTitle,
          lastSeenAt: new Date(),
        },
      });
    }
    guestDeviceId = guest.id;
    newGuestToken = guest.token;
  }

  const [reply, updatedComment] = await prisma.$transaction([
    prisma.modelCommentReply.create({
      data: {
        commentId: comment.id,
        body: replyText.slice(0, 2000),
        authorId,
        guestDeviceId,
        authorName,
      },
    }),
    prisma.modelComment.update({
      where: { id: comment.id },
      data: { status: "ANSWERED", resolvedAt: null, resolvedByName: null },
      select: { status: true, updatedAt: true },
    }),
  ]);

  const res = NextResponse.json({
    ok: true,
    commentStatus: updatedComment.status,
    commentUpdatedAt: updatedComment.updatedAt,
    guestDisplayName: ctx ? ctx.commentAuthorName : nextRawName,
    guestRawName: nextRawName,
    guestTitle: nextRawTitle,
    reply: {
      id: reply.id,
      body: reply.body,
      authorId: reply.authorId,
      isGuestAuthor: Boolean(reply.guestDeviceId && !reply.authorId),
      authorName: reply.authorName,
      createdAt: reply.createdAt,
    },
  });
  if (newGuestToken) attachGuestCookie(res, newGuestToken);
  return res;
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ token: string; commentId: string }> }
) {
  const { token, commentId } = await context.params;
  const modelSet = await prisma.modelSet.findUnique({
    where: { shareToken: token },
    include: { tenant: { select: { isActive: true } } },
  });
  if (
    !modelSet ||
    !modelSet.shareActive ||
    modelSet.deletedAt !== null ||
    !modelSet.tenant.isActive
  ) {
    return createStealth404Response();
  }

  const comment = await prisma.modelComment.findFirst({
    where: { id: commentId, modelSetId: modelSet.id },
  });
  if (!comment) return createStealth404Response();

  const ctx = await getAuthenticatedContext();
  const guest = await findGuestDeviceByToken(
    request.cookies.get(GUEST_COOKIE_NAME)?.value
  );
  const canUpdate =
    Boolean(ctx) || Boolean(guest && comment.guestDeviceId === guest.id);
  if (!canUpdate) {
    return NextResponse.json(
      { error: "ステータス変更権限がありません。" },
      { status: 403 }
    );
  }

  const payload = (await request.json().catch(() => ({}))) as {
    status?: "OPEN" | "ANSWERED" | "RESOLVED";
  };
  const nextStatus =
    payload.status === "OPEN" ||
    payload.status === "ANSWERED" ||
    payload.status === "RESOLVED"
      ? payload.status
      : "RESOLVED";

  const resolvedLabel = ctx
    ? ctx.commentAuthorName
    : formatGuestCommentAuthor({
        guestName: guest?.displayName,
        guestTitle: guest?.guestTitle,
      });

  const updated = await prisma.modelComment.update({
    where: { id: comment.id },
    data: {
      status: nextStatus,
      resolvedAt: nextStatus === "RESOLVED" ? new Date() : null,
      resolvedByName: nextStatus === "RESOLVED" ? resolvedLabel : null,
    },
  });

  return NextResponse.json({
    ok: true,
    status: updated.status,
    resolvedAt: updated.resolvedAt,
    resolvedByName: updated.resolvedByName,
  });
}
