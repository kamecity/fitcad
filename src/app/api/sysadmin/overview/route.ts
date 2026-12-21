import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  getOrCreateSystemConfig,
  hasCadLicenseRole,
  MB_BYTES,
  resolveLayer1PlanDefaults,
} from "@/lib/quota";

export async function GET() {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const [sysConfig, tenants, billingRecords, ads, devices] = await Promise.all([
    getOrCreateSystemConfig(),
    prisma.tenant.findMany({
      include: {
        users: {
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: { createdAt: "desc" },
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
  ]);

  return NextResponse.json({
    systemConfig: {
      appCode: sysConfig.appCode,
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
    },
    tenants: tenants.map((t) => {
      const layer1 = resolveLayer1PlanDefaults(sysConfig, t.planType);
      const billableSeats = t.users.filter(
        (u) => u.isActive && hasCadLicenseRole(u.tenantRole)
      ).length;
      return {
        id: t.id,
        tenantCode: t.tenantCode,
        appCode: t.appCode,
        tenantNumber: t.tenantNumber,
        name: t.name,
        tenantType: t.tenantType,
        planType: t.planType,
        isActive: t.isActive,
        billingStatus: t.billingStatus,
        lastPaymentConfirmedAt: t.lastPaymentConfirmedAt,
        billableSeats,
        maxBillableSeats: t.maxBillableSeats,
        totalUsers: t.users.length,
        usedDrawingCount: t.usedDrawingCount,
        usedDbBytes: Number(t.usedDbBytes),
        quotaOverrideDrawings: t.quotaMaxDrawings,
        quotaOverrideDbMb:
          t.quotaMaxDbBytes !== null
            ? Math.round(Number(t.quotaMaxDbBytes) / MB_BYTES)
            : null,
        effectiveMaxDrawings: t.quotaMaxDrawings ?? layer1.maxDrawings,
        effectiveMaxDbMb: Math.round(
          Number(t.quotaMaxDbBytes ?? layer1.maxDbBytes) / MB_BYTES
        ),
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
          isBillable: u.isActive && hasCadLicenseRole(u.tenantRole),
        })),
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
