import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { hasTenantAdminRole } from "@/lib/quota";
import { createStealth404Response } from "@/lib/stealth-404";
import { mergePlanControlIntoFeatureFlags } from "@/lib/plan-entitlements";

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (
    !ctx ||
    !hasTenantAdminRole(ctx.user.tenantRole) ||
    (ctx.appRole !== "admin" &&
      ctx.membershipRole !== "OWNER" &&
      ctx.membershipRole !== "ADMIN")
  ) {
    return createStealth404Response();
  }

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    defaultLanguage?: string;
    defaultMemberFileLimit?: number | null;
    defaultProjectFileLimit?: number | null;
  };

  const ent = ctx.planEntitlements;
  const planPatch: {
    defaultMemberFileLimit?: number | null;
    defaultProjectFileLimit?: number | null;
  } = {};

  if (body.defaultMemberFileLimit !== undefined) {
    if (!ent.perUserQuotaAllowed) {
      return NextResponse.json(
        { error: "個人別上限の初期値設定はBasic以上のプランで利用できます。" },
        { status: 403 }
      );
    }
    if (body.defaultMemberFileLimit === null) {
      planPatch.defaultMemberFileLimit = null;
    } else if (
      typeof body.defaultMemberFileLimit === "number" &&
      Number.isFinite(body.defaultMemberFileLimit) &&
      body.defaultMemberFileLimit >= 1
    ) {
      planPatch.defaultMemberFileLimit = Math.floor(body.defaultMemberFileLimit);
    } else {
      return NextResponse.json(
        { error: "個人別の初期値は1以上の整数、または空欄（上限なし）で指定してください。" },
        { status: 400 }
      );
    }
  }

  if (body.defaultProjectFileLimit !== undefined) {
    if (!ent.perProjectQuotaAllowed) {
      return NextResponse.json(
        { error: "プロジェクト別上限の初期値設定はTeam以上のプランで利用できます。" },
        { status: 403 }
      );
    }
    if (body.defaultProjectFileLimit === null) {
      planPatch.defaultProjectFileLimit = null;
    } else if (
      typeof body.defaultProjectFileLimit === "number" &&
      Number.isFinite(body.defaultProjectFileLimit) &&
      body.defaultProjectFileLimit >= 1
    ) {
      planPatch.defaultProjectFileLimit = Math.floor(body.defaultProjectFileLimit);
    } else {
      return NextResponse.json(
        { error: "プロジェクト別の初期値は1以上の整数、または空欄（上限なし）で指定してください。" },
        { status: 400 }
      );
    }
  }

  // OEM productTitle および externalIntegration (ooicp) は /sysadmin 専用管理。
  // 「既定工事名」データは廃止し、図面枠の工事名は所属 Project.name を直接参照する。
  const currentBrand = {
    ...((ctx.tenant.brandSettings as Record<string, unknown> | null) || {}),
  };
  delete currentBrand.defaultProjectName;

  const nextFeatureFlags =
    Object.keys(planPatch).length > 0
      ? mergePlanControlIntoFeatureFlags(ctx.tenant.featureFlags, planPatch)
      : undefined;

  const updated = await prisma.tenant.update({
    where: { id: ctx.tenant.id },
    data: {
      ...(body.name ? { name: body.name.trim() } : {}),
      ...(body.defaultLanguage ? { defaultLanguage: body.defaultLanguage } : {}),
      ...(nextFeatureFlags ? { featureFlags: nextFeatureFlags as object } : {}),
      brandSettings: currentBrand as object,
    },
  });

  return NextResponse.json({
    ok: true,
    tenant: {
      id: updated.id,
      tenantCode: updated.tenantCode,
      name: updated.name,
      defaultLanguage: updated.defaultLanguage,
      brandSettings: updated.brandSettings,
      externalIntegration: updated.externalIntegration,
      defaultMemberFileLimit:
        planPatch.defaultMemberFileLimit !== undefined
          ? planPatch.defaultMemberFileLimit
          : ent.config.defaultMemberFileLimit,
      defaultProjectFileLimit:
        planPatch.defaultProjectFileLimit !== undefined
          ? planPatch.defaultProjectFileLimit
          : ent.config.defaultProjectFileLimit,
    },
  });
}
