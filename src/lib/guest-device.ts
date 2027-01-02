import crypto from "node:crypto";
import type { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  readScheduleMemoRegistry,
  writeScheduleMemoRegistry,
} from "@/lib/schedule-memos";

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
): Promise<{
  mergedComments: number;
  mergedReplies: number;
  mergedDrawings: number;
  mergedModels: number;
  mergedSchedules: number;
}> {
  const guest = await findGuestDeviceByToken(guestToken);
  if (!guest) {
    return {
      mergedComments: 0,
      mergedReplies: 0,
      mergedDrawings: 0,
      mergedModels: 0,
      mergedSchedules: 0,
    };
  }

  const [
    commentRes,
    replyRes,
    modelCommentRes,
    modelReplyRes,
    sharedItems,
    sharedModels,
    sharedSchedules,
  ] = await Promise.all([
    prisma.drawingComment.updateMany({
      where: { guestDeviceId: guest.id, authorId: null },
      data: { authorId: user.id },
    }),
    prisma.drawingCommentReply.updateMany({
      where: { guestDeviceId: guest.id, authorId: null },
      data: { authorId: user.id },
    }),
    prisma.modelComment.updateMany({
      where: { guestDeviceId: guest.id, authorId: null },
      data: { authorId: user.id },
    }),
    prisma.modelCommentReply.updateMany({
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
    prisma.guestSharedModel.findMany({
      where: { guestDeviceId: guest.id },
      include: {
        modelSet: {
          select: { id: true, tenantId: true, deletedAt: true },
        },
      },
    }),
    prisma.guestSharedSchedule.findMany({
      where: { guestDeviceId: guest.id },
    }),
  ]);

  let mergedDrawings = 0;
  for (const item of sharedItems) {
    if (!item.drawing || item.drawing.deletedAt !== null) continue;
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

  let mergedModels = 0;
  for (const item of sharedModels) {
    if (!item.modelSet || item.modelSet.deletedAt !== null) continue;
    if (item.modelSet.tenantId !== user.tenantId) {
      await prisma.modelSetCollaborator.upsert({
        where: {
          modelSetId_userId: {
            modelSetId: item.modelSet.id,
            userId: user.id,
          },
        },
        update: {},
        create: {
          modelSetId: item.modelSet.id,
          userId: user.id,
          role: "VIEWER_COMMENTER",
        },
      });
      mergedModels++;
    }
  }

  let mergedSchedules = 0;
  if (sharedSchedules.length > 0) {
    const reg = await readScheduleMemoRegistry();
    let dirty = false;
    for (const item of sharedSchedules) {
      const sc = reg.byId[item.scheduleId];
      if (!sc || sc.deletedAt) continue;
      if (sc.tenantId === user.tenantId) continue;
      const viewers = new Set(sc.sharedViewerUserIds || []);
      if (!viewers.has(user.id)) {
        viewers.add(user.id);
        sc.sharedViewerUserIds = Array.from(viewers);
        dirty = true;
        mergedSchedules++;
      }
    }
    if (dirty) {
      await writeScheduleMemoRegistry(reg);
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
    mergedComments: commentRes.count + modelCommentRes.count,
    mergedReplies: replyRes.count + modelReplyRes.count,
    mergedDrawings,
    mergedModels,
    mergedSchedules,
  };
}

/**
 * 非会員がブラウザ localStorage に保持していた共有トークン（図面 / 3Dモデル / 工程メモ）をログイン後に自動紐付けする
 */
export async function claimLocalShareTokensForUser(
  userId: string,
  activeTenantId: string,
  tokens: {
    drawingTokens?: string[];
    modelTokens?: string[];
    scheduleTokens?: string[];
  }
): Promise<{
  claimedDrawings: number;
  claimedModels: number;
  claimedSchedules: number;
}> {
  let claimedDrawings = 0;
  let claimedModels = 0;
  let claimedSchedules = 0;

  const dTokens = (tokens.drawingTokens || []).filter(
    (t) => typeof t === "string" && t.length >= 8 && t.length <= 128
  );
  if (dTokens.length > 0) {
    const links = await prisma.shareLink.findMany({
      where: {
        token: { in: dTokens },
        isActive: true,
        drawing: { deletedAt: null },
      },
      include: { drawing: { select: { id: true, tenantId: true } } },
    });
    for (const link of links) {
      if (link.expiresAt && link.expiresAt.getTime() < Date.now()) continue;
      if (link.drawing.tenantId === activeTenantId) continue;
      await prisma.drawingCollaborator.upsert({
        where: {
          drawingId_userId: { drawingId: link.drawing.id, userId },
        },
        update: {},
        create: {
          drawingId: link.drawing.id,
          userId,
          role: "VIEWER_COMMENTER",
        },
      });
      claimedDrawings++;
    }
  }

  const mTokens = (tokens.modelTokens || []).filter(
    (t) => typeof t === "string" && t.length >= 8 && t.length <= 128
  );
  if (mTokens.length > 0) {
    const models = await prisma.modelSet.findMany({
      where: {
        shareToken: { in: mTokens },
        shareActive: true,
        deletedAt: null,
      },
      select: { id: true, tenantId: true, shareExpiresAt: true },
    });
    for (const ms of models) {
      if (ms.shareExpiresAt && ms.shareExpiresAt.getTime() < Date.now()) continue;
      if (ms.tenantId === activeTenantId) continue;
      await prisma.modelSetCollaborator.upsert({
        where: {
          modelSetId_userId: { modelSetId: ms.id, userId },
        },
        update: {},
        create: {
          modelSetId: ms.id,
          userId,
          role: "VIEWER_COMMENTER",
        },
      });
      claimedModels++;
    }
  }

  const sTokens = (tokens.scheduleTokens || []).filter(
    (t) => typeof t === "string" && t.length >= 8 && t.length <= 128
  );
  if (sTokens.length > 0) {
    const reg = await readScheduleMemoRegistry();
    let dirty = false;
    for (const tok of sTokens) {
      const id = reg.idByShareToken[tok];
      if (!id) continue;
      const sc = reg.byId[id];
      if (!sc || sc.deletedAt || !sc.shareActive) continue;
      if (sc.shareExpiresAt && new Date(sc.shareExpiresAt).getTime() < Date.now()) {
        continue;
      }
      if (sc.tenantId === activeTenantId) continue;
      const viewers = new Set(sc.sharedViewerUserIds || []);
      if (!viewers.has(userId)) {
        viewers.add(userId);
        sc.sharedViewerUserIds = Array.from(viewers);
        dirty = true;
        claimedSchedules++;
      }
    }
    if (dirty) {
      await writeScheduleMemoRegistry(reg);
    }
  }

  return { claimedDrawings, claimedModels, claimedSchedules };
}
