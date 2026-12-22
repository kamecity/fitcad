import { notFound } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  computeEffectiveQuota,
  hasCadLicenseRole,
  hasTenantAdminRole,
  MB_BYTES,
  planAllowsDesktopExe,
  planShowsAds,
} from "@/lib/quota";
import { prisma } from "@/lib/prisma";
import { SettingsClient } from "./SettingsClient";

export default async function SettingsPage() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    notFound();
  }

  const quota = await computeEffectiveQuota(ctx.tenant, ctx.user);
  const isTenantAdmin = hasTenantAdminRole(ctx.user.tenantRole);
  const isCorporate = ctx.tenant.tenantType === "CORPORATE";

  const corpUsers =
    isCorporate && isTenantAdmin
      ? await prisma.user.findMany({
          where: { tenantId: ctx.tenant.id },
          orderBy: { createdAt: "asc" },
        })
      : [];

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
        defaultLanguage: ctx.tenant.defaultLanguage,
        allowsDesktopExe: planAllowsDesktopExe(ctx.tenant.planType),
        showsAds: planShowsAds(ctx.tenant.planType),
        isTenantAdmin,
        featureFlags: (ctx.tenant.featureFlags as Record<string, unknown>) || {},
        brandSettings:
          (ctx.tenant.brandSettings as Record<string, unknown>) || {},
        externalIntegration:
          (ctx.tenant.externalIntegration as Record<string, unknown>) || {},
      }}
      quota={quota}
      initialCorpUsers={corpUsers.map((u) => ({
        id: u.id,
        email: u.email,
        displayName: u.displayName,
        tenantRole: u.tenantRole,
        isBillableSeat: u.isActive && hasCadLicenseRole(u.tenantRole),
        isActive: u.isActive,
        allocatedMaxDrawings: u.allocatedMaxDrawings,
        allocatedMaxDbMb:
          u.allocatedMaxDbBytes !== null
            ? Math.round(Number(u.allocatedMaxDbBytes) / MB_BYTES)
            : null,
        usedDrawingCount: u.usedDrawingCount,
        usedDbMb: Number((Number(u.usedDbBytes) / MB_BYTES).toFixed(2)),
      }))}
    />
  );
}
