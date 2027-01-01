import type { PlanCode } from "@prisma/client";
import { getPlanDefinition } from "@/lib/plans";
import {
  normalizeSysadminPlanCode,
  type UnifiedPlanCode,
} from "@/lib/sysadmin-plans";

export type ContractPaymentMethod = "card" | "invoice";
export type ContractBillingCycle = "month_end" | "day_20" | "contract_date";
export type ContractApplyTiming = "immediate" | "next_cycle";

export type DiscountKind = "none" | "amount" | "percent";
export type DiscountDurationType = "forever" | "months" | "until_date";

export interface TenantDiscountConfig {
  kind: DiscountKind;
  value: number;
  durationType: DiscountDurationType;
  durationMonths: number | null;
  startedAt: string | null;
  expiresAt: string | null;
  reason: string;
}

export interface TenantPartnerContractConfig {
  partnerId: string | null;
  wholesaleOverrideYen: number | null;
  invoiceIssuanceEnabled: boolean;
  linkedAt: string | null;
}

export interface ContractPricingBreakdown {
  listPriceYen: number;
  discountActive: boolean;
  discountAmountYen: number;
  customerPriceYen: number; // 売価（顧客向け請求ベース金額）
  wholesaleRatePct: number | null;
  wholesaleOverrideYen: number | null;
  wholesaleCostYen: number | null; // 仕入（運営支払額）
  grossProfitYen: number | null; // 差額（粗利）
}

export const DEFAULT_DISCOUNT_CONFIG: TenantDiscountConfig = {
  kind: "none",
  value: 0,
  durationType: "forever",
  durationMonths: null,
  startedAt: null,
  expiresAt: null,
  reason: "",
};

export const DEFAULT_PARTNER_CONTRACT_CONFIG: TenantPartnerContractConfig = {
  partnerId: null,
  wholesaleOverrideYen: null,
  invoiceIssuanceEnabled: false,
  linkedAt: null,
};

export const CONTRACT_PAYMENT_LABELS: Record<ContractPaymentMethod, string> = {
  card: "クレジットカード（Stripe）",
  invoice: "請求書払い（銀行振込）",
};

export const CONTRACT_PAYMENT_SHORT_LABELS: Record<
  ContractPaymentMethod,
  string
> = {
  card: "カード",
  invoice: "請求書",
};

export const CONTRACT_BILLING_CYCLE_LABELS: Record<
  ContractBillingCycle,
  string
> = {
  month_end: "月末締め",
  day_20: "20日締め",
  contract_date: "契約日基準",
};

export const CONTRACT_APPLY_TIMING_LABELS: Record<ContractApplyTiming, string> = {
  immediate: "即時適用（日割り調整あり）",
  next_cycle: "次回更新日から適用",
};

export interface ContractSnapshot {
  planCode: UnifiedPlanCode;
  monthlyPriceYen: number;
  customMonthlyPriceYen: number | null;
  paymentMethod: ContractPaymentMethod;
  billingCycle: ContractBillingCycle;
}

export interface ContractAuditLogEntry {
  id: string;
  changedAt: string;
  changedBy: string;
  applyTiming: ContractApplyTiming;
  customerNotifiedConfirmed: boolean;
  memo: string;
  stripeSynced: boolean;
  stripePriceId: string | null;
  before: ContractSnapshot;
  after: ContractSnapshot;
}

export interface PendingContractChange {
  requestedAt: string;
  requestedBy: string;
  memo: string;
  target: ContractSnapshot;
}

export interface TenantContractConfig {
  customMonthlyPriceYen: number | null;
  paymentMethod: ContractPaymentMethod;
  billingCycle: ContractBillingCycle;
  discount: TenantDiscountConfig;
  partnerContract: TenantPartnerContractConfig;
  pendingChange: PendingContractChange | null;
  auditLogs: ContractAuditLogEntry[];
}

export function resolveStandardMonthlyYen(
  planCode?: PlanCode | string | null
): number {
  const unified = normalizeSysadminPlanCode(planCode);
  switch (unified) {
    case "CORP_FREE":
      return 0;
    case "CORP_MINI":
      return 300;
    case "CORP_BASIC":
      return getPlanDefinition("CORP_BASIC").monthlyPriceYen || 0;
    case "CORP_STANDARD":
      return getPlanDefinition("CORP_STANDARD").monthlyPriceYen || 0;
    case "CORP_PRO":
      return getPlanDefinition("CORP_PRO").monthlyPriceYen || 0;
    case "PERSONAL_MAX":
      return getPlanDefinition("PERSONAL_MAX").monthlyPriceYen || 0;
  }
}

