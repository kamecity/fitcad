import type { CadDocument, CadEntity, CadLayer } from "./types";

export type DrawingViewKind = "plan" | "upper_plan" | "section" | "detail";
export type SectionOrientationAxis = "X" | "Y";

export const DEFAULT_UPPER_PLAN_BASE_HEIGHT_MM = 400;
export const DEFAULT_UPPER_PLAN_WALL_HEIGHT_MM = 2400;
export const DEFAULT_SECTION_GL_Y_RATIO = 0.75;

export function isPlanLikeViewKind(kind: DrawingViewKind): boolean {
  return kind === "plan" || kind === "upper_plan";
}

export function computeDefaultSectionGlY(cropBounds: DrawingViewCropBounds): number {
  const minY = Math.min(cropBounds.y, cropBounds.y + cropBounds.height);
  const height = Math.max(1, Math.abs(cropBounds.height));
  return Math.round((minY + height * DEFAULT_SECTION_GL_Y_RATIO) * 10) / 10;
}

export function resolveSectionGlY(view: DrawingViewDefinition): number {
  if (
    view.sectionAnchor &&
    typeof view.sectionAnchor.y === "number" &&
    Number.isFinite(view.sectionAnchor.y)
  ) {
    return view.sectionAnchor.y;
  }
  return computeDefaultSectionGlY(view.cropBounds);
}

export function computeSectionGlRatioFromBottom(view: DrawingViewDefinition): number {
  const minY = Math.min(view.cropBounds.y, view.cropBounds.y + view.cropBounds.height);
  const height = Math.max(1, Math.abs(view.cropBounds.height));
  return (resolveSectionGlY(view) - minY) / height;
}

export function setSectionGlDatumY(
  view: DrawingViewDefinition,
  worldY: number
): DrawingViewDefinition {
  if (isPlanLikeViewKind(view.kind)) return view;
  const roundedY = Math.round(worldY * 10) / 10;
  const minX = Math.min(view.cropBounds.x, view.cropBounds.x + view.cropBounds.width);
  return {
    ...view,
    sectionAnchor: {
      x: view.sectionAnchor?.x ?? minX,
      gridLabel: view.sectionAnchor?.gridLabel || "X1",
      levelLabel: view.sectionAnchor?.levelLabel || "GL",
      elevationMm: 0,
      orientationAxis: view.sectionAnchor?.orientationAxis || "X",
      planeOffsetMm: view.sectionAnchor?.planeOffsetMm ?? 0,
      ...(view.sectionAnchor?.anchorSide
        ? { anchorSide: view.sectionAnchor.anchorSide }
        : {}),
      y: roundedY,
    },
  };
}

export function extractHorizontalEntityY(
  cadData: CadDocument | undefined,
  entityId: string
): number | null {
  if (!cadData || !entityId) return null;
  const ent = cadData.entities.find((e) => e.id === entityId);
  if (!ent) return null;
  if (ent.type === "line" || ent.type === "gridAxis" || ent.type === "dimension") {
    const dx = Math.abs(ent.p2.x - ent.p1.x);
    const dy = Math.abs(ent.p2.y - ent.p1.y);
    if (dx >= 1 && dy <= Math.max(2, dx * 0.02)) {
      return Math.round(((ent.p1.y + ent.p2.y) / 2) * 10) / 10;
    }
  }
  return null;
}

export type PreModelSlotId =
  | "center"
  | "top"
  | "bottom"
  | "left"
  | "right"
  | "top_right";

export type GridAnchorSide = "top" | "bottom" | "left" | "right";

export function isValidGridAnchorSide(val: unknown): val is GridAnchorSide {
  return val === "top" || val === "bottom" || val === "left" || val === "right";
}

export interface PreModelGridConnection {
  id: string;
  fromViewId: string;
  fromGridId: string;
  fromLabel?: string;
  fromAnchorSide?: GridAnchorSide;
  toViewId: string;
  toGridId: string;
  toLabel?: string;
  toAnchorSide?: GridAnchorSide;
}

export type DrawingViewDiscipline =
  | "ARCHITECTURAL"
  | "STRUCTURAL"
  | "ELECTRICAL"
  | "MECHANICAL"
  | "GROUND"
  | "OTHER";

export interface DrawingViewCropBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TwoPointCalibrationData {
  p1: { x: number; y: number };
  p2: { x: number; y: number };
  measuredDist: number;
  actualMm: number;
}

export interface DrawingViewScaleCalibration {
  /** 対象ビューの実縮尺分母（例: 1/100 なら 100, 1/50 なら 50） */
  scaleDenominator: number;
  /** 元図面シートの基準縮尺分母（例: A3混在図面を 1:100 相当で読み込んでいる場合は 100） */
  sourceSheetScaleDenominator: number;
  /** 元図面座標 → 実寸 mm へ変換する係数（scaleDenominator / sourceSheetScaleDenominator、または2点実測値から算出） */
  calibrationFactor: number;
  calibrationMode: "scale" | "two_point";
  twoPoint?: TwoPointCalibrationData;
}

export interface PlanViewAnchor {
  x: number;
  y: number;
  gridLabelX: string;
  gridLabelY: string;
  elevationMm: number;
  extrusionHeightMm: number;
}

export interface SectionViewAnchor {
  x: number;
  y: number;
  gridLabel: string;
  levelLabel: string;
  elevationMm: number;
  orientationAxis: SectionOrientationAxis;
  planeOffsetMm: number;
  anchorSide?: GridAnchorSide;
}

export type ExtractedEntityCategory =
  | "design"
  | "dimension"
  | "gridAxis"
  | "dashed"
  | "hatching"
  | "annotation"
  | "sheetFrame"
  | "symbolBox"
  | "crossDiag";

export type ModelPartStatus = "cropping" | "selecting" | "done";

export interface DrawingViewEntityFilter {
  includeDesignLines: boolean;
  includeDimensions: boolean;
  includeGridAxes: boolean;
  includeDashedLines: boolean;
  includeHatching: boolean;
  includeSheetFrame: boolean;
  includeSymbolBoxes: boolean;
  includeCrossDiags: boolean;
  excludedLayerIds: string[];
  excludedColors: string[];
  excludedLineStyles: string[];
}

export const DEFAULT_VIEW_ENTITY_FILTER: DrawingViewEntityFilter = {
  includeDesignLines: true,
  includeDimensions: true,
  includeGridAxes: false,
  includeDashedLines: true,
  includeHatching: true,
  includeSheetFrame: true,
  includeSymbolBoxes: true,
  includeCrossDiags: true,
  excludedLayerIds: [],
  excludedColors: [],
  excludedLineStyles: [],
};

export const LINE_STYLE_LABELS: Record<string, string> = {
  solid: "実線",
  dashed: "破線",
  dotted: "点線",
  center: "一点鎖線",
};

export function normalizeColorKey(raw?: string | null): string {
  const s = (raw || "").trim().toLowerCase();
  if (!s) return "#cbd5e1";
  const clean = s.startsWith("#") ? s.slice(1) : s;
  if (/^[0-9a-f]{3}$/.test(clean)) {
    return `#${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`;
  }
  if (/^[0-9a-f]{6}$/.test(clean)) {
    return `#${clean}`;
  }
  return s;
}

export function getEntityEffectiveAttributes(
  ent: CadEntity,
  layerMap: Map<string, CadLayer>
): { color: string; lineStyle: string; layerId: string; layerName: string } {
  const layer = layerMap.get(ent.layerId);
  const rawStyle =
    ent.lineStyle === "BYLAYER" ? layer?.lineStyle || "solid" : ent.lineStyle || "solid";
  const rawColor =
    ent.color === "BYLAYER" ? layer?.color || "#cbd5e1" : ent.color || "#cbd5e1";
  return {
    color: normalizeColorKey(rawColor),
    lineStyle: rawStyle.toLowerCase(),
    layerId: ent.layerId,
    layerName: layer?.name || ent.layerId || "既定レイヤー",
  };
}

export interface CanvasPosition {
  x: number;
  y: number;
  order?: number;
}

export interface SavedGridLineSnapshot {
  id: string;
  orientation: "vertical" | "horizontal" | "oblique";
  posOnAxis: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  midX: number;
  midY: number;
  label: string;
  sourceEntityIds?: string[];
  excluded?: boolean;
  starred?: boolean;
  isManual?: boolean;
}

export interface DrawingViewDefinition {
  id: string;
  label: string;
  sourceDrawingId: string;
  kind: DrawingViewKind;
  discipline: DrawingViewDiscipline;
  cropBounds: DrawingViewCropBounds;
  scale: DrawingViewScaleCalibration;
  entityFilter?: DrawingViewEntityFilter;
  excludedEntityIds?: string[];
  gridLabels?: Record<string, string>;
  gridExcludedIds?: string[];
  starredGridIds?: string[];
  promotedGridEntityIds?: string[];
  savedGridLines?: SavedGridLineSnapshot[];
  partStatus?: ModelPartStatus;
  canvasPosition?: CanvasPosition | null;
  layoutSlot?: PreModelSlotId | null;
  gridConnections?: PreModelGridConnection[];
  planAnchor?: PlanViewAnchor;
  sectionAnchor?: SectionViewAnchor;
  /** 平面図(上階) 用の下端高さ GL基準 (mm)（既定: 400） */
  baseHeightMm?: number;
  /** 平面図(上階) 用の壁高さ (mm)（既定: 2400） */
  wallHeightMm?: number;
  /** モデル専用コピー元ライブラリパーツID */
  sourceLibraryPartId?: string;
  /** どのモデルからライブラリ登録されたかの識別子 */
  createdFromModelId?: string;
  /** 元2D図面の切り出し領域内線分ハッシュ（元線変更アラート用） */
  sourceGeometryHash?: string;
  /** 元2D図面の最終更新日時スナップショット */
  sourceDrawingUpdatedAt?: string;
}

export const DRAWING_VIEW_KIND_OPTIONS: {
  value: DrawingViewKind;
  label: string;
  color: string;
}[] = [
  { value: "plan", label: "伏図 平面", color: "#38bdf8" },
  { value: "upper_plan", label: "平面図(上階)", color: "#2dd4bf" },
  { value: "section", label: "断面図", color: "#f59e0b" },
  { value: "detail", label: "詳細図", color: "#a855f7" },
];

export const VIEW_SCALE_PRESETS = [20, 30, 50, 100, 200] as const;

const VALID_VIEW_KINDS = new Set<DrawingViewKind>([
  "plan",
  "upper_plan",
  "section",
  "detail",
]);
const VALID_PREMODEL_SLOTS = new Set<PreModelSlotId>([
  "center",
  "top",
  "bottom",
  "left",
  "right",
  "top_right",
]);
const VALID_DISCIPLINES = new Set<DrawingViewDiscipline>([
  "ARCHITECTURAL",
  "STRUCTURAL",
  "ELECTRICAL",
  "MECHANICAL",
  "GROUND",
  "OTHER",
]);

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function finiteOr(val: unknown, fallback: number): number {
  return typeof val === "number" && Number.isFinite(val) ? val : fallback;
}

export function getDrawingViewKindMeta(kind: DrawingViewKind) {
  return (
    DRAWING_VIEW_KIND_OPTIONS.find((o) => o.value === kind) ||
    DRAWING_VIEW_KIND_OPTIONS[0]
  );
}

/**
 * `"1:100"` / `"1/50"` / `"50"` 等から縮尺分母（数値）を取り出す
 */
