import {
  getPaperSheetMm,
  type CadDocument,
  type CadEntity,
  type CadLayer,
  type LineStyle,
  type PaperOrientation,
  type PaperSize,
  type Point2D,
  type PrintColorMode,
} from "./types";
import {
  detectLayerInterferences,
  dist2D,
  getEntityBoundingBox,
  getPolygonVertices,
  normalizePositiveArcSweep,
  resolveEntityDisplayColor,
  type BoundingBox2D,
  type SnapCandidate,
} from "./geometry";
import {
  resolveDisplayLineWidth,
  type LineWidthDisplayMode,
} from "./line-width-mode";
import { resolveEntityPrintColor } from "./print-color";
import type { CadSpatialIndex } from "./spatial-index";

const cadImageCache = new Map<string, HTMLImageElement>();

function getCachedCadImage(dataUrl: string): HTMLImageElement | null {
  if (typeof window === "undefined" || !dataUrl) return null;
  const cached = cadImageCache.get(dataUrl);
  if (cached) return cached;
  const img = new window.Image();
  img.src = dataUrl;
  cadImageCache.set(dataUrl, img);
  return img;
}

export interface ViewportTransform {
  panX: number; // screen pixels
  panY: number; // screen pixels
  zoom: number; // pixels per mm
}

export function worldToScreen(pt: Point2D, vp: ViewportTransform): Point2D {
  return {
    x: vp.panX + pt.x * vp.zoom,
    y: vp.panY - pt.y * vp.zoom,
  };
}

export function screenToWorld(pt: Point2D, vp: ViewportTransform): Point2D {
  return {
    x: (pt.x - vp.panX) / vp.zoom,
    y: (vp.panY - pt.y) / vp.zoom,
  };
}

function applyDashPattern(
  ctx: CanvasRenderingContext2D,
  style: LineStyle,
  scale = 1
) {
  if (style === "dashed") {
    ctx.setLineDash([8 * scale, 5 * scale]);
  } else if (style === "center") {
    ctx.setLineDash([14 * scale, 4 * scale, 3 * scale, 4 * scale]);
  } else if (style === "dotted") {
    ctx.setLineDash([2 * scale, 4 * scale]);
  } else {
    ctx.setLineDash([]);
  }
}

export type CommentDisplayMode = "none" | "pins" | "balloons";

export interface OverlayCommentItem {
  id: string;
  pinNo: number;
  worldX: number;
  worldY: number;
  body: string;
  status: "OPEN" | "ANSWERED" | "RESOLVED";
  authorName: string;
  replyCount: number;
}

export interface RenderOptions {
  darkCanvas: boolean;
  selectedIds: Set<string>;
  previewEntity?: CadEntity | null;
  previewEntities?: CadEntity[];
  dynamicRubberBand?: {
    from: Point2D;
    to: Point2D;
  } | null;
  measurePoints?: Point2D[];
  selectionMarquee?: {
    startScreen: Point2D;
    currentScreen: Point2D;
  } | null;
  qrImageElement?: HTMLImageElement | HTMLCanvasElement | null;
  qrBadgeLabel?: string;
  hideBackgroundGrid?: boolean;
  hideClashMarkers?: boolean;
  spatialIndex?: CadSpatialIndex | null;
  skipSelectedHighlightOnBase?: boolean;
  activeSnap?: SnapCandidate | null;
  lineWidthMode?: LineWidthDisplayMode;
  printColorMode?: PrintColorMode;
  overlayComments?: OverlayCommentItem[];
  hoveredCommentId?: string | null;
  activeCommentId?: string | null;
  draggingCommentOverride?: {
    id: string;
    worldX: number;
    worldY: number;
  } | null;
  commentDisplayMode?: CommentDisplayMode;
  showCommentBalloons?: boolean;
  overrideFrameSpec?: {
    enabled: boolean;
    paperSize: PaperSize;
    orientation: PaperOrientation;
    scale: string;
    worldBounds?: { fx: number; fy: number; frameW: number; frameH: number };
  };
}

/**
 * 遠方ノイズ・孤立シンボル等の極端な外れ値を IQR（四分位範囲）で除外し、
 * 図面本体の有効外接矩形（バウンディングボックス）を算出する
 */
export function computeRobustEntityBounds(
  doc: CadDocument
): BoundingBox2D | null {
  const visibleLayers = new Set(
    doc.layers.filter((l) => l.visible).map((l) => l.id)
  );
  const bbs: BoundingBox2D[] = [];
  for (let i = 0; i < doc.entities.length; i++) {
    const e = doc.entities[i];
    if (!visibleLayers.has(e.layerId)) continue;
    const bb = getEntityBoundingBox(e);
    if (
      !Number.isFinite(bb.minX) ||
      !Number.isFinite(bb.minY) ||
      !Number.isFinite(bb.maxX) ||
      !Number.isFinite(bb.maxY)
    ) {
      continue;
    }
    bbs.push(bb);
  }
  if (bbs.length === 0) return null;

  let chosen = bbs;
  if (bbs.length >= 20) {
    const cxs = bbs.map((b) => (b.minX + b.maxX) / 2).sort((a, b) => a - b);
    const cys = bbs.map((b) => (b.minY + b.maxY) / 2).sort((a, b) => a - b);
    const q1x = cxs[Math.floor(cxs.length * 0.25)];
    const q3x = cxs[Math.floor(cxs.length * 0.75)];
    const q1y = cys[Math.floor(cys.length * 0.25)];
    const q3y = cys[Math.floor(cys.length * 0.75)];
    const iqrX = Math.max(1000, q3x - q1x);
    const iqrY = Math.max(1000, q3y - q1y);
    const loX = q1x - 3.5 * iqrX;
    const hiX = q3x + 3.5 * iqrX;
    const loY = q1y - 3.5 * iqrY;
    const hiY = q3y + 3.5 * iqrY;

    const filtered = bbs.filter((b) => {
      const cx = (b.minX + b.maxX) / 2;
      const cy = (b.minY + b.maxY) / 2;
      return cx >= loX && cx <= hiX && cy >= loY && cy <= hiY;
    });
    if (filtered.length >= Math.max(5, Math.floor(bbs.length * 0.5))) {
      chosen = filtered;
    }
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < chosen.length; i++) {
    const bb = chosen[i];
    if (bb.minX < minX) minX = bb.minX;
    if (bb.minY < minY) minY = bb.minY;
    if (bb.maxX > maxX) maxX = bb.maxX;
    if (bb.maxY > maxY) maxY = bb.maxY;
  }
  return { minX, minY, maxX, maxY };
}

export function getTitleFrameWorldRect(
  doc: CadDocument,
  override?: {
    paperSize?: PaperSize;
    orientation?: PaperOrientation;
    scale?: string;
  }
): { fx: number; fy: number; frameW: number; frameH: number; scaleDenom: number } {
  const tb = doc.titleBlock;
  const paperSize: PaperSize = override?.paperSize || tb.paperSize || "A3";
  // 図面フレームはA系（横長 √2:1）の縦横比で統一
  const orientation: PaperOrientation = override?.orientation || "landscape";
  const scaleStr = override?.scale || tb.scale || "1:100";
  let scaleDenom = Math.max(1, Number(scaleStr.split(":")[1]) || 100);
  const sheet = getPaperSheetMm(paperSize, orientation);

  const core = computeRobustEntityBounds(doc);
  if (!core) {
    // 空図面（白紙／図面枠あり新規作成）は既定原点付近に配置
    return {
      fx: -2200,
      fy: -1800,
      frameW: sheet.widthMm * scaleDenom,
      frameH: sheet.heightMm * scaleDenom,
      scaleDenom,
    };
  }

  const coreW = Math.max(400, core.maxX - core.minX);
  const coreH = Math.max(400, core.maxY - core.minY);
  const coreCx = (core.minX + core.maxX) / 2;
  const coreCy = (core.minY + core.maxY) / 2;

  let frameW = sheet.widthMm * scaleDenom;
  let frameH = sheet.heightMm * scaleDenom;

  // 明示的な縮尺上書きが無い場合、実図形本体が枠からはみ出すなら A系縦横比を維持したまま自動拡大整列
  if (!override?.scale) {
    const neededDenomW = coreW / (sheet.widthMm * 0.92);
    const neededDenomH = coreH / (sheet.heightMm * 0.84);
    const neededDenom = Math.max(neededDenomW, neededDenomH);
    if (neededDenom > scaleDenom) {
      scaleDenom = Math.ceil(neededDenom);
      frameW = sheet.widthMm * scaleDenom;
      frameH = sheet.heightMm * scaleDenom;
    }
  }

  // 下端帯状表題欄の高さを考慮して本体中心に一致させる（JWW中央原点図面の右上ズレ解消）
  const stripReserve = 12 * scaleDenom;
  return {
    fx: coreCx - frameW / 2,
    fy: coreCy - frameH / 2 - stripReserve * 0.35,
    frameW,
    frameH,
    scaleDenom,
  };
}