export function resolveEffectiveMonthlyYen(
  planCode: PlanCode | string | null | undefined,
  customMonthlyPriceYen: number | null | undefined
): number {
  if (
    typeof customMonthlyPriceYen === "number" &&
    Number.isFinite(customMonthlyPriceYen) &&
    customMonthlyPriceYen >= 0
  ) {
    return Math.round(customMonthlyPriceYen);
  }
  return resolveStandardMonthlyYen(planCode);
}

export function isDiscountCurrentlyActive(
  discount: TenantDiscountConfig | null | undefined,
  now: Date = new Date()
): boolean {
  if (!discount || discount.kind === "none" || discount.value <= 0) {
    return false;
  }
  if (discount.durationType === "forever") {
    return true;
  }
  if (discount.durationType === "until_date") {
    if (!discount.expiresAt) return true;
    const end = new Date(discount.expiresAt);
    if (Number.isNaN(end.getTime())) return true;
    // Include the entire expiry calendar day (UTC end-of-day tolerance if YYYY-MM-DD)
    const endMs =
      discount.expiresAt.length === 10
        ? end.getTime() + 24 * 60 * 60 * 1000 - 1
        : end.getTime();
    return now.getTime() <= endMs;
  }
  if (discount.durationType === "months") {
    if (!discount.durationMonths || discount.durationMonths <= 0) return false;
    if (!discount.startedAt) return true;
    const start = new Date(discount.startedAt);
    if (Number.isNaN(start.getTime())) return true;
    const end = new Date(start);
    end.setMonth(end.getMonth() + discount.durationMonths);
    return now.getTime() <= end.getTime();
  }
  return false;
}

export function calculateContractPricingBreakdown(params: {
  listPriceYen: number;
  discount?: TenantDiscountConfig | null;
  wholesaleRatePct?: number | null;
  wholesaleOverrideYen?: number | null;
  now?: Date;
}): ContractPricingBreakdown {
  const listPriceYen = Math.max(0, Math.round(params.listPriceYen || 0));
  const discountActive = isDiscountCurrentlyActive(params.discount, params.now);

  let discountAmountYen = 0;
  if (discountActive && params.discount) {
    if (params.discount.kind === "amount") {
      discountAmountYen = Math.min(
        listPriceYen,
        Math.max(0, Math.round(params.discount.value))
      );
    } else if (params.discount.kind === "percent") {
      const pct = Math.min(100, Math.max(0, params.discount.value));
      discountAmountYen = Math.min(
        listPriceYen,
        Math.round((listPriceYen * pct) / 100)
      );
    }
  }

  const customerPriceYen = Math.max(0, listPriceYen - discountAmountYen);
  const hasOverride =
    typeof params.wholesaleOverrideYen === "number" &&
    Number.isFinite(params.wholesaleOverrideYen) &&
    params.wholesaleOverrideYen >= 0;
  const wholesaleOverrideYen = hasOverride
    ? Math.round(params.wholesaleOverrideYen as number)
    : null;
  const wholesaleRatePct =
    typeof params.wholesaleRatePct === "number" &&
    Number.isFinite(params.wholesaleRatePct) &&
    params.wholesaleRatePct >= 0
      ? params.wholesaleRatePct
      : null;

  let wholesaleCostYen: number | null = null;
  if (wholesaleOverrideYen !== null) {
    wholesaleCostYen = wholesaleOverrideYen;
  } else if (wholesaleRatePct !== null) {
    wholesaleCostYen = Math.round((customerPriceYen * wholesaleRatePct) / 100);
  }

  const grossProfitYen =
    wholesaleCostYen !== null ? customerPriceYen - wholesaleCostYen : null;

  return {
    listPriceYen,
    discountActive,
    discountAmountYen,
    customerPriceYen,
    wholesaleRatePct,
    wholesaleOverrideYen,
    wholesaleCostYen,
    grossProfitYen,
  };
}

export function isContractPriceIncrease(
  beforeMonthlyYen: number,
  afterMonthlyYen: number
): boolean {
  return afterMonthlyYen > beforeMonthlyYen;
}