export function parseScaleDenominator(scaleStr?: string | null): number {
  if (!scaleStr) return 100;
  const trimmed = scaleStr.trim();
  const ratioMatch = trimmed.match(/1\s*[:/]\s*(\d+(?:\.\d+)?)/);
  if (ratioMatch) {
    const n = Number(ratioMatch[1]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const num = Number(trimmed);
  if (Number.isFinite(num) && num > 0) return num;
  return 100;
}

/**
 * 実縮尺分母と元図面基準縮尺分母から座標換算係数（raw unit → real mm）を算出する。
 * 例: 元図面が 1/100 基準で読み込まれており、その中の断面図が 1/50 表記なら、
 *     図面上の見た目は2倍大きいので実寸戻し係数は 50 / 100 = 0.5。
 */
export function computeScaleCalibrationFactor(
  scaleDenominator: number,
  sourceSheetScaleDenominator: number
): number {
  const denom = Math.max(1, finiteOr(scaleDenominator, 100));
  const srcDenom = Math.max(1, finiteOr(sourceSheetScaleDenominator, 100));
  return clamp(denom / srcDenom, 0.01, 100);
}

/**
 * 2点間クリック計測距離と実寸(mm)から縮尺係数を自動算出する
 */
export function computeTwoPointCalibration(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  actualMm: number,
  sourceSheetScaleDenominator: number
): {
  measuredDist: number;
  calibrationFactor: number;
  inferredScaleDenominator: number;
} {
  const measuredDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const safeMeasured = Math.max(0.001, measuredDist);
  const safeActual = Math.max(0.1, finiteOr(actualMm, 1000));
  const calibrationFactor = clamp(safeActual / safeMeasured, 0.01, 100);
  const srcDenom = Math.max(1, finiteOr(sourceSheetScaleDenominator, 100));
  const inferredScaleDenominator = Math.max(
    1,
    Math.round(calibrationFactor * srcDenom * 10) / 10
  );
  return {
    measuredDist,
    calibrationFactor,
    inferredScaleDenominator,
  };
}

export function normalizeEntityFilter(raw?: unknown): DrawingViewEntityFilter {
  if (!raw || typeof raw !== "object") {
    return {
      ...DEFAULT_VIEW_ENTITY_FILTER,
      excludedLayerIds: [],
      excludedColors: [],
      excludedLineStyles: [],
    };
  }
  const obj = raw as Record<string, unknown>;
  const excludedLayerIds = Array.isArray(obj.excludedLayerIds)
    ? Array.from(
        new Set(
          obj.excludedLayerIds
            .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
            .map((id) => id.trim())
            .slice(0, 256)
        )
      )
    : [];
  const excludedColors = Array.isArray(obj.excludedColors)
    ? Array.from(
        new Set(
          obj.excludedColors
            .filter((c): c is string => typeof c === "string" && c.trim().length > 0)
            .map((c) => normalizeColorKey(c))
            .slice(0, 128)
        )
      )
    : [];
  const excludedLineStyles = Array.isArray(obj.excludedLineStyles)
    ? Array.from(
        new Set(
          obj.excludedLineStyles
            .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
            .map((s) => s.trim().toLowerCase())
            .slice(0, 32)
        )
      )
    : [];
  return {
    includeDesignLines:
      typeof obj.includeDesignLines === "boolean"
        ? obj.includeDesignLines
        : DEFAULT_VIEW_ENTITY_FILTER.includeDesignLines,
    includeDimensions:
      typeof obj.includeDimensions === "boolean"
        ? obj.includeDimensions
        : DEFAULT_VIEW_ENTITY_FILTER.includeDimensions,
    includeGridAxes:
      typeof obj.includeGridAxes === "boolean"
        ? obj.includeGridAxes
        : DEFAULT_VIEW_ENTITY_FILTER.includeGridAxes,
    includeDashedLines:
      typeof obj.includeDashedLines === "boolean"
        ? obj.includeDashedLines
        : DEFAULT_VIEW_ENTITY_FILTER.includeDashedLines,
    includeHatching:
      typeof obj.includeHatching === "boolean"
        ? obj.includeHatching
        : DEFAULT_VIEW_ENTITY_FILTER.includeHatching,
    includeSheetFrame:
      typeof obj.includeSheetFrame === "boolean"
        ? obj.includeSheetFrame
        : DEFAULT_VIEW_ENTITY_FILTER.includeSheetFrame,
    includeSymbolBoxes:
      typeof obj.includeSymbolBoxes === "boolean"
        ? obj.includeSymbolBoxes
        : DEFAULT_VIEW_ENTITY_FILTER.includeSymbolBoxes,
    includeCrossDiags:
      typeof obj.includeCrossDiags === "boolean"
        ? obj.includeCrossDiags
        : DEFAULT_VIEW_ENTITY_FILTER.includeCrossDiags,
    excludedLayerIds,
    excludedColors,
    excludedLineStyles,
  };
}

/**
 * DB / API ペイロードの DrawingViewDefinition[] を安全に検証・正規化する
 */
export function normalizeDrawingViews(
  raw: unknown,
  fallbackDrawingId: string,
  fallbackSheetScale?: string | null
): DrawingViewDefinition[] {
  if (!Array.isArray(raw)) return [];
  const defaultSheetDenom = parseScaleDenominator(fallbackSheetScale);
  const out: DrawingViewDefinition[] = [];

  for (let i = 0; i < raw.length && i < 64; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;

    const kindRaw = String(obj.kind || "plan");
    const kind: DrawingViewKind = VALID_VIEW_KINDS.has(kindRaw as DrawingViewKind)
      ? (kindRaw as DrawingViewKind)
      : "plan";

    const discRaw = String(
      obj.discipline || (kind === "plan" ? "GROUND" : "STRUCTURAL")
    );
    const discipline: DrawingViewDiscipline = VALID_DISCIPLINES.has(
      discRaw as DrawingViewDiscipline
    )
      ? (discRaw as DrawingViewDiscipline)
      : "STRUCTURAL";

    const cb = (obj.cropBounds || {}) as Record<string, unknown>;
    const rawX = finiteOr(cb.x, 0);
    const rawY = finiteOr(cb.y, 0);
    const rawW = finiteOr(cb.width, 0);
    const rawH = finiteOr(cb.height, 0);
    const x = rawW < 0 ? rawX + rawW : rawX;
    const y = rawH < 0 ? rawY + rawH : rawY;
    const width = Math.max(1, Math.abs(rawW));
    const height = Math.max(1, Math.abs(rawH));

    const sc = (obj.scale || {}) as Record<string, unknown>;
    const sourceSheetScaleDenominator = Math.max(
      1,
      finiteOr(sc.sourceSheetScaleDenominator, defaultSheetDenom)
    );
    const scaleDenominator = Math.max(
      1,
      finiteOr(sc.scaleDenominator, sourceSheetScaleDenominator)
    );
    const calibrationMode =
      sc.calibrationMode === "two_point" ? "two_point" : "scale";
    const defaultFactor = computeScaleCalibrationFactor(
      scaleDenominator,
      sourceSheetScaleDenominator
    );
    const calibrationFactor = clamp(
      finiteOr(sc.calibrationFactor, defaultFactor),
      0.01,
      100
    );

    let twoPoint: TwoPointCalibrationData | undefined;
    if (sc.twoPoint && typeof sc.twoPoint === "object") {
      const tp = sc.twoPoint as Record<string, unknown>;
      const p1Raw = (tp.p1 || {}) as Record<string, unknown>;
      const p2Raw = (tp.p2 || {}) as Record<string, unknown>;
      const p1 = { x: finiteOr(p1Raw.x, 0), y: finiteOr(p1Raw.y, 0) };
      const p2 = { x: finiteOr(p2Raw.x, 0), y: finiteOr(p2Raw.y, 0) };
      const measuredDist = Math.max(
        0,
        finiteOr(tp.measuredDist, Math.hypot(p2.x - p1.x, p2.y - p1.y))
      );
      const actualMm = Math.max(0, finiteOr(tp.actualMm, 0));
      if (measuredDist > 0 && actualMm > 0) {
        twoPoint = { p1, p2, measuredDist, actualMm };
      }
    }

    const viewId =
      typeof obj.id === "string" && obj.id.trim()
        ? obj.id.trim().slice(0, 80)
        : `view-${i + 1}`;
    const label =
      typeof obj.label === "string" && obj.label.trim()
        ? obj.label.trim().slice(0, 80)
        : kind === "plan"
          ? `伏図 ${i + 1}`
          : kind === "upper_plan"
            ? `平面図(上階) ${i + 1}`
            : kind === "section"
              ? `断面図 ${i + 1}`
              : `詳細図 ${i + 1}`;

    let planAnchor: PlanViewAnchor | undefined;
    let sectionAnchor: SectionViewAnchor | undefined;
    let baseHeightMm: number | undefined;
    let wallHeightMm: number | undefined;

    if (isPlanLikeViewKind(kind)) {
      const pa = (obj.planAnchor || {}) as Record<string, unknown>;
      planAnchor = {
        x: finiteOr(pa.x, x),
        y: finiteOr(pa.y, y),
        gridLabelX:
          typeof pa.gridLabelX === "string"
            ? pa.gridLabelX.trim().slice(0, 24)
            : "X1",
        gridLabelY:
          typeof pa.gridLabelY === "string"
            ? pa.gridLabelY.trim().slice(0, 24)
            : "Y1",
        elevationMm: finiteOr(pa.elevationMm, -500),
        extrusionHeightMm: finiteOr(pa.extrusionHeightMm, 500),
      };
      if (kind === "upper_plan") {
        baseHeightMm = clamp(
          finiteOr(obj.baseHeightMm, DEFAULT_UPPER_PLAN_BASE_HEIGHT_MM),
          -20000,
          50000
        );
        wallHeightMm = clamp(
          finiteOr(obj.wallHeightMm, DEFAULT_UPPER_PLAN_WALL_HEIGHT_MM),
          50,
          30000
        );
      }
    } else {
      const sa = (obj.sectionAnchor || {}) as Record<string, unknown>;
      const axis: SectionOrientationAxis =
        sa.orientationAxis === "Y" ? "Y" : "X";
      const rawAnchorSide = isValidGridAnchorSide(sa.anchorSide)
        ? sa.anchorSide
        : undefined;
      sectionAnchor = {
        x: finiteOr(sa.x, x),
        y: finiteOr(sa.y, computeDefaultSectionGlY({ x, y, width, height })),
        gridLabel:
          typeof sa.gridLabel === "string"
            ? sa.gridLabel.trim().slice(0, 24)
            : "X1",
        levelLabel:
          typeof sa.levelLabel === "string"
            ? sa.levelLabel.trim().slice(0, 24)
            : "GL",
        elevationMm: finiteOr(sa.elevationMm, 0),
        orientationAxis: axis,
        planeOffsetMm: finiteOr(sa.planeOffsetMm, 0),
        ...(rawAnchorSide ? { anchorSide: rawAnchorSide } : {}),
      };
    }

    const rawSlot = typeof obj.layoutSlot === "string" ? obj.layoutSlot.trim() : "";
    const layoutSlot: PreModelSlotId | undefined = VALID_PREMODEL_SLOTS.has(
      rawSlot as PreModelSlotId
    )
      ? (rawSlot as PreModelSlotId)
      : undefined;

    const gridConnections: PreModelGridConnection[] = [];
    if (Array.isArray(obj.gridConnections)) {
      for (let j = 0; j < obj.gridConnections.length && gridConnections.length < 64; j++) {
        const gc = obj.gridConnections[j];
        if (!gc || typeof gc !== "object") continue;
        const g = gc as Record<string, unknown>;
        const fromViewId =
          typeof g.fromViewId === "string" ? g.fromViewId.trim().slice(0, 80) : "";
        const fromGridId =
          typeof g.fromGridId === "string" ? g.fromGridId.trim().slice(0, 80) : "";
        const toViewId =
          typeof g.toViewId === "string" ? g.toViewId.trim().slice(0, 80) : "";
        const toGridId =
          typeof g.toGridId === "string" ? g.toGridId.trim().slice(0, 80) : "";
        if (!fromViewId || !fromGridId || !toViewId || !toGridId) continue;
        if (fromViewId === toViewId) continue;
        const id =
          typeof g.id === "string" && g.id.trim()
            ? g.id.trim().slice(0, 120)
            : `conn-${fromViewId}-${fromGridId}-${toViewId}-${toGridId}`;
        const fromLabel =
          typeof g.fromLabel === "string" && g.fromLabel.trim()
            ? g.fromLabel.trim().slice(0, 24)
            : undefined;
        const fromAnchorSide = isValidGridAnchorSide(g.fromAnchorSide)
          ? g.fromAnchorSide
          : undefined;
        const toLabel =
          typeof g.toLabel === "string" && g.toLabel.trim()
            ? g.toLabel.trim().slice(0, 24)
            : undefined;
        const toAnchorSide = isValidGridAnchorSide(g.toAnchorSide)
          ? g.toAnchorSide
          : undefined;
        gridConnections.push({
          id,
          fromViewId,
          fromGridId,
          ...(fromLabel ? { fromLabel } : {}),
          ...(fromAnchorSide ? { fromAnchorSide } : {}),
          toViewId,
          toGridId,
          ...(toLabel ? { toLabel } : {}),
          ...(toAnchorSide ? { toAnchorSide } : {}),
        });
      }
    }

    const excludedEntityIds = Array.isArray(obj.excludedEntityIds)
      ? Array.from(
          new Set(
            obj.excludedEntityIds
              .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
              .map((id) => id.trim())
              .slice(0, 4096)
          )
        )
      : [];

    let canvasPosition: CanvasPosition | null | undefined;
    if (obj.canvasPosition === null) {
      canvasPosition = null;
    } else if (obj.canvasPosition && typeof obj.canvasPosition === "object") {
      const cp = obj.canvasPosition as Record<string, unknown>;
      if (
        typeof cp.x === "number" &&
        Number.isFinite(cp.x) &&
        typeof cp.y === "number" &&
        Number.isFinite(cp.y)
      ) {
        const orderVal =
          typeof cp.order === "number" && Number.isFinite(cp.order)
            ? Math.round(cp.order)
            : undefined;
        canvasPosition = {
          x: Math.round(cp.x * 10) / 10,
          y: Math.round(cp.y * 10) / 10,
          ...(orderVal !== undefined ? { order: orderVal } : {}),
        };
      }
    }

    let gridLabels: Record<string, string> | undefined;
    if (obj.gridLabels && typeof obj.gridLabels === "object" && !Array.isArray(obj.gridLabels)) {
      const cleaned: Record<string, string> = {};
      let cnt = 0;
      for (const [k, v] of Object.entries(obj.gridLabels as Record<string, unknown>)) {
        if (cnt >= 64) break;
        const key = k.trim().slice(0, 80);
        const val = typeof v === "string" ? v.trim().slice(0, 24) : "";
        if (key && val) {
          cleaned[key] = val;
          cnt += 1;
        }
      }
      if (cnt > 0) gridLabels = cleaned;
    }

    const gridExcludedIds = Array.isArray(obj.gridExcludedIds)
      ? Array.from(
          new Set(
            obj.gridExcludedIds
              .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
              .map((id) => id.trim().slice(0, 120))
              .slice(0, 512)
          )
        )
      : [];

    const starredGridIds = Array.isArray(obj.starredGridIds)
      ? Array.from(
          new Set(
            obj.starredGridIds
              .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
              .map((id) => id.trim().slice(0, 120))
              .slice(0, 256)
          )
        )
      : [];

    const promotedGridEntityIds = Array.isArray(obj.promotedGridEntityIds)
      ? Array.from(
          new Set(
            obj.promotedGridEntityIds
              .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
              .map((id) => id.trim().slice(0, 120))
              .slice(0, 512)
          )
        )
      : [];

    let savedGridLines: SavedGridLineSnapshot[] | undefined;
    if (Array.isArray(obj.savedGridLines)) {
      const parsed: SavedGridLineSnapshot[] = [];
      for (let gIdx = 0; gIdx < obj.savedGridLines.length && parsed.length < 256; gIdx++) {
        const rawG = obj.savedGridLines[gIdx];
        if (!rawG || typeof rawG !== "object") continue;
        const g = rawG as Record<string, unknown>;
        const id = typeof g.id === "string" ? g.id.trim().slice(0, 120) : "";
        if (!id) continue;
        const orientRaw = typeof g.orientation === "string" ? g.orientation.trim() : "";
        const orientation: SavedGridLineSnapshot["orientation"] =
          orientRaw === "vertical" || orientRaw === "horizontal" || orientRaw === "oblique"
            ? orientRaw
            : "vertical";
        const x1 = g.x1;
        const y1 = g.y1;
        const x2 = g.x2;
        const y2 = g.y2;
        const posOnAxis = g.posOnAxis;
        const midX = g.midX;
        const midY = g.midY;
        if (
          typeof x1 !== "number" ||
          !Number.isFinite(x1) ||
          typeof y1 !== "number" ||
          !Number.isFinite(y1) ||
          typeof x2 !== "number" ||
          !Number.isFinite(x2) ||
          typeof y2 !== "number" ||
          !Number.isFinite(y2) ||
          typeof posOnAxis !== "number" ||
          !Number.isFinite(posOnAxis) ||
          typeof midX !== "number" ||
          !Number.isFinite(midX) ||
          typeof midY !== "number" ||
          !Number.isFinite(midY)
        ) {
          continue;
        }
        const gLabel = typeof g.label === "string" ? g.label.trim().slice(0, 24) : "";
        const sourceEntityIds = Array.isArray(g.sourceEntityIds)
          ? Array.from(
              new Set(
                g.sourceEntityIds
                  .filter((eid): eid is string => typeof eid === "string" && eid.trim().length > 0)
                  .map((eid) => eid.trim().slice(0, 120))
                  .slice(0, 128)
              )
            )
          : undefined;
        parsed.push({
          id,
          orientation,
          posOnAxis,
          x1,
          y1,
          x2,
          y2,
          midX,
          midY,
          label: gLabel,
          ...(sourceEntityIds && sourceEntityIds.length > 0 ? { sourceEntityIds } : {}),
          ...(g.excluded === true ? { excluded: true } : {}),
          ...(g.starred === true ? { starred: true } : {}),
          ...(g.isManual === true ? { isManual: true } : {}),
        });
      }
      savedGridLines = parsed;
    }

    const rawStatus = typeof obj.partStatus === "string" ? obj.partStatus.trim() : "";
    const partStatus: ModelPartStatus | undefined =
      rawStatus === "cropping" || rawStatus === "selecting" || rawStatus === "done"
        ? rawStatus
        : undefined;

    const sourceLibraryPartId =
      typeof obj.sourceLibraryPartId === "string" && obj.sourceLibraryPartId.trim()
        ? obj.sourceLibraryPartId.trim().slice(0, 120)
        : undefined;
    const createdFromModelId =
      typeof obj.createdFromModelId === "string" && obj.createdFromModelId.trim()
        ? obj.createdFromModelId.trim().slice(0, 120)
        : undefined;
    const sourceGeometryHash =
      typeof obj.sourceGeometryHash === "string" && obj.sourceGeometryHash.trim()
        ? obj.sourceGeometryHash.trim().slice(0, 64)
        : undefined;
    const sourceDrawingUpdatedAt =
      typeof obj.sourceDrawingUpdatedAt === "string" && obj.sourceDrawingUpdatedAt.trim()
        ? obj.sourceDrawingUpdatedAt.trim().slice(0, 64)
        : undefined;

    out.push({
      id: viewId,
      label,
      sourceDrawingId:
        typeof obj.sourceDrawingId === "string" && obj.sourceDrawingId.trim()
          ? obj.sourceDrawingId.trim().slice(0, 80)
          : fallbackDrawingId,
      kind,
      discipline,
      cropBounds: { x, y, width, height },
      scale: {
        scaleDenominator,
        sourceSheetScaleDenominator,
        calibrationFactor,
        calibrationMode,
        ...(twoPoint ? { twoPoint } : {}),
      },
      entityFilter: normalizeEntityFilter(obj.entityFilter),
      ...(excludedEntityIds.length > 0 ? { excludedEntityIds } : {}),
      ...(gridLabels ? { gridLabels } : {}),
      ...(gridExcludedIds.length > 0 ? { gridExcludedIds } : {}),
      ...(starredGridIds.length > 0 ? { starredGridIds } : {}),
      ...(promotedGridEntityIds.length > 0 ? { promotedGridEntityIds } : {}),
      ...(savedGridLines !== undefined ? { savedGridLines } : {}),
      ...(partStatus ? { partStatus } : {}),
      ...(canvasPosition !== undefined ? { canvasPosition } : {}),
      ...(layoutSlot ? { layoutSlot } : {}),
      ...(gridConnections.length > 0 ? { gridConnections } : {}),
      ...(planAnchor ? { planAnchor } : {}),
      ...(sectionAnchor ? { sectionAnchor } : {}),
      ...(baseHeightMm !== undefined ? { baseHeightMm } : {}),
      ...(wallHeightMm !== undefined ? { wallHeightMm } : {}),
      ...(sourceLibraryPartId ? { sourceLibraryPartId } : {}),
      ...(createdFromModelId ? { createdFromModelId } : {}),
      ...(sourceGeometryHash ? { sourceGeometryHash } : {}),
      ...(sourceDrawingUpdatedAt ? { sourceDrawingUpdatedAt } : {}),
    });
  }

  return out;
}

export interface CroppedSegment2D {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface CroppedCircle2D {
  id: string;
  cx: number;
  cy: number;
  radius: number;
}

/**
 * Liang-Barsky アルゴリズムによる 2D 線分と矩形領域のクリッピング
 */
export function clipSegmentToRect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  bounds: DrawingViewCropBounds
): { x1: number; y1: number; x2: number; y2: number } | null {
  const minX = Math.min(bounds.x, bounds.x + bounds.width);
  const maxX = Math.max(bounds.x, bounds.x + bounds.width);
  const minY = Math.min(bounds.y, bounds.y + bounds.height);
  const maxY = Math.max(bounds.y, bounds.y + bounds.height);

  const dx = bx - ax;
  const dy = by - ay;
  let t0 = 0;
  let t1 = 1;

  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-10) {
      return q >= 0;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };

  if (
    clip(-dx, ax - minX) &&
    clip(dx, maxX - ax) &&
    clip(-dy, ay - minY) &&
    clip(dy, maxY - ay)
  ) {
    return {
      x1: ax + t0 * dx,
      y1: ay + t0 * dy,
      x2: ax + t1 * dx,
      y2: ay + t1 * dy,
    };
  }
  return null;
}

function isCyanDimensionColor(hexColor: string): boolean {
  const clean = hexColor.replace("#", "").trim().toLowerCase();
  if (!/^[0-9a-f]{6}$/.test(clean)) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return r <= 90 && g >= 160 && b >= 160;
}

export function classifyEntityForExtraction(
  ent: CadEntity,
  layerMap: Map<string, CadLayer>
): ExtractedEntityCategory {
  if (
    ent.type === "text" ||
    ent.type === "leader" ||
    ent.type === "cloud" ||
    ent.type === "hatch"
  ) {
    return "annotation";
  }
  if (ent.type === "dimension") return "dimension";
  if (ent.type === "gridAxis") return "gridAxis";

  const layer = layerMap.get(ent.layerId);
  const layerName = (layer?.name || "").toLowerCase();
  const effStyle =
    ent.lineStyle === "BYLAYER" ? layer?.lineStyle || "solid" : ent.lineStyle;
  const effColor = (
    ent.color === "BYLAYER" ? layer?.color || "" : ent.color
  ).toLowerCase();

  if (effStyle === "center" || /通り|芯|grid|axis|center/i.test(layerName)) {
    return "gridAxis";
  }
  if (/ハッチ|斜線|網掛|塗り|hatch|pattern|shade|fill/i.test(layerName)) {
    return "hatching";
  }
  if (
    ent.id.startsWith("jww-dim-") ||
    /寸法|注記|文字|引出|補助|dim|note|annot|aux/i.test(layerName) ||
    (ent.type === "line" && isCyanDimensionColor(effColor))
  ) {
    return "dimension";
  }
  if (effStyle === "dashed" || effStyle === "dotted") {
    return "dashed";
  }
  return "design";
}

export interface NonStructuralAnalysis {
  sheetFrameIds: Set<string>;
  symbolBoxIds: Set<string>;
  crossDiagIds: Set<string>;
  hatchingIds: Set<string>;
}

interface RawSegRec {
  entId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  len: number;
  isH: boolean;
  isV: boolean;
}

interface RectBoxRec {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  w: number;
  h: number;
  entIds: string[];
}

const nonStructuralCache = new WeakMap<CadDocument, NonStructuralAnalysis>();

function pointToSegDist2D(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-8) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function getEntityBBox(
  ent: CadEntity
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  if (ent.type === "line" || ent.type === "gridAxis" || ent.type === "dimension") {
    return {
      minX: Math.min(ent.p1.x, ent.p2.x),
      maxX: Math.max(ent.p1.x, ent.p2.x),
      minY: Math.min(ent.p1.y, ent.p2.y),
      maxY: Math.max(ent.p1.y, ent.p2.y),
    };
  }
  if (ent.type === "rect") {
    return {
      minX: Math.min(ent.x, ent.x + ent.width),
      maxX: Math.max(ent.x, ent.x + ent.width),
      minY: Math.min(ent.y, ent.y + ent.height),
      maxY: Math.max(ent.y, ent.y + ent.height),
    };
  }
  if (ent.type === "polyline" && ent.points.length >= 2) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of ent.points) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX, maxX, minY, maxY };
  }
  if (ent.type === "circle" || ent.type === "arc") {
    return {
      minX: ent.center.x - ent.radius,
      maxX: ent.center.x + ent.radius,
      minY: ent.center.y - ent.radius,
      maxY: ent.center.y + ent.radius,
    };
  }
  if (ent.type === "polygon") {
    return {
      minX: ent.center.x - ent.radius,
      maxX: ent.center.x + ent.radius,
      minY: ent.center.y - ent.radius,
      maxY: ent.center.y + ent.radius,
    };
  }
  return null;
}

