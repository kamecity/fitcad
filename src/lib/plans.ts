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
  "個別サポートは上位契約を除き非対応となっております（FAQおよび自動操作マニュアル、AIガイド対応のみ）。";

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

/**
 * プラン別の「作業用（work）」を除くプロジェクト作成上限。
 * null は無制限。
 */
export function getMaxNonWorkProjectsForPlan(
  planCode?: PlanCode | string | null
): number | null {
  if (!planCode || planCode === "PERSONAL_FREE" || planCode === "CORP_FREE") {
    return 1;
  }
  return null;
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
  if (
    plan.hidePriceOnPublic ||
    PAID_PLANS_COMING_SOON ||
    !plan.isPublic ||
    plan.hiddenFromTenantAdmin
  ) {
    return "準備中";
  }
  return plan.priceLabel;
}

export interface PlanDefinition {
  code: PlanCode;
  tenantType: TenantType;
  legacyPlanType: PlanType;
  category: FourPlanCategory;
  name: string;
  isPublic: boolean;
  hidePriceOnPublic: boolean;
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

export interface PublicShowcasePlan {
  id: string;
  code: PlanCode;
  name: string;
  kana: string;
  priceDisplay: string;
  availableNow: boolean;
  initialUsersLabel: string;
  drawingsAndStorageLabel: string;
  projectLimitLabel: string;
  adsLabel: string;
  adminOnlyUserLabel: "あり" | "なし";
  useCase: string;
  supportsMultiSiteReview: boolean;
  supportsAdminOnlyUser: boolean;
  optionAddUserLabel: string;
  optionAddStorageLabel: string;
  optionAddModelLabel: string;
}

export const PUBLIC_SHOWCASE_PLANS: PublicShowcasePlan[] = [
  {
    id: "trial",
    code: "PERSONAL_FREE",
    name: "Trial",
    kana: "トライアル",
    priceDisplay: "無料",
    availableNow: true,
    initialUsersLabel: "2ユーザー",
    drawingsAndStorageLabel: "10図面 / 10MB",
    projectLimitLabel: "1",
    adsLabel: "あり",
    adminOnlyUserLabel: "なし",
    useCase: "機能確認や1対1の図面共有とコメント体験",
    supportsMultiSiteReview: false,
    supportsAdminOnlyUser: false,
    optionAddUserLabel: "対象外",
    optionAddStorageLabel: "対象外",
    optionAddModelLabel: "対象外",
  },
  {
    id: "mini",
    code: "CORP_MINI",
    name: "Mini",
    kana: "ミニ",
    priceDisplay: "準備中",
    availableNow: false,
    initialUsersLabel: "2ユーザー",
    drawingsAndStorageLabel: "1,000図面 / 5GB",
    projectLimitLabel: "無制限",
    adsLabel: "なし",
    adminOnlyUserLabel: "なし",
    useCase: "広告なしで実務を回し完了後にダウンロードして削除する使い切り運用",
    supportsMultiSiteReview: false,
    supportsAdminOnlyUser: false,
    optionAddUserLabel: "不可",
    optionAddStorageLabel: "追加可（準備中）",
    optionAddModelLabel: "追加可（準備中）",
  },
  {
    id: "basic",
    code: "CORP_BASIC",
    name: "Basic",
    kana: "ベーシック",
    priceDisplay: "準備中",
    availableNow: false,
    initialUsersLabel: "2ユーザー（追加可）",
    drawingsAndStorageLabel: "10,000図面 / 50GB",
    projectLimitLabel: "無制限",
    adsLabel: "なし",
    adminOnlyUserLabel: "なし",
    useCase:
      "タスク管理（現場での絞り込み）や担当者指定と期限設定およびリビジョン履歴保持",
    supportsMultiSiteReview: true,
    supportsAdminOnlyUser: false,
    optionAddUserLabel: "追加可（準備中）",
    optionAddStorageLabel: "追加可（準備中）",
    optionAddModelLabel: "追加可（準備中）",
  },
  {
    id: "pro",
    code: "CORP_PRO",
    name: "Pro",
    kana: "プロ",
    priceDisplay: "準備中",
    availableNow: false,
    initialUsersLabel: "2ユーザー（追加可）",
    drawingsAndStorageLabel: "50,000図面 / 100GB",
    projectLimitLabel: "無制限",
    adsLabel: "なし",
    adminOnlyUserLabel: "あり",
    useCase:
      "組織や管理向けの運用（Basicの全機能に加えて経理や総務などの管理専用ユーザーあり）",
    supportsMultiSiteReview: true,
    supportsAdminOnlyUser: true,
    optionAddUserLabel: "追加可（準備中）",
    optionAddStorageLabel: "追加可（準備中）",
    optionAddModelLabel: "追加可（準備中）",
  },
];

export const PLAN_DEFINITIONS: Record<PlanCode, PlanDefinition> = {
  PERSONAL_FREE: {
    code: "PERSONAL_FREE",
    tenantType: "PERSONAL",
    legacyPlanType: "PERSONAL_FREE",
    category: "PERSONAL_FREE",
    name: "個人無料",
    isPublic: true,
    hidePriceOnPublic: false,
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
    isPublic: true,
    hidePriceOnPublic: true,
    hiddenFromTenantAdmin: true,
    priceLabel: "準備中",
    monthlyPriceYen: 300,
    isPaid: true,
    isAdHidden: true,
    clashCheckMonthlyLimit: 30,
    defaultMaxDrawings: 100,
    defaultStorageLimitMb: 500,
    defaultModelLimit: 10,
    defaultSeatLimit: 2,
    allowsBankTransferAnnual: false,
    stripePriceEnvKey: "STRIPE_PRICE_PERSONAL_MINI",
    summary: "広告非表示 / 2ユーザースタート",
  },
  PERSONAL_BASIC: {
    code: "PERSONAL_BASIC",
    tenantType: "PERSONAL",
    legacyPlanType: "PERSONAL_PAID",
    category: "PERSONAL_PAID",
    name: "個人Basic",
    isPublic: true,
    hidePriceOnPublic: true,
    hiddenFromTenantAdmin: false,
    priceLabel: "準備中",
    monthlyPriceYen: 0,
    isPaid: true,
    isAdHidden: true,
    clashCheckMonthlyLimit: null,
    defaultMaxDrawings: 1000,
    defaultStorageLimitMb: 5120,
    defaultModelLimit: 50,
    defaultSeatLimit: 1,
    allowsBankTransferAnnual: false,
    stripePriceEnvKey: "STRIPE_PRICE_PERSONAL_BASIC",
    summary: "広告なし / 干渉チェック無制限 / 図面1,000枚・5GB上限",
  },
  PERSONAL_ADFREE: {
    code: "PERSONAL_ADFREE",
    tenantType: "PERSONAL",
    legacyPlanType: "PERSONAL_FREE",
    category: "PERSONAL_PAID",
    name: "個人広告非表示（Ad-Free）",
    isPublic: true,
    hidePriceOnPublic: false,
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
    hidePriceOnPublic: false,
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
    hidePriceOnPublic: false,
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
    hidePriceOnPublic: false,
    hiddenFromTenantAdmin: false,
    priceLabel: "月額 0円（最大2名）",
    monthlyPriceYen: 0,
    isPaid: false,
    isAdHidden: false,
    clashCheckMonthlyLimit: 5,
    defaultMaxDrawings: 10,
    defaultStorageLimitMb: 10,
    defaultModelLimit: 3,
    defaultSeatLimit: 2,
    allowsBankTransferAnnual: false,
    summary: "広告あり / 干渉チェック月5回 / 最大2名・図面10枚・10MB上限",
  },
  CORP_MINI: {
    code: "CORP_MINI",
    tenantType: "CORPORATE",
    legacyPlanType: "CORPORATE_PAID",
    category: "CORP_PAID",
    name: "法人Mini",
    isPublic: true,
    hidePriceOnPublic: true,
    hiddenFromTenantAdmin: true,
    priceLabel: "準備中",
    monthlyPriceYen: 300,
    isPaid: true,
    isAdHidden: true,
    clashCheckMonthlyLimit: null,
    defaultMaxDrawings: 1000,
    defaultStorageLimitMb: 5120,
    defaultModelLimit: 50,
    defaultSeatLimit: 2,
    allowsBankTransferAnnual: true,
    stripePriceEnvKey: "STRIPE_PRICE_CORP_MINI_MONTHLY",
    stripeAnnualPriceEnvKey: "STRIPE_PRICE_CORP_MINI_ANNUAL",
    summary: "広告非表示 / 2ユーザースタート",
  },
  CORP_BASIC: {
    code: "CORP_BASIC",
    tenantType: "CORPORATE",
    legacyPlanType: "CORPORATE_PAID",
    category: "CORP_PAID",
    name: "法人Basic",
    isPublic: true,
    hidePriceOnPublic: true,
    hiddenFromTenantAdmin: false,
    priceLabel: "準備中",
    monthlyPriceYen: 0,
    isPaid: true,
    isAdHidden: true,
    clashCheckMonthlyLimit: null,
    defaultMaxDrawings: 10000,
    defaultStorageLimitMb: 51200,
    defaultModelLimit: 200,
    defaultSeatLimit: 2,
    allowsBankTransferAnnual: true,
    stripePriceEnvKey: "STRIPE_PRICE_CORP_BASIC_MONTHLY",
    stripeAnnualPriceEnvKey: "STRIPE_PRICE_CORP_BASIC_ANNUAL",
    summary: "広告なし / 干渉チェック無制限 / 図面10,000枚・50GB上限",
  },
  CORP_PRO: {
    code: "CORP_PRO",
    tenantType: "CORPORATE",
    legacyPlanType: "CORPORATE_PAID",
    category: "CORP_PAID",
    name: "法人Pro",
    isPublic: true,
    hidePriceOnPublic: true,
    hiddenFromTenantAdmin: false,
    priceLabel: "準備中",
    monthlyPriceYen: 0,
    isPaid: true,
    isAdHidden: true,
    clashCheckMonthlyLimit: null,
    defaultMaxDrawings: 50000,
    defaultStorageLimitMb: 102400,
    defaultModelLimit: 500,
    defaultSeatLimit: 2,
    allowsBankTransferAnnual: true,
    stripePriceEnvKey: "STRIPE_PRICE_CORP_PRO_MONTHLY",
    stripeAnnualPriceEnvKey: "STRIPE_PRICE_CORP_PRO_ANNUAL",
    summary: "広告なし / 干渉チェック無制限 / 図面50,000枚・100GB上限",
  },
  CORP_STANDARD: {
    code: "CORP_STANDARD",
    tenantType: "CORPORATE",
    legacyPlanType: "CORPORATE_PAID",
    category: "CORP_PAID",
    name: "法人スタンダード（ユーザー数課金）",
    isPublic: true,
    hidePriceOnPublic: false,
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
