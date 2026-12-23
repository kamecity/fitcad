import type { PlanCode } from "@prisma/client";
import { getPlanDefinition } from "@/lib/plans";

export interface SysadminPlanOption {
  code: PlanCode;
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

export function normalizeSysadminPlanCode(
  planCode?: PlanCode | string | null
): PlanCode {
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
