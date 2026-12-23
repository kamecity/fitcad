import type { PlanCode, TenantType } from "@prisma/client";
import { getPlanDefinition } from "@/lib/plans";

export interface SysadminPlanOption {
  code: PlanCode;
  label: string;
  tenantType: TenantType;
}

/**
 * システム管理画面（/sysadmin）専用のプラン選択肢・内部参照価格ラベル。
 * 公開サイトおよびテナント向け画面の JS バンドルに非公開価格（300円等）を含めないよう、
 * src/lib/plans.ts から完全分離して管理する。
 */
export const SYSADMIN_PLAN_OPTIONS: Record<TenantType, SysadminPlanOption[]> = {
  CORPORATE: [
    { code: "CORP_FREE", label: "法人無料トライアル", tenantType: "CORPORATE" },
    { code: "CORP_MINI", label: "法人Mini（月額300円 / 非公開価格）", tenantType: "CORPORATE" },
    { code: "CORP_BASIC", label: "法人Basic", tenantType: "CORPORATE" },
    { code: "CORP_PRO", label: "法人Pro", tenantType: "CORPORATE" },
  ],
  PERSONAL: [
    { code: "PERSONAL_FREE", label: "個人無料", tenantType: "PERSONAL" },
    { code: "PERSONAL_MINI", label: "個人Mini（月額300円 / 非公開価格）", tenantType: "PERSONAL" },
    { code: "PERSONAL_BASIC", label: "個人Basic", tenantType: "PERSONAL" },
    { code: "PERSONAL_PRO", label: "個人Pro", tenantType: "PERSONAL" },
  ],
};

export function getSysadminPlanLabel(planCode?: PlanCode | string | null): string {
  if (planCode === "CORP_MINI") return "法人Mini（月額300円 / 非公開価格）";
  if (planCode === "PERSONAL_MINI") return "個人Mini（月額300円 / 非公開価格）";
  return getPlanDefinition(planCode).name;
}
