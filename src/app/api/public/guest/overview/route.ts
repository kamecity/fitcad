import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { findGuestDeviceByToken, GUEST_COOKIE_NAME } from "@/lib/guest-device";
import { createStealth404Response } from "@/lib/stealth-404";
import { readScheduleMemoRegistry } from "@/lib/schedule-memos";
import { computeRemainingDays } from "@/lib/share-policy";

/**
 * ゲスト端末ポータルAPI（2D図面・3Dモデル・工程メモ一元化）
 * - その端末（fitcad_guest_token）に共有された閲覧履歴とタスク一覧を返す
 * - 未発行・無効トークン時は 0バイト HTTP 404
 */
export async function GET(request: NextRequest) {
  const token = request.cookies.get(GUEST_COOKIE_NAME)?.value;
  const guest = await findGuestDeviceByToken(token);
  if (!guest) {
    return createStealth404Response();
  }

  const [sharedRows, sharedModels, sharedSchedules, commentRows, scheduleReg] =
    await Promise.all([
      prisma.guestSharedDrawing.findMany({
        where: {
          guestDeviceId: guest.id,
          drawing: { deletedAt: null, tenant: { isActive: true } },
        },
        include: {
          drawing: {
            select: {
              id: true,
              title: true,
              drawingNumber: true,
              currentRevisionNo: true,
              updatedAt: true,
              project: { select: { name: true } },
              tenant: { select: { name: true } },
            },
          },
        },
        orderBy: { lastViewedAt: "desc" },
      }),
      prisma.guestSharedModel.findMany({
        where: {
          guestDeviceId: guest.id,
          modelSet: { deletedAt: null, shareActive: true, tenant: { isActive: true } },
        },
        include: {
          modelSet: {
            select: {
              id: true,
              name: true,
              shareToken: true,
              shareExpiresAt: true,
              shareGuestExpiresAt: true,
              updatedAt: true,
              project: { select: { name: true } },
              tenant: { select: { name: true } },
            },
          },
        },
        orderBy: { lastViewedAt: "desc" },
      }),
      prisma.guestSharedSchedule.findMany({
        where: { guestDeviceId: guest.id },
        orderBy: { lastViewedAt: "desc" },
      }),
      prisma.drawingComment.findMany({
        where: {
          drawing: { deletedAt: null, tenant: { isActive: true } },
          OR: [
            { guestDeviceId: guest.id },
            { replies: { some: { guestDeviceId: guest.id } } },
          ],
        },
        include: {
          drawing: {
            select: {
              id: true,
              title: true,
              drawingNumber: true,
              project: { select: { name: true } },
              tenant: { select: { name: true } },
            },
          },
          replies: { select: { id: true } },
        },
        orderBy: { updatedAt: "desc" },
      }),
      readScheduleMemoRegistry(),
    ]);

  // ShareLink からゲスト期限を取得
  const shareTokens = sharedRows.map((r) => r.shareToken).filter(Boolean);
  const shareLinks =
    shareTokens.length > 0
      ? await prisma.shareLink.findMany({
          where: { token: { in: shareTokens } },
          select: {
            token: true,
            isActive: true,
            expiresAt: true,
            guestExpiresAt: true,
          },
        })
      : [];
  const shareLinkMap = new Map(shareLinks.map((s) => [s.token, s]));
  const shareTokenByDrawingId = new Map(
    sharedRows.map((s) => [s.drawingId, s.shareToken])
  );

  const now = new Date();

  const drawingsPayload = sharedRows
    .map((s) => {
      const link = shareLinkMap.get(s.shareToken);
      const guestExp = link?.guestExpiresAt ?? link?.expiresAt ?? null;
      return {
        drawingId: s.drawing.id,
        shareToken: s.shareToken,
        projectName: s.drawing.project?.name || s.drawing.tenant.name,
        ownerTenantName: s.drawing.tenant.name,
        drawingNumber: s.drawing.drawingNumber,
        title: s.drawing.title,
        currentRevisionNo: s.drawing.currentRevisionNo,
        isActive: link ? link.isActive : true,
        remainingDays: computeRemainingDays(guestExp, now),
        guestExpiresAt: guestExp,
        lastViewedAt: s.lastViewedAt,
        updatedAt: s.drawing.updatedAt,
      };
    })
    .filter((d) => d.isActive);

  const modelsPayload = sharedModels.map((m) => {
    const guestExp = m.modelSet.shareGuestExpiresAt ?? m.modelSet.shareExpiresAt ?? null;
    return {
      modelSetId: m.modelSet.id,
      shareToken: m.shareToken,
      projectName: m.modelSet.project?.name || m.modelSet.tenant.name,
      ownerTenantName: m.modelSet.tenant.name,
      title: m.modelSet.name,
      remainingDays: computeRemainingDays(guestExp, now),
      guestExpiresAt: guestExp,
      lastViewedAt: m.lastViewedAt,
      updatedAt: m.modelSet.updatedAt,
    };
  });

  const schedulesPayload = sharedSchedules
    .map((item) => {
      const sc = scheduleReg.byId[item.scheduleId];
      if (!sc || sc.deletedAt || !sc.shareActive) return null;
      const guestExp = sc.shareGuestExpiresAt ?? sc.shareExpiresAt ?? null;
      return {
        scheduleId: sc.id,
        shareToken: item.shareToken,
        title: sc.title,
        authorName: sc.authorName,
        startDate: sc.startDate,
        endDate: sc.endDate,
        remainingDays: computeRemainingDays(guestExp, now),
        guestExpiresAt: guestExp,
        lastViewedAt: item.lastViewedAt,
        updatedAt: sc.updatedAt,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  return NextResponse.json({
    displayName: guest.displayName || "ゲスト",
    sharedDrawings: drawingsPayload,
    sharedModels: modelsPayload,
    sharedSchedules: schedulesPayload,
    tasks: commentRows.map((c) => ({
      id: c.id,
      drawingId: c.drawing.id,
      shareToken: shareTokenByDrawingId.get(c.drawing.id) || "",
      projectName: c.drawing.project?.name || c.drawing.tenant.name,
      drawingNumber: c.drawing.drawingNumber,
      drawingTitle: c.drawing.title,
      pinNo: c.pinNo,
      body: c.body,
      status: c.status,
      authorName: c.authorName,
      replyCount: c.replies.length,
      updatedAt: c.updatedAt,
    })),
  });
}