export function computeDrawingContentBounds(doc: CadDocument): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  const visibleLayers = new Set(
    doc.layers.filter((l) => l.visible).map((l) => l.id)
  );
  const ents = doc.entities.filter((e) => visibleLayers.has(e.layerId));

  if (ents.length === 0) {
    const f = getTitleFrameWorldRect(doc);
    return {
      minX: f.fx,
      minY: f.fy,
      maxX: f.fx + f.frameW,
      maxY: f.fy + f.frameH,
    };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const e of ents) {
    const bb = getEntityBoundingBox(e);
    if (bb.minX < minX) minX = bb.minX;
    if (bb.minY < minY) minY = bb.minY;
    if (bb.maxX > maxX) maxX = bb.maxX;
    if (bb.maxY > maxY) maxY = bb.maxY;
  }
  const padX = Math.max(400, (maxX - minX) * 0.08);
  const padY = Math.max(400, (maxY - minY) * 0.08);
  return {
    minX: minX - padX,
    minY: minY - padY,
    maxX: maxX + padX,
    maxY: maxY + padY,
  };
}

export interface BottomStripCellWorld {
  key: string;
  caption: string;
  value: string;
  x0: number;
  x1: number;
}

export interface BottomTitleStripWorldLayout {
  ix0: number;
  iy0: number;
  iw: number;
  ih: number;
  ix1: number;
  iy1: number;
  stripH: number;
  qrCellW: number;
  cells: BottomStripCellWorld[];
}

/**
 * 外枠四角および下端いっぱいに伸びる1行帯状表題欄のワールド座標レイアウトを算出する
 * （キャンバス描画・ブラウザ印刷・PDF・JWW/DXF出力で共通利用）
 */
export function computeBottomTitleStripWorldLayout(
  doc: CadDocument,
  rect: { fx: number; fy: number; frameW: number; frameH: number; scaleDenom: number },
  options: {
    paperSize: PaperSize;
    scaleLabel: string;
    hasStripQr: boolean;
  }
): BottomTitleStripWorldLayout {
  const tb = doc.titleBlock;
  const S = rect.scaleDenom;
  const marginWorld = 10 * S;
  const ix0 = rect.fx + marginWorld;
  const iy0 = rect.fy + marginWorld;
  const iw = Math.max(40 * S, rect.frameW - marginWorld * 2);
  const ih = Math.max(30 * S, rect.frameH - marginWorld * 2);
  const ix1 = ix0 + iw;
  const iy1 = iy0 + ih;

  const stripPaperMm = options.hasStripQr ? 16 : 11;
  const stripH = stripPaperMm * S;
  const qrCellW = options.hasStripQr ? stripPaperMm * S : 0;
  const textAreaW = Math.max(20 * S, iw - qrCellW);

  const defs: Array<{ key: string; caption: string; ratio: number; value: string }> = [
    {
      key: "projectName",
      caption: "工事名",
      ratio: 0.22,
      value: tb.projectName?.trim() || "-",
    },
    {
      key: "drawingNumber",
      caption: "図面番号",
      ratio: 0.09,
      value: tb.drawingNumber?.trim() || "-",
    },
    {
      key: "drawingTitle",
      caption: "図面名称",
      ratio: 0.23,
      value: tb.drawingTitle?.trim() || "-",
    },
    {
      key: "scale",
      caption: "縮尺",
      ratio: 0.1,
      value: `${options.paperSize} / ${options.scaleLabel}`,
    },
    {
      key: "companyName",
      caption: "会社名",
      ratio: 0.15,
      value: tb.companyName?.trim() || "-",
    },
    {
      key: "authorName",
      caption: "作成者",
      ratio: 0.11,
      value: tb.authorName?.trim() || "-",
    },
    {
      key: "issueDate",
      caption: "作成/更新日",
      ratio: 0.1,
      value: tb.issueDate?.trim() || "-",
    },
  ];

  const cells: BottomStripCellWorld[] = [];
  let cursorX = ix0;
  for (let i = 0; i < defs.length; i++) {
    const d = defs[i];
    const nextX =
      i === defs.length - 1 ? ix0 + textAreaW : cursorX + textAreaW * d.ratio;
    cells.push({
      key: d.key,
      caption: d.caption,
      value: d.value,
      x0: cursorX,
      x1: nextX,
    });
    cursorX = nextX;
  }

  return {
    ix0,
    iy0,
    iw,
    ih,
    ix1,
    iy1,
    stripH,
    qrCellW,
    cells,
  };
}

export interface DynamicZoomLimits {
  minZoom: number;
  maxZoom: number;
  fitViewport: ViewportTransform;
  worldWidthMm: number;
  worldHeightMm: number;
}

/**
 * 図面全体の外接矩形（バウンディングボックス）から、
 * 1) キャンバスに余白付きで収まる「全体表示（ズームフィット）」ビューポート
 * 2) 図面全体の外接矩形が画面の2〜3割（約25%）まで引いて確認できる動的最小ズーム下限（minZoom）
 * 3) 細かい納まり確認に十分な拡大上限（maxZoom）
 * を一括算出する（A2/1:100や大型敷地図でも固定下限に阻まれず全体把握可能）。
 */
export function computeDynamicZoomLimits(
  doc: CadDocument,
  canvasWidth: number,
  canvasHeight: number,
  precomputedBounds?: BoundingBox2D | null
): DynamicZoomLimits {
  const safeW = Math.max(120, canvasWidth);
  const safeH = Math.max(120, canvasHeight);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  // 外れ値耐性のある本体図形バウンディングボックスを優先使用（離れたノイズ要素やズレ枠への引きずりを防止）
  const robustBounds = computeRobustEntityBounds(doc);
  if (robustBounds) {
    minX = robustBounds.minX;
    minY = robustBounds.minY;
    maxX = robustBounds.maxX;
    maxY = robustBounds.maxY;
  } else if (precomputedBounds) {
    minX = precomputedBounds.minX;
    minY = precomputedBounds.minY;
    maxX = precomputedBounds.maxX;
    maxY = precomputedBounds.maxY;
  }

  if (doc.titleBlock?.enabled) {
    const f = getTitleFrameWorldRect(doc);
    minX = Math.min(minX, f.fx);
    minY = Math.min(minY, f.fy);
    maxX = Math.max(maxX, f.fx + f.frameW);
    maxY = Math.max(maxY, f.fy + f.frameH);
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
    minX = -1000;
    minY = -1000;
    maxX = 11000;
    maxY = 7500;
  }

  const worldW = Math.max(400, maxX - minX);
  const worldH = Math.max(400, maxY - minY);

  // 余白付き（画面の88%領域）に全体が収まる倍率（固定0.003下限を撤廃し大型図面にも完全対応）
  const rawFitZoom = Math.min((safeW * 0.88) / worldW, (safeH * 0.88) / worldH);
  const fitZoom = Math.max(0.00001, Math.min(8, rawFitZoom));

  // 引き上限（最小ズーム下限）: 図面全体の外接矩形が画面の約25%（2〜3割）に収まる倍率
  const minZoom = Math.max(0.000004, fitZoom * 0.28);
  // 拡大上限: 細かい納まり確認に十分な高倍率まで許容
  const maxZoom = Math.max(30, fitZoom * 500);

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  return {
    minZoom,
    maxZoom,
    worldWidthMm: worldW,
    worldHeightMm: worldH,
    fitViewport: {
      zoom: fitZoom,
      panX: safeW / 2 - cx * fitZoom,
      panY: safeH / 2 + cy * fitZoom,
    },
  };
}

