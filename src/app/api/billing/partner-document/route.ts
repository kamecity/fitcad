import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  buildCustomerFacingPartnerDocument,
  readPartnerRegistry,
} from "@/lib/partners";
import {
  calculateContractPricingBreakdown,
  readTenantContractConfig,
  resolveEffectiveMonthlyYen,
} from "@/lib/tenant-contract";
import { getCurrentJstMonthKey } from "@/lib/plans";

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();
  if (
    ctx.appRole !== "admin" &&
    ctx.membershipRole !== "OWNER" &&
    ctx.membershipRole !== "ADMIN"
  ) {
    return createStealth404Response();
  }

  const cb = readTenantContractConfig(ctx.tenant.featureFlags);
  if (
    !cb.partnerContract.partnerId ||
    !cb.partnerContract.invoiceIssuanceEnabled
  ) {
    return createStealth404Response();
  }

  const registry = await readPartnerRegistry();
  const partner = registry.partners.find(
    (p) => p.id === cb.partnerContract.partnerId && p.status === "ACTIVE"
  );
  if (!partner) return createStealth404Response();

  const listPriceYen = resolveEffectiveMonthlyYen(
    ctx.tenant.planCode,
    cb.customMonthlyPriceYen
  );
  const pricing = calculateContractPricingBreakdown({
    listPriceYen,
    discount: cb.discount,
  });

  const sp = request.nextUrl.searchParams;
  const documentType = sp.get("type") === "receipt" ? "receipt" : "invoice";
  const billingMonth = sp.get("month") || getCurrentJstMonthKey();

  const doc = buildCustomerFacingPartnerDocument({
    partner,
    tenantName: ctx.tenant.name,
    tenantCode: ctx.tenant.tenantCode,
    planLabel: ctx.planEntitlements.spec.label,
    sellingPriceYen: pricing.customerPriceYen,
    billingMonth,
    documentType,
  });

  return NextResponse.json({ document: doc });
}
