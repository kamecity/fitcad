import type {
  MembershipRole,
  PlanCode,
  PlanType,
  TenantRole,
  TenantType,
} from "@prisma/client";

export type FourPlanCategory =
  | "PERSONAL_FREE"
  | "PERSONAL_PAID"
  | "CORP_FREE"
  | "CORP_PAID";

export const FOUR_CATEGORY_LABELS: Record<FourPlanCategory, string> = {
  PERSONAL_FREE: "個人無料",
  PERSONAL_PAID: "個人有料",
  CORP_FREE: "法人無料",
  CORP_PAID: "法人有料",
};

export const SELF_SERVICE_SUPPORT_POLICY_TEXT =
  "個別サポートは大手法人契約を除き非対応となっております（FAQおよび自動操作マニュアル・AIガイド対応のみ）。";

/**
 * 当面の間、価格表示と有料プラン（個人有料・法人プラン）の新規申込を停止し、
 * 無料ユーザー（PERSONAL_FREE: 10図面 / 10MB）のみ受け入れるフラグ。
 * 将来の有料プラン提供開始時は false に切り替えるだけで既存定義・課金UIを再開可能。
 */
export const PAID_PLANS_COMING_SOON = true;

export const PAID_PLANS_COMING_SOON_MESSAGE = "現在、有料プランは準備中です";

export function isPubliclyAvailablePlan(planCode?: PlanCode | string | null): boolean {
  const def = getPlanDefinition(planCode);
  if (!def.isPublic || def.hiddenFromTenantAdmin) {
    return false;
  }
  if (PAID_PLANS_COMING_SOON) {
    return planCode === "PERSONAL_FREE";
  }
  return true;
}

export function getTenantFacingPlanDisplay(planCode?: PlanCode | string | null): {
  displayName: string;
  summary: string;
  isHiddenPlan: boolean;
} {
  const def = getPlanDefinition(planCode);
  if (def.hiddenFromTenantAdmin || !def.isPublic) {
    return {
      displayName: "契約中プラン",
      summary: "現在ご契約中の専用プランでご利用いただいています（広告非表示）。",
      isHiddenPlan: true,
    };
  }
  return {
    displayName: def.name,
    summary: def.summary,
    isHiddenPlan: false,
  };
}

export function getPublicPlanPriceDisplay(plan: PlanDefinition): string {
  if (plan.code === "PERSONAL_FREE") {
    return PAID_PLANS_COMING_SOON ? "無料" : plan.priceLabel;
  }
  if (PAID_PLANS_COMING_SOON || !plan.isPublic || plan.hiddenFromTenantAdmin) {
    return "準備中（近日公開）";
  }
  return plan.priceLabel;
}

export interface PlanDefinition {
  code: PlanCode;
  tenantType: TenantType;
  legacyPlanType: PlanType;
  category: FourPlanCategory;
  name: string;
  sysadminLabel?: string;
  isPublic: boolean;
  hiddenFromTenantAdmin: boolean;
  priceLabel: string;
  monthlyPriceYen: number;
  annualPriceYen?: number;
  isPaid: boolean;
  isAdHidden: boolean;
  clashCheckMonthlyLimit: number | null; // null = 無制限
  defaultMaxDrawings: number;
  defaultStorageLimitMb: number;
  defaultModelLimit: number;
  defaultSeatLimit: number;
  allowsBankTransferAnnual: boolean;
  stripePriceEnvKey?: string;
  stripeAnnualPriceEnvKey?: string;
  summary: string;
}

