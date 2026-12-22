import {
  PAPER_DIMENSIONS_MM,
  type CadDocument,
  type PaperSize,
} from "./types";
import { getEntityBoundingBox } from "./geometry";

export const A_SERIES_PAPERS_ASC: readonly PaperSize[] = [
  "A4",
  "A3",
  "A2",
  "A1",
];

export const STANDARD_ARCH_SCALES: readonly {
  label: string;
  denom: number;
}[] = [
  { label: "1:10", denom: 10 },
  { label: "1:20", denom: 20 },
  { label: "1:30", denom: 30 },
  { label: "1:50", denom: 50 },
  { label: "1:100", denom: 100 },
  { label: "1:200", denom: 200 },
  { label: "1:500", denom: 500 },
];

export interface PaperScaleAnalysis {
  hasEntities: boolean;
  worldWidthMm: number;
  worldHeightMm: number;
  // 1) 用紙サイズ選択時 → 推奨縮尺・比率
  selectedPaper: PaperSize;
  usablePaperWidthMm: number;
  usablePaperHeightMm: number;
  exactMinDenomForPaper: number;
  recommendedScaleForPaper: string | null; // null if > 1:500 (fit recommended)
  recommendedRatioLabelForPaper: string;
  // 2) 縮尺選択時 → 必要用紙サイズ・はみ出し有無
  selectedScale: string;
  selectedScaleDenom: number;
  requiredPaperWidthMm: number;
  requiredPaperHeightMm: number;
  fitsSelectedPaper: boolean;
  overflowWidthMm: number;
  overflowHeightMm: number;
  recommendedPaperForScale: PaperSize | null; // null if even A1 overflows
  scaleStatusMessage: string;
}

/**
 * A系横長（√2:1）用紙における実質描画可能領域（外枠マージン20mm＋下端帯状表題欄分を控除）を返す
 */
export function getUsableASeriesLandscapeMm(
  paperSize: PaperSize,
  includeTitleFrame = true
): { widthMm: number; heightMm: number } {
  const spec = PAPER_DIMENSIONS_MM[paperSize] || PAPER_DIMENSIONS_MM.A3;
  const marginTotalMm = 20;
  const titleStripMm = includeTitleFrame ? 12 : 0;
  return {
    widthMm: Math.max(40, spec.longMm - marginTotalMm),
    heightMm: Math.max(30, spec.shortMm - marginTotalMm - titleStripMm),
  };
}

/**
 * 図面の実寸バウンディングボックス（1:1 mm）をもとに、
 * 「用紙サイズ → 推奨縮尺」と「縮尺 → 推奨用紙サイズ＆はみ出し判定」を双方向に算出する。
 */
export function analyzePaperAndScale(
  doc: CadDocument,
  selectedPaper: PaperSize,
  selectedScale: string,
  includeTitleFrame = true
): PaperScaleAnalysis {
  const visibleLayerIds = new Set(
    doc.layers.filter((l) => l.visible).map((l) => l.id)
  );
  const visibleEntities = doc.entities.filter((e) =>
    visibleLayerIds.has(e.layerId)
  );

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const ent of visibleEntities) {
    const bb = getEntityBoundingBox(ent);
    if (bb.minX < minX) minX = bb.minX;
    if (bb.minY < minY) minY = bb.minY;
    if (bb.maxX > maxX) maxX = bb.maxX;
    if (bb.maxY > maxY) maxY = bb.maxY;
  }

  const hasEntities =
    visibleEntities.length > 0 &&
    Number.isFinite(minX) &&
    Number.isFinite(maxX);

  // 図形がある場合: 図形外接矩形に4%の余裕を見込む / 白紙時: 10,000×7,000mm 基準
  const rawW = hasEntities ? Math.max(100, (maxX - minX) * 1.04) : 10000;
  const rawH = hasEntities ? Math.max(100, (maxY - minY) * 1.04) : 7000;

  const worldWidthMm = Math.round(rawW);
  const worldHeightMm = Math.round(rawH);

  // Direction 1: Selected Paper -> Recommended Scale
  const usable = getUsableASeriesLandscapeMm(selectedPaper, includeTitleFrame);
  const exactDenomRaw = Math.max(
    rawW / usable.widthMm,
    rawH / usable.heightMm
  );
  const exactMinDenomForPaper = Math.max(1, Math.ceil(exactDenomRaw));

  const matchedScale = STANDARD_ARCH_SCALES.find(
    (s) => s.denom >= exactDenomRaw
  );
  const recommendedScaleForPaper = matchedScale ? matchedScale.label : null;
  const recommendedRatioLabelForPaper = matchedScale
    ? `${matchedScale.label}（実測下限 約 1:${exactMinDenomForPaper}）`
    : `用紙にフィット推奨（実測 約 1:${exactMinDenomForPaper}）`;

  // Direction 2: Selected Scale -> Required A-Series Paper & Overflow Status
  const selectedScaleDenom = Math.max(
    1,
    Number(selectedScale.split(":")[1]) || 100
  );
  const reqW = rawW / selectedScaleDenom;
  const reqH = rawH / selectedScaleDenom;
  const requiredPaperWidthMm = Math.ceil(reqW);
  const requiredPaperHeightMm = Math.ceil(reqH);

  const fitsSelectedPaper =
    reqW <= usable.widthMm + 0.5 && reqH <= usable.heightMm + 0.5;
  const overflowWidthMm = Math.max(0, Math.ceil(reqW - usable.widthMm));
  const overflowHeightMm = Math.max(0, Math.ceil(reqH - usable.heightMm));

  let recommendedPaperForScale: PaperSize | null = null;
  for (const candidate of A_SERIES_PAPERS_ASC) {
    const candidateUsable = getUsableASeriesLandscapeMm(
      candidate,
      includeTitleFrame
    );
    if (
      reqW <= candidateUsable.widthMm + 0.5 &&
      reqH <= candidateUsable.heightMm + 0.5
    ) {
      recommendedPaperForScale = candidate;
      break;
    }
  }

  let scaleStatusMessage: string;
  if (fitsSelectedPaper) {
    scaleStatusMessage = `${selectedPaper}（${selectedScale}）に収まります（必要描画領域 ${requiredPaperWidthMm}×${requiredPaperHeightMm} mm${
      recommendedPaperForScale && recommendedPaperForScale !== selectedPaper
        ? ` / 最小収容用紙: ${recommendedPaperForScale}`
        : ""
    }）`;
  } else if (recommendedPaperForScale) {
    scaleStatusMessage = `${selectedPaper}だと収まらないため ${recommendedPaperForScale}推奨（必要描画領域 ${requiredPaperWidthMm}×${requiredPaperHeightMm} mm / はみ出し 横${overflowWidthMm}mm 縦${overflowHeightMm}mm）`;
  } else {
    scaleStatusMessage = `A1でも収まりません（必要描画領域 ${requiredPaperWidthMm}×${requiredPaperHeightMm} mm）。縮尺を縮小するか「用紙にフィット」を選択してください。`;
  }

  return {
    hasEntities,
    worldWidthMm,
    worldHeightMm,
    selectedPaper,
    usablePaperWidthMm: usable.widthMm,
    usablePaperHeightMm: usable.heightMm,
    exactMinDenomForPaper,
    recommendedScaleForPaper,
    recommendedRatioLabelForPaper,
    selectedScale,
    selectedScaleDenom,
    requiredPaperWidthMm,
    requiredPaperHeightMm,
    fitsSelectedPaper,
    overflowWidthMm,
    overflowHeightMm,
    recommendedPaperForScale,
    scaleStatusMessage,
  };
}
