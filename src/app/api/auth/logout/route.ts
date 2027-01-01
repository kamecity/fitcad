import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { appendTenantAuditLog } from "@/lib/plan-entitlements";
import { SESSION_COOKIE_NAME } from "@/lib/session";

export async function POST() {
  const ctx = await getAuthenticatedContext().catch(() => null);
  if (ctx) {
    await appendTenantAuditLog(ctx.tenant.id, {
      actorUserId: ctx.user.id,
      actorEmail: ctx.user.email,
      actorName: ctx.user.displayName,
      action: "AUTH_LOGOUT",
      targetType: "auth",
      targetId: ctx.user.id,
      summary: "ログアウトを実行",
    });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}
