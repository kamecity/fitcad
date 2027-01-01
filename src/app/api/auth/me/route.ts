import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import {
  computeEffectiveQuota,
  hasCadLicenseRole,
  hasTenantAdminRole,
  planAllowsDesktopExe,
  planShowsAds,
} from "@/lib/quota";
import { normalizeUserDeviceSettings } from "@/lib/device-settings";
import { serializeClientPlanEntitlements } from "@/lib/plan-entitlements";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ authenticated: false }, { status: 200 });
  }

  const [quota, memberships] = await Promise.all([
    computeEffectiveQuota(ctx.tenant, ctx.user),
    prisma.membership.findMany({
      where: {
        userId: ctx.user.id,
        status: "ACTIVE",
        tenant: { isActive: true },
      },
      include: {
        tenant: {
          select: {
            id: true,
            name: true,
            tenantCode: true,
            tenantNumber: true,
            tenantType: true,
            planCode: true,
            planType: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  return NextResponse.json({
    authenticated: true,
    impersonatedByUserId: ctx.session.impersonatedByUserId ?? null,
    user: {
      id: ctx.user.id,
      email: ctx.user.email,
      displayName: ctx.user.displayName,
      personalTitle: ctx.user.personalTitle || "",
      membershipCommentTitle: ctx.membershipCommentTitle,
      commentAuthorName: ctx.commentAuthorName,
      tenantRole: ctx.user.tenantRole,
      membershipRole: ctx.membershipRole,
      appRole: ctx.appRole,
      systemRole: ctx.user.systemRole,
      preferredLanguage: ctx.user.preferredLanguage,
      preferredTheme: ctx.user.preferredTheme,
      showCanvasGrid: ctx.user.showCanvasGrid,
      deviceSettings: normalizeUserDeviceSettings(ctx.user.deviceSettings, {
        preferredTheme: ctx.user.preferredTheme,
        showCanvasGrid: ctx.user.showCanvasGrid,
      }),
      hasCadAccess:
        ctx.appRole !== "admin" &&
        ctx.appRole !== "viewer" &&
        hasCadLicenseRole(ctx.user.tenantRole),
      hasTenantAdminAccess:
        ctx.appRole === "admin" ||
        ctx.membershipRole === "OWNER" ||
        ctx.membershipRole === "ADMIN" ||
        hasTenantAdminRole(ctx.user.tenantRole),
    },
    planEntitlements: serializeClientPlanEntitlements(ctx.planEntitlements),
    tenant: {
      id: ctx.tenant.id,
      tenantCode: ctx.tenant.tenantCode,
      appCode: ctx.tenant.appCode,
      tenantNumber: ctx.tenant.tenantNumber,
      name: ctx.tenant.name,
      tenantType: ctx.tenant.tenantType,
      planType: ctx.tenant.planType,
      planCode: ctx.tenant.planCode,
      isAdHidden: ctx.tenant.isAdHidden,
      seatLimit: ctx.tenant.seatLimit,
      storageLimitMb: ctx.tenant.storageLimitMb,
      modelLimit: ctx.tenant.modelLimit,
      clashCheckMonthlyLimit: ctx.tenant.clashCheckMonthlyLimit,
      stripeStatus: ctx.tenant.stripeStatus,
      currentPeriodEnd: ctx.tenant.currentPeriodEnd,
      defaultLanguage: ctx.tenant.defaultLanguage,
      allowsDesktopExe: planAllowsDesktopExe(
        ctx.tenant.planType,
        ctx.tenant.planCode
      ),
      showsAds: planShowsAds(ctx.tenant.planType, {
        isAdHidden: ctx.tenant.isAdHidden,
        planCode: ctx.tenant.planCode,
      }),
      featureFlags: ctx.tenant.featureFlags,
      brandSettings: ctx.tenant.brandSettings,
    },
    workspaces: memberships.map((m) => ({
      tenantId: m.tenant.id,
      tenantName: m.tenant.name,
      tenantCode: m.tenant.tenantCode,
      tenantNumber: m.tenant.tenantNumber,
      tenantType: m.tenant.tenantType,
      planCode: m.tenant.planCode,
      role: m.role,
      commentTitle: m.commentTitle || "",
      isCurrent: m.tenant.id === ctx.tenant.id,
    })),
    quota,
  });
}
