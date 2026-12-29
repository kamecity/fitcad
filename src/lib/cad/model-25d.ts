import type { CadDocument, CadEntity, CadLayer } from "./types";
import {
  analyzeNonStructuralEntities,
  classifyEntityWithContext,
  DEFAULT_UPPER_PLAN_BASE_HEIGHT_MM,
  DEFAULT_UPPER_PLAN_WALL_HEIGHT_MM,
  extractCroppedSegmentsAndCircles,
  getEntityEffectiveAttributes,
  isPlanLikeViewKind,
  normalizeColorKey,
  normalizeEntityFilter,
  resolveSectionGlY,
  type DrawingViewDefinition,
  type GridAnchorSide,
  type SectionOrientationAxis,
} from "./drawing-views";
import {
  collectGridConnections,
  extractPreModelViewGeometry,
  resolveConnectedSectionAxisAndLabel,
  resolvePlanToPlanAlignment,
  type PreModelViewGeometry,
} from "./premodel-layout";

export type DrawingKind =
  | "PLAN"
  | "CEILING"
  | "BEAM"
  | "ELEVATION"
  | "SECTION"
  | "FOUNDATION"
  | "BORING"
  | "RETAINING"
  | "OTHER";

export type DrawingDiscipline =
  | "ARCHITECTURAL"
  | "STRUCTURAL"
  | "ELECTRICAL"
  | "MECHANICAL"
  | "GROUND"
  | "OTHER";

export const DRAWING_KIND_OPTIONS: {
  value: DrawingKind;
  label: string;
  isVertical: boolean;
  defaultExtrusionMm: number;
}[] = [
  { value: "PLAN", label: "平面図", isVertical: false, defaultExtrusionMm: 2800 },
  { value: "CEILING", label: "天井伏図", isVertical: false, defaultExtrusionMm: 350 },
  { value: "BEAM", label: "梁伏図", isVertical: false, defaultExtrusionMm: 600 },
  { value: "ELEVATION", label: "立面図", isVertical: true, defaultExtrusionMm: 0 },
  { value: "SECTION", label: "断面図", isVertical: true, defaultExtrusionMm: 0 },
  { value: "FOUNDATION", label: "基礎杭伏図", isVertical: false, defaultExtrusionMm: 4000 },
  { value: "BORING", label: "ボーリング柱状図", isVertical: true, defaultExtrusionMm: 0 },
  { value: "RETAINING", label: "土留め地下埋設物図", isVertical: false, defaultExtrusionMm: 500 },
  { value: "OTHER", label: "その他", isVertical: false, defaultExtrusionMm: 300 },
];

export const DISCIPLINE_OPTIONS: {
  value: DrawingDiscipline;
  label: string;
  color: string;
  defaultWidthMm: number;
}[] = [
  { value: "ARCHITECTURAL", label: "意匠", color: "#38bdf8", defaultWidthMm: 150 },
  { value: "STRUCTURAL", label: "構造", color: "#f59e0b", defaultWidthMm: 320 },
  { value: "ELECTRICAL", label: "電気", color: "#a855f7", defaultWidthMm: 180 },
  { value: "MECHANICAL", label: "機械", color: "#10b981", defaultWidthMm: 280 },
  { value: "GROUND", label: "地盤基礎", color: "#d97706", defaultWidthMm: 400 },
  { value: "OTHER", label: "その他", color: "#94a3b8", defaultWidthMm: 200 },
];

export function isValidDrawingKind(val: unknown): val is DrawingKind {
  return (
    typeof val === "string" &&
    DRAWING_KIND_OPTIONS.some((o) => o.value === val)
  );
}

export function isValidDiscipline(val: unknown): val is DrawingDiscipline {
  return (
    typeof val === "string" &&
    DISCIPLINE_OPTIONS.some((o) => o.value === val)
  );
}

export function getDisciplineMeta(discipline: DrawingDiscipline) {
  return (
    DISCIPLINE_OPTIONS.find((o) => o.value === discipline) ||
    DISCIPLINE_OPTIONS[DISCIPLINE_OPTIONS.length - 1]
  );
}

export function getDrawingKindMeta(kind: DrawingKind) {
  return (
    DRAWING_KIND_OPTIONS.find((o) => o.value === kind) ||
    DRAWING_KIND_OPTIONS[0]
  );
}

