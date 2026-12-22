import { notFound } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  computeEffectiveQuota,
  planAllowsDesktopExe,
  planShowsAds,
} from "@/lib/quota";
import { SettingsClient } from "./SettingsClient";

export default async function SettingsPage() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    notFound();
  }

  const quota = await computeEffectiveQuota(ctx.tenant, ctx.user);
  const isTenantAdmin =
    ctx.membershipRole === "OWNER" || ctx.membershipRole === "ADMIN";

  return (
    <SettingsClient
      navUser={{
        displayName: ctx.user.displayName,
        email: ctx.user.email,
        tenantName: ctx.tenant.name,
        tenantCode: ctx.tenant.tenantCode,
        planType: ctx.tenant.planType,
        systemRole: ctx.user.systemRole,
        impersonatedByUserId: ctx.session.impersonatedByUserId ?? null,
      }}
      membershipRole={ctx.membershipRole}
      profile={{
        id: ctx.user.id,
        displayName: ctx.user.displayName,
        email: ctx.user.email,
        tenantRole: ctx.user.tenantRole,
        preferredLanguage: ctx.user.preferredLanguage,
        preferredTheme: ctx.user.preferredTheme,
        showCanvasGrid: Boolean(ctx.user.showCanvasGrid),
        defaultOutputPaperSize: ctx.user.defaultOutputPaperSize || "A3",
        defaultOutputScale: ctx.user.defaultOutputScale || "1:100",
      }}
      tenant={{
        id: ctx.tenant.id,
        tenantCode: ctx.tenant.tenantCode,
        appCode: ctx.tenant.appCode,
        tenantNumber: ctx.tenant.tenantNumber,
        name: ctx.tenant.name,
        tenantType: ctx.tenant.tenantType,
        planType: ctx.tenant.planType,
        planCode: ctx.tenant.planCode,
        stripeStatus: ctx.tenant.stripeStatus,
        stripeCustomerId: ctx.tenant.stripeCustomerId,
        stripeSubscriptionId: ctx.tenant.stripeSubscriptionId,
        currentPeriodEnd: ctx.tenant.currentPeriodEnd
          ? ctx.tenant.currentPeriodEnd.toISOString()
          : null,
        defaultLanguage: ctx.tenant.defaultLanguage,
        allowsDesktopExe: planAllowsDesktopExe(
          ctx.tenant.planType,
          ctx.tenant.planCode
        ),
        showsAds: planShowsAds(ctx.tenant.planType, {
          isAdHidden: ctx.tenant.isAdHidden,
          planCode: ctx.tenant.planCode,
        }),
        isTenantAdmin,
      }}
      quota={quota}
    />
  );
}
