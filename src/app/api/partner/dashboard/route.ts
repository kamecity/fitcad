import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { getPartnerSessionContext } from "@/lib/partner-auth";
import { createStealth404Response } from "@/lib/stealth-404";
import { resolvePartnerWholesaleRatePct } from "@/lib/partners";
import {
  calculateContractPricingBreakdown,
  readTenantContractConfig,
  resolveEffectiveMonthlyYen,
} from "@/lib/tenant-contract";
import { resolveEffectivePlanEntitlements } from "@/lib/plan-entitlements";

export async function GET() {
  const ctx = await getPartnerSessionContext();
  if (!ctx || !ctx.partner || ctx.partner.status !== "ACTIVE") {
    return createStealth404Response();
  }
  const partner = ctx.partner;

  const origin = (
    process.env.NEXT_PUBLIC_PUBLIC_ORIGIN || "https://fitcad.app"
  ).replace(/\/$/, "");
  const referralUrl = `${origin}/login?partner=${encodeURIComponent(partner.slug)}`;
  const referralQrDataUrl = await QRCode.toDataURL(referralUrl, {
    width: 240,
    margin: 2,
  });

  // 他社データを厳格に除外：自社partner.idに紐づくテナントのみ抽出
  const allTenants = await prisma.tenant.findMany({
    select: {
      id: true,
      tenantCode: true,
      name: true,
      planCode: true,
      seatLimit: true,
      quotaMaxDrawings: true,
      isActive: true,
      featureFlags: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });

  let totalSellingPriceYen = 0;
  let totalWholesaleCostYen = 0;
  let totalGrossProfitYen = 0;

  const contracts = allTenants
    .map((t) => {
      const cb = readTenantContractConfig(t.featureFlags);
      if (cb.partnerContract.partnerId !== partner.id) return null;
      const ent = resolveEffectivePlanEntitlements(t);
      const listPriceYen = resolveEffectiveMonthlyYen(
        t.planCode,
        cb.customMonthlyPriceYen
      );
      const wholesaleRatePct = resolvePartnerWholesaleRatePct(
        partner,
        ent.config.plan
      );
      const pricing = calculateContractPricingBreakdown({
        listPriceYen,
        discount: cb.discount,
        wholesaleRatePct,
        wholesaleOverrideYen: cb.partnerContract.wholesaleOverrideYen,
      });
      const wholesaleCost = pricing.wholesaleCostYen ?? 0;
      const grossProfit = pricing.grossProfitYen ?? 0;
      totalSellingPriceYen += pricing.customerPriceYen;
      totalWholesaleCostYen += wholesaleCost;
      totalGrossProfitYen += grossProfit;

      return {
        tenantId: t.id,
        tenantCode: t.tenantCode,
        tenantName: t.name,
        planId: ent.config.plan,
        planLabel: ent.spec.label,
        isActive: t.isActive,
        sellingPriceYen: pricing.customerPriceYen,
        wholesaleCostYen: wholesaleCost,
        grossProfitYen: grossProfit,
        wholesaleRatePct,
        invoiceIssuanceEnabled: cb.partnerContract.invoiceIssuanceEnabled,
        createdAt: t.createdAt,
      };
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);

  const res = NextResponse.json({
    partner: {
      id: partner.id,
      companyName: partner.companyName,
      slug: partner.slug,
      status: partner.status,
      contactName: partner.contactName,
      contactEmail: partner.contactEmail,
      contactPhone: partner.contactPhone,
      address: partner.address,
      invoiceRegistrationNo: partner.invoiceRegistrationNo,
      wholesaleRates: partner.wholesaleRates,
    },
    referralUrl,
    referralQrDataUrl,
    summary: {
      contractCount: contracts.length,
      totalSellingPriceYen,
      totalWholesaleCostYen,
      totalGrossProfitYen,
    },
    contracts,
  });
  res.headers.set("x-robots-tag", "noindex, nofollow, noarchive");
  res.headers.set("cache-control", "no-store");
  return res;
}