function getArcEndpoints(arc: {
  center: { x: number; y: number };
  radius: number;
  startAngle: number;
  endAngle: number;
}): { x1: number; y1: number; x2: number; y2: number; sweep: number } {
  const sweep =
    arc.endAngle >= arc.startAngle
      ? arc.endAngle - arc.startAngle
      : Math.PI * 2 - (arc.startAngle - arc.endAngle);
  return {
    x1: arc.center.x + Math.cos(arc.startAngle) * arc.radius,
    y1: arc.center.y + Math.sin(arc.startAngle) * arc.radius,
    x2: arc.center.x + Math.cos(arc.endAngle) * arc.radius,
    y2: arc.center.y + Math.sin(arc.endAngle) * arc.radius,
    sweep,
  };
}

function clusterCoords(coords: number[], tol: number): number[] {
  if (coords.length === 0) return [];
  const sorted = [...coords].sort((a, b) => a - b);
  const clusters: number[] = [];
  let sum = sorted[0];
  let count = 1;
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] - sum / count <= tol) {
      sum += sorted[i];
      count += 1;
    } else {
      clusters.push(sum / count);
      sum = sorted[i];
      count = 1;
    }
  }
  clusters.push(sum / count);
  return clusters;
}

function reconstructAxisAlignedRects(
  lineSegs: RawSegRec[],
  docMaxDim: number
): RectBoxRec[] {
  const tol = Math.max(2, docMaxDim * 0.0025);
  const hSegs: { x0: number; x1: number; y: number; entId: string }[] = [];
  const vSegs: { x: number; y0: number; y1: number; entId: string }[] = [];

  for (const s of lineSegs) {
    if (s.len < 4) continue;
    if (s.isH) {
      hSegs.push({
        x0: Math.min(s.x1, s.x2),
        x1: Math.max(s.x1, s.x2),
        y: (s.y1 + s.y2) / 2,
        entId: s.entId,
      });
    } else if (s.isV) {
      vSegs.push({
        x: (s.x1 + s.x2) / 2,
        y0: Math.min(s.y1, s.y2),
        y1: Math.max(s.y1, s.y2),
        entId: s.entId,
      });
    }
  }
  if (hSegs.length < 2 || vSegs.length < 2 || hSegs.length > 3500 || vSegs.length > 3500) {
    return [];
  }

  hSegs.sort((a, b) => a.y - b.y);
  vSegs.sort((a, b) => a.x - b.x);

  const out: RectBoxRec[] = [];
  const seen = new Set<string>();
  const q = (v: number) => Math.round(v / Math.max(1, tol));

  // Pre-filter lookup helper for vertical segments near x
  const findVAt = (targetX: number) => {
    const res: typeof vSegs = [];
    let lo = 0;
    let hi = vSegs.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (vSegs[mid].x < targetX - tol) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < vSegs.length && vSegs[i].x <= targetX + tol; i++) {
      res.push(vSegs[i]);
    }
    return res;
  };

  for (let i = 0; i < hSegs.length && out.length < 400; i++) {
    const h1 = hSegs[i];
    const w = h1.x1 - h1.x0;
    if (w < 4) continue;
    const leftVs = findVAt(h1.x0);
    if (leftVs.length === 0) continue;
    const rightVs = findVAt(h1.x1);
    if (rightVs.length === 0) continue;

    for (const vL of leftVs) {
      // Check if vL touches h1.y at either bottom or top
      const startAtBottom = Math.abs(vL.y0 - h1.y) <= tol;
      const startAtTop = Math.abs(vL.y1 - h1.y) <= tol;
      if (!startAtBottom && !startAtTop) continue;
      const y0 = startAtBottom ? h1.y : vL.y0;
      const y1 = startAtBottom ? vL.y1 : h1.y;
      const h = y1 - y0;
      if (h < 4) continue;

      const vR = rightVs.find(
        (vr) => Math.abs(vr.y0 - y0) <= tol && Math.abs(vr.y1 - y1) <= tol
      );
      if (!vR) continue;

      const otherY = startAtBottom ? y1 : y0;
      // Find matching horizontal segment at otherY
      let lo = 0;
      let hi = hSegs.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (hSegs[mid].y < otherY - tol) lo = mid + 1;
        else hi = mid;
      }
      for (let j = lo; j < hSegs.length && hSegs[j].y <= otherY + tol; j++) {
        const h2 = hSegs[j];
        if (h2.entId === h1.entId) continue;
        if (Math.abs(h2.x0 - h1.x0) <= tol && Math.abs(h2.x1 - h1.x1) <= tol) {
          const key = `${q(h1.x0)}:${q(y0)}:${q(h1.x1)}:${q(y1)}`;
          if (!seen.has(key)) {
            seen.add(key);
            out.push({
              x0: h1.x0,
              y0,
              x1: h1.x1,
              y1,
              w,
              h,
              entIds: [h1.entId, h2.entId, vL.entId, vR.entId],
            });
          }
          break;
        }
      }
    }
  }

  return out;
}