/**
 * 図面枠または全図形がキャンバス領域内にぴったり収まる「全体表示（ズームフィット）」ビュー変換を算出
 */
export function computeFitViewport(
  doc: CadDocument,
  canvasWidth: number,
  canvasHeight: number
): ViewportTransform {
  return computeDynamicZoomLimits(doc, canvasWidth, canvasHeight).fitViewport;
}

function drawSingleCadEntity(
  ctx: CanvasRenderingContext2D,
  ent: CadEntity,
  layerMap: Map<string, CadLayer>,
  doc: CadDocument,
  vp: ViewportTransform,
  darkCanvas: boolean,
  isSelected: boolean,
  isPreview: boolean,
  lineWidthMode?: LineWidthDisplayMode,
  printColorMode?: PrintColorMode
) {
  const layer = layerMap.get(ent.layerId);
  if (!isPreview && layer && !layer.visible) return;

  const strokeColor = isSelected
    ? "#f59e0b"
    : printColorMode
      ? resolveEntityPrintColor(ent, layer, printColorMode)
      : resolveEntityDisplayColor(ent, layer, darkCanvas);

  const style: LineStyle =
    ent.lineStyle === "BYLAYER"
      ? layer?.lineStyle || "solid"
      : ent.lineStyle;
  const baseWidth =
    ent.lineWidth > 0 ? ent.lineWidth : layer?.lineWidth || 1.5;
  const resolvedWidth = resolveDisplayLineWidth(baseWidth, lineWidthMode);

  // Text culling: skip fillText when rendered height is under 3px (screen) or 1px (print/PDF)
  if (ent.type === "image") {
    const img = getCachedCadImage(ent.dataUrl);
    const tl = worldToScreen({ x: ent.x, y: ent.y + ent.height }, vp);
    const br = worldToScreen({ x: ent.x + ent.width, y: ent.y }, vp);
    const drawW = br.x - tl.x;
    const drawH = br.y - tl.y;
    ctx.save();
    if (isPreview) ctx.globalAlpha = 0.7;
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, tl.x, tl.y, drawW, drawH);
    } else {
      ctx.strokeStyle = strokeColor;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(tl.x, tl.y, drawW, drawH);
    }
    ctx.restore();
    return;
  }

  if (ent.type === "text") {
    const rawPx = ent.fontSize * vp.zoom;
    if (rawPx < (printColorMode ? 1 : 3)) {
      return;
    }
    ctx.save();
    if (layer?.isInterferenceOverlay && doc.interference?.enabled) {
      ctx.globalAlpha = layer.overlayOpacity ?? 0.85;
    }
    if (isPreview) {
      ctx.globalAlpha = 0.75;
    }
    ctx.fillStyle = strokeColor;
    ctx.strokeStyle = strokeColor;
    const sp = worldToScreen(ent.position, vp);
    const px = Math.min(192, rawPx);
    ctx.translate(sp.x, sp.y);
    if (ent.rotation) {
      ctx.rotate((-ent.rotation * Math.PI) / 180);
    }
    const fontStyle = ent.italic ? "italic " : "";
    const fontWeight = ent.bold ? "bold " : "";
    const familyCss =
      ent.fontFamily === "serif"
        ? '"Yu Mincho", "Hiragino Mincho ProN", Georgia, serif'
        : ent.fontFamily === "mono"
          ? '"Consolas", "BIZ UDGothic", monospace'
          : "sans-serif";
    ctx.font = `${fontStyle}${fontWeight}${px}px ${familyCss}`;
    ctx.textBaseline = "top";
    ctx.textAlign = "left";

    const lines = ent.text.split(/\r?\n/);
    const lineHeightPx = px * 1.3;
    const totalH = px + (lines.length - 1) * lineHeightPx;
    let blockTopY = -px * 0.85;
    if (ent.alignV === "top") {
      blockTopY = 0;
    } else if (ent.alignV === "middle") {
      blockTopY = -totalH / 2;
    } else if (ent.alignV === "bottom") {
      blockTopY = -totalH;
    }

    const alignH = ent.alignH || "left";
    const decoWidth = Math.max(1, px * 0.075);

    for (let i = 0; i < lines.length; i++) {
      const lineText = lines[i];
      const lineW = ctx.measureText(lineText).width;
      const lineX =
        alignH === "center" ? -lineW / 2 : alignH === "right" ? -lineW : 0;
      const lineY = blockTopY + i * lineHeightPx;
      ctx.fillText(lineText, lineX, lineY);

      if (lineW > 0 && (ent.underline || ent.strikethrough)) {
        ctx.lineWidth = decoWidth;
        if (ent.underline) {
          ctx.beginPath();
          ctx.moveTo(lineX, lineY + px * 1.06);
          ctx.lineTo(lineX + lineW, lineY + px * 1.06);
          ctx.stroke();
        }
        if (ent.strikethrough) {
          ctx.beginPath();
          ctx.moveTo(lineX, lineY + px * 0.54);
          ctx.lineTo(lineX + lineW, lineY + px * 0.54);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
    return;
  }

  ctx.save();
  if (layer?.isInterferenceOverlay && doc.interference?.enabled) {
    ctx.globalAlpha = layer.overlayOpacity ?? 0.85;
  }
  if (isPreview) {
    ctx.globalAlpha = 0.75;
  }

  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = strokeColor;
  ctx.lineWidth = isSelected ? resolvedWidth + 1.4 : resolvedWidth;
  applyDashPattern(ctx, style);

  if (ent.type === "line") {
    const s1 = worldToScreen(ent.p1, vp);
    const s2 = worldToScreen(ent.p2, vp);
    ctx.beginPath();
    ctx.moveTo(s1.x, s1.y);
    ctx.lineTo(s2.x, s2.y);
    ctx.stroke();
  } else if (ent.type === "gridAxis") {
    const s1 = worldToScreen(ent.p1, vp);
    const s2 = worldToScreen(ent.p2, vp);
    applyDashPattern(ctx, "center");
    ctx.beginPath();
    ctx.moveTo(s1.x, s1.y);
    ctx.lineTo(s2.x, s2.y);
    ctx.stroke();

    ctx.setLineDash([]);
    const angle = Math.atan2(s1.y - s2.y, s1.x - s2.x);
    const bx = s1.x + Math.cos(angle) * 16;
    const by = s1.y + Math.sin(angle) * 16;
    ctx.beginPath();
    ctx.arc(bx, by, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = "bold 11px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(ent.label, bx, by);
  } else if (ent.type === "rect") {
    const s1 = worldToScreen({ x: ent.x, y: ent.y + ent.height }, vp);
    ctx.strokeRect(s1.x, s1.y, ent.width * vp.zoom, ent.height * vp.zoom);
  } else if (ent.type === "polyline") {
    if (ent.points.length >= 2) {
      ctx.beginPath();
      const first = worldToScreen(ent.points[0], vp);
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < ent.points.length; i++) {
        const sp = worldToScreen(ent.points[i], vp);
        ctx.lineTo(sp.x, sp.y);
      }
      if (ent.closed) ctx.closePath();
      ctx.stroke();
    }
  } else if (ent.type === "circle") {
    const sc = worldToScreen(ent.center, vp);
    ctx.beginPath();
    ctx.arc(sc.x, sc.y, Math.max(1, ent.radius * vp.zoom), 0, Math.PI * 2);
    ctx.stroke();
  } else if (ent.type === "arc") {
    const sc = worldToScreen(ent.center, vp);
    const sweep = normalizePositiveArcSweep(ent.startAngle, ent.endAngle);
    ctx.beginPath();
    ctx.arc(
      sc.x,
      sc.y,
      Math.max(1, ent.radius * vp.zoom),
      -(ent.startAngle + sweep),
      -ent.startAngle
    );
    ctx.stroke();
  } else if (ent.type === "polygon") {
    const pts = getPolygonVertices(ent);
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const sp = worldToScreen(pts[i], vp);
      if (i === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    }
    ctx.closePath();
    ctx.stroke();
  } else if (ent.type === "hatch") {
    const topLeftScr = worldToScreen({ x: ent.x, y: ent.y + ent.height }, vp);
    const wPx = ent.width * vp.zoom;
    const hPx = ent.height * vp.zoom;
    ctx.strokeRect(topLeftScr.x, topLeftScr.y, wPx, hPx);

    ctx.save();
    ctx.beginPath();
    ctx.rect(topLeftScr.x, topLeftScr.y, wPx, hPx);
    ctx.clip();
    ctx.setLineDash([]);
    ctx.lineWidth = resolveDisplayLineWidth(0.9, lineWidthMode);
    const pitchPx = Math.max(6, (ent.pitch || 200) * vp.zoom);
    for (let offset = -hPx; offset < wPx + hPx; offset += pitchPx) {
      ctx.beginPath();
      ctx.moveTo(topLeftScr.x + offset, topLeftScr.y + hPx);
      ctx.lineTo(topLeftScr.x + offset + hPx, topLeftScr.y);
      ctx.stroke();
      if (ent.pattern === "cross") {
        ctx.beginPath();
        ctx.moveTo(topLeftScr.x + offset, topLeftScr.y);
        ctx.lineTo(topLeftScr.x + offset + hPx, topLeftScr.y + hPx);
        ctx.stroke();
      }
    }
    ctx.restore();
  } else if (ent.type === "cloud") {
    const sTopLeft = worldToScreen({ x: ent.x, y: ent.y + ent.height }, vp);
    const w = ent.width * vp.zoom;
    const h = ent.height * vp.zoom;
    ctx.setLineDash([]);
    drawRevisionCloudRect(ctx, sTopLeft.x, sTopLeft.y, w, h);
    if (ent.note) {
      ctx.font = "bold 11px sans-serif";
      ctx.fillText(ent.note, sTopLeft.x + 6, sTopLeft.y - 6);
    }
  } else if (ent.type === "dimension") {
    ctx.setLineDash([]);
    drawDimensionEntity(ctx, ent, vp, lineWidthMode);
  } else if (ent.type === "leader") {
    ctx.setLineDash([]);
    const sTip = worldToScreen(ent.arrowTip, vp);
    const sElbow = worldToScreen(ent.elbow, vp);
    const sLand = worldToScreen(ent.landing, vp);
    ctx.beginPath();
    ctx.moveTo(sTip.x, sTip.y);
    ctx.lineTo(sElbow.x, sElbow.y);
    ctx.lineTo(sLand.x, sLand.y);
    ctx.stroke();

    const ang = Math.atan2(sElbow.y - sTip.y, sElbow.x - sTip.x);
    ctx.beginPath();
    ctx.moveTo(sTip.x, sTip.y);
    ctx.lineTo(
      sTip.x + Math.cos(ang + 0.35) * 10,
      sTip.y + Math.sin(ang + 0.35) * 10
    );
    ctx.lineTo(
      sTip.x + Math.cos(ang - 0.35) * 10,
      sTip.y + Math.sin(ang - 0.35) * 10
    );
    ctx.closePath();
    ctx.fill();

    ctx.font = "12px sans-serif";
    ctx.fillText(ent.text, Math.min(sElbow.x, sLand.x) + 4, sElbow.y - 5);
  }

  ctx.restore();
}

function drawOverlayInternals(
  ctx: CanvasRenderingContext2D,
  doc: CadDocument,
  vp: ViewportTransform,
  opts: RenderOptions,
  layerMap: Map<string, CadLayer>,
  drawSelectedHighlights: boolean
) {
  // 1. Selected entity highlights (O(selectedCount) when spatialIndex is provided)
  if (drawSelectedHighlights && opts.selectedIds.size > 0) {
    if (opts.spatialIndex) {
      opts.selectedIds.forEach((id) => {
        const ent = opts.spatialIndex?.findEntityById(id);
        if (!ent) return;
        drawSingleCadEntity(
          ctx,
          ent,
          layerMap,
          doc,
          vp,
          opts.darkCanvas,
          true,
          false,
          opts.lineWidthMode,
          opts.printColorMode
        );
      });
    } else {
      for (let i = 0; i < doc.entities.length; i++) {
        const ent = doc.entities[i];
        if (!opts.selectedIds.has(ent.id)) continue;
        drawSingleCadEntity(
          ctx,
          ent,
          layerMap,
          doc,
          vp,
          opts.darkCanvas,
          true,
          false,
          opts.lineWidthMode,
          opts.printColorMode
        );
      }
    }
  }

  // 2. Preview entities
  if (opts.previewEntity) {
    drawSingleCadEntity(
      ctx,
      opts.previewEntity,
      layerMap,
      doc,
      vp,
      opts.darkCanvas,
      false,
      true,
      opts.lineWidthMode,
      opts.printColorMode
    );
  }
  if (opts.previewEntities && opts.previewEntities.length > 0) {
    for (let i = 0; i < opts.previewEntities.length; i++) {
      drawSingleCadEntity(
        ctx,
        opts.previewEntities[i],
        layerMap,
        doc,
        vp,
        opts.darkCanvas,
        false,
        true,
        opts.lineWidthMode,
        opts.printColorMode
      );
    }
  }

  // 3. Dynamic Input rubber-band angle arc & guide line
  if (opts.dynamicRubberBand) {
    const sFrom = worldToScreen(opts.dynamicRubberBand.from, vp);
    const sTo = worldToScreen(opts.dynamicRubberBand.to, vp);
    const segPx = Math.hypot(sTo.x - sFrom.x, sTo.y - sFrom.y);
    if (segPx > 6) {
      ctx.save();
      ctx.strokeStyle = opts.darkCanvas
        ? "rgba(56, 189, 248, 0.72)"
        : "rgba(37, 99, 235, 0.65)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(sFrom.x, sFrom.y);
      ctx.lineTo(sTo.x, sTo.y);
      const arcR = Math.min(36, Math.max(16, segPx * 0.35));
      ctx.moveTo(sFrom.x, sFrom.y);
      ctx.lineTo(sFrom.x + arcR + 10, sFrom.y);
      ctx.stroke();

      const screenAng = Math.atan2(sTo.y - sFrom.y, sTo.x - sFrom.x);
      if (Math.abs(screenAng) > 0.02) {
        ctx.beginPath();
        ctx.arc(sFrom.x, sFrom.y, arcR, 0, screenAng, screenAng < 0);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  // 4. 2-point distance measure overlay (draggable start & end pins)
  if (opts.measurePoints && opts.measurePoints.length > 0) {
    ctx.save();
    const pA = worldToScreen(opts.measurePoints[0], vp);

    if (opts.measurePoints.length >= 2) {
      const pB = worldToScreen(opts.measurePoints[1], vp);
      ctx.strokeStyle = "#ec4899";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.stroke();
      ctx.setLineDash([]);

      const dMm = dist2D(opts.measurePoints[0], opts.measurePoints[1]);
      const dx = Math.abs(opts.measurePoints[1].x - opts.measurePoints[0].x);
      const dy = Math.abs(opts.measurePoints[1].y - opts.measurePoints[0].y);
      const label = `${dMm.toFixed(1)} mm (ΔX:${dx.toFixed(0)} / ΔY:${dy.toFixed(0)})`;
      const mx = (pA.x + pB.x) / 2;
      const my = (pA.y + pB.y) / 2 - 12;

      ctx.font = "bold 12px sans-serif";
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
      ctx.fillRect(mx - tw / 2 - 6, my - 13, tw + 12, 20);
      ctx.fillStyle = "#f9a8d4";
      ctx.textAlign = "center";
      ctx.fillText(label, mx, my + 1);
    }

    // Crisp draggable pin handles (start & end)
    for (let i = 0; i < Math.min(2, opts.measurePoints.length); i += 1) {
      const p = i === 0 ? pA : worldToScreen(opts.measurePoints[1], vp);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
      ctx.fillStyle = "#ec4899";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
    }
    ctx.restore();
  }

  // 5. Window Selection (Left->Right: Blue Solid) or Crossing Selection (Right->Left: Green Dashed)
  if (opts.selectionMarquee) {
    const { startScreen, currentScreen } = opts.selectionMarquee;
    const isCrossing = currentScreen.x < startScreen.x;
    const rx = Math.min(startScreen.x, currentScreen.x);
    const ry = Math.min(startScreen.y, currentScreen.y);
    const rw = Math.abs(currentScreen.x - startScreen.x);
    const rh = Math.abs(currentScreen.y - startScreen.y);

    if (rw > 2 || rh > 2) {
      ctx.save();
      ctx.fillStyle = isCrossing
        ? "rgba(22, 163, 74, 0.14)"
        : "rgba(37, 99, 235, 0.14)";
      ctx.strokeStyle = isCrossing ? "#16a34a" : "#2563eb";
      ctx.lineWidth = 1.6;
      ctx.setLineDash(isCrossing ? [6, 4] : []);
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  // 6. Object Snap indicator marker
  if (opts.activeSnap) {
    drawSnapMarker(ctx, opts.activeSnap, vp);
  }

  // 7. Lightweight Comment Pins & Speech Balloons (Upper Overlay Canvas — ZERO base redraw / ZERO React rerender on hover)
  const commentMode: CommentDisplayMode =
    opts.commentDisplayMode ?? (opts.showCommentBalloons ? "balloons" : "pins");
  if (
    commentMode !== "none" &&
    opts.overlayComments &&
    opts.overlayComments.length > 0
  ) {
    drawOverlayCommentBalloons(
      ctx,
      opts.overlayComments,
      vp,
      Boolean(opts.darkCanvas),
      opts.hoveredCommentId || null,
      opts.activeCommentId || null,
      commentMode === "balloons",
      opts.draggingCommentOverride || null
    );
  }
}

/**
 * 画面px基準のティアドロップ型ピン描画（先端 tipX, tipY を厳密な実座標へアンカー・ズーム不変）
 * 2Dエディタ / 公開QRビュー / 2.5Dモデルビューワで共通利用
 */
export function drawTeardropPin(
  ctx: CanvasRenderingContext2D,
  tipX: number,
  tipY: number,
  fillColor: string,
  label: string,
  opts?: { isHot?: boolean; isDragging?: boolean }
): { headCenterY: number; headRadius: number } {
  const isHot = Boolean(opts?.isHot);
  const isDragging = Boolean(opts?.isDragging);
  const r = isHot || isDragging ? 13 : 11.5;
  const headCy = tipY - r * 2.18;

  ctx.save();

  // Dragging precision anchor reticle at exact tip coordinate
  if (isDragging) {
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tipX - 10, tipY);
    ctx.lineTo(tipX + 10, tipY);
    ctx.moveTo(tipX, tipY - 10);
    ctx.lineTo(tipX, tipY + 10);
    ctx.stroke();
  }

  // Highlight halo around circular head
  if (isHot || isDragging) {
    ctx.fillStyle = isDragging
      ? "rgba(245, 158, 11, 0.36)"
      : "rgba(251, 191, 36, 0.32)";
    ctx.beginPath();
    ctx.arc(tipX, headCy, r + 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ground anchor contact dot
  ctx.fillStyle = "rgba(15, 23, 42, 0.32)";
  ctx.beginPath();
  ctx.ellipse(tipX, tipY + 0.5, isDragging ? 4.5 : 3.2, 1.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Continuous teardrop path whose sharp bottom tip sits strictly at (tipX, tipY)
  const joinAngle = Math.PI * 0.22; // ~40° below horizontal on each side
  const rightJoinX = tipX + r * Math.cos(joinAngle);
  const rightJoinY = headCy + r * Math.sin(joinAngle);
  const leftJoinX = tipX - r * Math.cos(joinAngle);
  const leftJoinY = rightJoinY;

  ctx.shadowColor = "rgba(15, 23, 42, 0.28)";
  ctx.shadowBlur = isDragging ? 10 : 5;
  ctx.shadowOffsetY = isDragging ? 4 : 2;

  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  // Left tapered edge curving up smoothly into left side of circle
  ctx.bezierCurveTo(
    tipX - r * 0.16,
    tipY - r * 0.62,
    leftJoinX - r * 0.22,
    leftJoinY + r * 0.32,
    leftJoinX,
    leftJoinY
  );
  // Upper circular arc around head center
  ctx.arc(tipX, headCy, r, Math.PI - joinAngle, joinAngle, false);
  // Right tapered edge curving smoothly down to exact tip (tipX, tipY)
  ctx.bezierCurveTo(
    rightJoinX + r * 0.22,
    rightJoinY + r * 0.32,
    tipX + r * 0.16,
    tipY - r * 0.62,
    tipX,
    tipY
  );
  ctx.closePath();

  ctx.fillStyle = fillColor;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = isDragging ? 2.4 : 2;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();

  // Centered pin number inside the circular head
  ctx.fillStyle = "#ffffff";
  ctx.font = `bold ${isHot || isDragging ? 11 : 10}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, tipX, headCy + 0.5);

  ctx.restore();
  return { headCenterY: headCy, headRadius: r };
}

/**
 * ティアドロップ型ピンの画面pxヒットテスト（丸胴体＋先端テーパー領域）
 */
export function hitTestTeardropPinScreen(
  sx: number,
  sy: number,
  tipX: number,
  tipY: number
): boolean {
  const headCy = tipY - 25.5;
  if (Math.hypot(sx - tipX, sy - headCy) <= 15.5) {
    return true;
  }
  if (sy >= headCy && sy <= tipY + 4) {
    const ratio = Math.max(0, Math.min(1, (tipY - sy) / 25.5));
    const halfWidth = ratio * 12.5 + 4.5;
    if (Math.abs(sx - tipX) <= halfWidth) {
      return true;
    }
  }
  return false;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawOverlayCommentBalloons(
  ctx: CanvasRenderingContext2D,
  comments: OverlayCommentItem[],
  vp: ViewportTransform,
  darkCanvas: boolean,
  hoveredId: string | null,
  activeId: string | null,
  expandAllBalloons: boolean,
  draggingOverride: { id: string; worldX: number; worldY: number } | null
) {
  const statusPalette = {
    OPEN: { bg: "#e11d48", label: "依頼中", lightBg: "#fff1f2", text: "#be123c" },
    ANSWERED: { bg: "#d97706", label: "回答あり", lightBg: "#fffbeb", text: "#b45309" },
    RESOLVED: { bg: "#059669", label: "クローズ", lightBg: "#ecfdf5", text: "#047857" },
  };

  // Draw pins first (normal pins, then active/hovered/dragging on top)
  const ordered = [...comments].sort((a, b) => {
    const score = (id: string) =>
      draggingOverride?.id === id
        ? 3
        : id === hoveredId
          ? 2
          : id === activeId
            ? 1
            : 0;
    return score(a.id) - score(b.id);
  });

  for (let i = 0; i < ordered.length; i++) {
    const c = ordered[i];
    const isDragging = draggingOverride?.id === c.id;
    const wx = isDragging ? draggingOverride!.worldX : c.worldX;
    const wy = isDragging ? draggingOverride!.worldY : c.worldY;
    const sp = worldToScreen({ x: wx, y: wy }, vp);
    const pal = statusPalette[c.status] || statusPalette.OPEN;
    const isHot = c.id === hoveredId || c.id === activeId;
    const label = c.status === "RESOLVED" ? `✓${c.pinNo}` : String(c.pinNo);

    const { headCenterY, headRadius } = drawTeardropPin(
      ctx,
      sp.x,
      sp.y,
      pal.bg,
      label,
      { isHot, isDragging }
    );

    // Speech balloon callout (drawn strictly in "balloons" display mode; "pins" shows numbered pins only)
    if (expandAllBalloons && !isDragging) {
      ctx.save();
      const bodyRaw = c.body.replace(/\s+/g, " ").trim();
      const bodyShort = bodyRaw.length > 22 ? bodyRaw.slice(0, 22) + "…" : bodyRaw;
      const meta = `#${c.pinNo} ${pal.label} | ${c.authorName}${c.replyCount > 0 ? ` (返信${c.replyCount})` : ""}`;

      ctx.font = "bold 10px sans-serif";
      const metaW = ctx.measureText(meta).width;
      ctx.font = "11px sans-serif";
      const bodyW = ctx.measureText(bodyShort).width;
      const boxW = Math.min(260, Math.max(138, Math.max(metaW, bodyW) + 18));
      const boxH = 40;
      const bx = sp.x + headRadius + 9;
      const by = headCenterY - boxH / 2;

      // Connector stem from teardrop head to balloon
      ctx.strokeStyle = pal.bg;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sp.x + headRadius - 1, headCenterY);
      ctx.lineTo(bx, by + boxH * 0.52);
      ctx.stroke();

      // Drop shadow & balloon body
      ctx.shadowColor = "rgba(15, 23, 42, 0.2)";
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = darkCanvas ? "rgba(15, 23, 42, 0.96)" : "rgba(255, 255, 255, 0.98)";
      drawRoundedRectPath(ctx, bx, by, boxW, boxH, 8);
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.lineWidth = isHot ? 2 : 1.2;
      ctx.strokeStyle = pal.bg;
      ctx.stroke();

      // Balloon text
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = "bold 10px sans-serif";
      ctx.fillStyle = darkCanvas ? "#f8fafc" : pal.text;
      ctx.fillText(meta, bx + 9, by + 6, boxW - 18);

      ctx.font = "11px sans-serif";
      ctx.fillStyle = darkCanvas ? "#cbd5e1" : "#1e293b";
      ctx.fillText(bodyShort, bx + 9, by + 21, boxW - 18);
      ctx.restore();
    }
  }
}

/**
 * 下層（ベースキャンバス）専用描画：背景・グリッド・図面枠・視界カリング済み本体図形・干渉マーカー
 */
export function renderCadBaseScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  doc: CadDocument,
  vp: ViewportTransform,
  opts: RenderOptions
) {
  ctx.save();
  ctx.fillStyle = opts.darkCanvas ? "#090e1a" : "#ffffff";
  ctx.fillRect(0, 0, width, height);

  if (!opts.hideBackgroundGrid) {
    const rawStep = doc.gridStepMm || 100;
    let stepMm = rawStep;
    while (stepMm * vp.zoom < 18) stepMm *= 5;
    while (stepMm * vp.zoom > 140) stepMm /= 2;

    const topLeft = screenToWorld({ x: 0, y: 0 }, vp);
    const bottomRight = screenToWorld({ x: width, y: height }, vp);
    const minX =
      Math.floor(Math.min(topLeft.x, bottomRight.x) / stepMm) * stepMm;
    const maxX =
      Math.ceil(Math.max(topLeft.x, bottomRight.x) / stepMm) * stepMm;
    const minY =
      Math.floor(Math.min(topLeft.y, bottomRight.y) / stepMm) * stepMm;
    const maxY =
      Math.ceil(Math.max(topLeft.y, bottomRight.y) / stepMm) * stepMm;

    ctx.strokeStyle = opts.darkCanvas
      ? "rgba(148, 163, 184, 0.11)"
      : "rgba(15, 23, 42, 0.07)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = minX; gx <= maxX; gx += stepMm) {
      const sx = vp.panX + gx * vp.zoom;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
    }
    for (let gy = minY; gy <= maxY; gy += stepMm) {
      const sy = vp.panY - gy * vp.zoom;
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
    }
    ctx.stroke();

    const originScr = worldToScreen({ x: 0, y: 0 }, vp);
    ctx.strokeStyle = opts.darkCanvas
      ? "rgba(56, 189, 248, 0.35)"
      : "rgba(37, 99, 235, 0.25)";
    ctx.beginPath();
    ctx.moveTo(originScr.x - 16, originScr.y);
    ctx.lineTo(originScr.x + 16, originScr.y);
    ctx.moveTo(originScr.x, originScr.y - 16);
    ctx.lineTo(originScr.x, originScr.y + 16);
    ctx.stroke();
  }

  const showFrame = opts.overrideFrameSpec
    ? opts.overrideFrameSpec.enabled
    : Boolean(doc.titleBlock?.enabled);

  if (showFrame) {
    drawTitleBlockFrame(ctx, doc, vp, opts);
  }

  // Viewport culling AABB with 32px screen margin converted to world coordinates
  const padWorld = 32 / Math.max(vp.zoom, 1e-6);
  const wTopLeft = screenToWorld({ x: 0, y: 0 }, vp);
  const wBottomRight = screenToWorld({ x: width, y: height }, vp);
  const viewMinX = Math.min(wTopLeft.x, wBottomRight.x) - padWorld;
  const viewMaxX = Math.max(wTopLeft.x, wBottomRight.x) + padWorld;
  const viewMinY = Math.min(wTopLeft.y, wBottomRight.y) - padWorld;
  const viewMaxY = Math.max(wTopLeft.y, wBottomRight.y) + padWorld;

  const layerMap = new Map(doc.layers.map((l) => [l.id, l]));
  const highlightOnBase = !opts.skipSelectedHighlightOnBase;

  if (opts.spatialIndex) {
    const items = opts.spatialIndex.items;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const bb = item.bbox;
      if (
        bb.maxX < viewMinX ||
        bb.minX > viewMaxX ||
        bb.maxY < viewMinY ||
        bb.minY > viewMaxY
      ) {
        continue;
      }
      const ent = item.entity;
      drawSingleCadEntity(
        ctx,
        ent,
        layerMap,
        doc,
        vp,
        opts.darkCanvas,
        highlightOnBase && opts.selectedIds.has(ent.id),
        false,
        opts.lineWidthMode,
        opts.printColorMode
      );
    }
  } else {
    for (let i = 0; i < doc.entities.length; i++) {
      const ent = doc.entities[i];
      if (ent.type === "line") {
        const minX = ent.p1.x < ent.p2.x ? ent.p1.x : ent.p2.x;
        const maxX = ent.p1.x > ent.p2.x ? ent.p1.x : ent.p2.x;
        const minY = ent.p1.y < ent.p2.y ? ent.p1.y : ent.p2.y;
        const maxY = ent.p1.y > ent.p2.y ? ent.p1.y : ent.p2.y;
        if (
          maxX < viewMinX ||
          minX > viewMaxX ||
          maxY < viewMinY ||
          minY > viewMaxY
        ) {
          continue;
        }
      } else {
        const bb = getEntityBoundingBox(ent);
        if (
          bb.maxX < viewMinX ||
          bb.minX > viewMaxX ||
          bb.maxY < viewMinY ||
          bb.minY > viewMaxY
        ) {
          continue;
        }
      }
      drawSingleCadEntity(
        ctx,
        ent,
        layerMap,
        doc,
        vp,
        opts.darkCanvas,
        highlightOnBase && opts.selectedIds.has(ent.id),
        false,
        opts.lineWidthMode,
        opts.printColorMode
      );
    }
  }

  // If frame is hidden but QR embed is enabled with custom position, still render embedded QR
  if (!showFrame && opts.qrImageElement && doc.titleBlock?.qrEmbed?.enabled) {
    const f = getTitleFrameWorldRect(doc);
    drawEmbeddedQrOnCanvas(ctx, doc, vp, f, opts);
  }

  if (!opts.hideClashMarkers) {
    const clashes = detectLayerInterferences(doc);
    if (clashes.length > 0) {
      ctx.save();
      for (const pt of clashes) {
        const sp = worldToScreen(pt, vp);
        ctx.fillStyle = "rgba(239, 68, 68, 0.22)";
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ef4444";
        ctx.font = "bold 10px sans-serif";
        ctx.fillText("干渉", sp.x + 19, sp.y + 3);
      }
      ctx.restore();
    }
  }

  ctx.restore();
}

/**
 * 上層（オーバーレイキャンバス）専用描画：選択ハイライト・プレビュー・ラバーバンド・計測・選択枠・スナップマーカー
 */
export function renderCadOverlayScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  doc: CadDocument,
  vp: ViewportTransform,
  opts: RenderOptions
) {
  ctx.clearRect(0, 0, width, height);
  if (
    opts.selectedIds.size === 0 &&
    !opts.previewEntity &&
    (!opts.previewEntities || opts.previewEntities.length === 0) &&
    !opts.dynamicRubberBand &&
    (!opts.measurePoints || opts.measurePoints.length === 0) &&
    !opts.selectionMarquee &&
    !opts.activeSnap &&
    (opts.commentDisplayMode === "none" ||
      !opts.overlayComments ||
      opts.overlayComments.length === 0)
  ) {
    return;
  }
  const layerMap = new Map(doc.layers.map((l) => [l.id, l]));
  ctx.save();
  drawOverlayInternals(ctx, doc, vp, opts, layerMap, true);
  ctx.restore();
}

export function hitTestMeasurePinScreen(
  measurePoints: Point2D[] | undefined | null,
  vp: ViewportTransform,
  sx: number,
  sy: number,
  radiusPx = 16
): 0 | 1 | null {
  if (!measurePoints || measurePoints.length === 0) return null;
  let bestIdx: 0 | 1 | null = null;
  let bestDist = radiusPx;
  for (let i = 0; i < Math.min(2, measurePoints.length); i += 1) {
    const sp = worldToScreen(measurePoints[i], vp);
    const d = Math.hypot(sp.x - sx, sp.y - sy);
    if (d <= bestDist) {
      bestDist = d;
      bestIdx = i === 0 ? 0 : 1;
    }
  }
  return bestIdx;
}

/**
 * 互換用・単層描画（PDF出力・QR閲覧ビュー・タブレットルーペ用）
 */
export function renderCadScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  doc: CadDocument,
  vp: ViewportTransform,
  opts: RenderOptions
) {
  renderCadBaseScene(ctx, width, height, doc, vp, {
    ...opts,
    skipSelectedHighlightOnBase: false,
  });
  const layerMap = new Map(doc.layers.map((l) => [l.id, l]));
  ctx.save();
  drawOverlayInternals(ctx, doc, vp, opts, layerMap, false);
  ctx.restore();
}

/**
 * オブジェクトスナップ種別ごとの幾何マーカー描画
 * 端点(□)・中点(△)・交点(×)・中心(○)・垂線(∟)・最近接(◇)
 */
export function drawSnapMarker(
  ctx: CanvasRenderingContext2D,
  snap: SnapCandidate,
  vp: ViewportTransform
) {
  const sp = worldToScreen(snap.point, vp);
  const r = 6.5;

  ctx.save();
  ctx.strokeStyle = "#10b981";
  ctx.fillStyle = "#10b981";
  ctx.lineWidth = 2;
  ctx.setLineDash([]);

  switch (snap.kind) {
    case "endpoint": {
      // Square (□)
      ctx.strokeRect(sp.x - r, sp.y - r, r * 2, r * 2);
      break;
    }
    case "midpoint": {
      // Triangle (△)
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y - r - 1);
      ctx.lineTo(sp.x - r - 1, sp.y + r);
      ctx.lineTo(sp.x + r + 1, sp.y + r);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case "intersection":
    case "gridAxis": {
      // Cross (×)
      ctx.strokeStyle = "#f59e0b";
      ctx.fillStyle = "#f59e0b";
      ctx.beginPath();
      ctx.moveTo(sp.x - r, sp.y - r);
      ctx.lineTo(sp.x + r, sp.y + r);
      ctx.moveTo(sp.x + r, sp.y - r);
      ctx.lineTo(sp.x - r, sp.y + r);
      ctx.stroke();
      break;
    }
    case "center": {
      // Circle (○)
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case "perpendicular": {
      // Right-angle symbol (∟)
      ctx.beginPath();
      ctx.moveTo(sp.x - r, sp.y - r);
      ctx.lineTo(sp.x - r, sp.y + r);
      ctx.lineTo(sp.x + r, sp.y + r);
      ctx.moveTo(sp.x - r, sp.y);
      ctx.lineTo(sp.x, sp.y);
      ctx.lineTo(sp.x, sp.y + r);
      ctx.stroke();
      break;
    }
    case "nearest":
    default: {
      // Diamond (◇)
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y - r);
      ctx.lineTo(sp.x + r, sp.y);
      ctx.lineTo(sp.x, sp.y + r);
      ctx.lineTo(sp.x - r, sp.y);
      ctx.closePath();
      ctx.stroke();
      break;
    }
  }

  ctx.font = "bold 11px sans-serif";
  ctx.fillText(snap.label, sp.x + 10, sp.y - 8);
  ctx.restore();
}

function drawDimensionEntity(
  ctx: CanvasRenderingContext2D,
  ent: Extract<CadEntity, { type: "dimension" }>,
  vp: ViewportTransform,
  lineWidthMode?: LineWidthDisplayMode
) {
  let d1: Point2D;
  let d2: Point2D;
  let distVal: number;

  if (ent.dimMode === "horizontal") {
    const yLine = ent.p1.y + ent.offset;
    d1 = { x: ent.p1.x, y: yLine };
    d2 = { x: ent.p2.x, y: yLine };
    distVal = Math.abs(ent.p2.x - ent.p1.x);
  } else if (ent.dimMode === "vertical") {
    const xLine = ent.p1.x + ent.offset;
    d1 = { x: xLine, y: ent.p1.y };
    d2 = { x: xLine, y: ent.p2.y };
    distVal = Math.abs(ent.p2.y - ent.p1.y);
  } else {
    const ang = Math.atan2(ent.p2.y - ent.p1.y, ent.p2.x - ent.p1.x);
    const nx = -Math.sin(ang) * ent.offset;
    const ny = Math.cos(ang) * ent.offset;
    d1 = { x: ent.p1.x + nx, y: ent.p1.y + ny };
    d2 = { x: ent.p2.x + nx, y: ent.p2.y + ny };
    distVal = dist2D(ent.p1, ent.p2);
  }

  const sP1 = worldToScreen(ent.p1, vp);
  const sP2 = worldToScreen(ent.p2, vp);
  const sD1 = worldToScreen(d1, vp);
  const sD2 = worldToScreen(d2, vp);

  ctx.save();
  ctx.lineWidth = resolveDisplayLineWidth(1, lineWidthMode);
  ctx.beginPath();
  ctx.moveTo(sP1.x, sP1.y);
  ctx.lineTo(sD1.x, sD1.y);
  ctx.moveTo(sP2.x, sP2.y);
  ctx.lineTo(sD2.x, sD2.y);
  ctx.moveTo(sD1.x, sD1.y);
  ctx.lineTo(sD2.x, sD2.y);
  ctx.stroke();

  for (const pt of [sD1, sD2]) {
    ctx.beginPath();
    ctx.moveTo(pt.x - 4, pt.y + 4);
    ctx.lineTo(pt.x + 4, pt.y - 4);
    ctx.stroke();
  }

  const label = ent.overrideText || Math.round(distVal).toLocaleString();
  ctx.font = "bold 11px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(label, (sD1.x + sD2.x) / 2, (sD1.y + sD2.y) / 2 - 5);
  ctx.restore();
}

function drawRevisionCloudRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const step = 16;
  const drawScallopEdge = (x1: number, y1: number, x2: number, y2: number) => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const count = Math.max(2, Math.round(len / step));
    for (let i = 0; i < count; i++) {
      const t1 = i / count;
      const t2 = (i + 1) / count;
      const ax = x1 + (x2 - x1) * t1;
      const ay = y1 + (y2 - y1) * t1;
      const bx = x1 + (x2 - x1) * t2;
      const by = y1 + (y2 - y1) * t2;
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2;
      const nx = -(by - ay) * 0.45;
      const ny = (bx - ax) * 0.45;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo(mx + nx, my + ny, bx, by);
      ctx.stroke();
    }
  };

  drawScallopEdge(x, y, x + w, y);
  drawScallopEdge(x + w, y, x + w, y + h);
  drawScallopEdge(x + w, y + h, x, y + h);
  drawScallopEdge(x, y + h, x, y);
}

