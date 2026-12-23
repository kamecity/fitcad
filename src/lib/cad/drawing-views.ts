import type { CadDocument, CadEntity, CadLayer } from "./types";

export type DrawingViewKind = "plan" | "section" | "detail";
export type SectionOrientationAxis = "X" | "Y";

export type PreModelSlotId =
  | "center"
  | "top"
  | "bottom"
  | "left"
  | "right"
  | "top_right";

export interface PreModelGridConnection {
  id: string;
  fromViewId: string;
  fromGridId: string;
  fromLabel?: string;
  toViewId: string;
  toGridId: string;
  toLabel?: string;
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
}

export type ExtractedEntityCategory =
  | "design"
  | "dimension"
  | "gridAxis"
  | "dashed"
  | "annotation";

export interface DrawingViewEntityFilter {
  includeDesignLines: boolean;
  includeDimensions: boolean;
  includeGridAxes: boolean;
  includeDashedLines: boolean;
  excludedLayerIds: string[];
}

export const DEFAULT_VIEW_ENTITY_FILTER: DrawingViewEntityFilter = {
  includeDesignLines: true,
  includeDimensions: false,
  includeGridAxes: false,
  includeDashedLines: true,
  excludedLayerIds: [],
};

export interface DrawingViewDefinition {
  id: string;
  label: string;
  sourceDrawingId: string;
  kind: DrawingViewKind;
  discipline: DrawingViewDiscipline;
  cropBounds: DrawingViewCropBounds;
  scale: DrawingViewScaleCalibration;
  entityFilter?: DrawingViewEntityFilter;
  layoutSlot?: PreModelSlotId | null;
  gridConnections?: PreModelGridConnection[];
  planAnchor?: PlanViewAnchor;
  sectionAnchor?: SectionViewAnchor;
}

export const DRAWING_VIEW_KIND_OPTIONS: {
  value: DrawingViewKind;
  label: string;
  color: string;
}[] = [
  { value: "plan", label: "伏図 平面", color: "#38bdf8" },
  { value: "section", label: "断面図", color: "#f59e0b" },
  { value: "detail", label: "詳細図", color: "#a855f7" },
];

export const VIEW_SCALE_PRESETS = [20, 30, 50, 100, 200] as const;

const VALID_VIEW_KINDS = new Set<DrawingViewKind>(["plan", "section", "detail"]);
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
    excludedLayerIds,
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
          : kind === "section"
            ? `断面図 ${i + 1}`
            : `詳細図 ${i + 1}`;

    let planAnchor: PlanViewAnchor | undefined;
    let sectionAnchor: SectionViewAnchor | undefined;

    if (kind === "plan") {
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
    } else {
      const sa = (obj.sectionAnchor || {}) as Record<string, unknown>;
      const axis: SectionOrientationAxis =
        sa.orientationAxis === "Y" ? "Y" : "X";
      sectionAnchor = {
        x: finiteOr(sa.x, x),
        y: finiteOr(sa.y, y),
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
        const toLabel =
          typeof g.toLabel === "string" && g.toLabel.trim()
            ? g.toLabel.trim().slice(0, 24)
            : undefined;
        gridConnections.push({
          id,
          fromViewId,
          fromGridId,
          ...(fromLabel ? { fromLabel } : {}),
          toViewId,
          toGridId,
          ...(toLabel ? { toLabel } : {}),
        });
      }
    }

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
      ...(layoutSlot ? { layoutSlot } : {}),
      ...(gridConnections.length > 0 ? { gridConnections } : {}),
      ...(planAnchor ? { planAnchor } : {}),
      ...(sectionAnchor ? { sectionAnchor } : {}),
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

export interface ExtractionCategoryCounts {
  design: number;
  dimension: number;
  gridAxis: number;
  dashed: number;
  excludedByLayer: number;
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
  }
): {
  segments: CroppedSegment2D[];
  circles: CroppedCircle2D[];
  counts: ExtractionCategoryCounts;
  layerCounts: Record<string, number>;
} {
  const maxSegments = opts?.maxSegments ?? 360;
  const maxCircles = opts?.maxCircles ?? 80;
  const f = normalizeEntityFilter(opts?.filter);
  const excludedLayerSet = new Set(f.excludedLayerIds);
  const layerMap = new Map<string, CadLayer>();
  for (const l of cadData?.layers || []) {
    layerMap.set(l.id, l);
  }

  const minX = Math.min(bounds.x, bounds.x + bounds.width);
  const maxX = Math.max(bounds.x, bounds.x + bounds.width);
  const minY = Math.min(bounds.y, bounds.y + bounds.height);
  const maxY = Math.max(bounds.y, bounds.y + bounds.height);

  const entities = cadData?.entities || [];
  const rawSegments: CroppedSegment2D[] = [];
  const circles: CroppedCircle2D[] = [];
  const counts: ExtractionCategoryCounts = {
    design: 0,
    dimension: 0,
    gridAxis: 0,
    dashed: 0,
    excludedByLayer: 0,
  };
  const layerCounts: Record<string, number> = {};

  const pushSeg = (id: string, x1: number, y1: number, x2: number, y2: number) => {
    const clipped = clipSegmentToRect(x1, y1, x2, y2, bounds);
    if (!clipped) return;
    if (Math.hypot(clipped.x2 - clipped.x1, clipped.y2 - clipped.y1) < 0.5) return;
    rawSegments.push({ id, ...clipped });
  };

  for (const ent of entities) {
    const category = classifyEntityForExtraction(ent, layerMap);
    if (category === "annotation") continue;
    if (!entityIntersectsBounds(ent, minX, maxX, minY, maxY, bounds)) continue;

    counts[category] += 1;
    layerCounts[ent.layerId] = (layerCounts[ent.layerId] || 0) + 1;

    if (excludedLayerSet.has(ent.layerId)) {
      counts.excludedByLayer += 1;
      continue;
    }
    if (category === "dimension" && !f.includeDimensions) continue;
    if (category === "gridAxis" && !f.includeGridAxes) continue;
    if (category === "dashed" && !f.includeDashedLines) continue;
    if (category === "design" && !f.includeDesignLines) continue;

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
  };
}
