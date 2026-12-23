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
  kana: string;
}

/**
 * システム管理画面（/sysadmin）専用の統一4プラン選択肢。
 * 英語メイン（Trial / Mini / Basic / Pro）＋サブ表記カタカナを定義し、
 * 法人と個人の区分および価格表記を含めない。
 */
export const SYSADMIN_PLAN_OPTIONS: SysadminPlanOption[] = [
  { code: "CORP_FREE", label: "Trial", kana: "トライアル" },
  { code: "CORP_MINI", label: "Mini", kana: "ミニ" },
  { code: "CORP_BASIC", label: "Basic", kana: "ベーシック" },
  { code: "CORP_PRO", label: "Pro", kana: "プロ" },
];

export const ALL_UNIFIED_PLAN_CODES: UnifiedPlanCode[] = [
  "CORP_FREE",
  "CORP_MINI",
  "CORP_BASIC",
  "CORP_PRO",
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
  switch (normalizeSysadminPlanCode(planCode)) {
    case "CORP_FREE":
      return "Trial";
    case "CORP_MINI":
      return "Mini";
    case "CORP_BASIC":
      return "Basic";
    case "CORP_PRO":
      return "Pro";
    default:
      return getPlanDefinition(planCode).name;
  }
}

export function getSysadminPlanKana(planCode?: PlanCode | string | null): string {
  switch (normalizeSysadminPlanCode(planCode)) {
    case "CORP_FREE":
      return "トライアル";
    case "CORP_MINI":
      return "ミニ";
    case "CORP_BASIC":
      return "ベーシック";
    case "CORP_PRO":
      return "プロ";
  }
}

export function formatSysadminPlanWithKana(
  planCode?: PlanCode | string | null
): string {
  return `${getSysadminPlanLabel(planCode)}（${getSysadminPlanKana(planCode)}）`;
}