function drawTitleBlockFrame(
  ctx: CanvasRenderingContext2D,
  doc: CadDocument,
  vp: ViewportTransform,
  opts: RenderOptions
) {
  const tb = doc.titleBlock;
  const spec = opts.overrideFrameSpec;
  const paperSize = spec?.paperSize || tb.paperSize || "A3";
  const orientation = spec?.orientation || tb.orientation || "landscape";
  const scaleLabel = spec?.scale || tb.scale || "1:50";

  const rect = spec?.worldBounds
    ? {
        ...spec.worldBounds,
        scaleDenom: Math.max(1, Number(scaleLabel.split(":")[1]) || 50),
      }
    : getTitleFrameWorldRect(doc, {
        paperSize,
        orientation,
        scale: scaleLabel,
      });

  const hasEmbeddedQr = Boolean(opts.qrImageElement && tb.qrEmbed?.enabled);
  const hasStripQr =
    hasEmbeddedQr && (tb.qrEmbed?.placement || "titleBlock") === "titleBlock";

  const layout = computeBottomTitleStripWorldLayout(doc, rect, {
    paperSize,
    scaleLabel,
    hasStripQr,
  });

  const sheetTopLeft = worldToScreen(
    { x: rect.fx, y: rect.fy + rect.frameH },
    vp
  );
  const sheetWpx = rect.frameW * vp.zoom;
  const sheetHpx = rect.frameH * vp.zoom;

  const innerTopLeft = worldToScreen({ x: layout.ix0, y: layout.iy1 }, vp);
  const innerWpx = layout.iw * vp.zoom;
  const innerHpx = layout.ih * vp.zoom;

  const stripTopLeft = worldToScreen(
    { x: layout.ix0, y: layout.iy0 + layout.stripH },
    vp
  );
  const stripHpx = layout.stripH * vp.zoom;

  ctx.save();
  // 1. 用紙外縁ガイド（印刷時は薄グレー破線、キャンバス上は補助ガイド）
  if (!opts.hideBackgroundGrid) {
    ctx.strokeStyle = opts.darkCanvas ? "#475569" : "#cbd5e1";
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(sheetTopLeft.x, sheetTopLeft.y, sheetWpx, sheetHpx);
  }

  // 2. 全体を囲う外枠四角
  const isMonoPrint = opts.printColorMode === "monochrome";
  const frameStroke = isMonoPrint
    ? "#000000"
    : opts.darkCanvas
      ? "#94a3b8"
      : "#1e293b";
  ctx.setLineDash([]);
  ctx.strokeStyle = frameStroke;
  ctx.lineWidth = Math.max(1.6, Math.min(4, stripHpx * 0.04));
  ctx.strokeRect(innerTopLeft.x, innerTopLeft.y, innerWpx, innerHpx);

  // 3. 下端いっぱいに伸びる高さの低い1行（帯状）表題欄
  if (innerWpx > 120 && stripHpx >= 14) {
    ctx.fillStyle = opts.darkCanvas
      ? "rgba(15, 23, 42, 0.88)"
      : "rgba(255, 255, 255, 0.96)";
    ctx.fillRect(stripTopLeft.x, stripTopLeft.y, innerWpx, stripHpx);

    // 帯の上境界線
    ctx.strokeStyle = frameStroke;
    ctx.lineWidth = Math.max(1.2, Math.min(3, stripHpx * 0.03));
    ctx.beginPath();
    ctx.moveTo(stripTopLeft.x, stripTopLeft.y);
    ctx.lineTo(stripTopLeft.x + innerWpx, stripTopLeft.y);
    ctx.stroke();

    const captionFontPx = Math.max(7, Math.min(26, Math.round(stripHpx * 0.22)));
    const valueFontPx = Math.max(9, Math.min(40, Math.round(stripHpx * 0.36)));
    const padX = Math.max(4, Math.round(stripHpx * 0.16));

    ctx.textBaseline = "top";
    ctx.textAlign = "left";

    for (let i = 0; i < layout.cells.length; i++) {
      const cell = layout.cells[i];
      const cx0 = worldToScreen({ x: cell.x0, y: layout.iy0 }, vp).x;
      const cx1 = worldToScreen({ x: cell.x1, y: layout.iy0 }, vp).x;
      const cellW = cx1 - cx0;

      // セル右端の縦区切り線（最終テキストセルはQRセルがある場合のみ描画）
      if (i < layout.cells.length - 1 || hasStripQr) {
        ctx.strokeStyle = frameStroke;
        ctx.lineWidth = Math.max(1, Math.min(2.2, stripHpx * 0.024));
        ctx.beginPath();
        ctx.moveTo(cx1, stripTopLeft.y);
        ctx.lineTo(cx1, stripTopLeft.y + stripHpx);
        ctx.stroke();
      }

      if (cellW > padX * 2 + 8) {
        ctx.fillStyle = isMonoPrint
          ? "#000000"
          : opts.darkCanvas
            ? "#94a3b8"
            : "#64748b";
        ctx.font = `600 ${captionFontPx}px sans-serif`;
        ctx.fillText(
          cell.caption,
          cx0 + padX,
          stripTopLeft.y + Math.max(2, stripHpx * 0.1),
          cellW - padX * 2
        );

        ctx.fillStyle = isMonoPrint
          ? "#000000"
          : opts.darkCanvas
            ? "#f1f5f9"
            : "#0f172a";
        ctx.font = `bold ${valueFontPx}px sans-serif`;
        ctx.fillText(
          cell.value,
          cx0 + padX,
          stripTopLeft.y + Math.max(captionFontPx + 2, stripHpx * 0.44),
          cellW - padX * 2
        );
      }
    }
  }

  if (hasEmbeddedQr) {
    drawEmbeddedQrOnCanvas(ctx, doc, vp, rect, opts, {
      innerX: innerTopLeft.x,
      innerY: innerTopLeft.y,
      innerW: innerWpx,
      innerH: innerHpx,
      stripTopY: stripTopLeft.y,
      stripH: stripHpx,
      qrCellW: layout.qrCellW * vp.zoom,
    });
  }

  ctx.restore();
}

