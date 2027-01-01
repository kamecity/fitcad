import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  DEFAULT_PARTNER_WHOLESALE_RATES,
  normalizePartnerSlug,
  readPartnerRegistry,
  resolvePartnerWholesaleRatePct,
  sanitizeWholesaleRates,
  writePartnerRegistry,
  type PartnerRecord,
  type PartnerStatus,
} from "@/lib/partners";
import {
  calculateContractPricingBreakdown,
  readTenantContractConfig,
  resolveEffectiveMonthlyYen,
} from "@/lib/tenant-contract";
import { resolveEffectivePlanEntitlements } from "@/lib/plan-entitlements";

export async function GET() {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const [store, tenants] = await Promise.all([
    readPartnerRegistry(),
    prisma.tenant.findMany({
      select: {
        id: true,
        tenantCode: true,
        name: true,
        planCode: true,
        seatLimit: true,
        quotaMaxDrawings: true,
        isActive: true,
        featureFlags: true,
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const partnerMap = new Map(store.partners.map((p) => [p.id, p]));
  const statsMap = new Map<
    string,
    {
      linkedTenantCount: number;
      monthlySellingTotalYen: number;
      monthlyWholesaleTotalYen: number;
      monthlyGrossProfitTotalYen: number;
      linkedTenants: Array<{
        tenantId: string;
        tenantCode: string;
        tenantName: string;
        planId: string;
        planLabel: string;
        isActive: boolean;
        sellingPriceYen: number;
        wholesaleCostYen: number;
        grossProfitYen: number;
        wholesaleOverrideYen: number | null;
        invoiceIssuanceEnabled: boolean;
      }>;
    }
  >();

  for (const p of store.partners) {
    statsMap.set(p.id, {
      linkedTenantCount: 0,
      monthlySellingTotalYen: 0,
      monthlyWholesaleTotalYen: 0,
      monthlyGrossProfitTotalYen: 0,
      linkedTenants: [],
    });
  }

  for (const t of tenants) {
    const cb = readTenantContractConfig(t.featureFlags);
    const pid = cb.partnerContract.partnerId;
    if (!pid || !partnerMap.has(pid)) continue;
    const partner = partnerMap.get(pid)!;
    const ent = resolveEffectivePlanEntitlements(t);
    const listPriceYen = resolveEffectiveMonthlyYen(
      t.planCode,
      cb.customMonthlyPriceYen
    );
    const ratePct = resolvePartnerWholesaleRatePct(partner, ent.config.plan);
    const pricing = calculateContractPricingBreakdown({
      listPriceYen,
      discount: cb.discount,
      wholesaleRatePct: ratePct,
      wholesaleOverrideYen: cb.partnerContract.wholesaleOverrideYen,
    });
    const st = statsMap.get(pid)!;
    const wholesaleCost = pricing.wholesaleCostYen ?? 0;
    const grossProfit = pricing.grossProfitYen ?? 0;
    st.linkedTenantCount += 1;
    st.monthlySellingTotalYen += pricing.customerPriceYen;
    st.monthlyWholesaleTotalYen += wholesaleCost;
    st.monthlyGrossProfitTotalYen += grossProfit;
    st.linkedTenants.push({
      tenantId: t.id,
      tenantCode: t.tenantCode,
      tenantName: t.name,
      planId: ent.config.plan,
      planLabel: ent.spec.label,
      isActive: t.isActive,
      sellingPriceYen: pricing.customerPriceYen,
      wholesaleCostYen: wholesaleCost,
      grossProfitYen: grossProfit,
      wholesaleOverrideYen: cb.partnerContract.wholesaleOverrideYen,
      invoiceIssuanceEnabled: cb.partnerContract.invoiceIssuanceEnabled,
    });
  }

  return NextResponse.json({
    partners: store.partners.map((p) => ({
      ...p,
      ...(statsMap.get(p.id) || {
        linkedTenantCount: 0,
        monthlySellingTotalYen: 0,
        monthlyWholesaleTotalYen: 0,
        monthlyGrossProfitTotalYen: 0,
        linkedTenants: [],
      }),
    })),
    availableTenants: tenants.map((t) => {
      const cb = readTenantContractConfig(t.featureFlags);
      return {
        id: t.id,
        tenantCode: t.tenantCode,
        name: t.name,
        partnerId: cb.partnerContract.partnerId,
      };
    }),
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    companyName?: string;
    slug?: string;
    status?: PartnerStatus;
    contactName?: string;
    contactEmail?: string;
    contactPhone?: string;
    address?: string;
    invoiceRegistrationNo?: string;
    memo?: string;
    wholesaleRates?: unknown;
  };

  const companyName = (body.companyName || "").trim().slice(0, 120);
  const slug = normalizePartnerSlug(body.slug || "");
  const contactEmail = (body.contactEmail || "").trim().toLowerCase();

  if (!companyName || slug.length < 2 || !contactEmail) {
    return NextResponse.json(
      { error: "会社名、代理店コード（2文字以上の半角英数）、担当者メールアドレスは必須です。" },
      { status: 400 }
    );
  }

  const store = await readPartnerRegistry();
  if (store.partners.some((p) => p.slug === slug)) {
    return NextResponse.json(
      { error: "指定された代理店コードは既に使用されています。" },
      { status: 400 }
    );
  }
  if (store.partners.some((p) => p.contactEmail === contactEmail)) {
    return NextResponse.json(
      { error: "指定されたメールアドレスは既に別の販売会社に登録されています。" },
      { status: 400 }
    );
  }

  const nowIso = new Date().toISOString();
  const status: PartnerStatus =
    body.status === "PENDING" || body.status === "SUSPENDED"
      ? body.status
      : "ACTIVE";
  const wholesaleRates = body.wholesaleRates
    ? sanitizeWholesaleRates(body.wholesaleRates)
    : {
        mode: DEFAULT_PARTNER_WHOLESALE_RATES.mode,
        uniformRatePct: DEFAULT_PARTNER_WHOLESALE_RATES.uniformRatePct,
        planRatesPct: { ...DEFAULT_PARTNER_WHOLESALE_RATES.planRatesPct },
      };

  const record: PartnerRecord = {
    id: `ptn_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`,
    companyName,
    slug,
    status,
    contactName: (body.contactName || "").trim().slice(0, 80),
    contactEmail,
    contactPhone: (body.contactPhone || "").trim().slice(0, 40),
    address: (body.address || "").trim().slice(0, 200),
    invoiceRegistrationNo: (body.invoiceRegistrationNo || "").trim().slice(0, 30),
    memo: (body.memo || "").trim().slice(0, 500),
    termsAcceptedAt: status === "ACTIVE" ? nowIso : null,
    approvedAt: status === "ACTIVE" ? nowIso : null,
    approvedBy: status === "ACTIVE" ? ctx.user.email : null,
    googleSub: null,
    wholesaleRates,
    rateHistory: [
      {
        id: crypto.randomUUID(),
        changedAt: nowIso,
        changedBy: ctx.user.email,
        note: "新規登録時の初期仕切り率",
        rates: wholesaleRates,
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  store.partners.unshift(record);
  await writePartnerRegistry(store);

  return NextResponse.json({ ok: true, partner: record });
}
