import type { PlanCode } from "@prisma/client";
import { getPlanDefinition } from "@/lib/plans";

export type UnifiedPlanCode =
  | "CORP_FREE"
  | "CORP_MINI"
  | "CORP_BASIC"
  | "CORP_STANDARD"
  | "CORP_PRO"
  | "PERSONAL_MAX";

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
    maxDrawings: 5,
    maxDbMb: 10,
    maxUsers: 1,
    clashCheckMonthlyLimit: 5,
  },
  CORP_MINI: {
    maxDrawings: 30,
    maxDbMb: 512,
    maxUsers: 1,
    clashCheckMonthlyLimit: null,
  },
  CORP_BASIC: {
    maxDrawings: 200,
    maxDbMb: 5120,
    maxUsers: 2,
    clashCheckMonthlyLimit: null,
  },
  CORP_STANDARD: {
    maxDrawings: 2000,
    maxDbMb: 51200,
    maxUsers: 10,
    clashCheckMonthlyLimit: null,
  },
  CORP_PRO: {
    maxDrawings: 9000,
    maxDbMb: 102400,
    maxUsers: 30,
    clashCheckMonthlyLimit: null,
  },
  PERSONAL_MAX: {
    maxDrawings: 25000,
    maxDbMb: 204800,
    maxUsers: 50,
    clashCheckMonthlyLimit: null,
  },
};

export interface SysadminPlanOption {
  code: UnifiedPlanCode;
  label: string;
  kana: string;
}

/**
 * システム管理画面（/sysadmin）専用の統一6プラン選択肢。
 * 英語メイン（Free / Personal / Basic / Team / Pro / Enterprise）＋サブ表記カタカナを定義。
 * 旧名称（Trial → Free、Mini → Personal）は normalizeSysadminPlanCode で整合変換する。
 */
export const SYSADMIN_PLAN_OPTIONS: SysadminPlanOption[] = [
  { code: "CORP_FREE", label: "Free", kana: "フリー" },
  { code: "CORP_MINI", label: "Personal", kana: "パーソナル" },
  { code: "CORP_BASIC", label: "Basic", kana: "ベーシック" },
  { code: "CORP_STANDARD", label: "Team", kana: "チーム" },
  { code: "CORP_PRO", label: "Pro", kana: "プロ" },
  { code: "PERSONAL_MAX", label: "Enterprise", kana: "エンタープライズ" },
];

export const ALL_UNIFIED_PLAN_CODES: UnifiedPlanCode[] = [
  "CORP_FREE",
  "CORP_MINI",
  "CORP_BASIC",
  "CORP_STANDARD",
  "CORP_PRO",
  "PERSONAL_MAX",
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
    case "CORP_STANDARD":
      return ["CORP_STANDARD"];
    case "CORP_PRO":
      return ["CORP_PRO", "PERSONAL_PRO"];
    case "PERSONAL_MAX":
      return ["PERSONAL_MAX"];
  }
}

export function normalizeSysadminPlanCode(
  planCode?: PlanCode | string | null
): UnifiedPlanCode {
  switch (planCode) {
    case "PERSONAL_FREE":
    case "CORP_FREE":
    case "Trial":
    case "trial":
    case "Free":
    case "free":
      return "CORP_FREE";
    case "PERSONAL_MINI":
    case "CORP_MINI":
    case "PERSONAL_ADFREE":
    case "Mini":
    case "mini":
    case "Personal":
    case "personal":
      return "CORP_MINI";
    case "PERSONAL_BASIC":
    case "CORP_BASIC":
    case "Basic":
    case "basic":
      return "CORP_BASIC";
    case "CORP_STANDARD":
    case "Team":
    case "team":
      return "CORP_STANDARD";
    case "PERSONAL_PRO":
    case "CORP_PRO":
    case "Pro":
    case "pro":
      return "CORP_PRO";
    case "PERSONAL_MAX":
    case "Enterprise":
    case "enterprise":
      return "PERSONAL_MAX";
    default:
      return "CORP_FREE";
  }
}

export function getSysadminPlanLabel(planCode?: PlanCode | string | null): string {
  switch (normalizeSysadminPlanCode(planCode)) {
    case "CORP_FREE":
      return "Free";
    case "CORP_MINI":
      return "Personal";
    case "CORP_BASIC":
      return "Basic";
    case "CORP_STANDARD":
      return "Team";
    case "CORP_PRO":
      return "Pro";
    case "PERSONAL_MAX":
      return "Enterprise";
    default:
      return getPlanDefinition(planCode).name;
  }
}

export function getSysadminPlanKana(planCode?: PlanCode | string | null): string {
  switch (normalizeSysadminPlanCode(planCode)) {
    case "CORP_FREE":
      return "フリー";
    case "CORP_MINI":
      return "パーソナル";
    case "CORP_BASIC":
      return "ベーシック";
    case "CORP_STANDARD":
      return "チーム";
    case "CORP_PRO":
      return "プロ";
    case "PERSONAL_MAX":
      return "エンタープライズ";
  }
}

export function formatSysadminPlanWithKana(
  planCode?: PlanCode | string | null
): string {
  return `${getSysadminPlanLabel(planCode)}（${getSysadminPlanKana(planCode)}）`;
}
