import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();
  if (
    ctx.appRole !== "admin" &&
    ctx.membershipRole !== "OWNER" &&
    ctx.membershipRole !== "ADMIN"
  ) {
    return createStealth404Response();
  }

  if (!ctx.planEntitlements.auditLogAllowed) {
    return NextResponse.json(
      {
        error: "監査ログ機能はプロプランでご利用いただけます。",
        code: "PLAN_AUDIT_LOG_RESTRICTED",
      },
      { status: 403 }
    );
  }

  return NextResponse.json({
    ok: true,
    logs: ctx.planEntitlements.config.auditLogs,
  });
}
