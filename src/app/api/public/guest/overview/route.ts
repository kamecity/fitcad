import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { findGuestDeviceByToken, GUEST_COOKIE_NAME } from "@/lib/guest-device";
import { createStealth404Response } from "@/lib/stealth-404";

/**
 * ゲスト端末ポータルAPI
 * - その端末（fitcad_guest_token）に共有された図面一覧と、その端末が関わったタスク一覧のみを返す
 * - 未発行・無効トークン時は 0バイト HTTP 404
 */
export async function GET(request: NextRequest) {
  const token = request.cookies.get(GUEST_COOKIE_NAME)?.value;
  const guest = await findGuestDeviceByToken(token);
  if (!guest) {
    return createStealth404Response();
  }

  const [sharedRows, commentRows] = await Promise.all([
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
  ]);

  const shareTokenByDrawingId = new Map(
    sharedRows.map((s) => [s.drawingId, s.shareToken])
  );

  return NextResponse.json({
    displayName: guest.displayName || "ゲスト",
    sharedDrawings: sharedRows.map((s) => ({
      drawingId: s.drawing.id,
      shareToken: s.shareToken,
      projectName: s.drawing.project?.name || s.drawing.tenant.name,
      ownerTenantName: s.drawing.tenant.name,
      drawingNumber: s.drawing.drawingNumber,
      title: s.drawing.title,
      currentRevisionNo: s.drawing.currentRevisionNo,
      lastViewedAt: s.lastViewedAt,
      updatedAt: s.drawing.updatedAt,
    })),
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
