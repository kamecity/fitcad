import type { CadEntity, CadLayer, PrintColorMode } from "./types";

export interface PrintColorModeOption {
  value: PrintColorMode;
  label: string;
  shortLabel: string;
  description: string;
  recommended?: boolean;
}

export const PRINT_COLOR_MODE_OPTIONS: PrintColorModeOption[] = [
  {
    value: "color_adjusted",
    label: "カラー（白背景向け補正）",
    shortLabel: "カラー補正",
    description:
      "元の色味を活かしつつ、白や黄色など白紙で読みにくい明色を濃色へ自動補正して出力します（画面表示色には非影響）。",
    recommended: true,
  },
  {
    value: "monochrome",
    label: "モノクロ（黒）",
    shortLabel: "モノクロ",
    description:
      "図形・文字・寸法・図面枠をすべて黒（#000000）で出力します。",
  },
  {
    value: "original",
    label: "そのまま（元の色）",
    shortLabel: "元の色",
    description:
      "図形およびレイヤーに設定された元の色を補正せずそのまま出力します。",
  },
];

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export function parseCssColorToRgb(color: string): RgbColor | null {
  const s = color.trim().toLowerCase();
  if (s.startsWith("#")) {
    const hex = s.slice(1);
    if (hex.length === 3) {
      const r = Number.parseInt(hex[0] + hex[0], 16);
      const g = Number.parseInt(hex[1] + hex[1], 16);
      const b = Number.parseInt(hex[2] + hex[2], 16);
      if ([r, g, b].every(Number.isFinite)) return { r, g, b };
      return null;
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = Number.parseInt(hex.slice(0, 2), 16);
      const g = Number.parseInt(hex.slice(2, 4), 16);
      const b = Number.parseInt(hex.slice(4, 6), 16);
      if ([r, g, b].every(Number.isFinite)) return { r, g, b };
      return null;
    }
    return null;
  }

  const rgbMatch = s.match(
    /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/
  );
  if (rgbMatch) {
    const r = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[1]))));
    const g = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[2]))));
    const b = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[3]))));
    if ([r, g, b].every(Number.isFinite)) return { r, g, b };
  }
  return null;
}

function rgbToHex({ r, g, b }: RgbColor): string {
  const to2 = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${to2(r)}${to2(g)}${to2(b)}`;
}

function srgbChannelToLinear(c255: number): number {
  const c = Math.max(0, Math.min(1, c255 / 255));
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function computeRelativeLuminance(rgb: RgbColor): number {
  return (
    0.2126 * srgbChannelToLinear(rgb.r) +
    0.7152 * srgbChannelToLinear(rgb.g) +
    0.0722 * srgbChannelToLinear(rgb.b)
  );
}

export function computeContrastOnWhite(rgb: RgbColor): number {
  const l = computeRelativeLuminance(rgb);
  return 1.05 / (l + 0.05);
}

function rgbToHsl({ r, g, b }: RgbColor): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (d > 1e-6) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
        break;
      case gn:
        h = ((bn - rn) / d + 2) * 60;
        break;
      default:
        h = ((rn - gn) / d + 4) * 60;
        break;
    }
  }
  return { h, s, l };
}

function hslToRgb(h: number, s: number, l: number): RgbColor {
  const hn = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = l - c / 2;
  let rp = 0;
  let gp = 0;
  let bp = 0;

  if (hn < 60) {
    rp = c;
    gp = x;
  } else if (hn < 120) {
    rp = x;
    gp = c;
  } else if (hn < 180) {
    gp = c;
    bp = x;
  } else if (hn < 240) {
    gp = x;
    bp = c;
  } else if (hn < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }

  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  };
}

/**
 * 白紙背景（印刷・PDF）で明色（白・黄・シアン・黄緑など）が消えないよう
 * 色相を保ちつつ WCAG 4.5:1 以上の視認性を持つ濃色へ自動補正する
 */
export function adjustColorForWhitePaper(rawColor: string): string {
  const rgb = parseCssColorToRgb(rawColor);
  if (!rgb) return rawColor;

  const y = (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
  const hsl = rgbToHsl(rgb);

  // 1. 無彩色〜低彩度（白・淡グレー等）
  if (hsl.s < 0.14) {
    if (hsl.l >= 0.85) return "#000000";
    if (hsl.l >= 0.62) return "#334155";
    return rgbToHex(rgb);
  }

  // 2. 明色・高輝度有彩色を白背景向け濃色へ補正
  if (y > 0.5 || hsl.l > 0.5 || computeContrastOnWhite(rgb) < 4.5) {
    let targetH = hsl.h;
    let targetS = hsl.s;
    let targetL = hsl.l;

    if (hsl.h >= 38 && hsl.h <= 72) {
      // 黄色系 -> 濃茶・アンバー系
      targetH = 38 + (hsl.h - 38) * 0.18;
      targetS = Math.max(hsl.s, 0.78);
      targetL = Math.min(hsl.l, 0.3);
    } else if (hsl.h > 72 && hsl.h <= 148) {
      // 黄緑・明るい緑系 -> 深緑系
      targetS = Math.max(hsl.s, 0.68);
      targetL = Math.min(hsl.l, 0.28);
    } else if (hsl.h > 148 && hsl.h <= 205) {
      // 明るいシアン・水色系 -> 濃ティール・濃紺系
      targetS = Math.max(hsl.s, 0.75);
      targetL = Math.min(hsl.l, 0.3);
    } else if (hsl.h > 205 && hsl.h <= 255) {
      // 明るい青系 -> 濃コバルト系
      targetS = Math.max(hsl.s, 0.65);
      targetL = Math.min(hsl.l, 0.36);
    } else {
      // マゼンタ・ピンク・橙赤系 -> 濃クリムゾン・濃マゼンタ系
      targetS = Math.max(hsl.s, 0.68);
      targetL = Math.min(hsl.l, 0.36);
    }

    let candidate = hslToRgb(targetH, targetS, targetL);
    // 緑・黄緑などで相対輝度がまだ高い場合は WCAG 4.5:1 を満たすまで明度を引き下げる
    while (computeContrastOnWhite(candidate) < 4.5 && targetL > 0.08) {
      targetL = Math.max(0.08, targetL - 0.02);
      candidate = hslToRgb(targetH, targetS, targetL);
    }
    return rgbToHex(candidate);
  }

  // 既に十分濃くコントラストがある色はそのまま維持
  return rgbToHex(rgb);
}

/**
 * 印刷・PDF出力時のエンティティ（および文字・寸法）色をカラーモードに応じて解決する
 * 画面表示（resolveEntityDisplayColor）とは完全に分離される
 */
export function resolveEntityPrintColor(
  ent: CadEntity,
  layer: CadLayer | undefined,
  mode: PrintColorMode
): string {
  const raw =
    ent.color === "BYLAYER" || !ent.color
      ? layer?.color || "#0f172a"
      : ent.color;

  if (mode === "monochrome") return "#000000";
  if (mode === "original") return raw;
  return adjustColorForWhitePaper(raw);
}
