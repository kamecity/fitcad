import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { resolveAuthenticatedDrawingAccess } from "@/lib/drawing-access";
import { createStealth404Response } from "@/lib/stealth-404";

/**
 * 図面本体（CADエンティティ）とは完全に分離したピン留めコメントAPI
 * - 自テナント図面・他テナント共有図面（DrawingCollaborator）の双方に対応
 * - DXF形式 / JWW形式エクスポートおよびデフォルト印刷には一切混入しない
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { drawingId } = await context.params;
  const accessInfo = await resolveAuthenticatedDrawingAccess(drawingId, ctx.user);
  if (!accessInfo || !accessInfo.access.canView) {
    return createStealth404Response();
  }

  const comments = await prisma.drawingComment.findMany({
    where: {
      drawingId: accessInfo.drawing.id,
    },
    include: {
      replies: {
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: { pinNo: "asc" },
  });

  return NextResponse.json({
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
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { drawingId } = await context.params;
  const accessInfo = await resolveAuthenticatedDrawingAccess(drawingId, ctx.user);
  if (!accessInfo || !accessInfo.access.canComment) {
    return createStealth404Response();
  }

  const payload = (await request.json().catch(() => ({}))) as {
    worldX?: unknown;
    worldY?: unknown;
    body?: unknown;
  };

  const worldX = Number(payload.worldX);
  const worldY = Number(payload.worldY);
  const textBody = typeof payload.body === "string" ? payload.body.trim() : "";

  if (!Number.isFinite(worldX) || !Number.isFinite(worldY)) {
    return NextResponse.json(
      { error: "ピン座標が不正です。" },
      { status: 400 }
    );
  }
  if (!textBody) {
    return NextResponse.json(
      { error: "コメント本文を入力してください。" },
      { status: 400 }
    );
  }
  if (textBody.length > 2000) {
    return NextResponse.json(
      { error: "コメント本文は2,000文字以内で入力してください。" },
      { status: 400 }
    );
  }

  const created = await prisma.$transaction(async (tx) => {
    const agg = await tx.drawingComment.aggregate({
      where: { drawingId: accessInfo.drawing.id },
      _max: { pinNo: true },
    });
    const nextPinNo = (agg._max.pinNo ?? 0) + 1;

    return tx.drawingComment.create({
      data: {
        tenantId: accessInfo.drawing.tenantId,
        drawingId: accessInfo.drawing.id,
        pinNo: nextPinNo,
        worldX: Math.round(worldX * 100) / 100,
        worldY: Math.round(worldY * 100) / 100,
        body: textBody,
        status: "OPEN",
        authorId: ctx.user.id,
        authorName: ctx.commentAuthorName,
      },
      include: {
        replies: true,
      },
    });
  });

  return NextResponse.json({
    ok: true,
    comment: {
      id: created.id,
      pinNo: created.pinNo,
      worldX: created.worldX,
      worldY: created.worldY,
      body: created.body,
      status: created.status,
      authorId: created.authorId,
      authorName: created.authorName,
      isGuestAuthor: false,
      resolvedAt: created.resolvedAt,
      resolvedByName: created.resolvedByName,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
      replies: [],
    },
  });
}
