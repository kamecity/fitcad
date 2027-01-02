import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { appendTenantAuditLog } from "@/lib/plan-entitlements";
import {
  mergeExternalSharePolicyIntoFeatureFlags,
  readTenantExternalSharePolicy,
  sanitizeExternalSharePolicyPatch,
} from "@/lib/share-policy";

function isWorkspaceAdminRole(role?: string | null): boolean {
  return role === "OWNER" || role === "ADMIN";
}

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !isWorkspaceAdminRole(ctx.membershipRole)) {
    return createStealth404Response();
  }
  const policy = readTenantExternalSharePolicy(
    ctx.tenant.featureFlags,
    ctx.planEntitlements
  );
  return NextResponse.json({
    allowed: ctx.planEntitlements.sharePolicyAllowed,
    planMaxExpiresDays: ctx.planEntitlements.shareMaxExpiresDays,
    policy,
  });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !isWorkspaceAdminRole(ctx.membershipRole)) {
    return createStealth404Response();
  }
  if (!ctx.planEntitlements.sharePolicyAllowed) {
    return NextResponse.json(
      { error: "外部共有の既定ポリシーはTeam以上のプランで設定できます。" },
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    policy?: unknown;
  };
  const current = readTenantExternalSharePolicy(
    ctx.tenant.featureFlags,
    ctx.planEntitlements
  );
  const nextPolicy = sanitizeExternalSharePolicyPatch(
    body.policy ?? body,
    current,
    ctx.planEntitlements
  );
  const nextFlags = mergeExternalSharePolicyIntoFeatureFlags(
    ctx.tenant.featureFlags,
    nextPolicy
  );

  await prisma.tenant.update({
    where: { id: ctx.tenant.id },
    data: { featureFlags: nextFlags as object },
  });

  await appendTenantAuditLog(ctx.tenant.id, {
    actorUserId: ctx.user.id,
    actorEmail: ctx.user.email,
    actorName: ctx.user.displayName,
    action: "SHARE_POLICY_UPDATE",
    targetType: "workspace",
    targetId: ctx.tenant.id,
    summary: `外部共有の既定ポリシーを更新（DL禁止:${nextPolicy.disableDownload.value ? "ON" : "OFF"}${nextPolicy.disableDownload.locked ? "[強制]" : ""} / 複製禁止:${nextPolicy.disableCopy.value ? "ON" : "OFF"}${nextPolicy.disableCopy.locked ? "[強制]" : ""} / 再共有禁止:${nextPolicy.disableReshare.value ? "ON" : "OFF"}${nextPolicy.disableReshare.locked ? "[強制]" : ""} / 期限既定:${nextPolicy.maxExpiresDays.defaultDays}日 上限:${nextPolicy.maxExpiresDays.maxDays}日）`,
  });

  return NextResponse.json({
    ok: true,
    policy: nextPolicy,
    planMaxExpiresDays: ctx.planEntitlements.shareMaxExpiresDays,
  });
}