export interface ModelDrawingInput {
  id: string;
  title: string;
  drawingNumber: string;
  folderId: string | null;
  folderName: string;
  drawingKind: DrawingKind;
  discipline: DrawingDiscipline;
  floorLabel: string;
  baseElevationMm: number;
  extrusionHeightMm: number;
  originX: number;
  originY: number;
  sheetScale?: string;
  drawingViews?: DrawingViewDefinition[];
  libraryViews?: DrawingViewDefinition[];
  cadData: CadDocument;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Bounds3D {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export type PrimitiveGeometrySource = "drawing" | "inferred";

export interface Segment2DInput {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface InterpolatedSegment2D extends Segment2DInput {
  isInterpolated: true;
  source: "inferred";
  interpolationReason: "collinear_gap" | "corner_gap";
}

export interface NonOrthoAnnotation3D {
  id: string;
  x: number;
  y: number;
  z: number;
  angleDeg: number;
  deviationDeg: number;
  label: string;
  drawingId: string;
  drawingTitle: string;
  discipline: DrawingDiscipline;
}

export const INTERPOLATED_LINE_COLOR = "#2563eb";
export const UPPER_PLAN_WALL_COLOR = "#7dd3fc";
export const DRAWING_SHEET_2D_COLOR = "#22c55e";
export const DEFAULT_ORTHO_TOLERANCE_DEG = 0.75;

export interface Box3DPrimitive {
  id: string;
  drawingId: string;
  drawingTitle: string;
  drawingKind: DrawingKind;
  discipline: DrawingDiscipline;
  floorLabel: string;
  color: string;
  cx: number;
  cy: number;
  length: number;
  width: number;
  angleRad: number;
  zMin: number;
  zMax: number;
  isCylinder?: boolean;
  radius?: number;
  memberKind?: "column" | "footing" | "beam" | "wall" | "other";
  hasHatching?: boolean;
  isUpperPlanWall?: boolean;
  isInterpolated?: boolean;
  source?: PrimitiveGeometrySource;
  interpolationReason?: "collinear_gap" | "corner_gap";
  aabb2D: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  };
}

export interface VerticalPlaneSegment3D {
  a: Vec3;
  b: Vec3;
  isInterpolated?: boolean;
  source?: PrimitiveGeometrySource;
}

export interface GuideLine3D {
  from: Vec3;
  to: Vec3;
}

export interface PlanSheetSegment3D {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PlanSheet3DPrimitive {
  id: string;
  partId: string;
  drawingId: string;
  drawingTitle: string;
  viewKind: "plan" | "upper_plan";
  placement: "underground" | "sky";
  discipline: DrawingDiscipline;
  floorLabel: string;
  color: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  sheetZ: number;
  modelRefZ: number;
  segments: PlanSheetSegment3D[];
  guideLines: GuideLine3D[];
}

export interface VerticalPlanePrimitive {
  id: string;
  partId?: string;
  drawingId: string;
  drawingTitle: string;
  drawingKind: DrawingKind;
  discipline: DrawingDiscipline;
  floorLabel: string;
  color: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  planeY: number;
  orientationAxis?: SectionOrientationAxis;
  anchorSide?: GridAnchorSide;
  planeX?: number;
  minY?: number;
  maxY?: number;
  anchorPoint?: Vec3;
  anchorLabel?: string;
  offsetDistanceMm?: number;
  guideLines?: GuideLine3D[];
  segments: VerticalPlaneSegment3D[];
}

export interface GroundReferenceLine3D {
  id: string;
  drawingId: string;
  drawingTitle: string;
  discipline: DrawingDiscipline;
  color: string;
  a: Vec3;
  b: Vec3;
}

export interface Scene25D {
  boxes: Box3DPrimitive[];
  verticalPlanes: VerticalPlanePrimitive[];
  planSheets?: PlanSheet3DPrimitive[];
  groundLines?: GroundReferenceLine3D[];
  nonOrthoAnnotations: NonOrthoAnnotation3D[];
  bounds: Bounds3D;
  stats: {
    drawingCount: number;
    totalPartCount: number;
    placedPartCount: number;
    primitiveCount: number;
    hasUnderground: boolean;
    interpolatedCount: number;
    nonOrthoCount: number;
    upperPlanPrimitiveCount?: number;
  };
}

export function isModelPartPlaced(view: DrawingViewDefinition): boolean {
  if (view.canvasPosition === null) return false;
  if (
    view.canvasPosition &&
    Number.isFinite(view.canvasPosition.x) &&
    Number.isFinite(view.canvasPosition.y)
  ) {
    return true;
  }
  return Boolean(view.layoutSlot);
}

export interface ModelClashItem {
  id: string;
  index: number;
  x: number;
  y: number;
  z: number;
  bbox: Bounds3D;
  disciplineA: DrawingDiscipline;
  disciplineB: DrawingDiscipline;
  drawingIdA: string;
  drawingIdB: string;
  drawingTitleA: string;
  drawingTitleB: string;
  floorLabelA: string;
  floorLabelB: string;
  overlapZMm: number;
  severity: "HIGH" | "MEDIUM";
  summary: string;
}

const MAX_PRIMITIVES_PER_DRAWING = 320;
const MAX_VERTICAL_SEGMENTS_PER_DRAWING = 240;

export interface ColumnFootingFootprint2D {
  id: string;
  cx: number;
  cy: number;
  width: number;
  height: number;
  angleRad: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  memberKind: "column" | "footing";
  hasHatching: boolean;
  nearGridIntersection: boolean;
  consumedSegmentIds: string[];
}

export interface MergedBeamSegment2D {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  widthMm: number;
}

interface WorldGridLine2D {
  orientation: "vertical" | "horizontal" | "oblique";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function getBaseEntityId(segId: string): string {
  const idx = segId.indexOf(":");
  return idx >= 0 ? segId.slice(0, idx) : segId;
}

function normalizeAnglePi(rad: number): number {
  let a = rad % Math.PI;
  if (a < 0) a += Math.PI;
  return a;
}

function angleDiffModPi(a: number, b: number): number {
  const d = Math.abs(normalizeAnglePi(a) - normalizeAnglePi(b));
  return Math.min(d, Math.PI - d);
}

function angleDiffModHalfPi(a: number, b: number): number {
  const na = ((a % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
  const nb = ((b % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
  const d = Math.abs(na - nb);
  return Math.min(d, Math.PI / 2 - d);
}

function aabbIntersectionArea2D(
  a: { minX: number; maxX: number; minY: number; maxY: number },
  b: { minX: number; maxX: number; minY: number; maxY: number }
): number {
  const ox = Math.max(0, Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX));
  const oy = Math.max(0, Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY));
  return ox * oy;
}

function aabbArea2D(a: { minX: number; maxX: number; minY: number; maxY: number }): number {
  return Math.max(0, a.maxX - a.minX) * Math.max(0, a.maxY - a.minY);
}

function aabbIoU2D(
  a: { minX: number; maxX: number; minY: number; maxY: number },
  b: { minX: number; maxX: number; minY: number; maxY: number }
): number {
  const inter = aabbIntersectionArea2D(a, b);
  if (inter <= 0) return 0;
  const union = aabbArea2D(a) + aabbArea2D(b) - inter;
  return union > 0 ? inter / union : 0;
}

function pointInOrientedRect(
  px: number,
  py: number,
  rect: { cx: number; cy: number; width: number; height: number; angleRad: number },
  margin: number
): boolean {
  const dx = px - rect.cx;
  const dy = py - rect.cy;
  const c = Math.cos(-rect.angleRad);
  const s = Math.sin(-rect.angleRad);
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  return (
    Math.abs(lx) <= rect.width / 2 + margin &&
    Math.abs(ly) <= rect.height / 2 + margin
  );
}

function getOrientedRectCorners2D(rect: {
  cx: number;
  cy: number;
  width: number;
  height: number;
  angleRad: number;
}): { x: number; y: number }[] {
  const hw = rect.width / 2;
  const hh = rect.height / 2;
  const c = Math.cos(rect.angleRad);
  const s = Math.sin(rect.angleRad);
  return [
    { x: rect.cx + (-hw * c + hh * s), y: rect.cy + (-hw * s - hh * c) },
    { x: rect.cx + (hw * c + hh * s), y: rect.cy + (hw * s - hh * c) },
    { x: rect.cx + (hw * c - hh * s), y: rect.cy + (hw * s + hh * c) },
    { x: rect.cx + (-hw * c - hh * s), y: rect.cy + (-hw * s + hh * c) },
  ];
}

function pointToEdgeDistance(
  px: number,
  py: number,
  a: { x: number; y: number },
  b: { x: number; y: number }
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - a.x, py - a.y);
  const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / lenSq));
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}

function parseRectangleFromPolylinePoints(
  pts: { x: number; y: number }[],
  closedFlag: boolean,
  closeTol: number
): { cx: number; cy: number; width: number; height: number; angleRad: number } | null {
  if (pts.length < 4) return null;
  let unique = pts;
  const first = pts[0];
  const last = pts[pts.length - 1];
  const isLoopClosed = closedFlag || Math.hypot(first.x - last.x, first.y - last.y) <= closeTol;
  if (!isLoopClosed) return null;
  if (pts.length === 5 && Math.hypot(first.x - last.x, first.y - last.y) <= closeTol) {
    unique = pts.slice(0, 4);
  }
  if (unique.length !== 4) return null;

  const edges: { dx: number; dy: number; len: number }[] = [];
  for (let i = 0; i < 4; i++) {
    const a = unique[i];
    const b = unique[(i + 1) % 4];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) return null;
    edges.push({ dx, dy, len });
  }
  const cos84 = Math.cos((84 * Math.PI) / 180);
  for (let i = 0; i < 4; i++) {
    const e1 = edges[i];
    const e2 = edges[(i + 1) % 4];
    const dot = Math.abs((e1.dx * e2.dx + e1.dy * e2.dy) / (e1.len * e2.len));
    if (dot > cos84) return null;
  }
  const wLen = (edges[0].len + edges[2].len) / 2;
  const hLen = (edges[1].len + edges[3].len) / 2;
  if (Math.abs(edges[0].len - edges[2].len) > Math.max(40, wLen * 0.1)) return null;
  if (Math.abs(edges[1].len - edges[3].len) > Math.max(40, hLen * 0.1)) return null;

  const cx = unique.reduce((s, p) => s + p.x, 0) / 4;
  const cy = unique.reduce((s, p) => s + p.y, 0) / 4;
  const ang = Math.atan2(edges[0].dy, edges[0].dx);
  return { cx, cy, width: wLen, height: hLen, angleRad: ang };
}

/**
 * 柱・柱型・独立基礎の2Dフットプリントを認識（主判定: 幾何形状、補助判定: ハッチング任意）
 */
export function extractColumnAndFootingFootprints2D(
  cadData: CadDocument,
  view: DrawingViewDefinition,
  rawWorldSegments: Segment2DInput[],
  gridLinesWorld: WorldGridLine2D[]
): ColumnFootingFootprint2D[] {
  const ax = view.planAnchor?.x ?? view.cropBounds.x;
  const ay = view.planAnchor?.y ?? view.cropBounds.y;
  const factor =
    Number.isFinite(view.scale?.calibrationFactor) &&
    view.scale.calibrationFactor > 0
      ? view.scale.calibrationFactor
      : 1;
  const cropMinX = Math.min(view.cropBounds.x, view.cropBounds.x + view.cropBounds.width);
  const cropMaxX = Math.max(view.cropBounds.x, view.cropBounds.x + view.cropBounds.width);
  const cropMinY = Math.min(view.cropBounds.y, view.cropBounds.y + view.cropBounds.height);
  const cropMaxY = Math.max(view.cropBounds.y, view.cropBounds.y + view.cropBounds.height);
  const worldCropMinX = (cropMinX - ax) * factor;
  const worldCropMaxX = (cropMaxX - ax) * factor;
  const worldCropMinY = (cropMinY - ay) * factor;
  const worldCropMaxY = (cropMaxY - ay) * factor;

  const f = normalizeEntityFilter(view.entityFilter);
  const manualExcludedSet = new Set(view.excludedEntityIds || []);
  const promotedGridSet = new Set(view.promotedGridEntityIds || []);
  const excludedLayerSet = new Set(f.excludedLayerIds);
  const excludedColorSet = new Set(f.excludedColors.map((c) => normalizeColorKey(c)));
  const excludedStyleSet = new Set(f.excludedLineStyles.map((s) => s.toLowerCase()));
  const layerMap = new Map<string, CadLayer>();
  for (const l of cadData?.layers || []) {
    layerMap.set(l.id, l);
  }
  const nonStructAnalysis = analyzeNonStructuralEntities(cadData);

  const isEntityActive = (ent: CadEntity): boolean => {
    if (manualExcludedSet.has(ent.id)) return false;
    if (excludedLayerSet.has(ent.layerId)) return false;
    const attrs = getEntityEffectiveAttributes(ent, layerMap);
    if (
      excludedColorSet.has(attrs.color) ||
      excludedStyleSet.has(attrs.lineStyle)
    ) {
      return false;
    }
    const category = promotedGridSet.has(ent.id)
      ? "gridAxis"
      : classifyEntityWithContext(ent, layerMap, nonStructAnalysis);
    if (category === "gridAxis" && !f.includeGridAxes) return false;
    if (category === "annotation") return false;
    return true;
  };

  // Compute grid intersections in world space
  const gridIntersections: { x: number; y: number }[] = [];
  const hGrids = gridLinesWorld.filter((g) => g.orientation === "horizontal");
  const vGrids = gridLinesWorld.filter((g) => g.orientation === "vertical");
  for (const hg of hGrids) {
    const gy = (hg.y1 + hg.y2) / 2;
    for (const vg of vGrids) {
      const gx = (vg.x1 + vg.x2) / 2;
      if (
        gx >= worldCropMinX - 500 &&
        gx <= worldCropMaxX + 500 &&
        gy >= worldCropMinY - 500 &&
        gy <= worldCropMaxY + 500
      ) {
        gridIntersections.push({ x: gx, y: gy });
      }
    }
  }

  // Collect hatch entities in world space
  const hatchBoxes: { minX: number; maxX: number; minY: number; maxY: number }[] = [];
  for (const ent of cadData?.entities || []) {
    if (ent.type !== "hatch") continue;
    if (manualExcludedSet.has(ent.id) || excludedLayerSet.has(ent.layerId)) continue;
    const x0 = Math.min(ent.x, ent.x + ent.width);
    const x1 = Math.max(ent.x, ent.x + ent.width);
    const y0 = Math.min(ent.y, ent.y + ent.height);
    const y1 = Math.max(ent.y, ent.y + ent.height);
    if (x1 < cropMinX || x0 > cropMaxX || y1 < cropMinY || y0 > cropMaxY) continue;
    hatchBoxes.push({
      minX: (x0 - ax) * factor,
      maxX: (x1 - ax) * factor,
      minY: (y0 - ay) * factor,
      maxY: (y1 - ay) * factor,
    });
  }

  // Diagonal hatch/cross segments in world space
  const diagSegments: Segment2DInput[] = [];
  for (const seg of rawWorldSegments) {
    const len = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
    if (len < 15) continue;
    const baseId = getBaseEntityId(seg.id);
    if (
      nonStructAnalysis.hatchingIds.has(baseId) ||
      nonStructAnalysis.crossDiagIds.has(baseId)
    ) {
      diagSegments.push(seg);
      continue;
    }
    const deg = (normalizeAnglePi(Math.atan2(seg.y2 - seg.y1, seg.x2 - seg.x1)) * 180) / Math.PI;
    if ((deg >= 8 && deg <= 82) || (deg >= 98 && deg <= 172)) {
      diagSegments.push(seg);
    }
  }

  type RawCandidate = {
    id: string;
    cx: number;
    cy: number;
    width: number;
    height: number;
    angleRad: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    consumedSegmentIds: Set<string>;
  };

  const makeCandidate = (
    id: string,
    cx: number,
    cy: number,
    width: number,
    height: number,
    angleRad: number,
    initialConsumed: string[]
  ): RawCandidate => {
    const corners = getOrientedRectCorners2D({ cx, cy, width, height, angleRad });
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of corners) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    return {
      id,
      cx,
      cy,
      width,
      height,
      angleRad,
      minX,
      maxX,
      minY,
      maxY,
      consumedSegmentIds: new Set(initialConsumed),
    };
  };

  const candidates: RawCandidate[] = [];

  // Source 1 & 2: rect and closed rectangular polyline entities
  for (const ent of cadData?.entities || []) {
    if (ent.type !== "rect" && ent.type !== "polyline") continue;
    if (!isEntityActive(ent)) continue;
    if (ent.type === "rect") {
      const rx0 = Math.min(ent.x, ent.x + ent.width);
      const rx1 = Math.max(ent.x, ent.x + ent.width);
      const ry0 = Math.min(ent.y, ent.y + ent.height);
      const ry1 = Math.max(ent.y, ent.y + ent.height);
      if (rx1 < cropMinX || rx0 > cropMaxX || ry1 < cropMinY || ry0 > cropMaxY) continue;
      const wx0 = (rx0 - ax) * factor;
      const wx1 = (rx1 - ax) * factor;
      const wy0 = (ry0 - ay) * factor;
      const wy1 = (ry1 - ay) * factor;
      candidates.push(
        makeCandidate(
          `col-${ent.id}`,
          (wx0 + wx1) / 2,
          (wy0 + wy1) / 2,
          wx1 - wx0,
          wy1 - wy0,
          0,
          [`${ent.id}:0`, `${ent.id}:1`, `${ent.id}:2`, `${ent.id}:3`]
        )
      );
    } else if (ent.type === "polyline") {
      const worldPts = ent.points.map((p) => ({
        x: (p.x - ax) * factor,
        y: (p.y - ay) * factor,
      }));
      const parsed = parseRectangleFromPolylinePoints(worldPts, Boolean(ent.closed), 20);
      if (!parsed) continue;
      const corners = getOrientedRectCorners2D(parsed);
      const pMinX = Math.min(...corners.map((c) => c.x));
      const pMaxX = Math.max(...corners.map((c) => c.x));
      const pMinY = Math.min(...corners.map((c) => c.y));
      const pMaxY = Math.max(...corners.map((c) => c.y));
      if (
        pMaxX < worldCropMinX ||
        pMinX > worldCropMaxX ||
        pMaxY < worldCropMinY ||
        pMinY > worldCropMaxY
      ) {
        continue;
      }
      const ids: string[] = [];
      for (let i = 1; i < ent.points.length; i++) ids.push(`${ent.id}:${i}`);
      if (ent.closed) ids.push(`${ent.id}:close`);
      candidates.push(
        makeCandidate(
          `col-${ent.id}`,
          parsed.cx,
          parsed.cy,
          parsed.width,
          parsed.height,
          parsed.angleRad,
          ids
        )
      );
    }
  }

  // Source 3: Reconstruct axis-aligned 4-edge rectangles from rawWorldSegments
  interface AxisHSeg {
    id: string;
    y: number;
    minX: number;
    maxX: number;
    len: number;
  }
  interface AxisVSeg {
    id: string;
    x: number;
    minY: number;
    maxY: number;
    len: number;
  }
  const hSegs: AxisHSeg[] = [];
  const vSegs: AxisVSeg[] = [];
  for (const s of rawWorldSegments) {
    const dx = Math.abs(s.x2 - s.x1);
    const dy = Math.abs(s.y2 - s.y1);
    const len = Math.hypot(dx, dy);
    if (len < 150 || len > 2600) continue;
    const tol = Math.max(5, len * 0.05);
    if (dy <= tol) {
      hSegs.push({
        id: s.id,
        y: (s.y1 + s.y2) / 2,
        minX: Math.min(s.x1, s.x2),
        maxX: Math.max(s.x1, s.x2),
        len,
      });
    } else if (dx <= tol) {
      vSegs.push({
        id: s.id,
        x: (s.x1 + s.x2) / 2,
        minY: Math.min(s.y1, s.y2),
        maxY: Math.max(s.y1, s.y2),
        len,
      });
    }
  }

  hSegs.sort((a, b) => a.y - b.y);
  for (let i = 0; i < hSegs.length && candidates.length < 400; i++) {
    const hBot = hSegs[i];
    for (let j = i + 1; j < hSegs.length; j++) {
      const hTop = hSegs[j];
      const h = hTop.y - hBot.y;
      if (h < 180) continue;
      if (h > 2600) break;
      if (Math.abs(hBot.minX - hTop.minX) > 45) continue;
      if (Math.abs(hBot.maxX - hTop.maxX) > 45) continue;
      const x0 = (hBot.minX + hTop.minX) / 2;
      const x1 = (hBot.maxX + hTop.maxX) / 2;
      const w = x1 - x0;
      if (w < 180 || w > 2600) continue;

      let vLeft: AxisVSeg | null = null;
      let vRight: AxisVSeg | null = null;
      for (const vs of vSegs) {
        if (vs.minY > hBot.y + 45 || vs.maxY < hTop.y - 45) continue;
        if (!vLeft && Math.abs(vs.x - x0) <= 45) {
          vLeft = vs;
        } else if (!vRight && Math.abs(vs.x - x1) <= 45) {
          vRight = vs;
        }
        if (vLeft && vRight) break;
      }
      if (!vLeft || !vRight) continue;

      const consumed: string[] = [];
      if (hBot.len <= w + 80) consumed.push(hBot.id);
      if (hTop.len <= w + 80) consumed.push(hTop.id);
      if (vLeft.len <= h + 80) consumed.push(vLeft.id);
      if (vRight.len <= h + 80) consumed.push(vRight.id);

      candidates.push(
        makeCandidate(
          `col-rect-${hBot.id}-${hTop.id}`,
          (x0 + x1) / 2,
          (hBot.y + hTop.y) / 2,
          w,
          h,
          0,
          consumed
        )
      );
    }
  }

  // Evaluate acceptance (primary geometry + optional hatching)
  const accepted: ColumnFootingFootprint2D[] = [];
  for (const cand of candidates) {
    const minSide = Math.min(cand.width, cand.height);
    const maxSide = Math.max(cand.width, cand.height);
    const aspect = maxSide / Math.max(1, minSide);
    if (minSide < 180 || maxSide > 2500) continue;

    // Auxiliary hatching signal
    const hasHatchEntity = hatchBoxes.some(
      (hb) => aabbIntersectionArea2D(hb, cand) > aabbArea2D(cand) * 0.25
    );
    const insideDiags: Segment2DInput[] = [];
    for (const ds of diagSegments) {
      if (
        pointInOrientedRect(ds.x1, ds.y1, cand, 30) &&
        pointInOrientedRect(ds.x2, ds.y2, cand, 30)
      ) {
        insideDiags.push(ds);
      }
    }
    const hasHatching = hasHatchEntity || insideDiags.length >= 2;

    // Grid intersection proximity
    const gridMargin = Math.max(maxSide * 0.45, 350);
    const nearGridIntersection = gridIntersections.some((gi) =>
      pointInOrientedRect(gi.x, gi.y, cand, gridMargin)
    );

    const isValid = hasHatching
      ? minSide >= 180 && maxSide <= 2500 && aspect <= 3.0
      : nearGridIntersection
        ? minSide >= 180 && maxSide <= 2100 && aspect <= 2.5
        : minSide >= 200 && maxSide <= 2000 && aspect <= 2.2;

    if (!isValid) continue;

    for (const ds of insideDiags) {
      cand.consumedSegmentIds.add(ds.id);
    }

    accepted.push({
      id: cand.id,
      cx: cand.cx,
      cy: cand.cy,
      width: cand.width,
      height: cand.height,
      angleRad: cand.angleRad,
      minX: cand.minX,
      maxX: cand.maxX,
      minY: cand.minY,
      maxY: cand.maxY,
      memberKind: maxSide >= 1100 ? "footing" : "column",
      hasHatching,
      nearGridIntersection,
      consumedSegmentIds: Array.from(cand.consumedSegmentIds),
    });
  }

  // Deduplicate near-identical candidate footprints (keep nested concentric footing + column pairs!)
  accepted.sort((a, b) => {
    if (a.hasHatching !== b.hasHatching) return a.hasHatching ? -1 : 1;
    if (a.nearGridIntersection !== b.nearGridIntersection) {
      return a.nearGridIntersection ? -1 : 1;
    }
    return aabbArea2D(b) - aabbArea2D(a);
  });

  const uniqueFootprints: ColumnFootingFootprint2D[] = [];
  for (const fp of accepted) {
    const dup = uniqueFootprints.find((ex) => {
      const areaEx = aabbArea2D(ex);
      const areaFp = aabbArea2D(fp);
      const larger = Math.max(areaEx, areaFp);
      const smaller = Math.max(1, Math.min(areaEx, areaFp));
      // Preserve nested concentric footing + pedestal pairs
      if (larger >= smaller * 2.0) return false;
      return aabbIoU2D(ex, fp) >= 0.85;
    });
    if (dup) {
      const mergedIds = new Set([...dup.consumedSegmentIds, ...fp.consumedSegmentIds]);
      dup.consumedSegmentIds = Array.from(mergedIds);
      if (fp.hasHatching) dup.hasHatching = true;
      if (fp.nearGridIntersection) dup.nearGridIntersection = true;
      continue;
    }
    uniqueFootprints.push(fp);
  }

  // Consume any rawWorldSegments lying cleanly along confirmed column/footing edges or interior diagonals
  for (const fp of uniqueFootprints) {
    const corners = getOrientedRectCorners2D(fp);
    const edges: [{ x: number; y: number }, { x: number; y: number }, number][] = [
      [corners[0], corners[1], fp.width],
      [corners[1], corners[2], fp.height],
      [corners[2], corners[3], fp.width],
      [corners[3], corners[0], fp.height],
    ];
    const consumedSet = new Set(fp.consumedSegmentIds);
    for (const seg of rawWorldSegments) {
      if (consumedSet.has(seg.id)) continue;
      const len = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
      if (len < 1) continue;
      let matchedEdge = false;
      for (const [ea, eb, edgeLen] of edges) {
        if (len > edgeLen + 80) continue;
        if (
          pointToEdgeDistance(seg.x1, seg.y1, ea, eb) <= 35 &&
          pointToEdgeDistance(seg.x2, seg.y2, ea, eb) <= 35
        ) {
          matchedEdge = true;
          break;
        }
      }
      if (matchedEdge) {
        consumedSet.add(seg.id);
        continue;
      }
      const deg = (normalizeAnglePi(Math.atan2(seg.y2 - seg.y1, seg.x2 - seg.x1)) * 180) / Math.PI;
      if (
        ((deg >= 8 && deg <= 82) || (deg >= 98 && deg <= 172)) &&
        pointInOrientedRect(seg.x1, seg.y1, fp, 30) &&
        pointInOrientedRect(seg.x2, seg.y2, fp, 30)
      ) {
        consumedSet.add(seg.id);
      }
    }
    fp.consumedSegmentIds = Array.from(consumedSet);
  }

  return uniqueFootprints;
}

/**
 * 分割された地中梁線分のマージ、2本線梁の一本化、柱面/直交梁への端部揃え
 */
export function mergeAndCleanPlanBeams2D(
  segments: Segment2DInput[],
  columns: ColumnFootingFootprint2D[],
  options: { discipline: DrawingDiscipline; defaultWidthMm: number }
): MergedBeamSegment2D[] {
  const defaultWidthMm = Math.max(80, options.defaultWidthMm);
  if (segments.length === 0) return [];

  interface SegEntry {
    id: string;
    angle: number;
    ux: number;
    uy: number;
    nx: number;
    ny: number;
    nOff: number;
    t0: number;
    t1: number;
    len: number;
  }

  const entries: SegEntry[] = [];
  for (const s of segments) {
    const dx = s.x2 - s.x1;
    const dy = s.y2 - s.y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) continue;
    const angle = normalizeAnglePi(Math.atan2(dy, dx));
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const nx = -uy;
    const ny = ux;
    const nOff = ((s.x1 + s.x2) / 2) * nx + ((s.y1 + s.y2) / 2) * ny;
    const pA = s.x1 * ux + s.y1 * uy;
    const pB = s.x2 * ux + s.y2 * uy;
    entries.push({
      id: s.id,
      angle,
      ux,
      uy,
      nx,
      ny,
      nOff,
      t0: Math.min(pA, pB),
      t1: Math.max(pA, pB),
      len,
    });
  }

