import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { CanonicalPlanId } from "@/lib/plan-entitlements";

export const PARTNER_REGISTRY_CONFIG_ID = "partner_registry_v1";

export type PartnerStatus = "PENDING" | "ACTIVE" | "SUSPENDED";
export type PartnerRateMode = "uniform" | "per_plan";

export interface PartnerWholesaleRates {
  mode: PartnerRateMode;
  uniformRatePct: number; // 例: 70 = 売価の70%を運営へ支払い、30%が販社粗利
  planRatesPct: Record<CanonicalPlanId, number>;
}

export interface PartnerRateHistoryEntry {
  id: string;
  changedAt: string;
  changedBy: string;
  note: string;
  rates: PartnerWholesaleRates;
}

export interface PartnerRecord {
  id: string;
  companyName: string;
  slug: string; // 代理店コード
  status: PartnerStatus;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  address: string;
  invoiceRegistrationNo: string; // 適格請求書発行事業者登録番号 (例: T1234567890123)
  memo: string;
  termsAcceptedAt: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
  googleSub: string | null;
  wholesaleRates: PartnerWholesaleRates;
  rateHistory: PartnerRateHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface PartnerRegistryStore {
  version: 1;
  partners: PartnerRecord[];
}

export interface CustomerFacingPartnerDocument {
  documentNo: string;
  documentType: "invoice" | "receipt";
  issuedDate: string;
  billingMonth: string;
  issuerCompanyName: string;
  issuerAddress: string;
  issuerInvoiceNumber: string;
  customerName: string;
  customerCode: string;
  planLabel: string;
  sellingPriceYen: number;
  taxNote: string;
}

export const PARTNER_STATUS_LABELS: Record<PartnerStatus, string> = {
  PENDING: "審査中",
  ACTIVE: "有効",
  SUSPENDED: "停止",
};

export const DEFAULT_PARTNER_WHOLESALE_RATES: PartnerWholesaleRates = {
  mode: "uniform",
  uniformRatePct: 70,
  planRatesPct: {
    free: 0,
    personal: 70,
    basic: 70,
    team: 65,
    pro: 60,
    enterprise: 55,
  },
};

export function normalizePartnerSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function sanitizeWholesaleRates(raw: unknown): PartnerWholesaleRates {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      mode: DEFAULT_PARTNER_WHOLESALE_RATES.mode,
      uniformRatePct: DEFAULT_PARTNER_WHOLESALE_RATES.uniformRatePct,
      planRatesPct: { ...DEFAULT_PARTNER_WHOLESALE_RATES.planRatesPct },
    };
  }
  const obj = raw as Record<string, unknown>;
  const clampPct = (v: unknown, fallback: number): number => {
    if (typeof v === "number" && Number.isFinite(v)) {
      return Math.min(100, Math.max(0, Math.round(v * 10) / 10));
    }
    return fallback;
  };
  const mode: PartnerRateMode =
    obj.mode === "per_plan" ? "per_plan" : "uniform";
  const uniformRatePct = clampPct(
    obj.uniformRatePct,
    DEFAULT_PARTNER_WHOLESALE_RATES.uniformRatePct
  );
  const pr =
    obj.planRatesPct &&
    typeof obj.planRatesPct === "object" &&
    !Array.isArray(obj.planRatesPct)
      ? (obj.planRatesPct as Record<string, unknown>)
      : {};
  return {
    mode,
    uniformRatePct,
    planRatesPct: {
      free: clampPct(pr.free, 0),
      personal: clampPct(pr.personal, uniformRatePct),
      basic: clampPct(pr.basic, uniformRatePct),
      team: clampPct(pr.team, uniformRatePct),
      pro: clampPct(pr.pro, uniformRatePct),
      enterprise: clampPct(pr.enterprise, uniformRatePct),
    },
  };
}

export function resolvePartnerWholesaleRatePct(
  partner: Pick<PartnerRecord, "wholesaleRates">,
  planId: CanonicalPlanId
): number {
  if (partner.wholesaleRates.mode === "per_plan") {
    return partner.wholesaleRates.planRatesPct[planId] ?? partner.wholesaleRates.uniformRatePct;
  }
  return partner.wholesaleRates.uniformRatePct;
}

export async function readPartnerRegistry(): Promise<PartnerRegistryStore> {
  const row = await prisma.systemConfig.findUnique({
    where: { id: PARTNER_REGISTRY_CONFIG_ID },
    select: { legalNoticeJson: true },
  });
  const json = row?.legalNoticeJson;
  if (
    json &&
    typeof json === "object" &&
    !Array.isArray(json) &&
    Array.isArray((json as { partners?: unknown }).partners)
  ) {
    return {
      version: 1,
      partners: (json as unknown as { partners: PartnerRecord[] }).partners,
    };
  }
  return { version: 1, partners: [] };
}

export async function writePartnerRegistry(
  store: PartnerRegistryStore
): Promise<void> {
  await prisma.systemConfig.upsert({
    where: { id: PARTNER_REGISTRY_CONFIG_ID },
    create: {
      id: PARTNER_REGISTRY_CONFIG_ID,
      appCode: (process.env.FITCAD_APP_CODE || "24").slice(0, 2).padStart(2, "0"),
      defaultLanguage: "ja",
      legalNoticeJson: store as unknown as object,
    },
    update: {
      legalNoticeJson: store as unknown as object,
    },
  });
}

export function buildCustomerFacingPartnerDocument(params: {
  partner: Pick<
    PartnerRecord,
    "companyName" | "address" | "invoiceRegistrationNo" | "slug"
  >;
  tenantName: string;
  tenantCode: string;
  planLabel: string;
  sellingPriceYen: number;
  billingMonth: string;
  documentType: "invoice" | "receipt";
  issuedDate?: string;
}): CustomerFacingPartnerDocument {
  const issuedDate = params.issuedDate || new Date().toISOString().slice(0, 10);
  const hash = crypto
    .createHash("sha1")
    .update(
      `${params.partner.slug}:${params.tenantCode}:${params.billingMonth}:${params.documentType}`
    )
    .digest("hex")
    .slice(0, 6)
    .toUpperCase();
  const prefix = params.documentType === "receipt" ? "RC" : "IV";
  return {
    documentNo: `${prefix}-${params.billingMonth.replace("-", "")}-${hash}`,
    documentType: params.documentType,
    issuedDate,
    billingMonth: params.billingMonth,
    issuerCompanyName: params.partner.companyName,
    issuerAddress: params.partner.address,
    issuerInvoiceNumber: params.partner.invoiceRegistrationNo,
    customerName: params.tenantName,
    customerCode: params.tenantCode,
    planLabel: params.planLabel,
    // 顧客向け帳票には売価のみ記載し、仕入と粗利は構造上含めない
    sellingPriceYen: Math.max(0, Math.round(params.sellingPriceYen)),
    taxNote: "税別",
  };
}
