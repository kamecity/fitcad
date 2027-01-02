import type {
  MembershipRole,
  PlanCode,
  PlanType,
  TenantRole,
  TenantType,
} from "@prisma/client";

import {
  deriveCanonicalPlanFromPlanCode,
  isUserSuspendedInTenant,
  readTenantPlanControl,
  resolveEffectivePlanEntitlements,
  type CanonicalPlanId,
} from "@/lib/plan-entitlements";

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
 * Freeプランはフォルダ・プロジェクト管理が制限されるため 0。
 * Personal以上（および自社無制限オーバーライド）は無制限（null）。
 */
export function getMaxNonWorkProjectsForPlan(
  planCode?: PlanCode | string | null,
  tenant?: {
    planCode?: string | null;
    seatLimit?: number | null;
    quotaMaxDrawings?: number | null;
    featureFlags?: unknown;
  }
): number | null {
  if (tenant) {
    const ent = resolveEffectivePlanEntitlements(tenant);
    return ent.foldersAllowed ? null : 0;
  }
  const canonical = deriveCanonicalPlanFromPlanCode(planCode);
  return canonical === "free" ? 0 : null;
}

export { isUserSuspendedInTenant, readTenantPlanControl };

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
  id: CanonicalPlanId;
  code: PlanCode;
  name: string;
  kana: string;
  priceDisplay: string;
  annualPriceDisplay: string;
  paymentMethodMainLabel: string;
  paymentMethodSubLabel?: string;
  invoicePaymentLabel: string;
  availableNow: boolean;
  initialUsersLabel: string;
  initialEditorsLabel: string;
  editorAddLabel: string;
  cardUsersLabel: string;
  cardFilesLabel: string;
  cardUseCaseLabel: string;
  fileLimitMainLabel: string;
  fileLimitSubLabel?: string;
  fileLimitSummaryLabel: string;
  viewerAddLabel: string;
  adminOnlyUserLabel: string;
  perEditorLimitLabel: string;
  initialTenantTotalLabel: string;
  drawingsAndStorageLabel: string;
  poolManagementLabel: string;
  perUserLimitAllocLabel: string;
  perProjectLimitAllocLabel: string;
  imageInsertLabel: string;
  extraQuotaOptionLabel: string;
  projectLimitLabel: string;
  folderManagementLabel: string;
  memberManageLabel: string;
  forceLogoutFreezeLabel: string;
  googleAuthLabel: string;
  modelShareLabel: string;
  shareManagementLabel: string;
  microsoftAuthLabel: string;
  auditLogLabel: string;
  adsLabel: string;
  useCase: string;
  supportsMultiSiteReview: boolean;
  supportsAdminOnlyUser: boolean;
  optionAddUserLabel: string;
  optionAddStorageLabel: string;
  optionAddModelLabel: string;
}