export const PLAN_DEFINITIONS: Record<PlanCode, PlanDefinition> = {
  PERSONAL_FREE: {
    code: "PERSONAL_FREE",
    tenantType: "PERSONAL",
    legacyPlanType: "PERSONAL_FREE",
    category: "PERSONAL_FREE",
    name: "個人無料",
    isPublic: true,
    hiddenFromTenantAdmin: false,
    priceLabel: "月額 0円",
    monthlyPriceYen: 0,
    isPaid: false,
    isAdHidden: false,
    clashCheckMonthlyLimit: 5,
    defaultMaxDrawings: 10,
    defaultStorageLimitMb: 10,
    defaultModelLimit: 3,
    defaultSeatLimit: 1,
    allowsBankTransferAnnual: false,
    summary: "広告あり / 干渉チェック月5回 / 図面10枚・10MB上限",
  },
  PERSONAL_MINI: {
    code: "PERSONAL_MINI",
    tenantType: "PERSONAL",
    legacyPlanType: "PERSONAL_PAID",
    category: "PERSONAL_PAID",
    name: "個人Mini",
    sysadminLabel: "個人Mini（月額300円 / 非公開）",
    isPublic: false,
    hiddenFromTenantAdmin: true,
    priceLabel: "月額 300円（税別 / 非公開）",
    monthlyPriceYen: 300,
    isPaid: true,
    isAdHidden: true,
    clashCheckMonthlyLimit: 30,
    defaultMaxDrawings: 100,
    defaultStorageLimitMb: 500,
    defaultModelLimit: 10,
    defaultSeatLimit: 2,
    allowsBankTransferAnnual: false,
    summary: "広告非表示 / 2ユーザースタート / 非公開プラン",
  },
  PERSONAL_BASIC: {
    code: "PERSONAL_BASIC",
    tenantType: "PERSONAL",
    legacyPlanType: "PERSONAL_PAID",
    category: "PERSONAL_PAID",
    name: "個人Basic",
    isPublic: true,
    hiddenFromTenantAdmin: false,
    priceLabel: "準備中（近日公開）",
    monthlyPriceYen: 0,
    isPaid: true,
    isAdHidden: true,
    clashCheckMonthlyLimit: null,
    defaultMaxDrawings: 1000,
    defaultStorageLimitMb: 5120,
    defaultModelLimit: 50,
    defaultSeatLimit: 1,
    allowsBankTransferAnnual: false,
    summary: "広告なし / 干渉チェック無制限 / 図面1,000枚・5GB上限",
  },
  PERSONAL_ADFREE: {
    code: "PERSONAL_ADFREE",
    tenantType: "PERSONAL",
    legacyPlanType: "PERSONAL_FREE",
    category: "PERSONAL_PAID",
    name: "個人広告非表示（Ad-Free）",
    isPublic: true,
    hiddenFromTenantAdmin: false,
    priceLabel: "月額 110円（税込）",
    monthlyPriceYen: 110,
    isPaid: true,
    isAdHidden: true,
    clashCheckMonthlyLimit: 5,
    defaultMaxDrawings: 10,
    defaultStorageLimitMb: 10,
    defaultModelLimit: 3,
    defaultSeatLimit: 1,
    allowsBankTransferAnnual: false,
    stripePriceEnvKey: "STRIPE_PRICE_PERSONAL_ADFREE",
    summary: "広告なし / クォータ（図面10枚・10MB）・干渉チェック月5回は無料枠と同一",
  },
  PERSONAL_PRO: {
    code: "PERSONAL_PRO",
    tenantType: "PERSONAL",
    legacyPlanType: "PERSONAL_PAID",
    category: "PERSONAL_PAID",
    name: "個人Pro",
    isPublic: true,
    hiddenFromTenantAdmin: false,
    priceLabel: "月額 1,480円（税込）",
    monthlyPriceYen: 1480,
    isPaid: true,
    isAdHidden: true,
    clashCheckMonthlyLimit: null,
    defaultMaxDrawings: 5000,
    defaultStorageLimitMb: 20480,
    defaultModelLimit: 200,
    defaultSeatLimit: 1,
    allowsBankTransferAnnual: false,
    stripePriceEnvKey: "STRIPE_PRICE_PERSONAL_PRO",
    summary: "広告なし / 干渉チェック無制限 / 大クォータ（5,000枚・20GB）・QR共有フル利用",
  },
  PERSONAL_MAX: {
    code: "PERSONAL_MAX",
    tenantType: "PERSONAL",
    legacyPlanType: "PERSONAL_PAID",
    category: "PERSONAL_PAID",
    name: "個人上位（Max）",
    isPublic: true,
    hiddenFromTenantAdmin: false,
    priceLabel: "月額 3,980円（税込）",
    monthlyPriceYen: 3980,
    isPaid: true,
    isAdHidden: true,
    clashCheckMonthlyLimit: null,
    defaultMaxDrawings: 5000,
    defaultStorageLimitMb: 20480,
    defaultModelLimit: 200,
    defaultSeatLimit: 1,
    allowsBankTransferAnnual: false,
    stripePriceEnvKey: "STRIPE_PRICE_PERSONAL_MAX",
    summary: "広告なし / 干渉チェック無制限 / 大クォータ（5,000枚・20GB）・大量図面向け",
  },
  CORP_FREE: {
    code: "CORP_FREE",
    tenantType: "CORPORATE",
    legacyPlanType: "CORPORATE_FREE",
    category: "CORP_FREE",
    name: "法人無料トライアル",
    isPublic: true,
    hiddenFromTenantAdmin: false,
    priceLabel: "月額 0円（最大3名）",
    monthlyPriceYen: 0,
    isPaid: false,
    isAdHidden: false,
    clashCheckMonthlyLimit: 5,
    defaultMaxDrawings: 100,
    defaultStorageLimitMb: 500,
    defaultModelLimit: 5,
    defaultSeatLimit: 3,
    allowsBankTransferAnnual: false,
    summary: "広告あり / 干渉チェック月5回 / 最大3名・極小クォータ（100枚・500MB）",
  },
  CORP_MINI: {
    code: "CORP_MINI",
    tenantType: "CORPORATE",
    legacyPlanType: "CORPORATE_PAID",
    category: "CORP_PAID",
    name: "法人Mini",
    sysadminLabel: "法人Mini（月額300円 / 非公開）",
    isPublic: false,
    hiddenFromTenantAdmin: true,
    priceLabel: "月額 300円（税別 / 非公開）",
    monthlyPriceYen: 300,
    isPaid: true,
    isAdHidden: true,
    clashCheckMonthlyLimit: null,
    defaultMaxDrawings: 1000,
    defaultStorageLimitMb: 5120,
    defaultModelLimit: 50,
    defaultSeatLimit: 2,
    allowsBankTransferAnnual: true,
    summary: "広告非表示 / 2ユーザースタート / 非公開プラン",
  },
  CORP_BASIC: {
    code: "CORP_BASIC",
    tenantType: "CORPORATE",
    legacyPlanType: "CORPORATE_PAID",
    category: "CORP_PAID",
    name: "法人Basic",
    isPublic: true,
    hiddenFromTenantAdmin: false,
    priceLabel: "準備中（近日公開）",
    monthlyPriceYen: 0,
    isPaid: true,
    isAdHidden: true,
    clashCheckMonthlyLimit: null,
    defaultMaxDrawings: 10000,
    defaultStorageLimitMb: 51200,
    defaultModelLimit: 200,
    defaultSeatLimit: 15,
    allowsBankTransferAnnual: true,
    summary: "広告なし / 干渉チェック無制限 / 図面10,000枚・50GB上限",
  },
  CORP_PRO: {
    code: "CORP_PRO",
    tenantType: "CORPORATE",
    legacyPlanType: "CORPORATE_PAID",
    category: "CORP_PAID",
    name: "法人Pro",
    isPublic: true,
    hiddenFromTenantAdmin: false,
    priceLabel: "準備中（近日公開）",
    monthlyPriceYen: 0,
    isPaid: true,
    isAdHidden: true,
    clashCheckMonthlyLimit: null,
    defaultMaxDrawings: 50000,
    defaultStorageLimitMb: 102400,
    defaultModelLimit: 500,
    defaultSeatLimit: 50,
    allowsBankTransferAnnual: true,
    summary: "広告なし / 干渉チェック無制限 / 図面50,000枚・100GB上限",
  },
  CORP_STANDARD: {
    code: "CORP_STANDARD",
    tenantType: "CORPORATE",
    legacyPlanType: "CORPORATE_PAID",
    category: "CORP_PAID",
    name: "法人スタンダード（ユーザー数課金）",
    isPublic: true,
    hiddenFromTenantAdmin: false,
    priceLabel: "1ユーザー 月額 2,200円（税込）",
    monthlyPriceYen: 2200,
    annualPriceYen: 24000,
    isPaid: true,
    isAdHidden: true,
    clashCheckMonthlyLimit: null,
    defaultMaxDrawings: 50000,
    defaultStorageLimitMb: 102400,
    defaultModelLimit: 500,
    defaultSeatLimit: 5,
    allowsBankTransferAnnual: true,
    stripePriceEnvKey: "STRIPE_PRICE_CORP_STANDARD_MONTHLY",
    stripeAnnualPriceEnvKey: "STRIPE_PRICE_CORP_STANDARD_ANNUAL",
    summary: "広告なし / 干渉チェック無制限 / ユーザー数増減で自動日割り・年額銀行振込対応",
  },
};

