import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { serializeModelComment } from "@/lib/model-set-helper";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ modelId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { modelId } = await context.params;
  const modelSet = await prisma.modelSet.findFirst({
    where: { id: modelId, tenantId: ctx.tenant.id, deletedAt: null },
    select: { id: true },
  });
  if (!modelSet) return createStealth404Response();

  const comments = await prisma.modelComment.findMany({
    where: { modelSetId: modelSet.id },
    include: { replies: { orderBy: { createdAt: "asc" } } },
    orderBy: { pinNo: "asc" },
  });

  return NextResponse.json({ comments: comments.map(serializeModelComment) });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ modelId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { modelId } = await context.params;
  const modelSet = await prisma.modelSet.findFirst({
    where: { id: modelId, tenantId: ctx.tenant.id, deletedAt: null },
    select: { id: true },
  });
  if (!modelSet) return createStealth404Response();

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
  };

  const text = typeof payload.body === "string" ? payload.body.trim() : "";
  if (!text) {
    return NextResponse.json(
      { error: "コメント本文を入力してください。" },
      { status: 400 }
    );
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
      tenantId: ctx.tenant.id,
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
      authorId: ctx.user.id,
      authorName: ctx.commentAuthorName,
    },
    include: { replies: true },
  });

  return NextResponse.json({
    ok: true,
    comment: serializeModelComment(created),
  });
}
