import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { resolveAuthenticatedDrawingAccess } from "@/lib/drawing-access";
import { createStealth404Response } from "@/lib/stealth-404";

/**
 * 図面単位の外部アカウント共有（コラボレーター管理）API
 * - 自社テナントの編集権限者のみ取得・招待・解除可能
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { drawingId } = await context.params;
  const accessInfo = await resolveAuthenticatedDrawingAccess(drawingId, ctx.user);
  if (!accessInfo || accessInfo.drawing.tenantId !== ctx.tenant.id) {
    return createStealth404Response();
  }

  const collaborators = await prisma.drawingCollaborator.findMany({
    where: { drawingId: accessInfo.drawing.id },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          displayName: true,
          tenant: { select: { name: true, tenantCode: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({
    collaborators: collaborators.map((c) => ({
      id: c.id,
      userId: c.user.id,
      email: c.user.email,
      displayName: c.user.displayName,
      tenantName: c.user.tenant.name,
      tenantCode: c.user.tenant.tenantCode,
      role: c.role,
      createdAt: c.createdAt,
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
  if (
    !accessInfo ||
    accessInfo.drawing.tenantId !== ctx.tenant.id ||
    !accessInfo.access.canEditCad
  ) {
    return createStealth404Response();
  }

  const body = (await request.json().catch(() => ({}))) as { email?: string };
  const email = (body.email || "").trim().toLowerCase();
  if (!email) {
    return NextResponse.json(
      { error: "共有先メールアドレスを入力してください。" },
      { status: 400 }
    );
  }

  const targetUser = await prisma.user.findFirst({
    where: {
      email,
      isActive: true,
      tenant: { isActive: true },
    },
    include: {
      tenant: { select: { name: true, tenantCode: true } },
    },
  });

  if (!targetUser) {
    return NextResponse.json(
      { error: "指定されたメールアドレスのアカウントが見つかりません。" },
      { status: 404 }
    );
  }
  if (targetUser.id === ctx.user.id) {
    return NextResponse.json(
      { error: "自分自身を共有先に追加することはできません。" },
      { status: 400 }
    );
  }

  const created = await prisma.drawingCollaborator.upsert({
    where: {
      drawingId_userId: {
        drawingId: accessInfo.drawing.id,
        userId: targetUser.id,
      },
    },
    update: {
      role: "VIEWER_COMMENTER",
    },
    create: {
      drawingId: accessInfo.drawing.id,
      userId: targetUser.id,
      role: "VIEWER_COMMENTER",
      invitedById: ctx.user.id,
    },
  });

  return NextResponse.json({
    ok: true,
    collaborator: {
      id: created.id,
      userId: targetUser.id,
      email: targetUser.email,
      displayName: targetUser.displayName,
      tenantName: targetUser.tenant.name,
      tenantCode: targetUser.tenant.tenantCode,
      role: created.role,
      createdAt: created.createdAt,
    },
  });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { drawingId } = await context.params;
  const accessInfo = await resolveAuthenticatedDrawingAccess(drawingId, ctx.user);
  if (
    !accessInfo ||
    accessInfo.drawing.tenantId !== ctx.tenant.id ||
    !accessInfo.access.canEditCad
  ) {
    return createStealth404Response();
  }

  const userId = request.nextUrl.searchParams.get("userId") || "";
  if (!userId) {
    return NextResponse.json(
      { error: "解除対象ユーザーを指定してください。" },
      { status: 400 }
    );
  }

  await prisma.drawingCollaborator.deleteMany({
    where: {
      drawingId: accessInfo.drawing.id,
      userId,
    },
  });

  return NextResponse.json({ ok: true });
}
