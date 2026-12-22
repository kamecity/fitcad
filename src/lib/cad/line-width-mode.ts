export type LineWidthDisplayMode = "thin" | "standard" | "bold";

export const LINE_WIDTH_MODE_STORAGE_KEY = "fitcad_line_width_mode";

export interface LineWidthModeSpec {
  label: string;
  scale: number;
  minPx: number;
  maxPx: number;
}

/**
 * 画面表示用のベース線幅モード定義（印刷・PDF・DXF/JWW出力の実寸線幅には非適用）
 */
export const LINE_WIDTH_MODE_CONFIG: Record<
  LineWidthDisplayMode,
  LineWidthModeSpec
> = {
  thin: {
    label: "細線",
    scale: 0.48,
    minPx: 0.55,
    maxPx: 1.35,
  },
  standard: {
    label: "標準",
    scale: 1.0,
    minPx: 1.0,
    maxPx: 4.0,
  },
  bold: {
    label: "太め",
    scale: 1.65,
    minPx: 1.8,
    maxPx: 6.0,
  },
};

export function isLineWidthDisplayMode(
  value: unknown
): value is LineWidthDisplayMode {
  return value === "thin" || value === "standard" || value === "bold";
}

/**
 * localStorage 未保存時の端末別自動初期値（PC幅 >= 1024px: 細線、タブレット・スマホ幅: 標準）
 */
export function detectDefaultLineWidthMode(): LineWidthDisplayMode {
  if (typeof window === "undefined") {
    return "standard";
  }
  return window.innerWidth >= 1024 ? "thin" : "standard";
}

/**
 * 端末固有の localStorage 上書き値を読み込む（未設定・不正値は null）
 */
export function readLineWidthModeOverride(): LineWidthDisplayMode | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(LINE_WIDTH_MODE_STORAGE_KEY);
    return isLineWidthDisplayMode(raw) ? raw : null;
  } catch {
    return null;
  }
}

/**
 * 実効的な表示線幅モード（上書き値優先、未設定時は端末自動初期値）
 */
export function getEffectiveLineWidthMode(): LineWidthDisplayMode {
  return readLineWidthModeOverride() ?? detectDefaultLineWidthMode();
}

/**
 * 端末固有の localStorage 上書き値を保存または削除（null で端末既定へリセット）
 */
export function saveLineWidthModeOverride(
  mode: LineWidthDisplayMode | null
): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    if (mode === null) {
      window.localStorage.removeItem(LINE_WIDTH_MODE_STORAGE_KEY);
    } else {
      window.localStorage.setItem(LINE_WIDTH_MODE_STORAGE_KEY, mode);
    }
  } catch {
    // ignore storage quota/privacy restrictions
  }
}

/**
 * 図形・レイヤー基準線幅から画面表示用ピクセル線幅を算出する
 * mode 未指定（印刷・PDF出力ルート）の場合は baseWidth をそのまま返す
 */
export function resolveDisplayLineWidth(
  baseWidth: number,
  mode?: LineWidthDisplayMode
): number {
  if (!mode) {
    return baseWidth;
  }
  const cfg = LINE_WIDTH_MODE_CONFIG[mode];
  return Math.max(cfg.minPx, Math.min(cfg.maxPx, baseWidth * cfg.scale));
}