  const angleTolRad = (2.5 * Math.PI) / 180;
  const normalTolMm = 35;
  const gapTolMm = 60;

  const groups: {
    angle: number;
    ux: number;
    uy: number;
    nx: number;
    ny: number;
    weightedN: number;
    totalLen: number;
    items: SegEntry[];
  }[] = [];

  for (const e of entries) {
    let targetGroup: typeof groups[number] | null = null;
    for (const g of groups) {
      if (angleDiffModPi(g.angle, e.angle) > angleTolRad) continue;
      const midX = e.ux * ((e.t0 + e.t1) / 2) + e.nx * e.nOff;
      const midY = e.uy * ((e.t0 + e.t1) / 2) + e.ny * e.nOff;
      const projN = midX * g.nx + midY * g.ny;
      const avgN = g.weightedN / g.totalLen;
      if (Math.abs(projN - avgN) <= normalTolMm) {
        targetGroup = g;
        break;
      }
    }
    if (!targetGroup) {
      groups.push({
        angle: e.angle,
        ux: e.ux,
        uy: e.uy,
        nx: e.nx,
        ny: e.ny,
        weightedN: e.nOff * e.len,
        totalLen: e.len,
        items: [e],
      });
    } else {
      const midX = e.ux * ((e.t0 + e.t1) / 2) + e.nx * e.nOff;
      const midY = e.uy * ((e.t0 + e.t1) / 2) + e.ny * e.nOff;
      const projN = midX * targetGroup.nx + midY * targetGroup.ny;
      const pA =
        (e.ux * e.t0 + e.nx * e.nOff) * targetGroup.ux +
        (e.uy * e.t0 + e.ny * e.nOff) * targetGroup.uy;
      const pB =
        (e.ux * e.t1 + e.nx * e.nOff) * targetGroup.ux +
        (e.uy * e.t1 + e.ny * e.nOff) * targetGroup.uy;
      targetGroup.weightedN += projN * e.len;
      targetGroup.totalLen += e.len;
      targetGroup.items.push({
        ...e,
        ux: targetGroup.ux,
        uy: targetGroup.uy,
        nx: targetGroup.nx,
        ny: targetGroup.ny,
        nOff: projN,
        t0: Math.min(pA, pB),
        t1: Math.max(pA, pB),
      });
    }
  }

  interface MergedLine {
    id: string;
    angle: number;
    ux: number;
    uy: number;
    nx: number;
    ny: number;
    nOff: number;
    t0: number;
    t1: number;
    len: number;
    widthMm: number;
  }

  const stageA: MergedLine[] = [];
  for (const g of groups) {
    g.items.sort((a, b) => a.t0 - b.t0);
    let curT0 = g.items[0].t0;
    let curT1 = g.items[0].t1;
    let curNWeight = g.items[0].nOff * g.items[0].len;
    let curLenSum = g.items[0].len;
    let curId = g.items[0].id;

    const flush = () => {
      const avgN = curNWeight / Math.max(1, curLenSum);
      const len = curT1 - curT0;
      if (len >= 1) {
        stageA.push({
          id: curId,
          angle: g.angle,
          ux: g.ux,
          uy: g.uy,
          nx: g.nx,
          ny: g.ny,
          nOff: avgN,
          t0: curT0,
          t1: curT1,
          len,
          widthMm: defaultWidthMm,
        });
      }
    };

    for (let k = 1; k < g.items.length; k++) {
      const item = g.items[k];
      if (item.t0 <= curT1 + gapTolMm) {
        curT1 = Math.max(curT1, item.t1);
        curNWeight += item.nOff * item.len;
        curLenSum += item.len;
      } else {
        flush();
        curT0 = item.t0;
        curT1 = item.t1;
        curNWeight = item.nOff * item.len;
        curLenSum = item.len;
        curId = item.id;
      }
    }
    flush();
  }

  // Stage B: Parallel double-line beam collapse (only for GROUND / STRUCTURAL)
  let stageB: MergedLine[] = [];
  if (options.discipline === "GROUND" || options.discipline === "STRUCTURAL") {
    const sorted = [...stageA].sort((a, b) => b.len - a.len);
    const used = new Set<number>();
    const extras: MergedLine[] = [];

    for (let i = 0; i < sorted.length; i++) {
      if (used.has(i)) continue;
      const a = sorted[i];
      let bestJ = -1;
      let bestDist = Infinity;
      let bestOverlapStart = 0;
      let bestOverlapEnd = 0;
      let bestBN = 0;
      let bestBT0 = 0;
      let bestBT1 = 0;

      for (let j = i + 1; j < sorted.length; j++) {
        if (used.has(j)) continue;
        const b = sorted[j];
        if (angleDiffModPi(a.angle, b.angle) > angleTolRad) continue;
        const bMidX = b.ux * ((b.t0 + b.t1) / 2) + b.nx * b.nOff;
        const bMidY = b.uy * ((b.t0 + b.t1) / 2) + b.ny * b.nOff;
        const bNInA = bMidX * a.nx + bMidY * a.ny;
        const d = Math.abs(bNInA - a.nOff);
        if (d < 120 || d > 750) continue;

        const p0 =
          (b.ux * b.t0 + b.nx * b.nOff) * a.ux +
          (b.uy * b.t0 + b.ny * b.nOff) * a.uy;
        const p1 =
          (b.ux * b.t1 + b.nx * b.nOff) * a.ux +
          (b.uy * b.t1 + b.ny * b.nOff) * a.uy;
        const bT0 = Math.min(p0, p1);
        const bT1 = Math.max(p0, p1);
        const ovStart = Math.max(a.t0, bT0);
        const ovEnd = Math.min(a.t1, bT1);
        const ovLen = ovEnd - ovStart;
        const minLen = Math.min(a.len, b.len);
        if (ovLen < Math.max(600, d * 2.2)) continue;
        if (ovLen / Math.max(1, minLen) < 0.65) continue;

        if (d < bestDist) {
          bestDist = d;
          bestJ = j;
          bestOverlapStart = ovStart;
          bestOverlapEnd = ovEnd;
          bestBN = bNInA;
          bestBT0 = bT0;
          bestBT1 = bT1;
        }
      }

      if (bestJ >= 0) {
        used.add(i);
        used.add(bestJ);
        const avgN = (a.nOff + bestBN) / 2;
        const minStart = Math.min(a.t0, bestBT0);
        const maxEnd = Math.max(a.t1, bestBT1);
        const leftOverhang = bestOverlapStart - minStart;
        const rightOverhang = maxEnd - bestOverlapEnd;

        const finalT0 = leftOverhang <= 250 ? minStart : bestOverlapStart;
        const finalT1 = rightOverhang <= 250 ? maxEnd : bestOverlapEnd;
        stageB.push({
          ...a,
          id: `${a.id}-bm`,
          nOff: avgN,
          t0: finalT0,
          t1: finalT1,
          len: finalT1 - finalT0,
          widthMm: Math.round(bestDist),
        });

        const keepTail = (src: MergedLine, nOff: number, tStart: number, tEnd: number, tag: string) => {
          if (tEnd - tStart >= 250) {
            extras.push({
              ...src,
              id: `${src.id}-${tag}`,
              nOff,
              t0: tStart,
              t1: tEnd,
              len: tEnd - tStart,
              ux: a.ux,
              uy: a.uy,
              nx: a.nx,
              ny: a.ny,
              angle: a.angle,
            });
          }
        };
        if (leftOverhang > 250) {
          if (a.t0 < bestBT0) keepTail(a, a.nOff, a.t0, bestOverlapStart, "tlA");
          else keepTail(sorted[bestJ], bestBN, bestBT0, bestOverlapStart, "tlB");
        }
        if (rightOverhang > 250) {
          if (a.t1 > bestBT1) keepTail(a, a.nOff, bestOverlapEnd, a.t1, "trA");
          else keepTail(sorted[bestJ], bestBN, bestOverlapEnd, bestBT1, "trB");
        }
      }
    }

    for (let i = 0; i < sorted.length; i++) {
      if (!used.has(i)) stageB.push(sorted[i]);
    }
    stageB = [...stageB, ...extras];
  } else {
    stageB = stageA;
  }

  const beamSegs: MergedBeamSegment2D[] = stageB.map((m) => ({
    id: m.id,
    x1: m.ux * m.t0 + m.nx * m.nOff,
    y1: m.uy * m.t0 + m.ny * m.nOff,
    x2: m.ux * m.t1 + m.nx * m.nOff,
    y2: m.uy * m.t1 + m.ny * m.nOff,
    widthMm: m.widthMm,
  }));

  // Stage C: Column-face & orthogonal-beam endpoint cleanup
  const snapEndToColumnFace = (
    end: { x: number; y: number },
    other: { x: number; y: number },
    dirX: number,
    dirY: number
  ): { x: number; y: number } => {
    let best = end;
    let bestMove = Infinity;
    for (const col of columns) {
      const halfMin = Math.min(col.width, col.height) / 2;
      const otherInside = pointInOrientedRect(other.x, other.y, col, -10);
      if (otherInside) continue;
      const cc = Math.cos(-col.angleRad);
      const ss = Math.sin(-col.angleRad);
      const ex = (end.x - col.cx) * cc - (end.y - col.cy) * ss;
      const ey = (end.x - col.cx) * ss + (end.y - col.cy) * cc;
      const dxL = dirX * cc - dirY * ss;
      const dyL = dirX * ss + dirY * cc;
      const hw = col.width / 2;
      const hh = col.height / 2;
      const endInside = Math.abs(ex) < hw && Math.abs(ey) < hh;

      let candidateT: number | null = null;
      if (Math.abs(dxL) >= Math.abs(dyL) && Math.abs(ey) <= hh + 60) {
        const faceX = endInside ? (dxL > 0 ? hw : -hw) : ex < 0 ? -hw : hw;
        const t = (faceX - ex) / (Math.abs(dxL) > 1e-5 ? dxL : 1);
        const penDepth = endInside ? Math.min(Math.abs(ex - -hw), Math.abs(hw - ex)) : Math.abs(t);
        if (
          (endInside && penDepth < halfMin * 0.9) ||
          (!endInside && Math.abs(t) <= 80 && Math.abs(ex) <= hw + 80)
        ) {
          candidateT = t;
        }
      } else if (Math.abs(dyL) > Math.abs(dxL) && Math.abs(ex) <= hw + 60) {
        const faceY = endInside ? (dyL > 0 ? hh : -hh) : ey < 0 ? -hh : hh;
        const t = (faceY - ey) / (Math.abs(dyL) > 1e-5 ? dyL : 1);
        const penDepth = endInside ? Math.min(Math.abs(ey - -hh), Math.abs(hh - ey)) : Math.abs(t);
        if (
          (endInside && penDepth < halfMin * 0.9) ||
          (!endInside && Math.abs(t) <= 80 && Math.abs(ey) <= hh + 80)
        ) {
          candidateT = t;
        }
      }

      if (candidateT !== null && Math.abs(candidateT) < bestMove) {
        bestMove = Math.abs(candidateT);
        best = {
          x: end.x + dirX * candidateT,
          y: end.y + dirY * candidateT,
        };
      }
    }
    return best;
  };