function drawEmbeddedQrOnCanvas(
  ctx: CanvasRenderingContext2D,
  doc: CadDocument,
  vp: ViewportTransform,
  frameRect: {
    fx: number;
    fy: number;
    frameW: number;
    frameH: number;
    scaleDenom: number;
  },
  opts: RenderOptions,
  framePixels?: {
    innerX: number;
    innerY: number;
    innerW: number;
    innerH: number;
    stripTopY: number;
    stripH: number;
    qrCellW: number;
  }
) {
  if (!opts.qrImageElement || !doc.titleBlock?.qrEmbed) return;
  const qrCfg = doc.titleBlock.qrEmbed;
  const placement = qrCfg.placement || "titleBlock";

  // 下端帯状表題欄の右端セル内に収めるモード
  if (framePixels && placement === "titleBlock" && framePixels.qrCellW >= 14) {
    const cellX = framePixels.innerX + framePixels.innerW - framePixels.qrCellW;
    const cellY = framePixels.stripTopY;
    const cellW = framePixels.qrCellW;
    const cellH = framePixels.stripH;
    const pad = Math.max(1.5, Math.min(8, cellH * 0.08));
    const imgSize = Math.max(10, Math.min(cellW, cellH) - pad * 2);
    const imgX = cellX + (cellW - imgSize) / 2;
    const imgY = cellY + (cellH - imgSize) / 2;

    ctx.save();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(cellX + 0.5, cellY + 0.5, cellW - 1, cellH - 1);
    ctx.drawImage(opts.qrImageElement, imgX, imgY, imgSize, imgSize);
    ctx.restore();
    return;
  }

  const paperMm = Math.max(14, Math.min(45, qrCfg.sizeMm || 20));
  const worldQrSize = paperMm * frameRect.scaleDenom;
  const qrPx = Math.max(40, Math.min(260, worldQrSize * vp.zoom));

  let drawX = 0;
  let drawY = 0;

  if (placement === "custom" && qrCfg.customPosMm) {
    const sp = worldToScreen(qrCfg.customPosMm, vp);
    drawX = sp.x;
    drawY = sp.y - qrPx;
  } else if (framePixels && placement === "topRight") {
    drawX = framePixels.innerX + framePixels.innerW - qrPx - 10;
    drawY = framePixels.innerY + 10;
  } else if (framePixels && placement === "bottomLeft") {
    drawX = framePixels.innerX + 10;
    drawY = framePixels.stripTopY - qrPx - 22;
  } else {
    const sp = worldToScreen({ x: 0, y: 0 }, vp);
    drawX = sp.x;
    drawY = sp.y;
  }

  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 1;
  ctx.fillRect(drawX - 3, drawY - 3, qrPx + 6, qrPx + 18);
  ctx.strokeRect(drawX - 3, drawY - 3, qrPx + 6, qrPx + 18);
  ctx.drawImage(opts.qrImageElement, drawX, drawY, qrPx, qrPx);
  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 9px sans-serif";
  ctx.textAlign = "center";
  const badge =
    opts.qrBadgeLabel ||
    (qrCfg.mode === "pinned" && qrCfg.pinnedRevisionNo
      ? `QR:Rev.${qrCfg.pinnedRevisionNo}固定`
      : "QR:最新版閲覧");
  ctx.fillText(badge, drawX + qrPx / 2, drawY + qrPx + 11, qrPx + 4);
  ctx.restore();
}
