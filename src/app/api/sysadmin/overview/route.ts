import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  buildUnifiedPlanDefaultsFromConfigs,
  getOrCreateSystemConfig,
  getPlanMaxUsersConfig,
  hasCadLicenseRole,
  MB_BYTES,
  PLAN_DEFAULTS_V2_CONFIG_ID,
  resolveLayer1PlanDefaults,
} from "@/lib/quota";
import {
  FOUR_CATEGORY_LABELS,
  getCurrentJstMonthKey,
  getPlanDefinition,
  resolveFourCategory,
} from "@/lib/plans";
import { getSysadminPlanLabel } from "@/lib/sysadmin-plans";
import {
  calculateContractPricingBreakdown,
  readTenantContractConfig,
  resolveEffectiveMonthlyYen,
} from "@/lib/tenant-contract";
import {
  readPartnerRegistry,
  resolvePartnerWholesaleRatePct,
} from "@/lib/partners";
import { normalizeLegalNoticeConfig } from "@/lib/legal";
import {
  resolveEffectivePlanEntitlements,
  serializeClientPlanEntitlements,
} from "@/lib/plan-entitlements";

export async function GET() {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const currentMonth = getCurrentJstMonthKey();

  const [sysConfig, planMaxUsers, v2DefaultsRow, tenants, memberships, billingRecords, ads, devices, partnerRegistry] =
    await Promise.all([
      getOrCreateSystemConfig(),
      getPlanMaxUsersConfig(),
      prisma.systemConfig.findUnique({
        where: { id: PLAN_DEFAULTS_V2_CONFIG_ID },
        select: { legalNoticeJson: true },
      }),
      prisma.tenant.findMany({
        include: {
          users: {
            orderBy: { createdAt: "asc" },
          },
          memberships: {
            include: {
              user: {
                select: {
                  id: true,
                  email: true,
                  displayName: true,
                  lastLoginAt: true,
                  isSuspended: true,
                  isActive: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.membership.findMany({
        include: {
          user: true,
          tenant: true,
        },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.corporateBillingRecord.findMany({
        include: { tenant: { select: { tenantCode: true, name: true } } },
        orderBy: [{ billingMonth: "desc" }, { updatedAt: "desc" }],
        take: 50,
      }),
      prisma.adCampaign.findMany({
        orderBy: [{ priority: "desc" }, { updatedAt: "desc" }],
      }),
      prisma.adminApprovedDevice.findMany({
        orderBy: { createdAt: "desc" },
      }),
      readPartnerRegistry(),
    ]);
  const partnerById = new Map(partnerRegistry.partners.map((p) => [p.id, p]));

  return NextResponse.json({
    systemConfig: {
      appCode: sysConfig.appCode,
      externalApiEnabled: sysConfig.externalApiEnabled,
      personalFreeMaxDrawings: sysConfig.personalFreeMaxDrawings,
      personalFreeMaxDbMb: Math.round(
        Number(sysConfig.personalFreeMaxDbBytes) / MB_BYTES
      ),
      corporateFreeMaxDrawings: sysConfig.corporateFreeMaxDrawings,
      corporateFreeMaxDbMb: Math.round(
        Number(sysConfig.corporateFreeMaxDbBytes) / MB_BYTES
      ),
      personalPaidMaxDrawings: sysConfig.personalPaidMaxDrawings,
      personalPaidMaxDbMb: Math.round(
        Number(sysConfig.personalPaidMaxDbBytes) / MB_BYTES
      ),
      corporatePaidMaxDrawings: sysConfig.corporatePaidMaxDrawings,
      corporatePaidMaxDbMb: Math.round(
        Number(sysConfig.corporatePaidMaxDbBytes) / MB_BYTES
      ),
      defaultLanguage: sysConfig.defaultLanguage,
      planDefaults: buildUnifiedPlanDefaultsFromConfigs(
        sysConfig,
        planMaxUsers,
        v2DefaultsRow?.legalNoticeJson &&
          typeof v2DefaultsRow.legalNoticeJson === "object" &&
          !Array.isArray(v2DefaultsRow.legalNoticeJson)
          ? (v2DefaultsRow.legalNoticeJson as Record<string, { maxDrawings?: number; maxDbMb?: number; maxUsers?: number }>)
          : undefined
      ),
    },
    legalNotice: normalizeLegalNoticeConfig(sysConfig.legalNoticeJson),
    tenants: tenants.map((t) => {
      const layer1 = resolveLayer1PlanDefaults(sysConfig, t.planType, t.planCode);
      const contractBilling = readTenantContractConfig(t.featureFlags);
      const effectiveMonthlyYen = resolveEffectiveMonthlyYen(
        t.planCode,
        contractBilling.customMonthlyPriceYen
      );
      const planControlEnt = resolveEffectivePlanEntitlements(t);
      const linkedPartner = contractBilling.partnerContract.partnerId
        ? partnerById.get(contractBilling.partnerContract.partnerId) || null
        : null;
      const pricingBreakdown = calculateContractPricingBreakdown({
        listPriceYen: effectiveMonthlyYen,
        discount: contractBilling.discount,
        wholesaleRatePct: linkedPartner
          ? resolvePartnerWholesaleRatePct(linkedPartner, planControlEnt.config.plan)
          : null,
        wholesaleOverrideYen: contractBilling.partnerContract.wholesaleOverrideYen,
      });
      const category = resolveFourCategory(t.tenantType, t.planCode);
      const activeMbrSeats = t.memberships.filter(
        (m) => m.status === "ACTIVE" && m.user.isActive && !m.user.isSuspended
      ).length;
      const legacySeats = t.users.filter(
        (u) => u.isActive && !u.isSuspended && hasCadLicenseRole(u.tenantRole)
      ).length;
      const billableSeats = activeMbrSeats > 0 ? activeMbrSeats : legacySeats;
      const seatLimit = Math.max(1, t.seatLimit || t.maxBillableSeats || 1);
      const clashUsedCount =
        t.clashCheckUsedMonth === currentMonth ? t.clashCheckUsedCount : 0;

      const memberUserIds = new Set<string>();
      const members = t.memberships.map((m) => {
        memberUserIds.add(m.user.id);
        return {
          membershipId: m.id,
          userId: m.user.id,
          displayName: m.user.displayName,
          email: m.user.email,
          role: m.role as string,
          membershipStatus: m.status as string,
          isSuspended: m.user.isSuspended || !m.user.isActive,
          lastLoginAt: m.user.lastLoginAt,
        };
      });
      for (const u of t.users) {
        if (!memberUserIds.has(u.id)) {
          members.push({
            membershipId: `legacy-${u.id}`,
            userId: u.id,
            displayName: u.displayName,
            email: u.email,
            role:
              u.tenantRole === "ADMIN_AND_USER" || u.tenantRole === "ADMIN_ONLY"
                ? "OWNER"
                : "MEMBER",
            membershipStatus: u.isActive ? "ACTIVE" : "REVOKED",
            isSuspended: u.isSuspended || !u.isActive,
            lastLoginAt: u.lastLoginAt,
          });
        }
      }

      return {
        id: t.id,
        tenantCode: t.tenantCode,
        appCode: t.appCode,
        tenantNumber: t.tenantNumber,
        name: t.name,
        tenantType: t.tenantType,
        planType: t.planType,
        planCode: t.planCode,
        planName: getSysadminPlanLabel(t.planCode),
        fourCategory: category,
        fourCategoryLabel: FOUR_CATEGORY_LABELS[category],
        isAdHidden: t.isAdHidden,
        isActive: t.isActive,
        billingStatus: t.billingStatus,
        stripeStatus: t.stripeStatus,
        stripeCustomerId: t.stripeCustomerId,
        stripeSubscriptionId: t.stripeSubscriptionId,
        currentPeriodEnd: t.currentPeriodEnd,
        lastPaymentConfirmedAt: t.lastPaymentConfirmedAt,
        billableSeats,
        seatLimit,
        maxBillableSeats: seatLimit,
        storageLimitMb: t.storageLimitMb,
        modelLimit: t.modelLimit,
        clashCheckMonthlyLimit: t.clashCheckMonthlyLimit,
        clashCheckUsedCount: clashUsedCount,
        apiEnabled: t.apiEnabled,
        apiKeyPrefix: t.apiKeyPrefix,
        hasApiKey: Boolean(t.apiKeyHash),
        apiAllowedIps: t.apiAllowedIps,
        totalUsers: Math.max(t.memberships.length, t.users.length),
        usedDrawingCount: t.usedDrawingCount,
        usedDbBytes: Number(t.usedDbBytes),
        quotaOverrideDrawings: t.quotaMaxDrawings,
        quotaOverrideDbMb:
          t.quotaMaxDbBytes !== null
            ? Math.round(Number(t.quotaMaxDbBytes) / MB_BYTES)
            : null,
        effectiveMaxDrawings: t.quotaMaxDrawings ?? layer1.maxDrawings,
        effectiveMaxDbMb:
          t.quotaMaxDbBytes !== null
            ? Math.round(Number(t.quotaMaxDbBytes) / MB_BYTES)
            : t.storageLimitMb || Math.round(Number(layer1.maxDbBytes) / MB_BYTES),
        contractBilling,
        planControl: serializeClientPlanEntitlements(planControlEnt),
        effectiveMonthlyYen,
        pricingBreakdown,
        linkedPartnerName: linkedPartner?.companyName || null,
        brandProductTitle: String(
          ((t.brandSettings as Record<string, unknown> | null) || {})
            .productTitle || "FitCAD"
        ),
        ooicpTenantRef: String(
          ((t.externalIntegration as Record<string, unknown> | null) || {})
            .ooicpTenantRef || ""
        ),
        users: t.users.map((u) => ({
          id: u.id,
          email: u.email,
          displayName: u.displayName,
          tenantRole: u.tenantRole,
          isActive: u.isActive,
          isSuspended: u.isSuspended,
          lastLoginAt: u.lastLoginAt,
          isBillable:
            u.isActive && !u.isSuspended && hasCadLicenseRole(u.tenantRole),
        })),
        members,
      };
    }),
    directoryRows: memberships.map((m) => {
      const category = resolveFourCategory(m.tenant.tenantType, m.tenant.planCode);
      const planDef = getPlanDefinition(m.tenant.planCode);
      const clashUsed =
        m.tenant.clashCheckUsedMonth === currentMonth
          ? m.tenant.clashCheckUsedCount
          : 0;
      return {
        membershipId: m.id,
        userId: m.user.id,
        userName: m.user.displayName,
        email: m.user.email,
        isSuspended: m.user.isSuspended || !m.user.isActive,
        lastLoginAt: m.user.lastLoginAt,
        role: m.role,
        membershipStatus: m.status,
        tenantId: m.tenant.id,
        tenantName: m.tenant.name,
        tenantNumber: m.tenant.tenantNumber,
        tenantCode: m.tenant.tenantCode,
        tenantType: m.tenant.tenantType,
        tenantActive: m.tenant.isActive,
        fourCategory: category,
        fourCategoryLabel: FOUR_CATEGORY_LABELS[category],
        planCode: m.tenant.planCode,
        planName: planDef.name,
        seatLimit: m.tenant.seatLimit,
        usedDrawingCount: m.tenant.usedDrawingCount,
        maxDrawings:
          m.tenant.quotaMaxDrawings ?? planDef.defaultMaxDrawings,
        usedDbMb: Number((Number(m.tenant.usedDbBytes) / MB_BYTES).toFixed(2)),
        storageLimitMb: m.tenant.storageLimitMb,
        clashCheckUsedCount: clashUsed,
        clashCheckMonthlyLimit: m.tenant.clashCheckMonthlyLimit,
        stripeStatus: m.tenant.stripeStatus,
        currentPeriodEnd: m.tenant.currentPeriodEnd,
      };
    }),
    billingRecords: billingRecords.map((b) => ({
      id: b.id,
      tenantId: b.tenantId,
      tenantCode: b.tenant.tenantCode,
      tenantName: b.tenant.name,
      billingMonth: b.billingMonth,
      billableSeats: b.billableSeats,
      amountYen: b.amountYen,
      status: b.status,
      paidAt: b.paidAt,
      confirmedBy: b.confirmedBy,
      note: b.note,
    })),
    ads,
    devices,
  });
}
