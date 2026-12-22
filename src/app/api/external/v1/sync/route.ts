import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createStealth404Response } from "@/lib/stealth-404";
import { verifyExternalApiRequest } from "@/lib/external-api-guard";

/**
 * ooicp 等の外部ポータル向け コメント・2.5D干渉チェック結果の非同期同期エンドポイント
 */
export async function GET(request: NextRequest) {
  const tenant = await verifyExternalApiRequest(request);
  if (!tenant) return createStealth404Response();

  const sinceParam = request.nextUrl.searchParams.get("since");
  const sinceDate =
    sinceParam && !Number.isNaN(Date.parse(sinceParam))
      ? new Date(sinceParam)
      : undefined;

  const [drawingComments, modelComments, clashResults] = await Promise.all([
    prisma.drawingComment.findMany({
      where: {
        tenantId: tenant.id,
        ...(sinceDate ? { updatedAt: { gte: sinceDate } } : {}),
      },
      include: {
        drawing: { select: { id: true, title: true, drawingNumber: true } },
        replies: { orderBy: { createdAt: "asc" } },
      },
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
    prisma.modelComment.findMany({
      where: {
        tenantId: tenant.id,
        ...(sinceDate ? { updatedAt: { gte: sinceDate } } : {}),
      },
      include: {
        modelSet: { select: { id: true, name: true } },
        replies: { orderBy: { createdAt: "asc" } },
      },
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
    prisma.modelSet.findMany({
      where: {
        tenantId: tenant.id,
        deletedAt: null,
        lastClashCheckedAt: { not: null },
      },
      select: {
        id: true,
        name: true,
        projectId: true,
        folderId: true,
        lastClashCheckedAt: true,
        clashSummaryJson: true,
      },
      orderBy: { lastClashCheckedAt: "desc" },
      take: 50,
    }),
  ]);

  return NextResponse.json({
    ok: true,
    syncedAt: new Date().toISOString(),
    drawingComments,
    modelComments,
    clashResults,
  });
}

export async function POST(request: NextRequest) {
  const tenant = await verifyExternalApiRequest(request);
  if (!tenant) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    action?: "resolve_drawing_comment" | "resolve_model_comment";
    commentId?: string;
    resolvedByName?: string;
  };

  if (
    body.action === "resolve_drawing_comment" &&
    typeof body.commentId === "string"
  ) {
    const c = await prisma.drawingComment.findFirst({
      where: { id: body.commentId, tenantId: tenant.id },
    });
    if (!c) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const updated = await prisma.drawingComment.update({
      where: { id: c.id },
      data: {
        status: "RESOLVED",
        resolvedAt: new Date(),
        resolvedByName: body.resolvedByName || "外部ポータル連携",
      },
    });
    return NextResponse.json({ ok: true, id: updated.id, status: updated.status });
  }

  if (
    body.action === "resolve_model_comment" &&
    typeof body.commentId === "string"
  ) {
    const c = await prisma.modelComment.findFirst({
      where: { id: body.commentId, tenantId: tenant.id },
    });
    if (!c) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const updated = await prisma.modelComment.update({
      where: { id: c.id },
      data: {
        status: "RESOLVED",
        resolvedAt: new Date(),
        resolvedByName: body.resolvedByName || "外部ポータル連携",
      },
    });
    return NextResponse.json({ ok: true, id: updated.id, status: updated.status });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
