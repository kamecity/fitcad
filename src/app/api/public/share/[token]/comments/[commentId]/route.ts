import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { formatGuestCommentAuthor } from "@/lib/comment-author";
import {
  attachGuestCookie,
  getOrCreateGuestDevice,
  GUEST_COOKIE_NAME,
} from "@/lib/guest-device";
import { createStealth404Response } from "@/lib/stealth-404";

/**
 * ゲスト共有リンクからの返信（自動で ANSWERED=回答あり 遷移）および本人クローズ/再開
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string; commentId: string }> }
) {
  const { token, commentId } = await context.params;
  const share = await prisma.shareLink.findFirst({
    where: {
      token,
      isActive: true,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    include: {
      drawing: {
        select: {
          id: true,
          deletedAt: true,
          tenant: { select: { isActive: true } },
        },
      },
    },
  });
  if (
    !share ||
    !share.drawing ||
    share.drawing.deletedAt !== null ||
    !share.drawing.tenant.isActive
  ) {
    return createStealth404Response();
  }

  const comment = await prisma.drawingComment.findFirst({
    where: { id: commentId, drawingId: share.drawing.id },
  });
  if (!comment) return createStealth404Response();
  if (!share.allowComments) {
    return NextResponse.json(
      { error: "この共有リンクではコメント返信が無効化されています。" },
      { status: 403 }
    );
  }

  const incomingGuestToken = request.cookies.get(GUEST_COOKIE_NAME)?.value;
  const guest = await getOrCreateGuestDevice(incomingGuestToken);
  const authCtx = await getAuthenticatedContext().catch(() => null);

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

  let effectiveAuthorName = "ゲスト";
  let nextRawName = guest.displayName || "";
  let nextRawTitle = guest.guestTitle || "";

  if (authCtx) {
    effectiveAuthorName = authCtx.commentAuthorName;
  } else {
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

    effectiveAuthorName = formatGuestCommentAuthor({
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
  }

  const [reply, updatedComment] = await prisma.$transaction([
    prisma.drawingCommentReply.create({
      data: {
        commentId: comment.id,
        body: replyText.slice(0, 2000),
        authorId: authCtx ? authCtx.user.id : null,
        guestDeviceId: guest.id,
        authorName: effectiveAuthorName,
      },
    }),
    prisma.drawingComment.update({
      where: { id: comment.id },
      data: {
        status: "ANSWERED",
        resolvedAt: null,
        resolvedByName: null,
      },
      select: { status: true, updatedAt: true },
    }),
  ]);

  const res = NextResponse.json({
    ok: true,
    guestDisplayName: authCtx ? authCtx.commentAuthorName : nextRawName,
    guestRawName: nextRawName,
    guestTitle: nextRawTitle,
    commentStatus: updatedComment.status,
    commentUpdatedAt: updatedComment.updatedAt,
    reply: {
      id: reply.id,
      body: reply.body,
      authorId: reply.authorId,
      authorName: reply.authorName,
      isGuestAuthor: !authCtx,
      createdAt: reply.createdAt,
    },
  });
  attachGuestCookie(res, guest.token);
  return res;
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ token: string; commentId: string }> }
) {
  const { token, commentId } = await context.params;
  const share = await prisma.shareLink.findFirst({
    where: {
      token,
      isActive: true,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    include: {
      drawing: {
        select: {
          id: true,
          deletedAt: true,
          tenant: { select: { isActive: true } },
        },
      },
    },
  });
  if (
    !share ||
    !share.drawing ||
    share.drawing.deletedAt !== null ||
    !share.drawing.tenant.isActive
  ) {
    return createStealth404Response();
  }

  const comment = await prisma.drawingComment.findFirst({
    where: { id: commentId, drawingId: share.drawing.id },
  });
  if (!comment) return createStealth404Response();

  const incomingGuestToken = request.cookies.get(GUEST_COOKIE_NAME)?.value;
  const guest = await getOrCreateGuestDevice(incomingGuestToken);
  const authCtx = await getAuthenticatedContext().catch(() => null);

  const isOwnerOfComment =
    comment.guestDeviceId === guest.id ||
    (Boolean(authCtx) && comment.authorId === authCtx?.user.id);
  if (!isOwnerOfComment) {
    return NextResponse.json(
      { error: "クローズ操作はコメント作成者または図面オーナーのみ実行できます。" },
      { status: 403 }
    );
  }

  const payload = (await request.json().catch(() => ({}))) as {
    status?: "OPEN" | "ANSWERED" | "RESOLVED";
  };
  const nextStatus: "OPEN" | "ANSWERED" | "RESOLVED" =
    payload.status === "OPEN" ||
    payload.status === "ANSWERED" ||
    payload.status === "RESOLVED"
      ? payload.status
      : "RESOLVED";

  const resolvedLabel = authCtx
    ? authCtx.commentAuthorName
    : formatGuestCommentAuthor({
        guestName: guest.displayName,
        guestTitle: guest.guestTitle,
      });

  const updated = await prisma.drawingComment.update({
    where: { id: comment.id },
    data: {
      status: nextStatus,
      resolvedAt: nextStatus === "RESOLVED" ? new Date() : null,
      resolvedByName: nextStatus === "RESOLVED" ? resolvedLabel : null,
    },
  });

  const res = NextResponse.json({
    ok: true,
    status: updated.status,
    resolvedAt: updated.resolvedAt,
    resolvedByName: updated.resolvedByName,
  });
  attachGuestCookie(res, guest.token);
  return res;
}
