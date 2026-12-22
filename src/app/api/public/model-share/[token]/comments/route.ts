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
import { serializeModelComment } from "@/lib/model-set-helper";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const modelSet = await prisma.modelSet.findUnique({
    where: { shareToken: token },
    include: {
      tenant: { select: { isActive: true } },
      comments: {
        include: { replies: { orderBy: { createdAt: "asc" } } },
        orderBy: { pinNo: "asc" },
      },
    },
  });
  if (
    !modelSet ||
    !modelSet.shareActive ||
    modelSet.deletedAt !== null ||
    !modelSet.tenant.isActive
  ) {
    return createStealth404Response();
  }
  return NextResponse.json({
    comments: modelSet.comments.map(serializeModelComment),
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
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

  const payload = (await request.json().catch(() => ({}))) as {
    worldX?: unknown;
    worldY?: unknown;
    worldZ?: unknown;
    cameraYaw?: unknown;
    cameraPitch?: unknown;
    cameraDist?: unknown;
    cameraTargetX?: unknown;
    cameraTargetY?: unknown;
    cameraTargetZ?: unknown;
    body?: unknown;
    guestName?: unknown;
    guestTitle?: unknown;
  };

  const text = typeof payload.body === "string" ? payload.body.trim() : "";
  if (!text) {
    return NextResponse.json(
      { error: "コメント本文を入力してください。" },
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
    const incomingToken = request.cookies.get(GUEST_COOKIE_NAME)?.value;
    const guest = await getOrCreateGuestDevice(incomingToken);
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
    await prisma.guestSharedModel.upsert({
      where: {
        guestDeviceId_modelSetId: {
          guestDeviceId: guest.id,
          modelSetId: modelSet.id,
        },
      },
      update: { lastViewedAt: new Date(), shareToken: token },
      create: {
        guestDeviceId: guest.id,
        modelSetId: modelSet.id,
        shareToken: token,
      },
    });
    guestDeviceId = guest.id;
    newGuestToken = guest.token;
  }

  const numOr = (v: unknown, fallback: number) =>
    typeof v === "number" && Number.isFinite(v) ? v : fallback;
  const agg = await prisma.modelComment.aggregate({
    where: { modelSetId: modelSet.id },
    _max: { pinNo: true },
  });
  const nextPinNo = (agg._max.pinNo || 0) + 1;

  const created = await prisma.modelComment.create({
    data: {
      tenantId: modelSet.tenantId,
      modelSetId: modelSet.id,
      pinNo: nextPinNo,
      worldX: Math.round(numOr(payload.worldX, 0) * 10) / 10,
      worldY: Math.round(numOr(payload.worldY, 0) * 10) / 10,
      worldZ: Math.round(numOr(payload.worldZ, 0) * 10) / 10,
      cameraYaw: numOr(payload.cameraYaw, 0.72),
      cameraPitch: numOr(payload.cameraPitch, 0.5),
      cameraDist: Math.max(1200, numOr(payload.cameraDist, 14000)),
      cameraTargetX: numOr(payload.cameraTargetX, 0),
      cameraTargetY: numOr(payload.cameraTargetY, 0),
      cameraTargetZ: numOr(payload.cameraTargetZ, 0),
      body: text.slice(0, 2000),
      status: "OPEN",
      authorId,
      guestDeviceId,
      authorName,
    },
    include: { replies: true },
  });

  const res = NextResponse.json({
    ok: true,
    guestDisplayName: ctx ? ctx.commentAuthorName : nextRawName,
    guestRawName: nextRawName,
    guestTitle: nextRawTitle,
    comment: serializeModelComment(created),
  });
  if (newGuestToken) {
    attachGuestCookie(res, newGuestToken);
  }
  return res;
}
