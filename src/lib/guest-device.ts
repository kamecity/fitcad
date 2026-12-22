import crypto from "node:crypto";
import type { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const GUEST_COOKIE_NAME = "fitcad_guest_token";
const GUEST_COOKIE_MAX_AGE = 60 * 60 * 24 * 180; // 180 days

export async function findGuestDeviceByToken(token: string | undefined) {
  if (!token || token.length < 16 || token.length > 128) {
    return null;
  }
  return prisma.guestDevice.findUnique({
    where: { token },
  });
}

export async function getOrCreateGuestDevice(token: string | undefined) {
  const existing = await findGuestDeviceByToken(token);
  if (existing) {
    return prisma.guestDevice.update({
      where: { id: existing.id },
      data: { lastSeenAt: new Date() },
    });
  }
  const newToken = crypto.randomBytes(24).toString("base64url");
  return prisma.guestDevice.create({
    data: {
      token: newToken,
      lastSeenAt: new Date(),
    },
  });
}

export function attachGuestCookie(response: NextResponse, token: string): void {
  response.cookies.set(GUEST_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: GUEST_COOKIE_MAX_AGE,
  });
}

/**
 * 同一端末のゲスト履歴（匿名コメント・返信・共有図面）をログイン済みアカウントへ統合する
 */
export async function mergeGuestDeviceIntoUser(
  guestToken: string | undefined,
  user: { id: string; tenantId: string; displayName: string }
): Promise<{ mergedComments: number; mergedReplies: number; mergedDrawings: number }> {
  const guest = await findGuestDeviceByToken(guestToken);
  if (!guest) {
    return { mergedComments: 0, mergedReplies: 0, mergedDrawings: 0 };
  }

  const [commentRes, replyRes, sharedItems] = await Promise.all([
    prisma.drawingComment.updateMany({
      where: { guestDeviceId: guest.id, authorId: null },
      data: { authorId: user.id },
    }),
    prisma.drawingCommentReply.updateMany({
      where: { guestDeviceId: guest.id, authorId: null },
      data: { authorId: user.id },
    }),
    prisma.guestSharedDrawing.findMany({
      where: { guestDeviceId: guest.id },
      include: {
        drawing: {
          select: { id: true, tenantId: true, deletedAt: true },
        },
      },
    }),
  ]);

  let mergedDrawings = 0;
  for (const item of sharedItems) {
    if (!item.drawing || item.drawing.deletedAt !== null) continue;
    // Only add as external collaborator if drawing belongs to a different tenant
    if (item.drawing.tenantId !== user.tenantId) {
      await prisma.drawingCollaborator.upsert({
        where: {
          drawingId_userId: {
            drawingId: item.drawing.id,
            userId: user.id,
          },
        },
        update: {},
        create: {
          drawingId: item.drawing.id,
          userId: user.id,
          role: "VIEWER_COMMENTER",
        },
      });
      mergedDrawings++;
    }
  }

  await prisma.guestDevice.update({
    where: { id: guest.id },
    data: {
      mergedUserId: user.id,
      mergedAt: new Date(),
      lastSeenAt: new Date(),
    },
  });

  return {
    mergedComments: commentRes.count,
    mergedReplies: replyRes.count,
    mergedDrawings,
  };
}
