export type UiFontSizePercent = 100 | 108 | 116 | 125 | 135;

export const FONT_SIZE_STORAGE_KEY = "fitcad_font_size_percent";
export const DEFAULT_FONT_SIZE_PERCENT: UiFontSizePercent = 100;

export interface FontSizeOption {
  level: 1 | 2 | 3 | 4 | 5;
  percent: UiFontSizePercent;
  label: string;
  description: string;
}

export const FONT_SIZE_OPTIONS: readonly FontSizeOption[] = [
  { level: 1, percent: 100, label: "標準", description: "100%（現在のサイズ）" },
  { level: 2, percent: 108, label: "少し大きめ", description: "108%" },
  { level: 3, percent: 116, label: "大きめ", description: "116%" },
  { level: 4, percent: 125, label: "かなり大きめ", description: "125%" },
  { level: 5, percent: 135, label: "最大", description: "135%" },
] as const;

const VALID_FONT_SIZES = new Set<number>([100, 108, 116, 125, 135]);

export function isUiFontSizePercent(value: unknown): value is UiFontSizePercent {
  if (typeof value === "number") {
    return VALID_FONT_SIZES.has(value);
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    return VALID_FONT_SIZES.has(Number(value.trim()));
  }
  return false;
}

export function normalizeFontSizePercent(value: unknown): UiFontSizePercent {
  if (typeof value === "number" && VALID_FONT_SIZES.has(value)) {
    return value as UiFontSizePercent;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    if (VALID_FONT_SIZES.has(parsed)) {
      return parsed as UiFontSizePercent;
    }
  }
  return DEFAULT_FONT_SIZE_PERCENT;
}

export function readFontSizeFromStorage(): UiFontSizePercent {
  if (typeof window === "undefined") {
    return DEFAULT_FONT_SIZE_PERCENT;
  }
  try {
    return normalizeFontSizePercent(
      window.localStorage.getItem(FONT_SIZE_STORAGE_KEY)
    );
  } catch {
    return DEFAULT_FONT_SIZE_PERCENT;
  }
}

export function saveFontSizeToStorage(percent: UiFontSizePercent): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FONT_SIZE_STORAGE_KEY, String(percent));
  } catch {
    // ignore storage errors
  }
}

export function applyFontSizeToDocument(percent: UiFontSizePercent): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.style.setProperty("--fitcad-font-scale", `${percent}%`);
  root.dataset.fontScale = String(percent);
}
