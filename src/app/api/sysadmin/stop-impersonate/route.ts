import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/lib/session";

export async function POST() {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx || !ctx.session.impersonatedByUserId) {
    return createStealth404Response();
  }

  const adminUser = await prisma.user.findUnique({
    where: { id: ctx.session.impersonatedByUserId },
    include: { tenant: true },
  });

  if (!adminUser || !adminUser.isActive || adminUser.systemRole !== "SYSADMIN") {
    return createStealth404Response();
  }

  const token = signSessionToken({
    userId: adminUser.id,
    tenantId: adminUser.tenantId,
    tenantCode: adminUser.tenant.tenantCode,
    email: adminUser.email,
    tenantRole: adminUser.tenantRole,
    systemRole: adminUser.systemRole,
  });

  const response = NextResponse.json({
    ok: true,
    redirectTo: "/sysadmin",
  });
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  return response;
}
