import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  attachGuestCookie,
  getOrCreateGuestDevice,
  GUEST_COOKIE_NAME,
} from "@/lib/guest-device";
import { createStealth404Response } from "@/lib/stealth-404";

/**
 * 共有リンク (/v/[token]) 閲覧時に匿名ゲスト端末トークン（HTTPOnly Cookie）を自動発行・記憶し、
 * 共有図面履歴および既存コメント一覧を返す。ログイン済み他テナントユーザーならコラボレーターへ自動連携。
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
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
    return createStealth404Response();
  }

  const incomingGuestToken = request.cookies.get(GUEST_COOKIE_NAME)?.value;
  const guest = await getOrCreateGuestDevice(incomingGuestToken);

  await prisma.guestSharedDrawing.upsert({
    where: {
      guestDeviceId_drawingId: {
        guestDeviceId: guest.id,
        drawingId: share.drawing.id,
      },
    },
    update: {
      shareLinkId: share.id,
      shareToken: token,
      lastViewedAt: new Date(),
    },
    create: {
      guestDeviceId: guest.id,
      drawingId: share.drawing.id,
      shareLinkId: share.id,
      shareToken: token,
    },
  });

  // 既にアカウントログイン中の他テナントユーザーなら DrawingCollaborator へ自動連動
  const authCtx = await getAuthenticatedContext().catch(() => null);
  if (authCtx && authCtx.tenant.id !== share.drawing.tenantId) {
    await prisma.drawingCollaborator.upsert({
      where: {
        drawingId_userId: {
          drawingId: share.drawing.id,
          userId: authCtx.user.id,
        },
      },
      update: {},
      create: {
        drawingId: share.drawing.id,
        userId: authCtx.user.id,
        role: "VIEWER_COMMENTER",
      },
    });
  }

  const [comments, sharedCount, taskCount] = await Promise.all([
    prisma.drawingComment.findMany({
      where: { drawingId: share.drawing.id },
      include: {
        replies: { orderBy: { createdAt: "asc" } },
      },
      orderBy: { pinNo: "asc" },
    }),
    prisma.guestSharedDrawing.count({
      where: {
        guestDeviceId: guest.id,
        drawing: { deletedAt: null, tenant: { isActive: true } },
      },
    }),
    prisma.drawingComment.count({
      where: {
        drawing: { deletedAt: null, tenant: { isActive: true } },
        OR: [
          { guestDeviceId: guest.id },
          { replies: { some: { guestDeviceId: guest.id } } },
        ],
      },
    }),
  ]);

  const response = NextResponse.json({
    ok: true,
    guestDisplayName: authCtx ? authCtx.commentAuthorName : guest.displayName,
    guestRawName: guest.displayName || "",
    guestTitle: guest.guestTitle || "",
    authenticatedAuthorLabel: authCtx ? authCtx.commentAuthorName : null,
    isAuthenticated: Boolean(authCtx),
    allowComments: share.allowComments,
    guestDeviceId: guest.id,
    sharedCount,
    taskCount,
    comments: comments.map((c) => ({
      id: c.id,
      pinNo: c.pinNo,
      worldX: c.worldX,
      worldY: c.worldY,
      body: c.body,
      status: c.status,
      authorId: c.authorId,
      guestDeviceId: c.guestDeviceId,
      authorName: c.authorName,
      isGuestAuthor: Boolean(c.guestDeviceId && !c.authorId),
      isOwnGuestComment: c.guestDeviceId === guest.id || (Boolean(authCtx) && c.authorId === authCtx?.user.id),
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

  attachGuestCookie(response, guest.token);
  return response;
}