/**
 * 色・ハッチングに依存しない幾何ルールで非構造要素（図面枠/欄外・記号枠/断面記号・対角線×）を判定する。
 * CadDocument オブジェクト単位で WeakMap キャッシュされる。
 */
export function analyzeNonStructuralEntities(
  cadData: CadDocument
): NonStructuralAnalysis {
  const cached = nonStructuralCache.get(cadData);
  if (cached) return cached;

  const sheetFrameIds = new Set<string>();
  const symbolBoxIds = new Set<string>();
  const crossDiagIds = new Set<string>();
  const hatchingIds = new Set<string>();

  const entities = cadData?.entities || [];
  const layerMap = new Map<string, CadLayer>();
  for (const l of cadData?.layers || []) {
    layerMap.set(l.id, l);
  }

  let docMinX = Infinity;
  let docMaxX = -Infinity;
  let docMinY = Infinity;
  let docMaxY = -Infinity;

  const lineSegs: RawSegRec[] = [];
  const diagSegs: RawSegRec[] = [];
  const rectBoxes: RectBoxRec[] = [];
  const circles: { entId: string; cx: number; cy: number; r: number }[] = [];
  const semiArcs: {
    entId: string;
    cx: number;
    cy: number;
    r: number;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  }[] = [];
  const texts: { x: number; y: number; text: string; fontSize: number }[] = [];
  const gridXCoords: number[] = [];
  const gridYCoords: number[] = [];

  for (const ent of entities) {
    if (ent.type === "text") {
      texts.push({
        x: ent.position.x,
        y: ent.position.y,
        text: (ent.text || "").trim(),
        fontSize: Number.isFinite(ent.fontSize) && ent.fontSize > 0 ? ent.fontSize : 12,
      });
      continue;
    }
    if (ent.type === "leader" || ent.type === "cloud" || ent.type === "hatch") {
      continue;
    }

    const bb = getEntityBBox(ent);
    if (bb) {
      if (bb.minX < docMinX) docMinX = bb.minX;
      if (bb.maxX > docMaxX) docMaxX = bb.maxX;
      if (bb.minY < docMinY) docMinY = bb.minY;
      if (bb.maxY > docMaxY) docMaxY = bb.maxY;
    }

    const baseCat = classifyEntityForExtraction(ent, layerMap);
    if (baseCat === "gridAxis") {
      if (ent.type === "line" || ent.type === "gridAxis") {
        const dx = Math.abs(ent.p2.x - ent.p1.x);
        const dy = Math.abs(ent.p2.y - ent.p1.y);
        const len = Math.hypot(dx, dy);
        if (len >= 20) {
          if (dx <= Math.max(2, len * 0.03)) gridXCoords.push((ent.p1.x + ent.p2.x) / 2);
          else if (dy <= Math.max(2, len * 0.03)) gridYCoords.push((ent.p1.y + ent.p2.y) / 2);
        }
      }
      continue;
    }
    if (baseCat === "dimension") continue;

    if (ent.type === "line") {
      const dx = ent.p2.x - ent.p1.x;
      const dy = ent.p2.y - ent.p1.y;
      const len = Math.hypot(dx, dy);
      if (len < 0.5) continue;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);
      const orthoTol = Math.max(0.8, len * 0.025);
      const isH = absDy <= orthoTol && absDx > orthoTol;
      const isV = absDx <= orthoTol && absDy > orthoTol;
      const rec: RawSegRec = {
        entId: ent.id,
        x1: ent.p1.x,
        y1: ent.p1.y,
        x2: ent.p2.x,
        y2: ent.p2.y,
        len,
        isH,
        isV,
      };
      lineSegs.push(rec);
      if (!isH && !isV && len >= 4) {
        diagSegs.push(rec);
      }
    } else if (ent.type === "rect") {
      const x0 = Math.min(ent.x, ent.x + ent.width);
      const y0 = Math.min(ent.y, ent.y + ent.height);
      const x1 = Math.max(ent.x, ent.x + ent.width);
      const y1 = Math.max(ent.y, ent.y + ent.height);
      const w = x1 - x0;
      const h = y1 - y0;
      if (w >= 2 && h >= 2) {
        rectBoxes.push({ x0, y0, x1, y1, w, h, entIds: [ent.id] });
      }
    } else if (ent.type === "polyline" && ent.closed && ent.points.length === 4) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of ent.points) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const w = maxX - minX;
      const h = maxY - minY;
      const tol = Math.max(2, Math.max(w, h) * 0.03);
      const allOnBorder = ent.points.every(
        (p) =>
          (Math.abs(p.x - minX) <= tol || Math.abs(p.x - maxX) <= tol) &&
          (Math.abs(p.y - minY) <= tol || Math.abs(p.y - maxY) <= tol)
      );
      if (allOnBorder && w >= 2 && h >= 2) {
        rectBoxes.push({ x0: minX, y0: minY, x1: maxX, y1: maxY, w, h, entIds: [ent.id] });
      }
    } else if (ent.type === "circle") {
      if (ent.radius >= 1) {
        circles.push({ entId: ent.id, cx: ent.center.x, cy: ent.center.y, r: ent.radius });
      }
    } else if (ent.type === "arc") {
      const ep = getArcEndpoints(ent);
      if (ent.radius >= 1 && Math.abs(ep.sweep - Math.PI) <= 0.38) {
        semiArcs.push({
          entId: ent.id,
          cx: ent.center.x,
          cy: ent.center.y,
          r: ent.radius,
          x1: ep.x1,
          y1: ep.y1,
          x2: ep.x2,
          y2: ep.y2,
        });
      }
    }
  }

  const docW = Number.isFinite(docMinX) ? Math.max(1, docMaxX - docMinX) : 0;
  const docH = Number.isFinite(docMinY) ? Math.max(1, docMaxY - docMinY) : 0;
  const docMaxDim = Math.max(docW, docH);

  if (docMaxDim > 20) {
    // Reconstruct rectangles formed by 4 individual orthogonal line entities
    const lineRects = reconstructAxisAlignedRects(lineSegs, docMaxDim);
    for (const lr of lineRects) {
      rectBoxes.push(lr);
    }

    // Rule 1: Outer Sheet Frame (paper ratio ~1:1.414, A4/A3/A2/A1)
    const docRatio = Math.max(docW, docH) / Math.max(1, Math.min(docW, docH));
    const isPaperRatioDoc = docRatio >= 1.18 && docRatio <= 1.68;

    for (const rb of rectBoxes) {
      const rRatio = Math.max(rb.w, rb.h) / Math.max(1, Math.min(rb.w, rb.h));
      const nearOuter =
        rb.w >= docW * 0.82 &&
        rb.h >= docH * 0.82 &&
        rb.x0 - docMinX <= docW * 0.08 &&
        docMaxX - rb.x1 <= docW * 0.08 &&
        rb.y0 - docMinY <= docH * 0.08 &&
        docMaxY - rb.y1 <= docH * 0.08;
      if (nearOuter && rRatio >= 1.18 && rRatio <= 1.68) {
        for (const id of rb.entIds) sheetFrameIds.add(id);
      }
    }

    if (isPaperRatioDoc) {
      for (const s of lineSegs) {
        if (s.isH && s.len >= docW * 0.72) {
          const yMid = (s.y1 + s.y2) / 2;
          if (yMid - docMinY <= docH * 0.06 || docMaxY - yMid <= docH * 0.06) {
            sheetFrameIds.add(s.entId);
          }
        } else if (s.isV && s.len >= docH * 0.72) {
          const xMid = (s.x1 + s.x2) / 2;
          if (xMid - docMinX <= docW * 0.06 || docMaxX - xMid <= docW * 0.06) {
            sheetFrameIds.add(s.entId);
          }
        }
      }
    }

    // Rule 2: Title block / legend outside building grid intersection bbox + margin
    const clusterTol = Math.max(20, docMaxDim * 0.006);
    const ux = clusterCoords(gridXCoords, clusterTol);
    const uy = clusterCoords(gridYCoords, clusterTol);
    if (ux.length >= 2 && uy.length >= 2) {
      const gMinX = ux[0];
      const gMaxX = ux[ux.length - 1];
      const gMinY = uy[0];
      const gMaxY = uy[uy.length - 1];
      const gW = gMaxX - gMinX;
      const gH = gMaxY - gMinY;
      if (gW >= docW * 0.15 || gH >= docH * 0.15) {
        const padX = Math.max(gW * 0.25, docW * 0.04);
        const padY = Math.max(gH * 0.25, docH * 0.04);
        const bMinX = gMinX - padX;
        const bMaxX = gMaxX + padX;
        const bMinY = gMinY - padY;
        const bMaxY = gMaxY + padY;

        for (const ent of entities) {
          if (sheetFrameIds.has(ent.id)) continue;
          const baseCat = classifyEntityForExtraction(ent, layerMap);
          if (baseCat === "annotation" || baseCat === "gridAxis") continue;
          const bb = getEntityBBox(ent);
          if (!bb) continue;
          const strictlyOutside =
            bb.maxX < bMinX ||
            bb.minX > bMaxX ||
            bb.maxY < bMinY ||
            bb.minY > bMaxY;
          if (strictlyOutside) {
            sheetFrameIds.add(ent.id);
          }
        }
      }
    }

    // Rule 3: Small symbol boxes (circle, small rect, capsule/pill oval) containing text + internal dividers
    const smallMax = Math.max(docMaxDim * 0.09, 25);

    // 3a: Small circles containing text
    for (const c of circles) {
      if (c.r > smallMax * 0.5) continue;
      const hasText = texts.some(
        (t) => Math.hypot(t.x - c.cx, t.y - c.cy) <= c.r * 1.25
      );
      if (!hasText) continue;
      symbolBoxIds.add(c.entId);
      for (const s of lineSegs) {
        if (s.len > c.r * 2.2) continue;
        if (
          Math.hypot(s.x1 - c.cx, s.y1 - c.cy) <= c.r * 1.08 &&
          Math.hypot(s.x2 - c.cx, s.y2 - c.cy) <= c.r * 1.08
        ) {
          symbolBoxIds.add(s.entId);
        }
      }
    }

    // 3b: Small rectangles containing text + internal divider lines
    for (const rb of rectBoxes) {
      if (rb.w > smallMax || rb.h > smallMax) continue;
      const ratio = Math.max(rb.w, rb.h) / Math.max(1, Math.min(rb.w, rb.h));
      if (ratio > 6) continue;
      const pad = Math.max(rb.w, rb.h) * 0.18;
      const hasText = texts.some(
        (t) =>
          t.x >= rb.x0 - pad &&
          t.x <= rb.x1 + pad &&
          t.y >= rb.y0 - pad &&
          t.y <= rb.y1 + pad
      );
      if (!hasText) continue;
      for (const id of rb.entIds) symbolBoxIds.add(id);

      const inTol = Math.max(1.5, Math.min(rb.w, rb.h) * 0.08);
      for (const s of lineSegs) {
        if (s.len > Math.max(rb.w, rb.h) * 1.08) continue;
        const inside =
          Math.min(s.x1, s.x2) >= rb.x0 - inTol &&
          Math.max(s.x1, s.x2) <= rb.x1 + inTol &&
          Math.min(s.y1, s.y2) >= rb.y0 - inTol &&
          Math.max(s.y1, s.y2) <= rb.y1 + inTol;
        if (!inside) continue;
        if ((s.isH && s.len >= rb.w * 0.72) || (s.isV && s.len >= rb.h * 0.72)) {
          symbolBoxIds.add(s.entId);
        }
      }
    }

    // 3c: Capsule / pill ovals (2 semicircles + 2 parallel connecting lines) containing text
    const smallSemiArcs = semiArcs.filter((a) => a.r <= smallMax * 0.5);
    for (let i = 0; i < smallSemiArcs.length; i++) {
      const a1 = smallSemiArcs[i];
      for (let j = i + 1; j < smallSemiArcs.length; j++) {
        const a2 = smallSemiArcs[j];
        if (Math.abs(a1.r - a2.r) > Math.max(1, a1.r * 0.18)) continue;
        const dist = Math.hypot(a2.cx - a1.cx, a2.cy - a1.cy);
        const avgR = (a1.r + a2.r) / 2;
        if (dist < avgR * 0.3 || dist > avgR * 9) continue;

        const hasText = texts.some(
          (t) => pointToSegDist2D(t.x, t.y, a1.cx, a1.cy, a2.cx, a2.cy) <= avgR * 1.25
        );
        if (!hasText) continue;

        const uxAxis = (a2.cx - a1.cx) / dist;
        const uyAxis = (a2.cy - a1.cy) / dist;
        const nxAxis = -uyAxis;
        const nyAxis = uxAxis;

        // Look for 2 parallel lines at offset +avgR and -avgR
        let posLine: RawSegRec | null = null;
        let negLine: RawSegRec | null = null;
        const offTol = Math.max(1.5, avgR * 0.25);

        for (const s of lineSegs) {
          if (Math.abs(s.len - dist) > Math.max(2, dist * 0.28 + avgR * 0.4)) continue;
          const sx = (s.x2 - s.x1) / s.len;
          const sy = (s.y2 - s.y1) / s.len;
          const parallel = Math.abs(sx * uxAxis + sy * uyAxis) >= 0.96;
          if (!parallel) continue;
          const mx = (s.x1 + s.x2) / 2 - a1.cx;
          const my = (s.y1 + s.y2) / 2 - a1.cy;
          const normalOff = mx * nxAxis + my * nyAxis;
          const alongProj = mx * uxAxis + my * uyAxis;
          if (alongProj < -avgR * 0.4 || alongProj > dist + avgR * 0.4) continue;
          if (Math.abs(normalOff - avgR) <= offTol) posLine = s;
          else if (Math.abs(normalOff + avgR) <= offTol) negLine = s;
        }

        if (posLine && negLine) {
          symbolBoxIds.add(a1.entId);
          symbolBoxIds.add(a2.entId);
          symbolBoxIds.add(posLine.entId);
          symbolBoxIds.add(negLine.entId);
          // Internal divider lines inside capsule
          for (const s of lineSegs) {
            if (s.len > dist + avgR * 2.2) continue;
            if (
              pointToSegDist2D(s.x1, s.y1, a1.cx, a1.cy, a2.cx, a2.cy) <= avgR * 1.05 &&
              pointToSegDist2D(s.x2, s.y2, a1.cx, a1.cy, a2.cx, a2.cy) <= avgR * 1.05
            ) {
              symbolBoxIds.add(s.entId);
            }
          }
        }
      }
    }

    // Rule 4: X diagonal pairs matching closed rectangle corners
    for (const rb of rectBoxes) {
      if (rb.w < 5 || rb.h < 5) continue;
      // Skip outer sheet frame rects
      if (rb.entIds.some((id) => sheetFrameIds.has(id))) continue;
      const tol = Math.max(2, Math.min(rb.w, rb.h) * 0.07);
      let d1: RawSegRec | null = null;
      let d2: RawSegRec | null = null;

      for (const s of diagSegs) {
        const hitBLTR =
          (Math.hypot(s.x1 - rb.x0, s.y1 - rb.y0) <= tol &&
            Math.hypot(s.x2 - rb.x1, s.y2 - rb.y1) <= tol) ||
          (Math.hypot(s.x2 - rb.x0, s.y2 - rb.y0) <= tol &&
            Math.hypot(s.x1 - rb.x1, s.y1 - rb.y1) <= tol);
        if (hitBLTR) {
          d1 = s;
          continue;
        }
        const hitTLBR =
          (Math.hypot(s.x1 - rb.x0, s.y1 - rb.y1) <= tol &&
            Math.hypot(s.x2 - rb.x1, s.y2 - rb.y0) <= tol) ||
          (Math.hypot(s.x2 - rb.x0, s.y2 - rb.y1) <= tol &&
            Math.hypot(s.x1 - rb.x1, s.y1 - rb.y0) <= tol);
        if (hitTLBR) {
          d2 = s;
        }
      }

      if (d1 && d2) {
        crossDiagIds.add(d1.entId);
        crossDiagIds.add(d2.entId);
      }
    }

    // Rule 5: Section cut marks near short uppercase labels (/^[A-Z](')?$/)
    const sectionLabelRe = /^[A-Z](')?$/;
    for (const t of texts) {
      if (!sectionLabelRe.test(t.text)) continue;
      const radius = Math.max(t.fontSize * 3.8, docMaxDim * 0.025, 22);
      const maxSegLen = radius * 1.75;
      const nearSegs = lineSegs.filter(
        (s) =>
          s.len >= 1 &&
          s.len <= maxSegLen &&
          (Math.hypot(s.x1 - t.x, s.y1 - t.y) <= radius ||
            Math.hypot(s.x2 - t.x, s.y2 - t.y) <= radius)
      );
      if (nearSegs.length < 2) continue;

      const joinTol = Math.max(2, radius * 0.16);
      for (let i = 0; i < nearSegs.length; i++) {
        const a = nearSegs[i];
        const aEnds = [
          { x: a.x1, y: a.y1, ox: a.x2, oy: a.y2 },
          { x: a.x2, y: a.y2, ox: a.x1, oy: a.y1 },
        ];
        for (let j = i + 1; j < nearSegs.length; j++) {
          const b = nearSegs[j];
          const bEnds = [
            { x: b.x1, y: b.y1, ox: b.x2, oy: b.y2 },
            { x: b.x2, y: b.y2, ox: b.x1, oy: b.y1 },
          ];
          let matched = false;
          for (const ae of aEnds) {
            for (const be of bEnds) {
              if (Math.hypot(ae.x - be.x, ae.y - be.y) > joinTol) continue;
              const vaX = (ae.ox - ae.x) / a.len;
              const vaY = (ae.oy - ae.y) / a.len;
              const vbX = (be.ox - be.x) / b.len;
              const vbY = (be.oy - be.y) / b.len;
              const dot = vaX * vbX + vaY * vbY;
              const isLShape = Math.abs(dot) <= 0.25;
              const lenRatio = Math.min(a.len, b.len) / Math.max(a.len, b.len);
              const isArrowHead = dot >= 0.4 && dot <= 0.97 && lenRatio >= 0.6;
              if (isLShape || isArrowHead) {
                symbolBoxIds.add(a.entId);
                symbolBoxIds.add(b.entId);
                matched = true;
                break;
              }
            }
            if (matched) break;
          }
        }
      }
    }
    // Rule 6: Geometric parallel diagonal hatching (>= 4 evenly spaced parallel diagonal lines)
    const maxHatchLen = Math.max(docMaxDim * 0.35, 100);
    const maxHatchSpacing = Math.max(docMaxDim * 0.04, 400);
    const hatchBuckets = new Map<
      number,
      { entId: string; normalOff: number; alongOff: number; len: number }[]
    >();
    for (const s of diagSegs) {
      if (s.len < 2 || s.len > maxHatchLen) continue;
      if (crossDiagIds.has(s.entId) || sheetFrameIds.has(s.entId)) continue;
      let deg = (Math.atan2(s.y2 - s.y1, s.x2 - s.x1) * 180) / Math.PI;
      if (deg < 0) deg += 180;
      if (deg >= 180) deg -= 180;
      // Ignore near-horizontal / near-vertical lines (within 8 deg)
      if (deg < 8 || deg > 172 || (deg > 82 && deg < 98)) continue;
      const bin = Math.round(deg / 3) * 3;
      const rad = (bin * Math.PI) / 180;
      const nx = -Math.sin(rad);
      const ny = Math.cos(rad);
      const ux = Math.cos(rad);
      const uy = Math.sin(rad);
      const mx = (s.x1 + s.x2) / 2;
      const my = (s.y1 + s.y2) / 2;
      const list = hatchBuckets.get(bin) || [];
      list.push({
        entId: s.entId,
        normalOff: mx * nx + my * ny,
        alongOff: mx * ux + my * uy,
        len: s.len,
      });
      hatchBuckets.set(bin, list);
    }

    for (const bucket of hatchBuckets.values()) {
      if (bucket.length < 4) continue;
      bucket.sort((a, b) => a.normalOff - b.normalOff);
      // Group consecutive lines with close normal offset and nearby along-axis position
      let run: typeof bucket = [bucket[0]];
      const flushRun = () => {
        if (run.length < 4) return;
        const spacings: number[] = [];
        for (let k = 1; k < run.length; k++) {
          const sp = run[k].normalOff - run[k - 1].normalOff;
          if (sp > 0.5) spacings.push(sp);
        }
        if (spacings.length < 3) return;
        spacings.sort((a, b) => a - b);
        const median = spacings[Math.floor(spacings.length / 2)];
        if (median <= 0.5 || median > maxHatchSpacing) return;
        const regularCount = spacings.filter(
          (sp) => sp >= median * 0.4 && sp <= median * 2.5
        ).length;
        if (regularCount >= Math.max(3, Math.floor(spacings.length * 0.65))) {
          for (const item of run) hatchingIds.add(item.entId);
        }
      };

      for (let k = 1; k < bucket.length; k++) {
        const prev = run[run.length - 1];
        const curr = bucket[k];
        const dNorm = curr.normalOff - prev.normalOff;
        const dAlong = Math.abs(curr.alongOff - prev.alongOff);
        const alongLimit = Math.max(prev.len, curr.len) * 1.8;
        if (dNorm > 0.5 && dNorm <= maxHatchSpacing && dAlong <= alongLimit) {
          run.push(curr);
        } else {
          flushRun();
          run = [curr];
        }
      }
      flushRun();
    }
  }

  const result: NonStructuralAnalysis = {
    sheetFrameIds,
    symbolBoxIds,
    crossDiagIds,
    hatchingIds,
  };
  nonStructuralCache.set(cadData, result);
  return result;
}

