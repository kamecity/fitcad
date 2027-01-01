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
  request: NextRequest,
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
        error:
          "アカウントの一時停止（凍結）はチーム以上のプランでご利用いただけます。",
        code: "PLAN_SUSPEND_RESTRICTED",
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

  const body = (await request.json().catch(() => ({}))) as {
    suspended?: boolean;
  };
  if (typeof body.suspended !== "boolean") {
    return NextResponse.json(
      { error: "suspended（boolean）を指定してください。" },
      { status: 400 }
    );
  }

  if (body.suspended && target.userId === ctx.user.id) {
    return NextResponse.json(
      { error: "自分自身のアカウントは一時停止できません。" },
      { status: 400 }
    );
  }

  const freshTenant = await prisma.tenant.findUniqueOrThrow({
    where: { id: ctx.tenant.id },
    select: { featureFlags: true },
  });

  const nextSuspended = { ...ctx.planEntitlements.config.suspendedUserIds };
  const nextRevoked = { ...ctx.planEntitlements.config.sessionRevokedAfter };

  if (body.suspended) {
    nextSuspended[target.userId] = true;
    nextRevoked[target.userId] = Math.floor(Date.now() / 1000) + 1;
  } else {
    delete nextSuspended[target.userId];
  }

  const nextFlags = mergePlanControlIntoFeatureFlags(freshTenant.featureFlags, {
    suspendedUserIds: nextSuspended,
    sessionRevokedAfter: nextRevoked,
  });

  await prisma.tenant.update({
    where: { id: ctx.tenant.id },
    data: { featureFlags: nextFlags as object },
  });

  if (body.suspended) {
    await revokeFirebaseRefreshTokens(
      target.user.firebaseUid || target.user.googleSub
    );
  }

  await appendTenantAuditLog(ctx.tenant.id, {
    actorUserId: ctx.user.id,
    actorEmail: ctx.user.email,
    actorName: ctx.user.displayName,
    action: body.suspended ? "MEMBER_SUSPEND" : "MEMBER_UNSUSPEND",
    targetType: "user",
    targetId: target.userId,
    summary: body.suspended
      ? `${target.user.displayName}（${target.user.email}）を一時停止（凍結）`
      : `${target.user.displayName}（${target.user.email}）の一時停止を解除`,
  });

  return NextResponse.json({
    ok: true,
    userId: target.userId,
    suspended: body.suspended,
    message: body.suspended
      ? `${target.user.displayName} を一時停止しました（データはすべて保持されます）。`
      : `${target.user.displayName} の一時停止を解除しました。`,
  });
}
