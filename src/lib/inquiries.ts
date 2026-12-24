export const INQUIRY_CATEGORY_OPTIONS = [
  { value: "GENERAL", label: "サービス全般" },
  { value: "BILLING", label: "料金とご契約" },
  { value: "BUG", label: "不具合のご報告" },
  { value: "CORPORATE", label: "法人導入のご相談" },
  { value: "LEGAL_DISCLOSURE", label: "特定商取引法に基づく開示請求" },
  { value: "OTHER", label: "その他" },
] as const;

export type InquiryCategoryValue =
  (typeof INQUIRY_CATEGORY_OPTIONS)[number]["value"];

export type InquiryStatusValue = "OPEN" | "IN_PROGRESS" | "CLOSED";

export const INQUIRY_STATUS_LABELS: Record<InquiryStatusValue, string> = {
  OPEN: "未対応",
  IN_PROGRESS: "対応中",
  CLOSED: "完了",
};

export const INQUIRY_STATUS_BADGE_CLASSES: Record<InquiryStatusValue, string> = {
  OPEN: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300",
  IN_PROGRESS: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  CLOSED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
};

export function getInquiryCategoryLabel(code: string): string {
  const found = INQUIRY_CATEGORY_OPTIONS.find((o) => o.value === code);
  return found ? found.label : "その他";
}

export function isValidInquiryCategory(val: string): val is InquiryCategoryValue {
  return INQUIRY_CATEGORY_OPTIONS.some((o) => o.value === val);
}

export function isValidInquiryStatus(val: string): val is InquiryStatusValue {
  return val === "OPEN" || val === "IN_PROGRESS" || val === "CLOSED";
}