export function classifyEntityWithContext(
  ent: CadEntity,
  layerMap: Map<string, CadLayer>,
  analysis?: NonStructuralAnalysis
): ExtractedEntityCategory {
  const base = classifyEntityForExtraction(ent, layerMap);
  if (
    base === "annotation" ||
    base === "gridAxis" ||
    base === "dimension" ||
    base === "hatching"
  ) {
    return base;
  }
  if (analysis) {
    if (analysis.hatchingIds.has(ent.id)) return "hatching";
    if (analysis.sheetFrameIds.has(ent.id)) return "sheetFrame";
    if (analysis.crossDiagIds.has(ent.id)) return "crossDiag";
    if (analysis.symbolBoxIds.has(ent.id)) return "symbolBox";
  }
  return base;
}

export type ExtractorDisplayMode = "show" | "dim" | "hide";
export type ExtractorTextDisplayMode = "clear" | "dim" | "hide";

export const EXTRACTOR_DIM_COLOR = "rgba(148, 163, 184, 0.30)";
export const EXTRACTOR_GRID_DIM_COLOR = "rgba(148, 163, 184, 0.26)";
export const EXTRACTOR_GRID_REF_COLOR = "rgba(148, 163, 184, 0.42)";
export const EXTRACTOR_TEXT_DIM_COLOR = "rgba(148, 163, 184, 0.34)";

