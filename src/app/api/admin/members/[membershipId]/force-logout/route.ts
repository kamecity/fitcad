import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { revokeFirebaseRefreshTokens } from "@/lib/firebase-admin";
import {
  appendTenantAuditLog,
  mergePlanControlIntoFeatureFlags,
} from "@/lib/plan-entitlements";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ membershipId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();
  if (
    ctx.appRole !== "admin" &&
    ctx.membershipRole !== "OWNER" &&
    ctx.membershipRole !== "ADMIN"
  ) {
    return createStealth404Response();
  }

  if (!ctx.planEntitlements.forceLogoutFreezeAllowed) {
    return NextResponse.json(
      {
        error: "強制ログアウト機能はチーム以上のプランでご利用いただけます。",
        code: "PLAN_FORCE_LOGOUT_RESTRICTED",
      },
      { status: 403 }
    );
  }

  const { membershipId } = await context.params;
  const target = await prisma.membership.findFirst({
    where: { id: membershipId, tenantId: ctx.tenant.id },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          displayName: true,
          firebaseUid: true,
          googleSub: true,
        },
      },
    },
  });
  if (!target) return createStealth404Response();

  const revokedAfter = Math.floor(Date.now() / 1000) + 1;

  const freshTenant = await prisma.tenant.findUniqueOrThrow({
    where: { id: ctx.tenant.id },
    select: { featureFlags: true },
  });
  const nextSessionRevoked = {
    ...ctx.planEntitlements.config.sessionRevokedAfter,
    [target.userId]: revokedAfter,
  };
  const nextFlags = mergePlanControlIntoFeatureFlags(freshTenant.featureFlags, {
    sessionRevokedAfter: nextSessionRevoked,
  });

  await prisma.tenant.update({
    where: { id: ctx.tenant.id },
    data: { featureFlags: nextFlags as object },
  });

  const firebaseUid = target.user.firebaseUid || target.user.googleSub;
  const fbResult = await revokeFirebaseRefreshTokens(firebaseUid);

  await appendTenantAuditLog(ctx.tenant.id, {
    actorUserId: ctx.user.id,
    actorEmail: ctx.user.email,
    actorName: ctx.user.displayName,
    action: "MEMBER_FORCE_LOGOUT",
    targetType: "user",
    targetId: target.userId,
    summary: `${target.user.displayName}（${target.user.email}）を強制ログアウト`,
  });

  return NextResponse.json({
    ok: true,
    revokedAfter,
    firebaseRevoked: fbResult.revoked,
    firebaseReason: fbResult.reason ?? null,
    message: `${target.user.displayName} のセッションを強制終了しました。`,
  });
}
