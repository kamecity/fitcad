import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { mapMembershipRoleToTenantRole } from "@/lib/plans";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/lib/session";

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    tenantId?: string;
  };
  const targetTenantId =
    typeof body.tenantId === "string" ? body.tenantId.trim() : "";
  if (!targetTenantId) {
    return NextResponse.json(
      { error: "切替先ワークスペースを指定してください。" },
      { status: 400 }
    );
  }

  const membership = await prisma.membership.findUnique({
    where: {
      userId_tenantId: {
        userId: ctx.user.id,
        tenantId: targetTenantId,
      },
    },
    include: { tenant: true },
  });

  if (
    !membership ||
    membership.status !== "ACTIVE" ||
    !membership.tenant.isActive
  ) {
    return NextResponse.json(
      { error: "このワークスペースへのアクセス権がありません（無効または解除済）。" },
      { status: 403 }
    );
  }

  const nextToken = signSessionToken({
    userId: ctx.user.id,
    tenantId: membership.tenant.id,
    tenantCode: membership.tenant.tenantCode,
    email: ctx.user.email,
    tenantRole: mapMembershipRoleToTenantRole(membership.role),
    systemRole: ctx.user.systemRole,
    ...(ctx.session.impersonatedByUserId
      ? { impersonatedByUserId: ctx.session.impersonatedByUserId }
      : {}),
  });

  const res = NextResponse.json({
    ok: true,
    tenantId: membership.tenant.id,
    tenantCode: membership.tenant.tenantCode,
    tenantName: membership.tenant.name,
    role: membership.role,
  });

  res.cookies.set(SESSION_COOKIE_NAME, nextToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  return res;
}
