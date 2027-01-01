import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { mapMembershipRoleToTenantRole } from "@/lib/plans";
import {
  isUserSuspendedInTenant,
  resolveEffectiveAppRole,
} from "@/lib/plan-entitlements";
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
    !membership.tenant.isActive ||
    isUserSuspendedInTenant(membership.tenant, ctx.user)
  ) {
    return NextResponse.json(
      { error: "このワークスペースへのアクセス権がありません（無効または停止中）。" },
      { status: 403 }
    );
  }

  const baseRole = mapMembershipRoleToTenantRole(membership.role);
  const appRole = resolveEffectiveAppRole(membership.tenant, {
    id: ctx.user.id,
    tenantRole: baseRole,
  });

  const nextToken = signSessionToken({
    userId: ctx.user.id,
    tenantId: membership.tenant.id,
    tenantCode: membership.tenant.tenantCode,
    email: ctx.user.email,
    tenantRole: appRole === "admin" ? "ADMIN_ONLY" : baseRole,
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
    appRole,
    redirectTo: appRole === "admin" ? "/admin" : "/projects",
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