  for (let i = 0; i < beamSegs.length; i++) {
    const s = beamSegs[i];
    const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    if (len < 1) continue;
    const ux = (s.x2 - s.x1) / len;
    const uy = (s.y2 - s.y1) / len;
    const p1 = snapEndToColumnFace({ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 }, ux, uy);
    const p2 = snapEndToColumnFace({ x: s.x2, y: s.y2 }, p1, -ux, -uy);
    s.x1 = p1.x;
    s.y1 = p1.y;
    s.x2 = p2.x;
    s.y2 = p2.y;
  }

  const snapEndToPerpBeam = (
    selfIdx: number,
    end: { x: number; y: number },
    dirX: number,
    dirY: number
  ): { x: number; y: number } => {
    let best = end;
    let bestAbsT = 80.01;
    for (let j = 0; j < beamSegs.length; j++) {
      if (j === selfIdx) continue;
      const other = beamSegs[j];
      const oLen = Math.hypot(other.x2 - other.x1, other.y2 - other.y1);
      if (oLen < 120) continue;
      const ox = (other.x2 - other.x1) / oLen;
      const oy = (other.y2 - other.y1) / oLen;
      if (Math.abs(dirX * ox + dirY * oy) > 0.2) continue;
      const denom = dirX * oy - dirY * ox;
      if (Math.abs(denom) < 1e-4) continue;
      const rx = other.x1 - end.x;
      const ry = other.y1 - end.y;
      const t = (rx * oy - ry * ox) / denom;
      const u = (rx * dirY - ry * dirX) / denom;
      if (u < -80 || u > oLen + 80) continue;
      if (Math.abs(t) <= 80 && Math.abs(t) < bestAbsT) {
        bestAbsT = Math.abs(t);
        best = { x: end.x + dirX * t, y: end.y + dirY * t };
      }
    }
    return best;
  };

  for (let i = 0; i < beamSegs.length; i++) {
    const s = beamSegs[i];
    const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    if (len < 1) continue;
    const ux = (s.x2 - s.x1) / len;
    const uy = (s.y2 - s.y1) / len;
    const p1 = snapEndToPerpBeam(i, { x: s.x1, y: s.y1 }, ux, uy);
    const p2 = snapEndToPerpBeam(i, { x: s.x2, y: s.y2 }, -ux, -uy);
    s.x1 = p1.x;
    s.y1 = p1.y;
    s.x2 = p2.x;
    s.y2 = p2.y;
  }

  return beamSegs.filter((s) => Math.hypot(s.x2 - s.x1, s.y2 - s.y1) >= 60);
}

/**
 * 同一図面・同一区分内の重複ソリッドおよび内包された端面片を除去
 */
export function deduplicateBoxes3D(boxes: Box3DPrimitive[]): Box3DPrimitive[] {
  const priority = (k?: Box3DPrimitive["memberKind"]): number => {
    if (k === "column") return 0;
    if (k === "footing") return 1;
    if (k === "beam") return 2;
    if (k === "wall") return 3;
    return 4;
  };

  const buckets = new Map<string, Box3DPrimitive[]>();
  for (const b of boxes) {
    const key = `${b.drawingId}|${b.discipline}|${b.isUpperPlanWall ? 1 : 0}|${b.isInterpolated ? 1 : 0}`;
    const list = buckets.get(key) || [];
    list.push(b);
    buckets.set(key, list);
  }

  const kept: Box3DPrimitive[] = [];
  for (const list of buckets.values()) {
    list.sort((a, b) => {
      const pa = priority(a.memberKind);
      const pb = priority(b.memberKind);
      if (pa !== pb) return pa - pb;
      return b.length * b.width - a.length * a.width;
    });

    const bucketKept: Box3DPrimitive[] = [];
    for (const cand of list) {
      let isDup = false;
      for (const ex of bucketKept) {
        const zClose =
          (Math.abs(ex.zMin - cand.zMin) <= 40 && Math.abs(ex.zMax - cand.zMax) <= 40) ||
          (cand.zMin >= ex.zMin - 20 && cand.zMax <= ex.zMax + 20);
        if (!zClose) continue;

        if (cand.isCylinder && ex.isCylinder) {
          const dist = Math.hypot(cand.cx - ex.cx, cand.cy - ex.cy);
          const rDiff = Math.abs((cand.radius || cand.width / 2) - (ex.radius || ex.width / 2));
          if (dist <= 40 && rDiff <= 40) {
            isDup = true;
            break;
          }
          continue;
        }
        if (cand.isCylinder || ex.isCylinder) continue;

        const iou = aabbIoU2D(ex.aabb2D, cand.aabb2D);
        if (iou >= 0.8 && angleDiffModHalfPi(ex.angleRad, cand.angleRad) <= (5 * Math.PI) / 180) {
          isDup = true;
          break;
        }
        // Drop redundant sliver/end-cap contained inside another solid (never drop inner column inside footing!)
        if (cand.memberKind !== "column" && cand.memberKind !== "footing") {
          const candArea = Math.max(1, aabbArea2D(cand.aabb2D));
          const contRatio = aabbIntersectionArea2D(ex.aabb2D, cand.aabb2D) / candArea;
          if (contRatio >= 0.88) {
            isDup = true;
            break;
          }
        }
      }
      if (!isDup) bucketKept.push(cand);
    }
    kept.push(...bucketKept);
  }
  return kept;
}

function makeSegmentBox(
  id: string,
  d: ModelDrawingInput,
  color: string,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  width: number,
  zMin: number,
  zMax: number,
  meta?: {
    isInterpolated?: boolean;
    source?: PrimitiveGeometrySource;
    interpolationReason?: "collinear_gap" | "corner_gap";
  }
): Box3DPrimitive | null {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len < 1) return null;
  const angleRad = Math.atan2(dy, dx);
  const cx = (ax + bx) / 2;
  const cy = (ay + by) / 2;
  const cos = Math.abs(Math.cos(angleRad));
  const sin = Math.abs(Math.sin(angleRad));
  const halfX = (len * cos + width * sin) / 2;
  const halfY = (len * sin + width * cos) / 2;
  return {
    id,
    drawingId: d.id,
    drawingTitle: d.title,
    drawingKind: d.drawingKind,
    discipline: d.discipline,
    floorLabel: d.floorLabel,
    color,
    cx,
    cy,
    length: len,
    width,
    angleRad,
    zMin,
    zMax,
    isInterpolated: meta?.isInterpolated ?? false,
    source: meta?.source ?? "drawing",
    interpolationReason: meta?.interpolationReason,
    aabb2D: {
      minX: cx - halfX,
      maxX: cx + halfX,
      minY: cy - halfY,
      maxY: cy + halfY,
    },
  };
}

function pointToSegDist2D(
  px: number,
  py: number,
  s: Segment2DInput
): { dist: number; t: number } {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) {
    return { dist: Math.hypot(px - s.x1, py - s.y1), t: 0 };
  }
  const t = Math.max(0, Math.min(1, ((px - s.x1) * dx + (py - s.y1) * dy) / lenSq));
  return { dist: Math.hypot(px - (s.x1 + t * dx), py - (s.y1 + t * dy)), t };
}

/**
 * 元図面で途切れている・抜けている箇所を自動補完して繋ぐ線分（青色表示用）を生成
 */
export function generateInterpolatedSegments2D(
  segments: Segment2DInput[],
  options?: {
    snapTolMm?: number;
    minGapMm?: number;
    maxCollinearGapMm?: number;
    maxCornerGapMm?: number;
    maxInterpolated?: number;
  }
): InterpolatedSegment2D[] {
  const snapTolMm = options?.snapTolMm ?? 25;
  const minGapMm = options?.minGapMm ?? 15;
  const maxCollinearGapMm = options?.maxCollinearGapMm ?? 1500;
  const maxCornerGapMm = options?.maxCornerGapMm ?? 600;
  const maxInterpolated = options?.maxInterpolated ?? 80;

  const usable = segments
    .filter((s) => Math.hypot(s.x2 - s.x1, s.y2 - s.y1) >= 80)
    .sort(
      (a, b) =>
        Math.hypot(b.x2 - b.x1, b.y2 - b.y1) -
        Math.hypot(a.x2 - a.x1, a.y2 - a.y1)
    )
    .slice(0, 160);

  if (usable.length < 2) return [];

  interface OpenEnd {
    endId: string;
    segIdx: number;
    x: number;
    y: number;
    outX: number; // unit vector pointing outward past this endpoint
    outY: number;
    dirX: number;
    dirY: number;
  }

  const openEnds: OpenEnd[] = [];
  for (let i = 0; i < usable.length; i++) {
    const s = usable[i];
    const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    const ux = (s.x2 - s.x1) / len;
    const uy = (s.y2 - s.y1) / len;

    const endpoints: { x: number; y: number; outX: number; outY: number; tag: string }[] = [
      { x: s.x1, y: s.y1, outX: -ux, outY: -uy, tag: "s" },
      { x: s.x2, y: s.y2, outX: ux, outY: uy, tag: "e" },
    ];
    for (const ep of endpoints) {
      let touchesOther = false;
      for (let j = 0; j < usable.length; j++) {
        if (i === j) continue;
        if (pointToSegDist2D(ep.x, ep.y, usable[j]).dist <= snapTolMm) {
          touchesOther = true;
          break;
        }
      }
      if (!touchesOther) {
        openEnds.push({
          endId: `${i}:${ep.tag}`,
          segIdx: i,
          x: ep.x,
          y: ep.y,
          outX: ep.outX,
          outY: ep.outY,
          dirX: ux,
          dirY: uy,
        });
      }
    }
  }

  if (openEnds.length < 2) return [];

  type Candidate = {
    aIdx: number;
    bIdx: number;
    cost: number;
    reason: "collinear_gap" | "corner_gap";
    segs: { x1: number; y1: number; x2: number; y2: number }[];
  };

  const cos3Deg = Math.cos((3 * Math.PI) / 180);
  const cos20Deg = Math.cos((20 * Math.PI) / 180);
  const candidates: Candidate[] = [];

  for (let i = 0; i < openEnds.length; i++) {
    const a = openEnds[i];
    for (let j = i + 1; j < openEnds.length; j++) {
      const b = openEnds[j];
      if (a.segIdx === b.segIdx) continue;
      const gx = b.x - a.x;
      const gy = b.y - a.y;
      const gap = Math.hypot(gx, gy);
      const absDot = Math.abs(a.dirX * b.dirX + a.dirY * b.dirY);

      if (absDot >= cos3Deg) {
        // Collinear gap bridging
        if (gap < minGapMm || gap > maxCollinearGapMm) continue;
        const perp = Math.abs(gx * -a.dirY + gy * a.dirX);
        if (perp > 80) continue;
        const dotOutA = (a.outX * gx + a.outY * gy) / gap;
        const dotOutB = (b.outX * -gx + b.outY * -gy) / gap;
        if (dotOutA > 0.9 && dotOutB > 0.9) {
          candidates.push({
            aIdx: i,
            bIdx: j,
            cost: gap,
            reason: "collinear_gap",
            segs: [{ x1: a.x, y1: a.y, x2: b.x, y2: b.y }],
          });
        }
      } else if (absDot <= cos20Deg) {
        // Corner gap ray-ray intersection
        const denom = a.outX * b.outY - a.outY * b.outX;
        if (Math.abs(denom) < 1e-4) continue;
        const tA = (gx * b.outY - gy * b.outX) / denom;
        const tB = (gx * a.outY - gy * a.outX) / denom;
        if (
          tA < -1 ||
          tB < -1 ||
          tA > maxCornerGapMm ||
          tB > maxCornerGapMm ||
          Math.max(tA, tB) < minGapMm
        ) {
          continue;
        }
        const safeA = Math.max(0, tA);
        const safeB = Math.max(0, tB);
        const px = a.x + a.outX * safeA;
        const py = a.y + a.outY * safeA;
        const outSegs: { x1: number; y1: number; x2: number; y2: number }[] = [];
        if (safeA >= minGapMm) {
          outSegs.push({ x1: a.x, y1: a.y, x2: px, y2: py });
        }
        if (safeB >= minGapMm) {
          outSegs.push({ x1: b.x, y1: b.y, x2: px, y2: py });
        }
        if (outSegs.length > 0) {
          candidates.push({
            aIdx: i,
            bIdx: j,
            cost: safeA + safeB,
            reason: "corner_gap",
            segs: outSegs,
          });
        }
      }
    }
  }

  candidates.sort((c1, c2) => c1.cost - c2.cost);
  const used = new Set<number>();
  const result: InterpolatedSegment2D[] = [];

  for (const cand of candidates) {
    if (result.length >= maxInterpolated) break;
    if (used.has(cand.aIdx) || used.has(cand.bIdx)) continue;
    used.add(cand.aIdx);
    used.add(cand.bIdx);
    for (let k = 0; k < cand.segs.length; k++) {
      if (result.length >= maxInterpolated) break;
      const sg = cand.segs[k];
      result.push({
        id: `inferred-${usable[openEnds[cand.aIdx].segIdx].id}-${usable[openEnds[cand.bIdx].segIdx].id}-${k}`,
        x1: sg.x1,
        y1: sg.y1,
        x2: sg.x2,
        y2: sg.y2,
        isInterpolated: true,
        source: "inferred",
        interpolationReason: cand.reason,
      });
    }
  }

  return result;
}

/**
 * 隣接線分・部材の接合角度が 90度 / 180度（許容誤差外）の非直交箇所を検出
 */