export const PUBLIC_SHOWCASE_PLANS: PublicShowcasePlan[] = [
  {
    id: "free",
    code: "CORP_FREE",
    name: "Free",
    kana: "フリー",
    priceDisplay: "無料",
    annualPriceDisplay: "—",
    paymentMethodMainLabel: "—",
    invoicePaymentLabel: "—",
    availableNow: true,
    initialUsersLabel: "編集1名",
    initialEditorsLabel: "1名固定",
    editorAddLabel: "—",
    cardUsersLabel: "ユーザー数 1名固定",
    cardFilesLabel: "ファイル数 5件まで",
    cardUseCaseLabel: "機能確認と単体共有の体験向け",
    fileLimitMainLabel: "5件まで",
    fileLimitSummaryLabel: "5件まで",
    viewerAddLabel: "—",
    adminOnlyUserLabel: "—",
    perEditorLimitLabel: "5件",
    initialTenantTotalLabel: "5件",
    drawingsAndStorageLabel: "5件（2Dと3D合算）",
    poolManagementLabel: "—",
    perUserLimitAllocLabel: "—",
    perProjectLimitAllocLabel: "—",
    imageInsertLabel: "—",
    extraQuotaOptionLabel: "—",
    projectLimitLabel: "作業用のみ",
    folderManagementLabel: "—",
    memberManageLabel: "—",
    forceLogoutFreezeLabel: "—",
    googleAuthLabel: "〇",
    modelShareLabel: "—",
    shareManagementLabel: "—",
    microsoftAuthLabel: "—",
    auditLogLabel: "—",
    adsLabel: "あり",
    useCase: "機能確認と単体共有の体験向け",
    supportsMultiSiteReview: false,
    supportsAdminOnlyUser: false,
    optionAddUserLabel: "対象外",
    optionAddStorageLabel: "対象外",
    optionAddModelLabel: "対象外",
  },
  {
    id: "personal",
    code: "PERSONAL_MINI",
    name: "Personal",
    kana: "パーソナル",
    priceDisplay: "準備中",
    annualPriceDisplay: "準備中",
    paymentMethodMainLabel: "カード決済",
    paymentMethodSubLabel: "準備中",
    invoicePaymentLabel: "—",
    availableNow: false,
    initialUsersLabel: "編集1名固定",
    initialEditorsLabel: "1名固定",
    editorAddLabel: "—",
    cardUsersLabel: "ユーザー数 1名固定",
    cardFilesLabel: "ファイル数 30件まで",
    cardUseCaseLabel: "個人実務の図面整理とフォルダ管理向け",
    fileLimitMainLabel: "30件まで",
    fileLimitSummaryLabel: "30件まで",
    viewerAddLabel: "—",
    adminOnlyUserLabel: "—",
    perEditorLimitLabel: "30件",
    initialTenantTotalLabel: "30件",
    drawingsAndStorageLabel: "30件（2Dと3D合算）",
    poolManagementLabel: "—",
    perUserLimitAllocLabel: "—",
    perProjectLimitAllocLabel: "—",
    imageInsertLabel: "〇",
    extraQuotaOptionLabel: "〇（準備中）",
    projectLimitLabel: "無制限",
    folderManagementLabel: "〇",
    memberManageLabel: "—",
    forceLogoutFreezeLabel: "—",
    googleAuthLabel: "〇",
    modelShareLabel: "〇",
    shareManagementLabel: "—",
    microsoftAuthLabel: "—",
    auditLogLabel: "—",
    adsLabel: "なし",
    useCase: "個人実務の図面整理とフォルダ管理向け",
    supportsMultiSiteReview: false,
    supportsAdminOnlyUser: false,
    optionAddUserLabel: "不可",
    optionAddStorageLabel: "〇（準備中）",
    optionAddModelLabel: "準備中",
  },
  {
    id: "basic",
    code: "CORP_BASIC",
    name: "Basic",
    kana: "ベーシック",
    priceDisplay: "準備中",
    annualPriceDisplay: "準備中",
    paymentMethodMainLabel: "カード決済",
    paymentMethodSubLabel: "準備中",
    invoicePaymentLabel: "—",
    availableNow: false,
    initialUsersLabel: "編集2名（追加可）",
    initialEditorsLabel: "2名",
    editorAddLabel: "〇",
    cardUsersLabel: "ユーザー数 2名〜",
    cardFilesLabel: "ファイル数 200件まで（1名追加ごと+100件）",
    cardUseCaseLabel: "少人数チームでの図面共有向け",
    fileLimitMainLabel: "200件まで",
    fileLimitSubLabel: "1名追加ごと+100件",
    fileLimitSummaryLabel: "200件まで（1名追加ごと+100件）",
    viewerAddLabel: "〇",
    adminOnlyUserLabel: "—",
    perEditorLimitLabel: "100件",
    initialTenantTotalLabel: "200件",
    drawingsAndStorageLabel: "200件（2Dと3D合算）",
    poolManagementLabel: "全員で共有",
    perUserLimitAllocLabel: "〇",
    perProjectLimitAllocLabel: "—",
    imageInsertLabel: "〇",
    extraQuotaOptionLabel: "〇（準備中）",
    projectLimitLabel: "無制限",
    folderManagementLabel: "〇",
    memberManageLabel: "〇",
    forceLogoutFreezeLabel: "—",
    googleAuthLabel: "〇",
    modelShareLabel: "〇",
    shareManagementLabel: "—",
    microsoftAuthLabel: "—",
    auditLogLabel: "—",
    adsLabel: "なし",
    useCase: "少人数チームでの図面共有向け",
    supportsMultiSiteReview: true,
    supportsAdminOnlyUser: false,
    optionAddUserLabel: "追加可（準備中）",
    optionAddStorageLabel: "〇（準備中）",
    optionAddModelLabel: "準備中",
  },
  {
    id: "team",
    code: "CORP_STANDARD",
    name: "Team",
    kana: "チーム",
    priceDisplay: "準備中",
    annualPriceDisplay: "準備中",
    paymentMethodMainLabel: "カード決済",
    paymentMethodSubLabel: "準備中",
    invoicePaymentLabel: "—",
    availableNow: false,
    initialUsersLabel: "編集10名（追加可）",
    initialEditorsLabel: "10名",
    editorAddLabel: "〇",
    cardUsersLabel: "ユーザー数 10名〜",
    cardFilesLabel: "ファイル数 2,000件まで（1名追加ごと+200件）",
    cardUseCaseLabel: "ワークスペース運用とアカウント管理向け",
    fileLimitMainLabel: "2,000件まで",
    fileLimitSubLabel: "1名追加ごと+200件",
    fileLimitSummaryLabel: "2,000件まで（1名追加ごと+200件）",
    viewerAddLabel: "〇",
    adminOnlyUserLabel: "1名まで（無料）",
    perEditorLimitLabel: "200件",
    initialTenantTotalLabel: "2,000件",
    drawingsAndStorageLabel: "2,000件（2Dと3D合算）",
    poolManagementLabel: "全員で共有",
    perUserLimitAllocLabel: "〇",
    perProjectLimitAllocLabel: "〇",
    imageInsertLabel: "〇",
    extraQuotaOptionLabel: "〇（準備中）",
    projectLimitLabel: "無制限",
    folderManagementLabel: "〇",
    memberManageLabel: "〇",
    forceLogoutFreezeLabel: "〇",
    googleAuthLabel: "〇",
    modelShareLabel: "〇",
    shareManagementLabel: "〇",
    microsoftAuthLabel: "〇",
    auditLogLabel: "—",
    adsLabel: "なし",
    useCase: "ワークスペース運用とアカウント管理向け",
    supportsMultiSiteReview: true,
    supportsAdminOnlyUser: true,
    optionAddUserLabel: "追加可（準備中）",
    optionAddStorageLabel: "〇（準備中）",
    optionAddModelLabel: "準備中",
  },
  {
    id: "pro",
    code: "CORP_PRO",
    name: "Pro",
    kana: "プロ",
    priceDisplay: "準備中",
    annualPriceDisplay: "準備中",
    paymentMethodMainLabel: "カード決済 / 請求書払い",
    paymentMethodSubLabel: "年額一括で対応予定",
    invoicePaymentLabel: "準備中（年額一括で対応予定）",
    availableNow: false,
    initialUsersLabel: "編集30名（追加可）",
    initialEditorsLabel: "30名",
    editorAddLabel: "〇",
    cardUsersLabel: "ユーザー数 30名〜",
    cardFilesLabel: "ファイル数 9,000件まで（1名追加ごと+300件）",
    cardUseCaseLabel: "大規模運用と監査ログ対応向け",
    fileLimitMainLabel: "9,000件まで",
    fileLimitSubLabel: "1名追加ごと+300件",
    fileLimitSummaryLabel: "9,000件まで（1名追加ごと+300件）",
    viewerAddLabel: "〇",
    adminOnlyUserLabel: "無制限（無料）",
    perEditorLimitLabel: "300件",
    initialTenantTotalLabel: "9,000件",
    drawingsAndStorageLabel: "9,000件（2Dと3D合算）",
    poolManagementLabel: "全員で共有",
    perUserLimitAllocLabel: "〇",
    perProjectLimitAllocLabel: "〇",
    imageInsertLabel: "〇",
    extraQuotaOptionLabel: "〇（準備中）",
    projectLimitLabel: "無制限",
    folderManagementLabel: "〇",
    memberManageLabel: "〇",
    forceLogoutFreezeLabel: "〇",
    googleAuthLabel: "〇",
    modelShareLabel: "〇",
    shareManagementLabel: "〇",
    microsoftAuthLabel: "〇",
    auditLogLabel: "〇",
    adsLabel: "なし",
    useCase: "大規模運用と監査ログ対応向け",
    supportsMultiSiteReview: true,
    supportsAdminOnlyUser: true,
    optionAddUserLabel: "追加可（準備中）",
    optionAddStorageLabel: "〇（準備中）",
    optionAddModelLabel: "準備中",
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
    summary: "広告なし / 利用上限（図面10枚、10MB）と干渉チェック月5回は無料枠と同一",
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
    summary: "広告なし / 干渉チェック無制限 / 大容量上限（5,000枚、20GB）とQR共有フル利用",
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
    summary: "広告なし / 干渉チェック無制限 / 大容量上限（5,000枚、20GB）と大量図面向け",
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
