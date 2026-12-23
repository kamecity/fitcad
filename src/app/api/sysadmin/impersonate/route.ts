import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/lib/session";

export async function POST(request: NextRequest) {
  const ctx = await getSysadminAuthenticatedContext("/api/sysadmin/impersonate");
  if (!ctx) return createStealth404Response();

  const body = (await request.json()) as { targetUserId?: string };
  if (!body.targetUserId) {
    return NextResponse.json(
      { error: "targetUserId は必須です" },
      { status: 400 }
    );
  }

  const targetUser = await prisma.user.findUnique({
    where: { id: body.targetUserId },
    include: { tenant: true },
  });
  if (!targetUser || !targetUser.isActive || !targetUser.tenant.isActive) {
    return NextResponse.json(
      { error: "対象ユーザーが有効ではありません" },
      { status: 404 }
    );
  }

  const token = signSessionToken({
    userId: targetUser.id,
    tenantId: targetUser.tenantId,
    tenantCode: targetUser.tenant.tenantCode,
    email: targetUser.email,
    tenantRole: targetUser.tenantRole,
    systemRole: targetUser.systemRole,
    impersonatedByUserId: ctx.user.id,
  });

  const response = NextResponse.json({
    ok: true,
    redirectTo: "/projects",
  });
  // Set regular user session cookie for impersonation while keeping fitcad_sysadmin_session intact
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 4,
  });

  return response;
}
