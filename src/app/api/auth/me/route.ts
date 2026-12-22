import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  computeEffectiveQuota,
  hasCadLicenseRole,
  hasTenantAdminRole,
  planAllowsDesktopExe,
  planShowsAds,
} from "@/lib/quota";
import { normalizeUserDeviceSettings } from "@/lib/device-settings";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ authenticated: false }, { status: 200 });
  }

  const quota = await computeEffectiveQuota(ctx.tenant, ctx.user);

  return NextResponse.json({
    authenticated: true,
    impersonatedByUserId: ctx.session.impersonatedByUserId ?? null,
    user: {
      id: ctx.user.id,
      email: ctx.user.email,
      displayName: ctx.user.displayName,
      tenantRole: ctx.user.tenantRole,
      systemRole: ctx.user.systemRole,
      preferredLanguage: ctx.user.preferredLanguage,
      preferredTheme: ctx.user.preferredTheme,
      showCanvasGrid: ctx.user.showCanvasGrid,
      deviceSettings: normalizeUserDeviceSettings(ctx.user.deviceSettings, {
        preferredTheme: ctx.user.preferredTheme,
        showCanvasGrid: ctx.user.showCanvasGrid,
      }),
      hasCadAccess: hasCadLicenseRole(ctx.user.tenantRole),
      hasTenantAdminAccess: hasTenantAdminRole(ctx.user.tenantRole),
    },
    tenant: {
      id: ctx.tenant.id,
      tenantCode: ctx.tenant.tenantCode,
      appCode: ctx.tenant.appCode,
      tenantNumber: ctx.tenant.tenantNumber,
      name: ctx.tenant.name,
      tenantType: ctx.tenant.tenantType,
      planType: ctx.tenant.planType,
      defaultLanguage: ctx.tenant.defaultLanguage,
      allowsDesktopExe: planAllowsDesktopExe(ctx.tenant.planType),
      showsAds: planShowsAds(ctx.tenant.planType),
      featureFlags: ctx.tenant.featureFlags,
      brandSettings: ctx.tenant.brandSettings,
    },
    quota,
  });
}
