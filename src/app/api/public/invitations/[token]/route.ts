import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  acceptInvitationForUser,
  validateActiveInvitation,
} from "@/lib/invitations";
import { mapMembershipRoleToTenantRole } from "@/lib/plans";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/lib/session";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const inv = await validateActiveInvitation(token);
  if (!inv) return createStealth404Response();

  const ctx = await getAuthenticatedContext();

  return NextResponse.json({
    invitation: {
      tenantName: inv.tenant.name,
      tenantNumber: inv.tenant.tenantNumber,
      role: inv.role,
      restrictedEmail: inv.email,
      expiresAt: inv.expiresAt,
      remainingUses: Math.max(0, inv.maxUses - inv.usedCount),
    },
    currentUser: ctx
      ? { id: ctx.user.id, email: ctx.user.email, displayName: ctx.user.displayName }
      : null,
  });
}

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const inv = await validateActiveInvitation(token);
  if (!inv) return createStealth404Response();

  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json(
      { error: "招待を承諾するには先にGoogleアカウントでログインしてください。" },
      { status: 401 }
    );
  }

  const accepted = await acceptInvitationForUser(token, {
    id: ctx.user.id,
    email: ctx.user.email,
  });
  if (!accepted.ok) {
    if (accepted.status === 404) return createStealth404Response();
    return NextResponse.json(
      { error: accepted.error },
      { status: accepted.status }
    );
  }

  const nextSession = signSessionToken({
    userId: ctx.user.id,
    tenantId: accepted.tenantId,
    tenantCode: accepted.tenantCode,
    email: ctx.user.email,
    tenantRole: mapMembershipRoleToTenantRole(accepted.role),
    systemRole: ctx.user.systemRole,
  });

  const res = NextResponse.json({
    ok: true,
    tenantId: accepted.tenantId,
    tenantName: accepted.tenantName,
    role: accepted.role,
  });

  res.cookies.set(SESSION_COOKIE_NAME, nextSession, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  return res;
}