export interface BuildExtractorDisplayOptions {
  cropBounds?: DrawingViewCropBounds | null;
  cropEntityIdSet?: ReadonlySet<string> | null;
  exclusionReasonMap: ReadonlyMap<string, string>;
  hasSelectedView: boolean;
  rightTab: "design" | "grid";
  excludedDisplayMode: ExtractorDisplayMode;
  textDisplayMode: ExtractorTextDisplayMode;
  gridTabEntitySets?: {
    activeGridEntityIds: ReadonlySet<string>;
    excludedGridEntityIds: ReadonlySet<string>;
    excludedGridTextIds: ReadonlySet<string>;
    excludedByRuleEntityIds: ReadonlySet<string>;
  };
}

/**
 * モデルパーツ編集キャンバス用の表示ドキュメントを生成する純粋関数。
 * - レイヤーの visible は表示側で true に正規化し、除外トグル「薄く表示」「表示」時に非表示レイヤーが黙って消えることを防ぐ。
 * - 描画順を [除外済み下層 → 参照線/テキスト → 有効最前面] の3バケットに分け、重複線分でも除外線が有効線の上に描画されないようにする。
 * - rgba(...) を用いることで darkCanvas 時の自動白反転を防止する。
 */
export function buildExtractorDisplayDocument(
  sourceCadData: CadDocument,
  opts: BuildExtractorDisplayOptions
): CadDocument {
  const {
    cropBounds,
    cropEntityIdSet,
    exclusionReasonMap,
    hasSelectedView,
    rightTab,
    excludedDisplayMode,
    textDisplayMode,
    gridTabEntitySets,
  } = opts;

  const cMinX = cropBounds ? Math.min(cropBounds.x, cropBounds.x + cropBounds.width) : -Infinity;
  const cMaxX = cropBounds ? Math.max(cropBounds.x, cropBounds.x + cropBounds.width) : Infinity;
  const cMinY = cropBounds ? Math.min(cropBounds.y, cropBounds.y + cropBounds.height) : -Infinity;
  const cMaxY = cropBounds ? Math.max(cropBounds.y, cropBounds.y + cropBounds.height) : Infinity;

  const excludedUnderlayEntities: CadEntity[] = [];
  const referenceEntities: CadEntity[] = [];
  const activeTopEntities: CadEntity[] = [];

  for (const ent of sourceCadData.entities || []) {
    if (ent.type === "text" || ent.type === "leader") {
      if (cropBounds && ent.type === "text") {
        if (
          ent.position.x < cMinX ||
          ent.position.x > cMaxX ||
          ent.position.y < cMinY ||
          ent.position.y > cMaxY
        ) {
          continue;
        }
      }
      const isExcludedGridText =
        hasSelectedView &&
        rightTab === "grid" &&
        Boolean(gridTabEntitySets?.excludedGridTextIds.has(ent.id));
      if (isExcludedGridText) {
        if (excludedDisplayMode === "hide") continue;
        if (excludedDisplayMode === "dim") {
          excludedUnderlayEntities.push({ ...ent, color: EXTRACTOR_DIM_COLOR });
          continue;
        }
        referenceEntities.push(ent);
        continue;
      }
      if (textDisplayMode === "hide") continue;
      if (textDisplayMode === "dim") {
        referenceEntities.push({ ...ent, color: EXTRACTOR_TEXT_DIM_COLOR });
      } else {
        referenceEntities.push(ent);
      }
      continue;
    }

    if (ent.type === "cloud" || ent.type === "hatch") {
      continue;
    }
    if (cropEntityIdSet && !cropEntityIdSet.has(ent.id)) {
      continue;
    }

    const isExcluded = exclusionReasonMap.has(ent.id);

    if (hasSelectedView && rightTab === "grid") {
      const isActiveGrid =
        Boolean(gridTabEntitySets?.activeGridEntityIds.has(ent.id)) && !isExcluded;
      const isExcludedByRule = Boolean(gridTabEntitySets?.excludedByRuleEntityIds.has(ent.id));
      const isExcludedGrid = Boolean(gridTabEntitySets?.excludedGridEntityIds.has(ent.id));

      if (isActiveGrid) {
        activeTopEntities.push({ ...ent, color: "#22d3ee", lineWidth: 2.2 });
      } else if (isExcludedByRule || isExcludedGrid || isExcluded) {
        if (excludedDisplayMode === "show") {
          if (isExcludedGrid) {
            excludedUnderlayEntities.push({ ...ent, color: "#22d3ee", lineWidth: 1.8 });
          } else {
            excludedUnderlayEntities.push({
              ...ent,
              lineWidth: Math.max(1.2, ent.lineWidth || 1.2),
            });
          }
        } else if (excludedDisplayMode === "dim") {
          excludedUnderlayEntities.push({
            ...ent,
            color: EXTRACTOR_GRID_DIM_COLOR,
            lineWidth: 0.8,
          });
        }
      } else {
        // Non-grid active design lines stay subtly visible as reference in Grid tab
        referenceEntities.push({
          ...ent,
          color: EXTRACTOR_GRID_REF_COLOR,
          lineWidth: 1.0,
        });
      }
      continue;
    }

    // Design tab (or full sheet overview)
    if (isExcluded) {
      if (excludedDisplayMode === "show") {
        excludedUnderlayEntities.push({
          ...ent,
          lineWidth: Math.max(1.4, ent.lineWidth || 1.4),
        });
      } else if (excludedDisplayMode === "dim") {
        excludedUnderlayEntities.push({
          ...ent,
          color: EXTRACTOR_DIM_COLOR,
          lineWidth: 0.9,
        });
      }
      continue;
    }
    activeTopEntities.push({ ...ent, lineWidth: Math.max(1.8, ent.lineWidth || 1.8) });
  }

  return {
    ...sourceCadData,
    layers: (sourceCadData.layers || []).map((l) => ({ ...l, visible: true })),
    entities: [...excludedUnderlayEntities, ...referenceEntities, ...activeTopEntities],
  };
}

