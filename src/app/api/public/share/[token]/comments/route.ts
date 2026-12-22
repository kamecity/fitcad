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

async function resolveActiveShare(token: string) {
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
          tenantId: true,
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
    return null;
  }
  return share;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const share = await resolveActiveShare(token);
  if (!share) return createStealth404Response();

  const incomingGuestToken = request.cookies.get(GUEST_COOKIE_NAME)?.value;
  const guest = await getOrCreateGuestDevice(incomingGuestToken);
  const authCtx = await getAuthenticatedContext().catch(() => null);

  const comments = await prisma.drawingComment.findMany({
    where: { drawingId: share.drawing.id },
    include: { replies: { orderBy: { createdAt: "asc" } } },
    orderBy: { pinNo: "asc" },
  });

  const res = NextResponse.json({
    guestDisplayName: authCtx ? authCtx.commentAuthorName : guest.displayName,
    guestRawName: guest.displayName || "",
    guestTitle: guest.guestTitle || "",
    authenticatedAuthorLabel: authCtx ? authCtx.commentAuthorName : null,
    comments: comments.map((c) => ({
      id: c.id,
      pinNo: c.pinNo,
      worldX: c.worldX,
      worldY: c.worldY,
      body: c.body,
      status: c.status,
      authorId: c.authorId,
      authorName: c.authorName,
      isGuestAuthor: Boolean(c.guestDeviceId && !c.authorId),
      isOwnGuestComment:
        c.guestDeviceId === guest.id ||
        (Boolean(authCtx) && c.authorId === authCtx?.user.id),
      resolvedAt: c.resolvedAt,
      resolvedByName: c.resolvedByName,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      replies: c.replies.map((r) => ({
        id: r.id,
        body: r.body,
        authorId: r.authorId,
        authorName: r.authorName,
        isGuestAuthor: Boolean(r.guestDeviceId && !r.authorId),
        createdAt: r.createdAt,
      })),
    })),
  });
  attachGuestCookie(res, guest.token);
  return res;
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const share = await resolveActiveShare(token);
  if (!share) return createStealth404Response();
  if (!share.allowComments) {
    return NextResponse.json(
      { error: "この共有リンクではコメント投稿が無効化されています。" },
      { status: 403 }
    );
  }

  const incomingGuestToken = request.cookies.get(GUEST_COOKIE_NAME)?.value;
  const guest = await getOrCreateGuestDevice(incomingGuestToken);
  const authCtx = await getAuthenticatedContext().catch(() => null);

  const payload = (await request.json().catch(() => ({}))) as {
    worldX?: unknown;
    worldY?: unknown;
    body?: unknown;
    guestName?: unknown;
    guestTitle?: unknown;
  };

  const worldX = Number(payload.worldX);
  const worldY = Number(payload.worldY);
  const textBody = typeof payload.body === "string" ? payload.body.trim() : "";

  if (!Number.isFinite(worldX) || !Number.isFinite(worldY)) {
    return NextResponse.json({ error: "ピン座標が不正です。" }, { status: 400 });
  }
  if (!textBody) {
    return NextResponse.json(
      { error: "コメント本文を入力してください。" },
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

  await prisma.guestSharedDrawing.upsert({
    where: {
      guestDeviceId_drawingId: {
        guestDeviceId: guest.id,
        drawingId: share.drawing.id,
      },
    },
    update: { shareLinkId: share.id, shareToken: token, lastViewedAt: new Date() },
    create: {
      guestDeviceId: guest.id,
      drawingId: share.drawing.id,
      shareLinkId: share.id,
      shareToken: token,
    },
  });

  const created = await prisma.$transaction(async (tx) => {
    const agg = await tx.drawingComment.aggregate({
      where: { drawingId: share.drawing.id },
      _max: { pinNo: true },
    });
    return tx.drawingComment.create({
      data: {
        tenantId: share.drawing.tenantId,
        drawingId: share.drawing.id,
        pinNo: (agg._max.pinNo ?? 0) + 1,
        worldX: Math.round(worldX * 100) / 100,
        worldY: Math.round(worldY * 100) / 100,
        body: textBody.slice(0, 2000),
        status: "OPEN",
        authorId: authCtx ? authCtx.user.id : null,
        guestDeviceId: guest.id,
        authorName: effectiveAuthorName,
      },
    });
  });

  const res = NextResponse.json({
    ok: true,
    guestDisplayName: authCtx ? authCtx.commentAuthorName : nextRawName,
    guestRawName: nextRawName,
    guestTitle: nextRawTitle,
    comment: {
      id: created.id,
      pinNo: created.pinNo,
      worldX: created.worldX,
      worldY: created.worldY,
      body: created.body,
      status: created.status,
      authorId: created.authorId,
      authorName: created.authorName,
      isGuestAuthor: !authCtx,
      isOwnGuestComment: true,
      resolvedAt: created.resolvedAt,
      resolvedByName: created.resolvedByName,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
      replies: [],
    },
  });
  attachGuestCookie(res, guest.token);
  return res;
}