export function detectNonOrthogonalJunctions2D(
  segments: Segment2DInput[],
  meta: {
    drawingId: string;
    drawingTitle: string;
    discipline: DrawingDiscipline;
    z: number;
  },
  options?: {
    toleranceDeg?: number;
    junctionTolMm?: number;
    minSegmentLenMm?: number;
    clusterRadiusMm?: number;
    maxAnnotations?: number;
  }
): NonOrthoAnnotation3D[] {
  const toleranceDeg = options?.toleranceDeg ?? DEFAULT_ORTHO_TOLERANCE_DEG;
  const junctionTolMm = options?.junctionTolMm ?? 80;
  const minSegmentLenMm = options?.minSegmentLenMm ?? 120;
  const clusterRadiusMm = options?.clusterRadiusMm ?? 350;
  const maxAnnotations = options?.maxAnnotations ?? 24;

  const usable = segments
    .filter((s) => Math.hypot(s.x2 - s.x1, s.y2 - s.y1) >= minSegmentLenMm)
    .sort(
      (a, b) =>
        Math.hypot(b.x2 - b.x1, b.y2 - b.y1) -
        Math.hypot(a.x2 - a.x1, a.y2 - a.y1)
    )
    .slice(0, 160);

  if (usable.length < 2) return [];

  const evalAngle = (
    ux1: number,
    uy1: number,
    ux2: number,
    uy2: number
  ): { angleDeg: number; deviationDeg: number } => {
    const dot = Math.max(-1, Math.min(1, ux1 * ux2 + uy1 * uy2));
    const angleDeg = (Math.acos(dot) * 180) / Math.PI;
    const deviationDeg = Math.min(
      Math.abs(angleDeg),
      Math.abs(angleDeg - 90),
      Math.abs(angleDeg - 180)
    );
    return { angleDeg, deviationDeg };
  };

  type RawHit = {
    key: string;
    x: number;
    y: number;
    angleDeg: number;
    deviationDeg: number;
  };
  const rawHits: RawHit[] = [];

  for (let i = 0; i < usable.length; i++) {
    const s1 = usable[i];
    const len1 = Math.hypot(s1.x2 - s1.x1, s1.y2 - s1.y1);
    const u1x = (s1.x2 - s1.x1) / len1;
    const u1y = (s1.y2 - s1.y1) / len1;
    const ends1 = [
      { x: s1.x1, y: s1.y1, outX: u1x, outY: u1y },
      { x: s1.x2, y: s1.y2, outX: -u1x, outY: -u1y },
    ];

    for (let j = i + 1; j < usable.length; j++) {
      const s2 = usable[j];
      const len2 = Math.hypot(s2.x2 - s2.x1, s2.y2 - s2.y1);
      const u2x = (s2.x2 - s2.x1) / len2;
      const u2y = (s2.y2 - s2.y1) / len2;
      const ends2 = [
        { x: s2.x1, y: s2.y1, outX: u2x, outY: u2y },
        { x: s2.x2, y: s2.y2, outX: -u2x, outY: -u2y },
      ];

      // 1) Endpoint-to-endpoint junction
      let matchedEnd = false;
      for (const e1 of ends1) {
        for (const e2 of ends2) {
          const d = Math.hypot(e1.x - e2.x, e1.y - e2.y);
          if (d <= junctionTolMm) {
            const { angleDeg, deviationDeg } = evalAngle(
              e1.outX,
              e1.outY,
              e2.outX,
              e2.outY
            );
            if (deviationDeg > toleranceDeg) {
              rawHits.push({
                key: `${s1.id}-${s2.id}`,
                x: (e1.x + e2.x) / 2,
                y: (e1.y + e2.y) / 2,
                angleDeg,
                deviationDeg,
              });
            }
            matchedEnd = true;
            break;
          }
        }
        if (matchedEnd) break;
      }
      if (matchedEnd) continue;

      // 2) Endpoint-to-interior T-junction
      for (const e1 of ends1) {
        const res = pointToSegDist2D(e1.x, e1.y, s2);
        if (res.dist <= 40 && res.t >= 0.05 && res.t <= 0.95) {
          const { angleDeg, deviationDeg } = evalAngle(
            e1.outX,
            e1.outY,
            u2x,
            u2y
          );
          if (deviationDeg > toleranceDeg) {
            rawHits.push({
              key: `${s1.id}-t-${s2.id}`,
              x: e1.x,
              y: e1.y,
              angleDeg,
              deviationDeg,
            });
          }
          break;
        }
      }
      for (const e2 of ends2) {
        const res = pointToSegDist2D(e2.x, e2.y, s1);
        if (res.dist <= 40 && res.t >= 0.05 && res.t <= 0.95) {
          const { angleDeg, deviationDeg } = evalAngle(
            e2.outX,
            e2.outY,
            u1x,
            u1y
          );
          if (deviationDeg > toleranceDeg) {
            rawHits.push({
              key: `${s2.id}-t-${s1.id}`,
              x: e2.x,
              y: e2.y,
              angleDeg,
              deviationDeg,
            });
          }
          break;
        }
      }
    }
  }

  rawHits.sort((a, b) => b.deviationDeg - a.deviationDeg);
  const clustered: NonOrthoAnnotation3D[] = [];
  for (const h of rawHits) {
    if (clustered.length >= maxAnnotations) break;
    const tooClose = clustered.some(
      (ex) => Math.hypot(ex.x - h.x, ex.y - h.y) < clusterRadiusMm
    );
    if (tooClose) continue;
    const roundedAngle = Math.round(h.angleDeg * 10) / 10;
    clustered.push({
      id: `angle-${meta.drawingId}-${h.key}-${clustered.length}`,
      x: Math.round(h.x),
      y: Math.round(h.y),
      z: Math.round(meta.z),
      angleDeg: roundedAngle,
      deviationDeg: Math.round(h.deviationDeg * 10) / 10,
      label: `角度確認 ${roundedAngle.toFixed(1)}°`,
      drawingId: meta.drawingId,
      drawingTitle: meta.drawingTitle,
      discipline: meta.discipline,
    });
  }
  return clustered;
}

function makeCylinderBox(
  id: string,
  d: ModelDrawingInput,
  color: string,
  cx: number,
  cy: number,
  radius: number,
  zMin: number,
  zMax: number
): Box3DPrimitive {
  const r = Math.max(40, radius);
  return {
    id,
    drawingId: d.id,
    drawingTitle: d.title,
    drawingKind: d.drawingKind,
    discipline: d.discipline,
    floorLabel: d.floorLabel,
    color,
    cx,
    cy,
    length: r * 2,
    width: r * 2,
    angleRad: 0,
    zMin,
    zMax,
    isCylinder: true,
    radius: r,
    aabb2D: {
      minX: cx - r,
      maxX: cx + r,
      minY: cy - r,
      maxY: cy + r,
    },
  };
}

/**
 * 切り出し済みの配置モデルパーツ（DrawingView）のみから 3D 空間シーンを生成
 * - 断面/立面パーツは接合通り芯の軸方向（Y1-Y2 なら Y軸沿い 90°回転、X1-X2 なら X軸沿い 0°）とラベルを自動同期
 * - 平面パーツは断面/立面と接合して高さが確定している領域のみ 3D 押し出しを行い、未確定領域は z=0 の基準線に留める
 * - 角度確認注記は高さ確定済みの実図面線分（長さ >= 250mm）にのみ出力する
 */