export type DesignPopoverActionKind =
  | "exclude_one"
  | "restore_one"
  | "toggle_layer"
  | "toggle_color"
  | "toggle_style";

export interface DesignPopoverActionItem {
  kind: DesignPopoverActionKind;
  isPrimaryRestore: boolean;
  isExcludedAttr: boolean;
}

/**
 * 設計実線タブの要素ポップアップに表示するアクション順と復元優先度を解決する純粋関数。
 * 除外中の要素（個別除外／レイヤー除外／色除外／線種除外）では「個別除外」を表示せず、
 * 対応する復元アクションを先頭のプライマリボタンとして返す。
 */
export function resolveDesignPopoverActions(state: {
  isManuallyExcluded: boolean;
  layerExcluded: boolean;
  colorExcluded: boolean;
  styleExcluded: boolean;
  hasOtherExclusionReason?: boolean;
}): DesignPopoverActionItem[] {
  const isExcluded =
    state.isManuallyExcluded ||
    state.layerExcluded ||
    state.colorExcluded ||
    state.styleExcluded ||
    Boolean(state.hasOtherExclusionReason);

  if (!isExcluded) {
    return [
      { kind: "exclude_one", isPrimaryRestore: false, isExcludedAttr: false },
      { kind: "toggle_color", isPrimaryRestore: false, isExcludedAttr: false },
      { kind: "toggle_layer", isPrimaryRestore: false, isExcludedAttr: false },
      { kind: "toggle_style", isPrimaryRestore: false, isExcludedAttr: false },
    ];
  }

  const actions: DesignPopoverActionItem[] = [];
  const addedAttrs = new Set<DesignPopoverActionKind>();

  if (state.isManuallyExcluded) {
    actions.push({ kind: "restore_one", isPrimaryRestore: true, isExcludedAttr: true });
  }
  if (state.layerExcluded) {
    actions.push({
      kind: "toggle_layer",
      isPrimaryRestore: actions.length === 0,
      isExcludedAttr: true,
    });
    addedAttrs.add("toggle_layer");
  }
  if (state.colorExcluded) {
    actions.push({
      kind: "toggle_color",
      isPrimaryRestore: actions.length === 0,
      isExcludedAttr: true,
    });
    addedAttrs.add("toggle_color");
  }
  if (state.styleExcluded) {
    actions.push({
      kind: "toggle_style",
      isPrimaryRestore: actions.length === 0,
      isExcludedAttr: true,
    });
    addedAttrs.add("toggle_style");
  }

  for (const attr of ["toggle_color", "toggle_layer", "toggle_style"] as const) {
    if (!addedAttrs.has(attr)) {
      actions.push({ kind: attr, isPrimaryRestore: false, isExcludedAttr: false });
    }
  }

  return actions;
}

export interface PickedEntityInfo {
  entityId: string;
  entityType: CadEntity["type"];
  category: ExtractedEntityCategory;
  color: string;
  lineStyle: string;
  layerId: string;
  layerName: string;
}

export interface FindNearestEntityOptions {
  /** 元図面データ。指定時は色・線種・レイヤー・カテゴリを displayCadData の減光色ではなく元エンティティから取得する */
  sourceCadData?: CadDocument;
  /** 除外中エンティティID集合。同一座標に重複線分がある場合は有効要素を優先してヒットさせる */
  excludedEntityIds?: ReadonlySet<string>;
}

export function findNearestEntityAtPoint(
  cadData: CadDocument,
  worldPt: { x: number; y: number },
  toleranceWorld: number,
  opts?: FindNearestEntityOptions
): PickedEntityInfo | null {
  const maxTol = Math.max(0.5, toleranceWorld);
  const tieEps = Math.min(2, Math.max(0.5, maxTol * 0.25));
  const excludedSet = opts?.excludedEntityIds;

  let bestDist = maxTol;
  let bestEnt: CadEntity | null = null;
  let bestIsExcluded = true;

  for (const ent of cadData?.entities || []) {
    if (
      ent.type === "text" ||
      ent.type === "leader" ||
      ent.type === "cloud" ||
      ent.type === "hatch"
    ) {
      continue;
    }
    let d = Infinity;
    if (ent.type === "line" || ent.type === "gridAxis" || ent.type === "dimension") {
      d = pointToSegDist2D(worldPt.x, worldPt.y, ent.p1.x, ent.p1.y, ent.p2.x, ent.p2.y);
    } else if (ent.type === "rect") {
      const x0 = ent.x;
      const y0 = ent.y;
      const x1 = x0 + ent.width;
      const y1 = y0 + ent.height;
      d = Math.min(
        pointToSegDist2D(worldPt.x, worldPt.y, x0, y0, x1, y0),
        pointToSegDist2D(worldPt.x, worldPt.y, x1, y0, x1, y1),
        pointToSegDist2D(worldPt.x, worldPt.y, x1, y1, x0, y1),
        pointToSegDist2D(worldPt.x, worldPt.y, x0, y1, x0, y0)
      );
    } else if (ent.type === "polyline" && ent.points.length >= 2) {
      for (let i = 1; i < ent.points.length; i++) {
        const segD = pointToSegDist2D(
          worldPt.x,
          worldPt.y,
          ent.points[i - 1].x,
          ent.points[i - 1].y,
          ent.points[i].x,
          ent.points[i].y
        );
        if (segD < d) d = segD;
      }
      if (ent.closed) {
        const first = ent.points[0];
        const last = ent.points[ent.points.length - 1];
        const closeD = pointToSegDist2D(worldPt.x, worldPt.y, last.x, last.y, first.x, first.y);
        if (closeD < d) d = closeD;
      }
    } else if (ent.type === "polygon" && ent.sides >= 3) {
      for (let i = 0; i < ent.sides; i++) {
        const a0 = (Math.PI * 2 * i) / ent.sides;
        const a1 = (Math.PI * 2 * (i + 1)) / ent.sides;
        const segD = pointToSegDist2D(
          worldPt.x,
          worldPt.y,
          ent.center.x + Math.cos(a0) * ent.radius,
          ent.center.y + Math.sin(a0) * ent.radius,
          ent.center.x + Math.cos(a1) * ent.radius,
          ent.center.y + Math.sin(a1) * ent.radius
        );
        if (segD < d) d = segD;
      }
    } else if (ent.type === "circle") {
      d = Math.abs(Math.hypot(worldPt.x - ent.center.x, worldPt.y - ent.center.y) - ent.radius);
    } else if (ent.type === "arc") {
      const radialD = Math.abs(
        Math.hypot(worldPt.x - ent.center.x, worldPt.y - ent.center.y) - ent.radius
      );
      if (radialD <= maxTol) {
        const ang = Math.atan2(worldPt.y - ent.center.y, worldPt.x - ent.center.x);
        const norm = (a: number) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const angTol = ent.radius > 1e-3 ? (maxTol * 1.2) / ent.radius : 0.05;
        const s = norm(ent.startAngle - angTol);
        const e = norm(ent.endAngle + angTol);
        const p = norm(ang);
        const fullSweep = Math.abs(ent.endAngle - ent.startAngle) + angTol * 2 >= Math.PI * 2;
        const inSweep = fullSweep || (s <= e ? p >= s && p <= e : p >= s || p <= e);
        if (inSweep) d = radialD;
      }
    }

    if (d > maxTol) continue;

    const candIsExcluded = excludedSet ? excludedSet.has(ent.id) : false;
    let shouldTake = false;
    if (!bestEnt) {
      shouldTake = true;
    } else if (!candIsExcluded && bestIsExcluded && d <= bestDist + tieEps) {
      shouldTake = true;
    } else if (candIsExcluded && !bestIsExcluded) {
      shouldTake = d + tieEps < bestDist;
    } else {
      shouldTake = d < bestDist - 1e-6;
    }

    if (shouldTake) {
      bestDist = d;
      bestEnt = ent;
      bestIsExcluded = candIsExcluded;
    }
  }

  if (!bestEnt) return null;
  const sourceDoc = opts?.sourceCadData ?? cadData;
  const sourceLayerMap = new Map<string, CadLayer>();
  for (const l of sourceDoc?.layers || []) sourceLayerMap.set(l.id, l);
  const sourceEnt =
    (opts?.sourceCadData ? sourceDoc.entities.find((e) => e.id === bestEnt.id) : undefined) ??
    bestEnt;
  const analysis = analyzeNonStructuralEntities(sourceDoc);
  const attrs = getEntityEffectiveAttributes(sourceEnt, sourceLayerMap);
  return {
    entityId: sourceEnt.id,
    entityType: sourceEnt.type,
    category: classifyEntityWithContext(sourceEnt, sourceLayerMap, analysis),
    ...attrs,
  };
}

