import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getPartnerSessionContext } from "@/lib/partner-auth";
import { createStealth404Response } from "@/lib/stealth-404";
import { buildCustomerFacingPartnerDocument } from "@/lib/partners";
import {
  calculateContractPricingBreakdown,
  readTenantContractConfig,
  resolveEffectiveMonthlyYen,
} from "@/lib/tenant-contract";
import { resolveEffectivePlanEntitlements } from "@/lib/plan-entitlements";
import { getCurrentJstMonthKey } from "@/lib/plans";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ tenantId: string }> }
) {
  const ctx = await getPartnerSessionContext();
  if (!ctx || !ctx.partner || ctx.partner.status !== "ACTIVE") {
    return createStealth404Response();
  }

  const { tenantId } = await context.params;
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) return createStealth404Response();

  const cb = readTenantContractConfig(tenant.featureFlags);
  if (cb.partnerContract.partnerId !== ctx.partner.id) {
    return createStealth404Response();
  }
  if (!cb.partnerContract.invoiceIssuanceEnabled) {
    return createStealth404Response();
  }

  const ent = resolveEffectivePlanEntitlements(tenant);
  const listPriceYen = resolveEffectiveMonthlyYen(
    tenant.planCode,
    cb.customMonthlyPriceYen
  );
  const pricing = calculateContractPricingBreakdown({
    listPriceYen,
    discount: cb.discount,
  });

  const sp = request.nextUrl.searchParams;
  const documentType = sp.get("type") === "receipt" ? "receipt" : "invoice";
  const billingMonth = sp.get("month") || getCurrentJstMonthKey();

  // 顧客向け帳票には売価のみ含め、仕入と粗利は構造上含めない
  const doc = buildCustomerFacingPartnerDocument({
    partner: ctx.partner,
    tenantName: tenant.name,
    tenantCode: tenant.tenantCode,
    planLabel: ent.spec.label,
    sellingPriceYen: pricing.customerPriceYen,
    billingMonth,
    documentType,
  });

  const res = NextResponse.json({ document: doc });
  res.headers.set("x-robots-tag", "noindex, nofollow, noarchive");
  res.headers.set("cache-control", "no-store");
  return res;
}
