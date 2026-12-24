/**
 * 特定商取引法に基づく表記・利用規約・プライバシーポリシー共通の事業者情報定数
 * 環境変数（NEXT_PUBLIC_LEGAL_*）が設定されている場合はそちらを優先し、
 * Stripe 本番審査前後の電話番号・住所詳細などの差し替えを1箇所で完結できるようにする。
 */
export interface LegalMerchantInfo {
  serviceName: string;
  publicUrl: string;
  sellerName: string;
  representativeName: string;
  postalCode: string;
  address: string;
  contactEmail: string;
  contactPhone: string;
  businessHours: string;
  effectiveDate: string;
}

export const LEGAL_INFO: LegalMerchantInfo = {
  serviceName: "FitCAD（フィットキャド）",
  publicUrl: process.env.NEXT_PUBLIC_PUBLIC_ORIGIN || "https://fitcad.app",
  sellerName: process.env.NEXT_PUBLIC_LEGAL_SELLER_NAME || "大井企画",
  representativeName:
    process.env.NEXT_PUBLIC_LEGAL_REPRESENTATIVE || "亀井 良介",
  postalCode: process.env.NEXT_PUBLIC_LEGAL_POSTAL_CODE || "〒140-0014",
  address:
    process.env.NEXT_PUBLIC_LEGAL_ADDRESS ||
    "東京都品川区大井（詳細所在地は消費者からの請求があり次第、遅滞なく電子メールにて開示いたします）",
  contactEmail:
    process.env.NEXT_PUBLIC_LEGAL_EMAIL || "support@fitcad.app",
  contactPhone:
    process.env.NEXT_PUBLIC_LEGAL_PHONE ||
    "消費者からの請求があり次第、遅滞なく電子メールにて開示いたします",
  businessHours:
    "平日 10:00〜17:00（土日祝日および年末年始を除く / 個別サポートは大手法人契約を除きFAQおよび自動操作マニュアル対応）",
  effectiveDate: "2026年12月22日",
};

export interface LegalNoticeConfig {
  sellerName: string;
  representativeName: string;
  postalCode: string;
  address: string;
  contactPhone: string;
  businessHours: string;
  contactEmail: string;
  serviceName: string;
  publicUrl: string;
  additionalFees: string;
  paymentMethods: string;
  paymentTiming: string;
  deliveryTiming: string;
  cancellationPolicy: string;
  supportPolicy: string;
  operatingEnvironment: string;
  effectiveDate: string;
}

export const DEFAULT_LEGAL_NOTICE: LegalNoticeConfig = {
  sellerName: LEGAL_INFO.sellerName,
  representativeName: LEGAL_INFO.representativeName,
  postalCode: LEGAL_INFO.postalCode,
  address: LEGAL_INFO.address,
  contactPhone: LEGAL_INFO.contactPhone,
  businessHours: LEGAL_INFO.businessHours,
  contactEmail: LEGAL_INFO.contactEmail,
  serviceName: LEGAL_INFO.serviceName,
  publicUrl: LEGAL_INFO.publicUrl,
  additionalFees:
    "本サービスの閲覧および利用に伴うインターネット接続料金、通信費用はお客様のご負担となります。法人年額プランで銀行振込を選択された場合の振込手数料はお客様のご負担となります。",
  paymentMethods:
    "クレジットカード決済（決済代行: Stripe, Inc.）\n銀行振込（年額契約のみ）",
  paymentTiming:
    "クレジットカード決済: 有料プラン申込時に初回決済が行われ、以降は契約周期（毎月または毎年）の更新日に自動決済されます。法人プランで契約期間中にユーザー数を増減した場合は Stripe により自動で日割り精算されます。\n銀行振込: お申込時に発行される専用振込先口座へ指定期日までにお振込みください（前払い）。入金確認後に自動消込されます。",
  deliveryTiming:
    "クレジットカード決済完了後（銀行振込の場合は入金消込完了後）、直ちに対象ワークスペースへ契約プランの機能および利用上限が反映されご利用いただけます。",
  cancellationPolicy:
    "クラウドサービス（SaaS）の性質上、決済完了後のキャンセルおよび既に経過、決済済みの契約期間に対する日割り返金、返品はお受けしておりません。\n解約手続きは、ログイン後の「契約設定」（個人契約）または「管理画面」（法人契約）からいつでも実行できます。解約手続きを行った場合でも現在の契約期間満了日まで有料プランの機能を継続してご利用いただけ、次回更新日以降の請求は発生せず自動的に無料プランへ移行します。",
  supportPolicy:
    "個別サポートは大手法人契約を除き非対応となっております（FAQおよび自動操作マニュアル、AIガイド対応のみ）。",
  operatingEnvironment:
    "最新版の Google Chrome、Microsoft Edge、Safari（Windows / macOS / iPadOS / Android / iOS、最新の標準Web機能が有効なブラウザ環境、ならびに Google アカウント認証が利用可能なネットワーク環境）",
  effectiveDate: LEGAL_INFO.effectiveDate,
};