export function build25DScene(
  drawings: ModelDrawingInput[],
  visibleDisciplines: Set<DrawingDiscipline>,
  excludedDrawingIds: Set<string>,
  options?: { includeUnplacedParts?: boolean }
): Scene25D {
  const boxes: Box3DPrimitive[] = [];
  const verticalPlanes: VerticalPlanePrimitive[] = [];
  const planSheets: PlanSheet3DPrimitive[] = [];
  const groundLines: GroundReferenceLine3D[] = [];
  const nonOrthoAnnotations: NonOrthoAnnotation3D[] = [];

  type PendingPlanSheet = {
    id: string;
    partId: string;
    drawingId: string;
    drawingTitle: string;
    viewKind: "plan" | "upper_plan";
    placement: "underground" | "sky";
    discipline: DrawingDiscipline;
    floorLabel: string;
    color: string;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    modelRefZ: number;
    segments: PlanSheetSegment3D[];
  };
  const pendingPlanSheets: PendingPlanSheet[] = [];
  let interpolatedCount = 0;
  let totalPartCount = 0;
  let placedPartCount = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const activeDrawingIds = new Set<string>();

  const pushAnnotations = (items: NonOrthoAnnotation3D[]) => {
    for (const item of items) {
      if (nonOrthoAnnotations.length >= 40) break;
      nonOrthoAnnotations.push(item);
    }
  };

  const expandBounds = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
    if (x0 < minX) minX = x0;
    if (x1 > maxX) maxX = x1;
    if (y0 < minY) minY = y0;
    if (y1 > maxY) maxY = y1;
    if (z0 < minZ) minZ = z0;
    if (z1 > maxZ) maxZ = z1;
  };

  // Pre-pass: gather active views, their geometries, and cross-view grid connections
  type ActivePartEntry = {
    drawing: ModelDrawingInput;
    view: DrawingViewDefinition;
  };
  const activeEntries: ActivePartEntry[] = [];
  const geometryByViewId = new Map<string, PreModelViewGeometry>();

  for (const d of drawings) {
    if (excludedDrawingIds.has(d.id)) continue;
    const entities = d.cadData?.entities || [];
    if (!Array.isArray(entities) || entities.length === 0) continue;
    if (!Array.isArray(d.drawingViews) || d.drawingViews.length === 0) continue;

    for (const view of d.drawingViews) {
      totalPartCount += 1;
      const placed = isModelPartPlaced(view);
      if (placed) placedPartCount += 1;
      if (!placed && !options?.includeUnplacedParts) continue;
      if (!visibleDisciplines.has(view.discipline)) continue;
      activeEntries.push({ drawing: d, view });
      geometryByViewId.set(view.id, extractPreModelViewGeometry(d.cadData, view));
    }
  }

  const allViews = activeEntries.map((e) => e.view);
  const allConnections = collectGridConnections(allViews);
  const activePlans = activeEntries.filter((e) => e.view.kind === "plan");
  const activeUpperPlans = activeEntries.filter((e) => e.view.kind === "upper_plan");
  let upperPlanPrimitiveCount = 0;

  type HeightRegion = {
    axis: SectionOrientationAxis;
    minU: number;
    maxU: number;
    zMin: number;
    zMax: number;
  };
  const planHeightRegions = new Map<string, HeightRegion[]>();

  // Pass 1: Build section / detail vertical planes FIRST so axis rotation & confirmed height regions are ready for plans
  for (const { drawing: d, view } of activeEntries) {
    if (isPlanLikeViewKind(view.kind)) continue;

    const vDiscMeta = getDisciplineMeta(view.discipline);
    const factor =
      Number.isFinite(view.scale?.calibrationFactor) &&
      view.scale.calibrationFactor > 0
        ? view.scale.calibrationFactor
        : 1;
    void vDiscMeta;
    const cropped = extractCroppedSegmentsAndCircles(
      d.cadData,
      view.cropBounds,
      {
        maxSegments: MAX_PRIMITIVES_PER_DRAWING,
        maxCircles: 80,
        filter: view.entityFilter,
        excludedEntityIds: view.excludedEntityIds,
        promotedGridEntityIds: view.promotedGridEntityIds,
      }
    );
    if (cropped.segments.length === 0 && cropped.circles.length === 0) {
      continue;
    }
    activeDrawingIds.add(d.id);

    const sa = view.sectionAnchor;
    const sx = sa?.x ?? view.cropBounds.x;
    const sy = resolveSectionGlY(view);
    const elevZ = Number.isFinite(sa?.elevationMm) ? sa!.elevationMm : 0;
    const levelLabel = sa?.levelLabel || "GL";

    const secGeo = geometryByViewId.get(view.id);
    const secMinX = Math.min(view.cropBounds.x, view.cropBounds.x + view.cropBounds.width);

    let axis: SectionOrientationAxis = sa?.orientationAxis === "Y" ? "Y" : "X";
    let offset = Number.isFinite(sa?.planeOffsetMm) ? sa!.planeOffsetMm : 0;
    let resolvedGridLabel = sa?.gridLabel || "X1";
    let resolvedAnchorSide: GridAnchorSide | undefined = sa?.anchorSide;
    let connectedPlanId: string | null = null;
    let anchorU = 0;

    let mapU = (segX: number) => (segX - sx) * factor;
    let mapV = (segY: number) => elevZ + (segY - sy) * factor;

    // Resolve connection to an active plan view (if any) to align axis rotation (Y1-Y2 -> 90° along Y), coordinates & labels
    for (const planEntry of activePlans) {
      const planGeo = geometryByViewId.get(planEntry.view.id);
      const resolved = resolveConnectedSectionAxisAndLabel(
        view,
        planEntry.view,
        secGeo,
        planGeo,
        allConnections
      );
      if (!resolved) continue;

      const planView = planEntry.view;
      const planAx = planView.planAnchor?.x ?? planView.cropBounds.x;
      const planAy = planView.planAnchor?.y ?? planView.cropBounds.y;
      const planFactor =
        Number.isFinite(planView.scale?.calibrationFactor) &&
        planView.scale.calibrationFactor > 0
          ? planView.scale.calibrationFactor
          : 1;
      const planMinX = Math.min(
        planView.cropBounds.x,
        planView.cropBounds.x + planView.cropBounds.width
      );
      const planMinY = Math.min(
        planView.cropBounds.y,
        planView.cropBounds.y + planView.cropBounds.height
      );

      axis = resolved.orientationAxis;
      resolvedGridLabel = resolved.gridLabel;
      if (resolved.anchorSide) {
        resolvedAnchorSide = resolved.anchorSide;
      }
      connectedPlanId = planView.id;

      const mappedPairs = resolved.pairs.map((p) => {
        const planPos =
          axis === "Y"
            ? (planMinY + p.baseGrid.posOnAxis - planAy) * planFactor
            : (planMinX + p.baseGrid.posOnAxis - planAx) * planFactor;
        const secX = secMinX + p.sectionGrid.posOnAxis;
        return { p, planPos, secX };
      });

      anchorU = mappedPairs[0].planPos;

      // Pick widest-span pair for exact linear U mapping when 2+ pairs are connected
      let bestPair: [typeof mappedPairs[number], typeof mappedPairs[number]] | null = null;
      let bestSpan = 0;
      for (let i = 0; i < mappedPairs.length; i++) {
        for (let j = i + 1; j < mappedPairs.length; j++) {
          const dSec = Math.abs(mappedPairs[j].secX - mappedPairs[i].secX);
          const dPlan = Math.abs(mappedPairs[j].planPos - mappedPairs[i].planPos);
          if (dSec >= 1 && dPlan >= 1 && dPlan > bestSpan) {
            bestSpan = dPlan;
            bestPair = [mappedPairs[i], mappedPairs[j]];
          }
        }
      }

      if (bestPair) {
        const [p0, p1] = bestPair;
        const uSlope = (p1.planPos - p0.planPos) / (p1.secX - p0.secX);
        const vScale = Math.abs(uSlope);
        mapU = (segX: number) => p0.planPos + (segX - p0.secX) * uSlope;
        mapV = (segY: number) => elevZ + (segY - sy) * vScale;
      } else {
        const p0 = mappedPairs[0];
        mapU = (segX: number) => p0.planPos + (segX - p0.secX) * factor;
        mapV = (segY: number) => elevZ + (segY - sy) * factor;
      }

      // Compute plane offset perpendicular to the section axis when caller left planeOffsetMm at 0
      if (!Number.isFinite(sa?.planeOffsetMm) || sa!.planeOffsetMm === 0) {
        const bg = mappedPairs[0].p.baseGrid;
        if (axis === "Y") {
          const minGX = Math.min(bg.x1, bg.x2);
          const maxGX = Math.max(bg.x1, bg.x2);
          const refX =
            resolvedAnchorSide === "left"
              ? minGX
              : resolvedAnchorSide === "right"
                ? maxGX
                : bg.midX;
          offset = (planMinX + refX - planAx) * planFactor;
        } else {
          const minGY = Math.min(bg.y1, bg.y2);
          const maxGY = Math.max(bg.y1, bg.y2);
          const refY =
            resolvedAnchorSide === "top"
              ? maxGY
              : resolvedAnchorSide === "bottom"
                ? minGY
                : bg.midY;
          offset = (planMinY + refY - planAy) * planFactor;
        }
      }
      break;
    }

    const segments: VerticalPlaneSegment3D[] = [];
    const sectionSegs2D: Segment2DInput[] = [];
    let pMinX = Infinity;
    let pMaxX = -Infinity;
    let pMinY = Infinity;
    let pMaxY = -Infinity;
    let pMinZ = Infinity;
    let pMaxZ = -Infinity;

    for (const seg of cropped.segments.slice(
      0,
      MAX_VERTICAL_SEGMENTS_PER_DRAWING
    )) {
      const u1 = mapU(seg.x1);
      const v1 = mapV(seg.y1);
      const u2 = mapU(seg.x2);
      const v2 = mapV(seg.y2);
      if (Math.hypot(u2 - u1, v2 - v1) < 1) continue;
      sectionSegs2D.push({ id: seg.id, x1: u1, y1: v1, x2: u2, y2: v2 });

      const a: Vec3 =
        axis === "Y"
          ? { x: offset, y: u1, z: v1 }
          : { x: u1, y: offset, z: v1 };
      const b: Vec3 =
        axis === "Y"
          ? { x: offset, y: u2, z: v2 }
          : { x: u2, y: offset, z: v2 };
      segments.push({ a, b, source: "drawing", isInterpolated: false });
      pMinX = Math.min(pMinX, a.x, b.x);
      pMaxX = Math.max(pMaxX, a.x, b.x);
      pMinY = Math.min(pMinY, a.y, b.y);
      pMaxY = Math.max(pMaxY, a.y, b.y);
      pMinZ = Math.min(pMinZ, a.z, b.z);
      pMaxZ = Math.max(pMaxZ, a.z, b.z);
    }

    const inferredVert = generateInterpolatedSegments2D(sectionSegs2D);
    for (const inf of inferredVert) {
      const a: Vec3 =
        axis === "Y"
          ? { x: offset, y: inf.x1, z: inf.y1 }
          : { x: inf.x1, y: offset, z: inf.y1 };
      const b: Vec3 =
        axis === "Y"
          ? { x: offset, y: inf.x2, z: inf.y2 }
          : { x: inf.x2, y: offset, z: inf.y2 };
      segments.push({ a, b, source: "inferred", isInterpolated: true });
      interpolatedCount += 1;
      pMinX = Math.min(pMinX, a.x, b.x);
      pMaxX = Math.max(pMaxX, a.x, b.x);
      pMinY = Math.min(pMinY, a.y, b.y);
      pMaxY = Math.max(pMaxY, a.y, b.y);
      pMinZ = Math.min(pMinZ, a.z, b.z);
      pMaxZ = Math.max(pMaxZ, a.z, b.z);
    }

    if (segments.length > 0 && Number.isFinite(pMinZ)) {
      const anchorPoint: Vec3 =
        axis === "Y"
          ? { x: offset, y: anchorU, z: elevZ }
          : { x: anchorU, y: offset, z: elevZ };
      verticalPlanes.push({
        id: `vp-${d.id}-${view.id}`,
        partId: view.id,
        drawingId: `${d.id}:${view.id}`,
        drawingTitle: view.label,
        drawingKind: view.kind === "detail" ? "OTHER" : "SECTION",
        discipline: view.discipline,
        floorLabel: `${resolvedGridLabel} ${levelLabel}=${elevZ}`,
        color: DRAWING_SHEET_2D_COLOR,
        minX: pMinX,
        maxX: pMaxX,
        minY: pMinY,
        maxY: pMaxY,
        minZ: pMinZ,
        maxZ: pMaxZ,
        planeY: axis === "X" ? offset : (pMinY + pMaxY) / 2,
        planeX: axis === "Y" ? offset : (pMinX + pMaxX) / 2,
        orientationAxis: axis,
        ...(resolvedAnchorSide ? { anchorSide: resolvedAnchorSide } : {}),
        anchorPoint,
        anchorLabel: `${resolvedGridLabel} / ${levelLabel}=${elevZ}`,
        segments,
      });
      expandBounds(
        pMinX - (axis === "Y" ? 150 : 0),
        pMaxX + (axis === "Y" ? 150 : 0),
        pMinY - (axis === "X" ? 150 : 0),
        pMaxY + (axis === "X" ? 150 : 0),
        pMinZ,
        pMaxZ
      );

      if (connectedPlanId) {
        const regMinU = axis === "Y" ? pMinY : pMinX;
        const regMaxU = axis === "Y" ? pMaxY : pMaxX;
        const zSpanOk = pMaxZ - pMinZ >= 50;
        const regZMin = zSpanOk ? pMinZ : Math.min(pMinZ, elevZ - 500);
        const regZMax = zSpanOk ? pMaxZ : Math.max(pMaxZ, elevZ);
        const list = planHeightRegions.get(connectedPlanId) || [];
        list.push({
          axis,
          minU: Math.min(regMinU, regMaxU),
          maxU: Math.max(regMinU, regMaxU),
          zMin: regZMin,
          zMax: regZMax,
        });
        planHeightRegions.set(connectedPlanId, list);
      }
    }
  }

  // Pass 2: Build plan views — extrude ONLY regions backed by a connected section/elevation
  for (const { drawing: d, view } of activePlans) {
    const vDiscMeta = getDisciplineMeta(view.discipline);
    const factor =
      Number.isFinite(view.scale?.calibrationFactor) &&
      view.scale.calibrationFactor > 0
        ? view.scale.calibrationFactor
        : 1;
    void vDiscMeta;
    const cropped = extractCroppedSegmentsAndCircles(
      d.cadData,
      view.cropBounds,
      {
        maxSegments: 2400,
        maxCircles: 80,
        filter: view.entityFilter,
        excludedEntityIds: view.excludedEntityIds,
        promotedGridEntityIds: view.promotedGridEntityIds,
      }
    );
    if (cropped.segments.length === 0 && cropped.circles.length === 0) {
      continue;
    }
    activeDrawingIds.add(d.id);

    const ax = view.planAnchor?.x ?? view.cropBounds.x;
    const ay = view.planAnchor?.y ?? view.cropBounds.y;
    const partOwnerId = `${d.id}:${view.id}`;
    const viewInput: ModelDrawingInput = {
      ...d,
      id: partOwnerId,
      title: `${d.title} / ${view.label}`,
      drawingKind: "PLAN",
      discipline: view.discipline,
      floorLabel: `${view.planAnchor?.gridLabelX || "X1"}-${view.planAnchor?.gridLabelY || "Y1"}`,
    };
    const lineW = Math.max(120, Math.min(360, vDiscMeta.defaultWidthMm));
    const confirmedRegions = planHeightRegions.get(view.id) || [];

    const findConfirmedHeight = (
      x1: number,
      y1: number,
      x2: number,
      y2: number
    ): { zMin: number; zMax: number } | null => {
      if (confirmedRegions.length === 0) return null;
      const margin = 300;
      for (const r of confirmedRegions) {
        const overlaps =
          r.axis === "Y"
            ? Math.max(y1, y2) >= r.minU - margin && Math.min(y1, y2) <= r.maxU + margin
            : Math.max(x1, x2) >= r.minU - margin && Math.min(x1, x2) <= r.maxU + margin;
        if (overlaps) return { zMin: r.zMin, zMax: r.zMax };
      }
      return null;
    };

    const confirmedPlanSegs2D: Segment2DInput[] = [];
    const sheetSegs2D: PlanSheetSegment3D[] = [];
    const rawWorldSegments: Segment2DInput[] = [];
    let sheetMinX = Infinity;
    let sheetMaxX = -Infinity;
    let sheetMinY = Infinity;
    let sheetMaxY = -Infinity;
    let defaultConfirmedZMin = Infinity;
    let defaultConfirmedZMax = -Infinity;
    for (const r of confirmedRegions) {
      if (r.zMin < defaultConfirmedZMin) defaultConfirmedZMin = r.zMin;
      if (r.zMax > defaultConfirmedZMax) defaultConfirmedZMax = r.zMax;
    }

    for (const seg of cropped.segments) {
      const wx1 = (seg.x1 - ax) * factor;
      const wy1 = (seg.y1 - ay) * factor;
      const wx2 = (seg.x2 - ax) * factor;
      const wy2 = (seg.y2 - ay) * factor;
      rawWorldSegments.push({ id: seg.id, x1: wx1, y1: wy1, x2: wx2, y2: wy2 });
      if (sheetSegs2D.length < 240) {
        sheetSegs2D.push({ x1: wx1, y1: wy1, x2: wx2, y2: wy2 });
      }
      sheetMinX = Math.min(sheetMinX, wx1, wx2);
      sheetMaxX = Math.max(sheetMaxX, wx1, wx2);
      sheetMinY = Math.min(sheetMinY, wy1, wy2);
      sheetMaxY = Math.max(sheetMaxY, wy1, wy2);
    }

    if (confirmedRegions.length > 0) {
      const planMinX = Math.min(view.cropBounds.x, view.cropBounds.x + view.cropBounds.width);
      const planMinY = Math.min(view.cropBounds.y, view.cropBounds.y + view.cropBounds.height);
      const planGeo = geometryByViewId.get(view.id);
      const gridLinesWorld: WorldGridLine2D[] = (planGeo?.gridLines || []).map((gl) => ({
        orientation: gl.orientation,
        x1: (planMinX + gl.x1 - ax) * factor,
        y1: (planMinY + gl.y1 - ay) * factor,
        x2: (planMinX + gl.x2 - ax) * factor,
        y2: (planMinY + gl.y2 - ay) * factor,
      }));

      const allCols = extractColumnAndFootingFootprints2D(
        d.cadData,
        view,
        rawWorldSegments,
        gridLinesWorld
      );
      const confirmedCols: { fp: ColumnFootingFootprint2D; zMin: number; zMax: number }[] = [];
      const consumedSet = new Set<string>();
      for (const fp of allCols) {
        const confirmed = findConfirmedHeight(fp.minX, fp.minY, fp.maxX, fp.maxY);
        if (!confirmed) continue;
        confirmedCols.push({ fp, zMin: confirmed.zMin, zMax: confirmed.zMax });
        for (const sid of fp.consumedSegmentIds) consumedSet.add(sid);
      }

      const resolvedColBoxes: Box3DPrimitive[] = [];
      for (const item of confirmedCols) {
        const { fp } = item;
        const fpArea = aabbArea2D(fp);
        const hasInnerColumn = confirmedCols.some((other) => {
          if (other.fp.id === fp.id) return false;
          const otherArea = aabbArea2D(other.fp);
          return (
            fpArea >= otherArea * 2.0 &&
            aabbIntersectionArea2D(fp, other.fp) / Math.max(1, otherArea) >= 0.8
          );
        });
        const zSpan = item.zMax - item.zMin;
        const boxZMin = item.zMin;
        const boxZMax =
          hasInnerColumn && zSpan >= 500
            ? Math.round(item.zMin + zSpan * 0.45)
            : item.zMax;
        const cos = Math.abs(Math.cos(fp.angleRad));
        const sin = Math.abs(Math.sin(fp.angleRad));
        const halfX = (fp.width * cos + fp.height * sin) / 2;
        const halfY = (fp.width * sin + fp.height * cos) / 2;
        const colBox: Box3DPrimitive = {
          id: `${d.id}:${view.id}:${fp.id}`,
          drawingId: viewInput.id,
          drawingTitle: viewInput.title,
          drawingKind: viewInput.drawingKind,
          discipline: viewInput.discipline,
          floorLabel: viewInput.floorLabel,
          color: vDiscMeta.color,
          cx: fp.cx,
          cy: fp.cy,
          length: fp.width,
          width: fp.height,
          angleRad: fp.angleRad,
          zMin: boxZMin,
          zMax: boxZMax,
          memberKind: hasInnerColumn ? "footing" : fp.memberKind,
          hasHatching: fp.hasHatching,
          source: "drawing",
          isInterpolated: false,
          aabb2D: {
            minX: fp.cx - halfX,
            maxX: fp.cx + halfX,
            minY: fp.cy - halfY,
            maxY: fp.cy + halfY,
          },
        };
        resolvedColBoxes.push(colBox);
        if (resolvedColBoxes.length <= MAX_PRIMITIVES_PER_DRAWING) {
          boxes.push(colBox);
          expandBounds(
            colBox.aabb2D.minX,
            colBox.aabb2D.maxX,
            colBox.aabb2D.minY,
            colBox.aabb2D.maxY,
            colBox.zMin,
            colBox.zMax
          );
        }
      }

      const confirmedRawSegs: Segment2DInput[] = [];
      for (const seg of rawWorldSegments) {
        if (consumedSet.has(seg.id)) continue;
        const confirmed = findConfirmedHeight(seg.x1, seg.y1, seg.x2, seg.y2);
        if (confirmed) {
          confirmedRawSegs.push(seg);
        } else {
          groundLines.push({
            id: `gnd-${d.id}-${view.id}-${seg.id}`,
            drawingId: partOwnerId,
            drawingTitle: viewInput.title,
            discipline: view.discipline,
            color: vDiscMeta.color,
            a: { x: seg.x1, y: seg.y1, z: 0 },
            b: { x: seg.x2, y: seg.y2, z: 0 },
          });
          expandBounds(
            Math.min(seg.x1, seg.x2),
            Math.max(seg.x1, seg.x2),
            Math.min(seg.y1, seg.y2),
            Math.max(seg.y1, seg.y2),
            0,
            0
          );
        }
      }

      const mergedBeams = mergeAndCleanPlanBeams2D(
        confirmedRawSegs,
        confirmedCols.map((c) => c.fp),
        { discipline: view.discipline, defaultWidthMm: lineW }
      );
      const beamBudget = Math.max(0, MAX_PRIMITIVES_PER_DRAWING - resolvedColBoxes.length);
      for (const bm of mergedBeams.slice(0, beamBudget)) {
        const confirmed = findConfirmedHeight(bm.x1, bm.y1, bm.x2, bm.y2) || {
          zMin: defaultConfirmedZMin,
          zMax: defaultConfirmedZMax,
        };
        confirmedPlanSegs2D.push({ id: bm.id, x1: bm.x1, y1: bm.y1, x2: bm.x2, y2: bm.y2 });
        const box = makeSegmentBox(
          `${d.id}:${view.id}:${bm.id}`,
          viewInput,
          vDiscMeta.color,
          bm.x1,
          bm.y1,
          bm.x2,
          bm.y2,
          bm.widthMm,
          confirmed.zMin,
          confirmed.zMax,
          { source: "drawing", isInterpolated: false }
        );
        if (box) {
          box.memberKind = "beam";
          boxes.push(box);
          expandBounds(
            box.aabb2D.minX,
            box.aabb2D.maxX,
            box.aabb2D.minY,
            box.aabb2D.maxY,
            confirmed.zMin,
            confirmed.zMax
          );
        }
      }
    } else {
      for (const seg of rawWorldSegments) {
        groundLines.push({
          id: `gnd-${d.id}-${view.id}-${seg.id}`,
          drawingId: partOwnerId,
          drawingTitle: viewInput.title,
          discipline: view.discipline,
          color: vDiscMeta.color,
          a: { x: seg.x1, y: seg.y1, z: 0 },
          b: { x: seg.x2, y: seg.y2, z: 0 },
        });
        expandBounds(
          Math.min(seg.x1, seg.x2),
          Math.max(seg.x1, seg.x2),
          Math.min(seg.y1, seg.y2),
          Math.max(seg.y1, seg.y2),
          0,
          0
        );
      }
    }

    if (confirmedPlanSegs2D.length > 0 && Number.isFinite(defaultConfirmedZMin)) {
      const inferredSegs = generateInterpolatedSegments2D(confirmedPlanSegs2D);
      for (const inf of inferredSegs) {
        const confirmed =
          findConfirmedHeight(inf.x1, inf.y1, inf.x2, inf.y2) || {
            zMin: defaultConfirmedZMin,
            zMax: defaultConfirmedZMax,
          };
        const box = makeSegmentBox(
          `${d.id}:${view.id}:${inf.id}`,
          viewInput,
          INTERPOLATED_LINE_COLOR,
          inf.x1,
          inf.y1,
          inf.x2,
          inf.y2,
          Math.max(110, lineW * 0.8),
          confirmed.zMin,
          confirmed.zMax,
          {
            source: "inferred",
            isInterpolated: true,
            interpolationReason: inf.interpolationReason,
          }
        );
        if (box) {
          boxes.push(box);
          interpolatedCount += 1;
          expandBounds(
            box.aabb2D.minX,
            box.aabb2D.maxX,
            box.aabb2D.minY,
            box.aabb2D.maxY,
            confirmed.zMin,
            confirmed.zMax
          );
        }
      }

      // Only emit 角度確認 warnings for real drawing height-confirmed segments >= 250mm (never ground-only / inferred)
      const annCandidates = confirmedPlanSegs2D.filter(
        (s) => Math.hypot(s.x2 - s.x1, s.y2 - s.y1) >= 250
      );
      if (annCandidates.length >= 2) {
        pushAnnotations(
          detectNonOrthogonalJunctions2D(annCandidates, {
            drawingId: partOwnerId,
            drawingTitle: viewInput.title,
            discipline: view.discipline,
            z: defaultConfirmedZMax,
          })
        );
      }
    }

    for (const c of cropped.circles) {
      const cx = (c.cx - ax) * factor;
      const cy = (c.cy - ay) * factor;
      const r = c.radius * factor;
      const confirmed = findConfirmedHeight(cx, cy, cx, cy);
      if (confirmed) {
        const cyl = makeCylinderBox(
          `${d.id}:${view.id}:${c.id}`,
          viewInput,
          vDiscMeta.color,
          cx,
          cy,
          r,
          confirmed.zMin,
          confirmed.zMax
        );
        boxes.push(cyl);
        expandBounds(
          cyl.aabb2D.minX,
          cyl.aabb2D.maxX,
          cyl.aabb2D.minY,
          cyl.aabb2D.maxY,
          confirmed.zMin,
          confirmed.zMax
        );
      } else {
        const steps = 8;
        for (let i = 0; i < steps; i++) {
          const a0 = (Math.PI * 2 * i) / steps;
          const a1 = (Math.PI * 2 * (i + 1)) / steps;
          groundLines.push({
            id: `gnd-${d.id}-${view.id}-${c.id}-${i}`,
            drawingId: partOwnerId,
            drawingTitle: viewInput.title,
            discipline: view.discipline,
            color: vDiscMeta.color,
            a: { x: cx + Math.cos(a0) * r, y: cy + Math.sin(a0) * r, z: 0 },
            b: { x: cx + Math.cos(a1) * r, y: cy + Math.sin(a1) * r, z: 0 },
          });
        }
        expandBounds(cx - r, cx + r, cy - r, cy + r, 0, 0);
      }
      sheetMinX = Math.min(sheetMinX, cx - r);
      sheetMaxX = Math.max(sheetMaxX, cx + r);
      sheetMinY = Math.min(sheetMinY, cy - r);
      sheetMaxY = Math.max(sheetMaxY, cy + r);
      if (sheetSegs2D.length < 232) {
        const steps = 8;
        for (let i = 0; i < steps; i++) {
          const a0 = (Math.PI * 2 * i) / steps;
          const a1 = (Math.PI * 2 * (i + 1)) / steps;
          sheetSegs2D.push({
            x1: cx + Math.cos(a0) * r,
            y1: cy + Math.sin(a0) * r,
            x2: cx + Math.cos(a1) * r,
            y2: cy + Math.sin(a1) * r,
          });
        }
      }
    }

    if (sheetSegs2D.length > 0 && Number.isFinite(sheetMinX)) {
      pendingPlanSheets.push({
        id: `ps-${d.id}-${view.id}`,
        partId: view.id,
        drawingId: partOwnerId,
        drawingTitle: view.label,
        viewKind: "plan",
        placement: "underground",
        discipline: view.discipline,
        floorLabel: viewInput.floorLabel,
        color: DRAWING_SHEET_2D_COLOR,
        minX: sheetMinX,
        maxX: sheetMaxX,
        minY: sheetMinY,
        maxY: sheetMaxY,
        modelRefZ: Number.isFinite(defaultConfirmedZMin) ? Math.min(0, defaultConfirmedZMin) : 0,
        segments: sheetSegs2D,
      });
    }
  }

  // Pass 3: Build upper-floor plan views (平面図(上階)) with fixed baseHeightMm -> baseHeightMm + wallHeightMm extrusion
  for (const { drawing: d, view } of activeUpperPlans) {
    const factor =
      Number.isFinite(view.scale?.calibrationFactor) &&
      view.scale.calibrationFactor > 0
        ? view.scale.calibrationFactor
        : 1;
    const cropped = extractCroppedSegmentsAndCircles(
      d.cadData,
      view.cropBounds,
      {
        maxSegments: MAX_PRIMITIVES_PER_DRAWING,
        maxCircles: 80,
        filter: view.entityFilter,
        excludedEntityIds: view.excludedEntityIds,
        promotedGridEntityIds: view.promotedGridEntityIds,
      }
    );
    if (cropped.segments.length === 0 && cropped.circles.length === 0) {
      continue;
    }
    activeDrawingIds.add(d.id);

    const zMin = Number.isFinite(view.baseHeightMm)
      ? view.baseHeightMm!
      : DEFAULT_UPPER_PLAN_BASE_HEIGHT_MM;
    const wallH =
      Number.isFinite(view.wallHeightMm) && view.wallHeightMm! > 0
        ? view.wallHeightMm!
        : DEFAULT_UPPER_PLAN_WALL_HEIGHT_MM;
    const zMax = zMin + wallH;

    const upperGeo = geometryByViewId.get(view.id);
    const ax = view.planAnchor?.x ?? view.cropBounds.x;
    const ay = view.planAnchor?.y ?? view.cropBounds.y;
    let mapX = (rawX: number) => (rawX - ax) * factor;
    let mapY = (rawY: number) => (rawY - ay) * factor;
    let scaleAvg = factor;

    for (const planEntry of activePlans) {
      const baseGeo = geometryByViewId.get(planEntry.view.id);
      const align = resolvePlanToPlanAlignment(
        view,
        planEntry.view,
        upperGeo,
        baseGeo,
        allConnections
      );
      if (align) {
        mapX = align.mapX;
        mapY = align.mapY;
        scaleAvg = (align.scaleX + align.scaleY) / 2;
        break;
      }
    }

    const partOwnerId = `${d.id}:${view.id}`;
    const viewInput: ModelDrawingInput = {
      ...d,
      id: partOwnerId,
      title: `${d.title} / ${view.label}`,
      drawingKind: "PLAN",
      discipline: view.discipline,
      floorLabel: `GL+${zMin}〜${zMax}`,
    };
    const wallThick = 130;
    const upperSheetSegs2D: PlanSheetSegment3D[] = [];
    let uSheetMinX = Infinity;
    let uSheetMaxX = -Infinity;
    let uSheetMinY = Infinity;
    let uSheetMaxY = -Infinity;

    for (const seg of cropped.segments) {
      const wx1 = mapX(seg.x1);
      const wy1 = mapY(seg.y1);
      const wx2 = mapX(seg.x2);
      const wy2 = mapY(seg.y2);
      if (upperSheetSegs2D.length < 240) {
        upperSheetSegs2D.push({ x1: wx1, y1: wy1, x2: wx2, y2: wy2 });
      }
      uSheetMinX = Math.min(uSheetMinX, wx1, wx2);
      uSheetMaxX = Math.max(uSheetMaxX, wx1, wx2);
      uSheetMinY = Math.min(uSheetMinY, wy1, wy2);
      uSheetMaxY = Math.max(uSheetMaxY, wy1, wy2);
      const box = makeSegmentBox(
        `${d.id}:${view.id}:${seg.id}`,
        viewInput,
        UPPER_PLAN_WALL_COLOR,
        wx1,
        wy1,
        wx2,
        wy2,
        wallThick,
        zMin,
        zMax,
        { source: "drawing", isInterpolated: false }
      );
      if (box) {
        box.isUpperPlanWall = true;
        boxes.push(box);
        upperPlanPrimitiveCount += 1;
        expandBounds(
          box.aabb2D.minX,
          box.aabb2D.maxX,
          box.aabb2D.minY,
          box.aabb2D.maxY,
          zMin,
          zMax
        );
      }
    }

    for (const c of cropped.circles) {
      const cx = mapX(c.cx);
      const cy = mapY(c.cy);
      const r = Math.max(20, c.radius * scaleAvg);
      const cyl = makeCylinderBox(
        `${d.id}:${view.id}:${c.id}`,
        viewInput,
        UPPER_PLAN_WALL_COLOR,
        cx,
        cy,
        r,
        zMin,
        zMax
      );
      cyl.isUpperPlanWall = true;
      boxes.push(cyl);
      upperPlanPrimitiveCount += 1;
      expandBounds(
        cyl.aabb2D.minX,
        cyl.aabb2D.maxX,
        cyl.aabb2D.minY,
        cyl.aabb2D.maxY,
        zMin,
        zMax
      );
      uSheetMinX = Math.min(uSheetMinX, cx - r);
      uSheetMaxX = Math.max(uSheetMaxX, cx + r);
      uSheetMinY = Math.min(uSheetMinY, cy - r);
      uSheetMaxY = Math.max(uSheetMaxY, cy + r);
      if (upperSheetSegs2D.length < 232) {
        const steps = 8;
        for (let i = 0; i < steps; i++) {
          const a0 = (Math.PI * 2 * i) / steps;
          const a1 = (Math.PI * 2 * (i + 1)) / steps;
          upperSheetSegs2D.push({
            x1: cx + Math.cos(a0) * r,
            y1: cy + Math.sin(a0) * r,
            x2: cx + Math.cos(a1) * r,
            y2: cy + Math.sin(a1) * r,
          });
        }
      }
    }

    if (upperSheetSegs2D.length > 0 && Number.isFinite(uSheetMinX)) {
      pendingPlanSheets.push({
        id: `ps-${d.id}-${view.id}`,
        partId: view.id,
        drawingId: partOwnerId,
        drawingTitle: view.label,
        viewKind: "upper_plan",
        placement: "sky",
        discipline: view.discipline,
        floorLabel: viewInput.floorLabel,
        color: DRAWING_SHEET_2D_COLOR,
        minX: uSheetMinX,
        maxX: uSheetMaxX,
        minY: uSheetMinY,
        maxY: uSheetMaxY,
        modelRefZ: zMax,
        segments: upperSheetSegs2D,
      });
    }
  }

  // Deduplicate redundant / double-generated solids within the same drawing & discipline
  const dedupedBoxes = deduplicateBoxes3D(boxes);
  boxes.length = 0;
  boxes.push(...dedupedBoxes);

  // Pass 4: Offset 2D reference drawing sheets OUTSIDE the core 3D model volume with dashed guide lines
  // (core scene.bounds intentionally kept strictly on building geometry)
  if (Number.isFinite(minX)) {
    const coreMinX = minX;
    const coreMaxX = maxX;
    const coreMinY = minY;
    const coreMaxY = maxY;
    const coreMinZ = minZ;
    const coreMaxZ = maxZ;
    const centerX = (coreMinX + coreMaxX) / 2;
    const centerY = (coreMinY + coreMaxY) / 2;
    const spanX = Math.max(1000, coreMaxX - coreMinX);
    const spanY = Math.max(1000, coreMaxY - coreMinY);
    const spanZ = Math.max(1500, coreMaxZ - coreMinZ);
    const gapXY = Math.max(800, Math.min(2500, Math.round(Math.max(spanX, spanY) * 0.18)));
    const gapZ = Math.max(700, Math.min(1800, Math.round(spanZ * 0.35)));
    const slotStepXY = 700;
    const slotStepZ = 450;

    const sideCounts: Record<"left" | "right" | "top" | "bottom", number> = {
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
    };

    for (const vp of verticalPlanes) {
      const isYAxis = vp.orientationAxis === "Y";
      if (isYAxis) {
        const origX = vp.planeX ?? (vp.minX + vp.maxX) / 2;
        const side: "left" | "right" =
          vp.anchorSide === "left"
            ? "left"
            : vp.anchorSide === "right"
              ? "right"
              : origX <= centerX
                ? "left"
                : "right";
        const stackIdx = sideCounts[side];
        sideCounts[side] += 1;
        const targetX =
          side === "left"
            ? coreMinX - gapXY - stackIdx * slotStepXY
            : coreMaxX + gapXY + stackIdx * slotStepXY;
        const dx = targetX - origX;
        const vpMinY = vp.minY ?? vp.planeY;
        const vpMaxY = vp.maxY ?? vp.planeY;
        vp.guideLines = [
          { from: { x: origX, y: vpMinY, z: vp.minZ }, to: { x: targetX, y: vpMinY, z: vp.minZ } },
          { from: { x: origX, y: vpMaxY, z: vp.minZ }, to: { x: targetX, y: vpMaxY, z: vp.minZ } },
          { from: { x: origX, y: vpMaxY, z: vp.maxZ }, to: { x: targetX, y: vpMaxY, z: vp.maxZ } },
        ];
        if (vp.anchorPoint) {
          vp.anchorPoint = { ...vp.anchorPoint, x: vp.anchorPoint.x + dx };
        }
        vp.segments = vp.segments.map((sg) => ({
          ...sg,
          a: { ...sg.a, x: sg.a.x + dx },
          b: { ...sg.b, x: sg.b.x + dx },
        }));
        vp.minX += dx;
        vp.maxX += dx;
        vp.planeX = targetX;
        vp.offsetDistanceMm = Math.round(dx);
      } else {
        const origY = vp.planeY;
        const side: "top" | "bottom" =
          vp.anchorSide === "top"
            ? "top"
            : vp.anchorSide === "bottom"
              ? "bottom"
              : origY >= centerY
                ? "top"
                : "bottom";
        const stackIdx = sideCounts[side];
        sideCounts[side] += 1;
        const targetY =
          side === "top"
            ? coreMaxY + gapXY + stackIdx * slotStepXY
            : coreMinY - gapXY - stackIdx * slotStepXY;
        const dy = targetY - origY;
        vp.guideLines = [
          { from: { x: vp.minX, y: origY, z: vp.minZ }, to: { x: vp.minX, y: targetY, z: vp.minZ } },
          { from: { x: vp.maxX, y: origY, z: vp.minZ }, to: { x: vp.maxX, y: targetY, z: vp.minZ } },
          { from: { x: vp.maxX, y: origY, z: vp.maxZ }, to: { x: vp.maxX, y: targetY, z: vp.maxZ } },
        ];
        if (vp.anchorPoint) {
          vp.anchorPoint = { ...vp.anchorPoint, y: vp.anchorPoint.y + dy };
        }
        vp.segments = vp.segments.map((sg) => ({
          ...sg,
          a: { ...sg.a, y: sg.a.y + dy },
          b: { ...sg.b, y: sg.b.y + dy },
        }));
        if (vp.minY !== undefined) vp.minY += dy;
        if (vp.maxY !== undefined) vp.maxY += dy;
        vp.planeY = targetY;
        vp.offsetDistanceMm = Math.round(dy);
      }
    }

    let undergroundIdx = 0;
    let skyIdx = 0;
    for (const ps of pendingPlanSheets) {
      let sheetZ: number;
      if (ps.placement === "underground") {
        sheetZ = Math.min(0, coreMinZ) - gapZ - undergroundIdx * slotStepZ;
        undergroundIdx += 1;
      } else {
        sheetZ = Math.max(0, coreMaxZ) + gapZ + skyIdx * slotStepZ;
        skyIdx += 1;
      }
      const guideLines: GuideLine3D[] = [
        { from: { x: ps.minX, y: ps.minY, z: ps.modelRefZ }, to: { x: ps.minX, y: ps.minY, z: sheetZ } },
        { from: { x: ps.maxX, y: ps.minY, z: ps.modelRefZ }, to: { x: ps.maxX, y: ps.minY, z: sheetZ } },
        { from: { x: ps.maxX, y: ps.maxY, z: ps.modelRefZ }, to: { x: ps.maxX, y: ps.maxY, z: sheetZ } },
        { from: { x: ps.minX, y: ps.maxY, z: ps.modelRefZ }, to: { x: ps.minX, y: ps.maxY, z: sheetZ } },
      ];
      planSheets.push({
        id: ps.id,
        partId: ps.partId,
        drawingId: ps.drawingId,
        drawingTitle: ps.drawingTitle,
        viewKind: ps.viewKind,
        placement: ps.placement,
        discipline: ps.discipline,
        floorLabel: ps.floorLabel,
        color: ps.color,
        minX: ps.minX,
        maxX: ps.maxX,
        minY: ps.minY,
        maxY: ps.maxY,
        sheetZ,
        modelRefZ: ps.modelRefZ,
        segments: ps.segments,
        guideLines,
      });
    }
  }

  const activeDrawings = activeDrawingIds.size;

  if (!Number.isFinite(minX)) {
    return {
      boxes: [],
      verticalPlanes: [],
      planSheets: [],
      groundLines: [],
      nonOrthoAnnotations: [],
      bounds: { minX: -2000, maxX: 2000, minY: -2000, maxY: 2000, minZ: 0, maxZ: 3000 },
      stats: {
        drawingCount: activeDrawings,
        totalPartCount,
        placedPartCount,
        primitiveCount: 0,
        hasUnderground: false,
        interpolatedCount: 0,
        nonOrthoCount: 0,
        upperPlanPrimitiveCount: 0,
      },
    };
  }

  return {
    boxes,
    verticalPlanes,
    planSheets,
    groundLines,
    nonOrthoAnnotations,
    bounds: { minX, maxX, minY, maxY, minZ, maxZ },
    stats: {
      drawingCount: activeDrawings,
      totalPartCount,
      placedPartCount,
      primitiveCount: boxes.length + verticalPlanes.length,
      hasUnderground: minZ < -10,
      interpolatedCount,
      nonOrthoCount: nonOrthoAnnotations.length,
      upperPlanPrimitiveCount,
    },
  };
}

