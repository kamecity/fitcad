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
    "平日 10:00〜17:00（土日祝日および年末年始を除く / 個別サポートは大手法人契約を除きFAQ・自動操作マニュアル対応）",
  effectiveDate: "2026年12月22日",
};