function isPaymentMethod(v: unknown): v is ContractPaymentMethod {
  return v === "card" || v === "invoice";
}

function isBillingCycle(v: unknown): v is ContractBillingCycle {
  return v === "month_end" || v === "day_20" || v === "contract_date";
}

export function sanitizeDiscountConfig(raw: unknown): TenantDiscountConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_DISCOUNT_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  const kind: DiscountKind =
    obj.kind === "amount" || obj.kind === "percent" ? obj.kind : "none";
  const value =
    typeof obj.value === "number" && Number.isFinite(obj.value) && obj.value >= 0
      ? kind === "percent"
        ? Math.min(100, obj.value)
        : Math.round(obj.value)
      : 0;
  const durationType: DiscountDurationType =
    obj.durationType === "months" || obj.durationType === "until_date"
      ? obj.durationType
      : "forever";
  const durationMonths =
    durationType === "months" &&
    typeof obj.durationMonths === "number" &&
    Number.isFinite(obj.durationMonths) &&
    obj.durationMonths >= 1
      ? Math.floor(obj.durationMonths)
      : null;
  const startedAt =
    typeof obj.startedAt === "string" && obj.startedAt.trim()
      ? obj.startedAt.trim()
      : null;
  const expiresAt =
    durationType === "until_date" &&
    typeof obj.expiresAt === "string" &&
    obj.expiresAt.trim()
      ? obj.expiresAt.trim()
      : null;
  const reason =
    typeof obj.reason === "string" ? obj.reason.trim().slice(0, 300) : "";

  return {
    kind,
    value,
    durationType,
    durationMonths,
    startedAt,
    expiresAt,
    reason,
  };
}

export function sanitizePartnerContractConfig(
  raw: unknown
): TenantPartnerContractConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_PARTNER_CONTRACT_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  const partnerId =
    typeof obj.partnerId === "string" && obj.partnerId.trim()
      ? obj.partnerId.trim()
      : null;
  const wholesaleOverrideYen =
    typeof obj.wholesaleOverrideYen === "number" &&
    Number.isFinite(obj.wholesaleOverrideYen) &&
    obj.wholesaleOverrideYen >= 0
      ? Math.round(obj.wholesaleOverrideYen)
      : null;
  const invoiceIssuanceEnabled = obj.invoiceIssuanceEnabled === true;
  const linkedAt =
    typeof obj.linkedAt === "string" && obj.linkedAt.trim()
      ? obj.linkedAt.trim()
      : null;

  return {
    partnerId,
    wholesaleOverrideYen,
    invoiceIssuanceEnabled,
    linkedAt,
  };
}

export function readTenantContractConfig(
  featureFlags: unknown
): TenantContractConfig {
  const root =
    featureFlags && typeof featureFlags === "object" && !Array.isArray(featureFlags)
      ? (featureFlags as Record<string, unknown>)
      : {};
  const raw =
    root.contractBilling &&
    typeof root.contractBilling === "object" &&
    !Array.isArray(root.contractBilling)
      ? (root.contractBilling as Record<string, unknown>)
      : {};

  const customMonthlyPriceYen =
    typeof raw.customMonthlyPriceYen === "number" &&
    Number.isFinite(raw.customMonthlyPriceYen) &&
    raw.customMonthlyPriceYen >= 0
      ? Math.round(raw.customMonthlyPriceYen)
      : null;

  const paymentMethod: ContractPaymentMethod = isPaymentMethod(raw.paymentMethod)
    ? raw.paymentMethod
    : "card";

  const billingCycle: ContractBillingCycle = isBillingCycle(raw.billingCycle)
    ? raw.billingCycle
    : "month_end";

  const discount = sanitizeDiscountConfig(raw.discount);
  const partnerContract = sanitizePartnerContractConfig(raw.partnerContract);

  const pendingRaw =
    raw.pendingChange && typeof raw.pendingChange === "object"
      ? (raw.pendingChange as PendingContractChange)
      : null;

  const auditLogs = Array.isArray(raw.auditLogs)
    ? (raw.auditLogs as ContractAuditLogEntry[]).slice(0, 50)
    : [];

  return {
    customMonthlyPriceYen,
    paymentMethod,
    billingCycle,
    discount,
    partnerContract,
    pendingChange: pendingRaw,
    auditLogs,
  };
}

export function formatYen(amount: number): string {
  return `¥${Math.round(amount).toLocaleString("ja-JP")}`;
}