function getBoxCorners2D(b: Box3DPrimitive): { x: number; y: number }[] {
  const hw = b.length / 2;
  const hh = b.width / 2;
  const c = Math.cos(b.angleRad);
  const s = Math.sin(b.angleRad);
  return [
    { x: b.cx + (-hw * c - -hh * s), y: b.cy + (-hw * s + -hh * c) },
    { x: b.cx + (hw * c - -hh * s), y: b.cy + (hw * s + -hh * c) },
    { x: b.cx + (hw * c - hh * s), y: b.cy + (hw * s + hh * c) },
    { x: b.cx + (-hw * c - hh * s), y: b.cy + (-hw * s + hh * c) },
  ];
}

function obbOverlap2D(a: Box3DPrimitive, b: Box3DPrimitive): boolean {
  // Cylinder vs Cylinder
  if (a.isCylinder && b.isCylinder) {
    const rSum = (a.radius || a.width / 2) + (b.radius || b.width / 2);
    return Math.hypot(a.cx - b.cx, a.cy - b.cy) < rSum;
  }
  // Cylinder vs OBB
  if (a.isCylinder || b.isCylinder) {
    const cyl = a.isCylinder ? a : b;
    const obb = a.isCylinder ? b : a;
    const dx = cyl.cx - obb.cx;
    const dy = cyl.cy - obb.cy;
    const c = Math.cos(-obb.angleRad);
    const s = Math.sin(-obb.angleRad);
    const lx = dx * c - dy * s;
    const ly = dx * s + dy * c;
    const hw = obb.length / 2;
    const hh = obb.width / 2;
    const clampedX = Math.max(-hw, Math.min(hw, lx));
    const clampedY = Math.max(-hh, Math.min(hh, ly));
    const dist = Math.hypot(lx - clampedX, ly - clampedY);
    return dist < (cyl.radius || cyl.width / 2);
  }
  // OBB vs OBB using Separating Axis Theorem (4 axes)
  const ca = getBoxCorners2D(a);
  const cb = getBoxCorners2D(b);
  const axes = [
    { x: Math.cos(a.angleRad), y: Math.sin(a.angleRad) },
    { x: -Math.sin(a.angleRad), y: Math.cos(a.angleRad) },
    { x: Math.cos(b.angleRad), y: Math.sin(b.angleRad) },
    { x: -Math.sin(b.angleRad), y: Math.cos(b.angleRad) },
  ];
  for (const axis of axes) {
    let minA = Infinity;
    let maxA = -Infinity;
    for (const p of ca) {
      const proj = p.x * axis.x + p.y * axis.y;
      if (proj < minA) minA = proj;
      if (proj > maxA) maxA = proj;
    }
    let minB = Infinity;
    let maxB = -Infinity;
    for (const p of cb) {
      const proj = p.x * axis.x + p.y * axis.y;
      if (proj < minB) minB = proj;
      if (proj > maxB) maxB = proj;
    }
    if (maxA <= minB + 1 || maxB <= minA + 1) return false;
  }
  return true;
}

