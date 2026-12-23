import type { PlanCode } from "@prisma/client";
import { getPlanDefinition } from "@/lib/plans";
import {
  normalizeSysadminPlanCode,
  type UnifiedPlanCode,
} from "@/lib/sysadmin-plans";

export type ContractPaymentMethod = "card" | "invoice";
export type ContractBillingCycle = "month_end" | "day_20" | "contract_date";
export type ContractApplyTiming = "immediate" | "next_cycle";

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
    case "CORP_PRO":
      return getPlanDefinition("CORP_PRO").monthlyPriceYen || 0;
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
    pendingChange: pendingRaw,
    auditLogs,
  };
}

export function formatYen(amount: number): string {
  return `${Math.round(amount).toLocaleString("ja-JP")}円`;
}
