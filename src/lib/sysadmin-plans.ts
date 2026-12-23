import type { PlanCode } from "@prisma/client";
import { getPlanDefinition } from "@/lib/plans";

export type UnifiedPlanCode =
  | "CORP_FREE"
  | "CORP_MINI"
  | "CORP_BASIC"
  | "CORP_PRO";

export interface UnifiedPlanQuotaDefault {
  maxDrawings: number;
  maxDbMb: number;
  maxUsers: number;
  clashCheckMonthlyLimit: number | null;
}

export const DEFAULT_UNIFIED_PLAN_QUOTAS: Record<
  UnifiedPlanCode,
  UnifiedPlanQuotaDefault
> = {
  CORP_FREE: {
    maxDrawings: 10,
    maxDbMb: 10,
    maxUsers: 2,
    clashCheckMonthlyLimit: 5,
  },
  CORP_MINI: {
    maxDrawings: 1000,
    maxDbMb: 5120,
    maxUsers: 2,
    clashCheckMonthlyLimit: null,
  },
  CORP_BASIC: {
    maxDrawings: 10000,
    maxDbMb: 51200,
    maxUsers: 2,
    clashCheckMonthlyLimit: null,
  },
  CORP_PRO: {
    maxDrawings: 50000,
    maxDbMb: 102400,
    maxUsers: 2,
    clashCheckMonthlyLimit: null,
  },
};

export interface SysadminPlanOption {
  code: UnifiedPlanCode;
  label: string;
}

/**
 * システム管理画面（/sysadmin）専用の統一4プラン選択肢。
 * 法人と個人の区分および価格表記を含めず、4プラン名のみで表示する。
 */
export const SYSADMIN_PLAN_OPTIONS: SysadminPlanOption[] = [
  { code: "CORP_FREE", label: "無料トライアル" },
  { code: "CORP_MINI", label: "Mini" },
  { code: "CORP_BASIC", label: "Basic" },
  { code: "CORP_PRO", label: "Pro" },
];

export function expandUnifiedPlanToPlanCodes(
  unified: UnifiedPlanCode
): PlanCode[] {
  switch (unified) {
    case "CORP_FREE":
      return ["CORP_FREE", "PERSONAL_FREE"];
    case "CORP_MINI":
      return ["CORP_MINI", "PERSONAL_MINI", "PERSONAL_ADFREE"];
    case "CORP_BASIC":
      return ["CORP_BASIC", "PERSONAL_BASIC"];
    case "CORP_PRO":
      return ["CORP_PRO", "PERSONAL_PRO", "PERSONAL_MAX", "CORP_STANDARD"];
  }
}

export function normalizeSysadminPlanCode(
  planCode?: PlanCode | string | null
): UnifiedPlanCode {
  switch (planCode) {
    case "PERSONAL_FREE":
    case "CORP_FREE":
      return "CORP_FREE";
    case "PERSONAL_MINI":
    case "CORP_MINI":
    case "PERSONAL_ADFREE":
      return "CORP_MINI";
    case "PERSONAL_BASIC":
    case "CORP_BASIC":
      return "CORP_BASIC";
    case "PERSONAL_PRO":
    case "CORP_PRO":
    case "PERSONAL_MAX":
    case "CORP_STANDARD":
      return "CORP_PRO";
    default:
      return "CORP_FREE";
  }
}

export function getSysadminPlanLabel(planCode?: PlanCode | string | null): string {
  switch (planCode) {
    case "PERSONAL_FREE":
    case "CORP_FREE":
      return "無料トライアル";
    case "PERSONAL_MINI":
    case "CORP_MINI":
      return "Mini";
    case "PERSONAL_BASIC":
    case "CORP_BASIC":
      return "Basic";
    case "PERSONAL_PRO":
    case "CORP_PRO":
      return "Pro";
    default:
      return getPlanDefinition(planCode).name;
  }
}