function pickNonEmptyString(val: unknown, fallback: string): string {
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return fallback;
}

export function normalizeLegalNoticeConfig(raw: unknown): LegalNoticeConfig {
  const src =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  return {
    sellerName: pickNonEmptyString(src.sellerName, DEFAULT_LEGAL_NOTICE.sellerName),
    representativeName: pickNonEmptyString(
      src.representativeName,
      DEFAULT_LEGAL_NOTICE.representativeName
    ),
    postalCode: pickNonEmptyString(src.postalCode, DEFAULT_LEGAL_NOTICE.postalCode),
    address: pickNonEmptyString(src.address, DEFAULT_LEGAL_NOTICE.address),
    contactPhone: pickNonEmptyString(
      src.contactPhone,
      DEFAULT_LEGAL_NOTICE.contactPhone
    ),
    businessHours: pickNonEmptyString(
      src.businessHours,
      DEFAULT_LEGAL_NOTICE.businessHours
    ),
    contactEmail: pickNonEmptyString(
      src.contactEmail,
      DEFAULT_LEGAL_NOTICE.contactEmail
    ),
    serviceName: pickNonEmptyString(
      src.serviceName,
      DEFAULT_LEGAL_NOTICE.serviceName
    ),
    publicUrl: pickNonEmptyString(src.publicUrl, DEFAULT_LEGAL_NOTICE.publicUrl),
    additionalFees: pickNonEmptyString(
      src.additionalFees,
      DEFAULT_LEGAL_NOTICE.additionalFees
    ),
    paymentMethods: pickNonEmptyString(
      src.paymentMethods,
      DEFAULT_LEGAL_NOTICE.paymentMethods
    )
      .replace(
        /銀行振込（法人年額契約のみ\s*\/\s*Stripe\s*バーチャル口座）/g,
        "銀行振込（年額契約のみ）"
      )
      .replace(/\s*\/\s*Stripe\s*バーチャル口座/g, ""),
    paymentTiming: pickNonEmptyString(
      src.paymentTiming,
      DEFAULT_LEGAL_NOTICE.paymentTiming
    ),
    deliveryTiming: pickNonEmptyString(
      src.deliveryTiming,
      DEFAULT_LEGAL_NOTICE.deliveryTiming
    ),
    cancellationPolicy: pickNonEmptyString(
      src.cancellationPolicy,
      DEFAULT_LEGAL_NOTICE.cancellationPolicy
    ),
    supportPolicy: pickNonEmptyString(
      src.supportPolicy,
      DEFAULT_LEGAL_NOTICE.supportPolicy
    ),
    operatingEnvironment: pickNonEmptyString(
      src.operatingEnvironment,
      DEFAULT_LEGAL_NOTICE.operatingEnvironment
    ).replace(
      /Canvas 2D および Web Worker が有効なブラウザ環境/g,
      "最新の標準Web機能が有効なブラウザ環境"
    ),
    effectiveDate: pickNonEmptyString(
      src.effectiveDate,
      DEFAULT_LEGAL_NOTICE.effectiveDate
    ),
  };
}