/**
 * 異区分間の 2.5D 自動干渉検出（X/Y平面の重なり交差 かつ Z軸高さ範囲の重複）
 * 建築（梁×ダクト、柱×配管）と地盤（杭×地下埋設物、既存基礎×新設杭）を統一ロジックで判定
 */
export function detectModelClashes(scene: Scene25D): ModelClashItem[] {
  const boxes = scene.boxes;
  const rawClashes: Omit<ModelClashItem, "index">[] = [];

  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i];
    for (let j = i + 1; j < boxes.length; j++) {
      const b = boxes[j];
      if (a.isInterpolated || b.isInterpolated) continue;
      if (a.discipline === b.discipline) continue;
      if (a.drawingId === b.drawingId) continue;

      // Z-range overlap check
      const overlapZMin = Math.max(a.zMin, b.zMin);
      const overlapZMax = Math.min(a.zMax, b.zMax);
      const overlapZMm = overlapZMax - overlapZMin;
      if (overlapZMm <= 1) continue;

      // Fast 2D AABB reject
      const oMinX = Math.max(a.aabb2D.minX, b.aabb2D.minX);
      const oMaxX = Math.min(a.aabb2D.maxX, b.aabb2D.maxX);
      const oMinY = Math.max(a.aabb2D.minY, b.aabb2D.minY);
      const oMaxY = Math.min(a.aabb2D.maxY, b.aabb2D.maxY);
      if (oMaxX <= oMinX + 1 || oMaxY <= oMinY + 1) continue;

      // Exact OBB / cylinder intersection check
      if (!obbOverlap2D(a, b)) continue;

      const cx = (oMinX + oMaxX) / 2;
      const cy = (oMinY + oMaxY) / 2;
      const cz = (overlapZMin + overlapZMax) / 2;
      const spanX = Math.min(900, Math.max(240, oMaxX - oMinX));
      const spanY = Math.min(900, Math.max(240, oMaxY - oMinY));
      const discA = getDisciplineMeta(a.discipline);
      const discB = getDisciplineMeta(b.discipline);
      const severity: "HIGH" | "MEDIUM" =
        overlapZMm >= 200 ||
        (a.discipline === "STRUCTURAL" &&
          (b.discipline === "MECHANICAL" || b.discipline === "ELECTRICAL")) ||
        (b.discipline === "STRUCTURAL" &&
          (a.discipline === "MECHANICAL" || a.discipline === "ELECTRICAL")) ||
        a.discipline === "GROUND" ||
        b.discipline === "GROUND"
          ? "HIGH"
          : "MEDIUM";

      rawClashes.push({
        id: `clash-${a.id}-${b.id}`,
        x: Math.round(cx),
        y: Math.round(cy),
        z: Math.round(cz),
        bbox: {
          minX: cx - spanX / 2,
          maxX: cx + spanX / 2,
          minY: cy - spanY / 2,
          maxY: cy + spanY / 2,
          minZ: overlapZMin,
          maxZ: overlapZMax,
        },
        disciplineA: a.discipline,
        disciplineB: b.discipline,
        drawingIdA: a.drawingId,
        drawingIdB: b.drawingId,
        drawingTitleA: a.drawingTitle,
        drawingTitleB: b.drawingTitle,
        floorLabelA: a.floorLabel,
        floorLabelB: b.floorLabel,
        overlapZMm: Math.round(overlapZMm),
        severity,
        summary: `${discA.label}（${a.drawingTitle}）と ${discB.label}（${b.drawingTitle}）が Z重複 ${Math.round(overlapZMm)}mm`,
      });
    }
  }

  // Cluster nearby clashes (within 600mm in 3D) between same drawing pair to avoid marker clutter
  const clustered: ModelClashItem[] = [];
  rawClashes.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === "HIGH" ? -1 : 1;
    return b.overlapZMm - a.overlapZMm;
  });

  for (const item of rawClashes) {
    const isNearExisting = clustered.some(
      (ex) =>
        ((ex.drawingIdA === item.drawingIdA && ex.drawingIdB === item.drawingIdB) ||
          (ex.drawingIdA === item.drawingIdB && ex.drawingIdB === item.drawingIdA)) &&
        Math.hypot(ex.x - item.x, ex.y - item.y, ex.z - item.z) < 650
    );
    if (isNearExisting) continue;
    clustered.push({ ...item, index: clustered.length + 1 });
    if (clustered.length >= 100) break;
  }

  return clustered;
}