export interface SysadminPlanOption {
  code: PlanCode;
  label: string;
  tenantType: TenantType;
}

export const SYSADMIN_PLAN_OPTIONS: Record<TenantType, SysadminPlanOption[]> = {
  CORPORATE: [
    { code: "CORP_FREE", label: "法人無料トライアル", tenantType: "CORPORATE" },
    { code: "CORP_MINI", label: "法人Mini（月額300円 / 非公開）", tenantType: "CORPORATE" },
    { code: "CORP_BASIC", label: "法人Basic", tenantType: "CORPORATE" },
    { code: "CORP_PRO", label: "法人Pro", tenantType: "CORPORATE" },
  ],
  PERSONAL: [
    { code: "PERSONAL_FREE", label: "個人無料", tenantType: "PERSONAL" },
    { code: "PERSONAL_MINI", label: "個人Mini（月額300円 / 非公開）", tenantType: "PERSONAL" },
    { code: "PERSONAL_BASIC", label: "個人Basic", tenantType: "PERSONAL" },
    { code: "PERSONAL_PRO", label: "個人Pro", tenantType: "PERSONAL" },
  ],
};

export function getPlanDefinition(planCode?: PlanCode | string | null): PlanDefinition {
  if (planCode && planCode in PLAN_DEFINITIONS) {
    return PLAN_DEFINITIONS[planCode as PlanCode];
  }
  return PLAN_DEFINITIONS.PERSONAL_FREE;
}

export function resolveFourCategory(
  tenantType: TenantType | string,
  planCode: PlanCode | string
): FourPlanCategory {
  const def = getPlanDefinition(planCode);
  if (tenantType === "CORPORATE") {
    return def.isPaid ? "CORP_PAID" : "CORP_FREE";
  }
  return def.isPaid ? "PERSONAL_PAID" : "PERSONAL_FREE";
}

export function mapMembershipRoleToTenantRole(role: MembershipRole): TenantRole {
  if (role === "OWNER" || role === "ADMIN") return "ADMIN_AND_USER";
  return "CAD_USER";
}

export function mapTenantRoleToMembershipRole(role: TenantRole): MembershipRole {
  if (role === "ADMIN_AND_USER") return "OWNER";
  if (role === "ADMIN_ONLY") return "ADMIN";
  return "MEMBER";
}

export function getCurrentJstMonthKey(now = new Date()): string {
  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const y = jst.getUTCFullYear();
  const m = String(jst.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}