export interface ExtractionCategoryCounts {
  design: number;
  dimension: number;
  gridAxis: number;
  dashed: number;
  hatching: number;
  sheetFrame: number;
  symbolBox: number;
  crossDiag: number;
  excludedByLayer: number;
  excludedByAttribute: number;
  excludedManually: number;
}

export function findEntitiesInWorldRect(
  cadData: CadDocument,
  rect: DrawingViewCropBounds,
  cropBounds?: DrawingViewCropBounds
): string[] {
  const rMinX = Math.min(rect.x, rect.x + rect.width);
  const rMaxX = Math.max(rect.x, rect.x + rect.width);
  const rMinY = Math.min(rect.y, rect.y + rect.height);
  const rMaxY = Math.max(rect.y, rect.y + rect.height);
  const normRect: DrawingViewCropBounds = {
    x: rMinX,
    y: rMinY,
    width: Math.max(1, rMaxX - rMinX),
    height: Math.max(1, rMaxY - rMinY),
  };

  let cMinX = -Infinity;
  let cMaxX = Infinity;
  let cMinY = -Infinity;
  let cMaxY = Infinity;
  let normCrop: DrawingViewCropBounds | null = null;
  if (cropBounds) {
    cMinX = Math.min(cropBounds.x, cropBounds.x + cropBounds.width);
    cMaxX = Math.max(cropBounds.x, cropBounds.x + cropBounds.width);
    cMinY = Math.min(cropBounds.y, cropBounds.y + cropBounds.height);
    cMaxY = Math.max(cropBounds.y, cropBounds.y + cropBounds.height);
    normCrop = {
      x: cMinX,
      y: cMinY,
      width: Math.max(1, cMaxX - cMinX),
      height: Math.max(1, cMaxY - cMinY),
    };
  }

  const hits: string[] = [];
  for (const ent of cadData?.entities || []) {
    if (
      ent.type === "text" ||
      ent.type === "leader" ||
      ent.type === "cloud" ||
      ent.type === "hatch"
    ) {
      continue;
    }
    if (normCrop && !entityIntersectsBounds(ent, cMinX, cMaxX, cMinY, cMaxY, normCrop)) {
      continue;
    }
    if (entityIntersectsBounds(ent, rMinX, rMaxX, rMinY, rMaxY, normRect)) {
      hits.push(ent.id);
    }
  }
  return hits;
}

function entityIntersectsBounds(
  ent: CadEntity,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  bounds: DrawingViewCropBounds
): boolean {
  if (ent.type === "line" || ent.type === "gridAxis" || ent.type === "dimension") {
    return clipSegmentToRect(ent.p1.x, ent.p1.y, ent.p2.x, ent.p2.y, bounds) !== null;
  }
  if (ent.type === "rect") {
    const rx0 = Math.min(ent.x, ent.x + ent.width);
    const rx1 = Math.max(ent.x, ent.x + ent.width);
    const ry0 = Math.min(ent.y, ent.y + ent.height);
    const ry1 = Math.max(ent.y, ent.y + ent.height);
    return rx1 >= minX && rx0 <= maxX && ry1 >= minY && ry0 <= maxY;
  }
  if (ent.type === "polyline" && ent.points.length >= 2) {
    for (let i = 1; i < ent.points.length; i++) {
      if (
        clipSegmentToRect(
          ent.points[i - 1].x,
          ent.points[i - 1].y,
          ent.points[i].x,
          ent.points[i].y,
          bounds
        )
      ) {
        return true;
      }
    }
    if (ent.closed) {
      const first = ent.points[0];
      const last = ent.points[ent.points.length - 1];
      if (clipSegmentToRect(last.x, last.y, first.x, first.y, bounds)) {
        return true;
      }
    }
    return false;
  }
  if (ent.type === "circle" || ent.type === "arc") {
    return (
      ent.center.x >= minX - ent.radius &&
      ent.center.x <= maxX + ent.radius &&
      ent.center.y >= minY - ent.radius &&
      ent.center.y <= maxY + ent.radius
    );
  }
  return false;
}

/**
 * 矩形領域 bounds 内の図形要素を抽出し、寸法線・通り芯・破線・設計実線およびレイヤー別に分離フィルタする。
 * 元の cadData は書き換えない。
 */
export function extractCroppedSegmentsAndCircles(
  cadData: CadDocument,
  bounds: DrawingViewCropBounds,
  opts?: {
    maxSegments?: number;
    maxCircles?: number;
    filter?: Partial<DrawingViewEntityFilter>;
    excludedEntityIds?: string[];
    promotedGridEntityIds?: string[];
  }
): {
  segments: CroppedSegment2D[];
  circles: CroppedCircle2D[];
  counts: ExtractionCategoryCounts;
  layerCounts: Record<string, number>;
  excludedEntityIds: Set<string>;
} {
  const maxSegments = opts?.maxSegments ?? 360;
  const maxCircles = opts?.maxCircles ?? 80;
  const f = normalizeEntityFilter(opts?.filter);
  const manualExcludedSet = new Set(opts?.excludedEntityIds || []);
  const promotedGridSet = new Set(opts?.promotedGridEntityIds || []);
  const excludedLayerSet = new Set(f.excludedLayerIds);
  const excludedColorSet = new Set(f.excludedColors.map((c) => normalizeColorKey(c)));
  const excludedStyleSet = new Set(f.excludedLineStyles.map((s) => s.toLowerCase()));
  const layerMap = new Map<string, CadLayer>();
  for (const l of cadData?.layers || []) {
    layerMap.set(l.id, l);
  }
  const nonStructAnalysis = analyzeNonStructuralEntities(cadData);

  const minX = Math.min(bounds.x, bounds.x + bounds.width);
  const maxX = Math.max(bounds.x, bounds.x + bounds.width);
  const minY = Math.min(bounds.y, bounds.y + bounds.height);
  const maxY = Math.max(bounds.y, bounds.y + bounds.height);

  const entities = cadData?.entities || [];
  const rawSegments: CroppedSegment2D[] = [];
  const circles: CroppedCircle2D[] = [];
  const excludedEntityIds = new Set<string>();
  const counts: ExtractionCategoryCounts = {
    design: 0,
    dimension: 0,
    gridAxis: 0,
    dashed: 0,
    hatching: 0,
    sheetFrame: 0,
    symbolBox: 0,
    crossDiag: 0,
    excludedByLayer: 0,
    excludedByAttribute: 0,
    excludedManually: 0,
  };
  const layerCounts: Record<string, number> = {};

  const pushSeg = (id: string, x1: number, y1: number, x2: number, y2: number) => {
    const clipped = clipSegmentToRect(x1, y1, x2, y2, bounds);
    if (!clipped) return;
    if (Math.hypot(clipped.x2 - clipped.x1, clipped.y2 - clipped.y1) < 0.5) return;
    rawSegments.push({ id, ...clipped });
  };

  for (const ent of entities) {
    let category = classifyEntityWithContext(ent, layerMap, nonStructAnalysis);
    if (category === "annotation") continue;
    if (!entityIntersectsBounds(ent, minX, maxX, minY, maxY, bounds)) continue;

    if (promotedGridSet.has(ent.id) && category !== "hatching") {
      category = "gridAxis";
    }

    if (manualExcludedSet.has(ent.id)) {
      counts.excludedManually += 1;
      excludedEntityIds.add(ent.id);
      continue;
    }

    counts[category] += 1;
    layerCounts[ent.layerId] = (layerCounts[ent.layerId] || 0) + 1;

    if (excludedLayerSet.has(ent.layerId)) {
      counts.excludedByLayer += 1;
      excludedEntityIds.add(ent.id);
      continue;
    }

    const attrs = getEntityEffectiveAttributes(ent, layerMap);
    if (
      excludedColorSet.has(attrs.color) ||
      excludedStyleSet.has(attrs.lineStyle)
    ) {
      counts.excludedByAttribute += 1;
      excludedEntityIds.add(ent.id);
      continue;
    }

    if (category === "gridAxis" && !f.includeGridAxes) {
      excludedEntityIds.add(ent.id);
      continue;
    }

    if (ent.type === "line" || ent.type === "gridAxis" || ent.type === "dimension") {
      pushSeg(ent.id, ent.p1.x, ent.p1.y, ent.p2.x, ent.p2.y);
    } else if (ent.type === "rect") {
      const x0 = ent.x;
      const y0 = ent.y;
      const x1 = x0 + ent.width;
      const y1 = y0 + ent.height;
      pushSeg(`${ent.id}:0`, x0, y0, x1, y0);
      pushSeg(`${ent.id}:1`, x1, y0, x1, y1);
      pushSeg(`${ent.id}:2`, x1, y1, x0, y1);
      pushSeg(`${ent.id}:3`, x0, y1, x0, y0);
    } else if (ent.type === "polyline" && ent.points.length >= 2) {
      for (let i = 1; i < ent.points.length; i++) {
        pushSeg(
          `${ent.id}:${i}`,
          ent.points[i - 1].x,
          ent.points[i - 1].y,
          ent.points[i].x,
          ent.points[i].y
        );
      }
      if (ent.closed) {
        const first = ent.points[0];
        const last = ent.points[ent.points.length - 1];
        pushSeg(`${ent.id}:close`, last.x, last.y, first.x, first.y);
      }
    } else if (ent.type === "circle") {
      if (circles.length < maxCircles) {
        circles.push({
          id: ent.id,
          cx: ent.center.x,
          cy: ent.center.y,
          radius: ent.radius,
        });
      }
    } else if (ent.type === "arc") {
      const steps = 12;
      const start = ent.startAngle;
      const end = ent.endAngle;
      const sweep = end >= start ? end - start : Math.PI * 2 - (start - end);
      for (let i = 0; i < steps; i++) {
        const a0 = start + (sweep * i) / steps;
        const a1 = start + (sweep * (i + 1)) / steps;
        pushSeg(
          `${ent.id}:arc:${i}`,
          ent.center.x + Math.cos(a0) * ent.radius,
          ent.center.y + Math.sin(a0) * ent.radius,
          ent.center.x + Math.cos(a1) * ent.radius,
          ent.center.y + Math.sin(a1) * ent.radius
        );
      }
    }
  }

  // Keep longest segments first so primary structural lines are always preserved
  rawSegments.sort(
    (a, b) =>
      Math.hypot(b.x2 - b.x1, b.y2 - b.y1) - Math.hypot(a.x2 - a.x1, a.y2 - a.y1)
  );

  return {
    segments: rawSegments.slice(0, maxSegments),
    circles,
    counts,
    layerCounts,
    excludedEntityIds,
  };
}
