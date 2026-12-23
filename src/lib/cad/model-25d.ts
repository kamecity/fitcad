import type { CadDocument, CadEntity } from "./types";
import {
  analyzeNonStructuralEntities,
  classifyEntityWithContext,
  extractCroppedSegmentsAndCircles,
  type DrawingViewDefinition,
  type SectionOrientationAxis,
} from "./drawing-views";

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

export interface VerticalPlanePrimitive {
  id: string;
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
  planeX?: number;
  minY?: number;
  maxY?: number;
  anchorPoint?: Vec3;
  anchorLabel?: string;
  segments: VerticalPlaneSegment3D[];
}

export interface Scene25D {
  boxes: Box3DPrimitive[];
  verticalPlanes: VerticalPlanePrimitive[];
  nonOrthoAnnotations: NonOrthoAnnotation3D[];
  bounds: Bounds3D;
  stats: {
    drawingCount: number;
    primitiveCount: number;
    hasUnderground: boolean;
    interpolatedCount: number;
    nonOrthoCount: number;
  };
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

function entityWeight(ent: CadEntity): number {
  switch (ent.type) {
    case "line":
    case "dimension":
    case "gridAxis":
      return Math.hypot(ent.p2.x - ent.p1.x, ent.p2.y - ent.p1.y);
    case "rect":
    case "cloud":
    case "hatch":
      return Math.abs(ent.width) + Math.abs(ent.height);
    case "circle":
    case "arc":
    case "polygon":
      return ent.radius * 4;
    case "polyline": {
      let total = 0;
      for (let i = 1; i < ent.points.length; i++) {
        total += Math.hypot(
          ent.points[i].x - ent.points[i - 1].x,
          ent.points[i].y - ent.points[i - 1].y
        );
      }
      return total;
    }
    default:
      return 0;
  }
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
 * 区分フォルダ単位・複数図面群から 2.5D 空間シーンを生成
 */
export function build25DScene(
  drawings: ModelDrawingInput[],
  visibleDisciplines: Set<DrawingDiscipline>,
  excludedDrawingIds: Set<string>
): Scene25D {
  const boxes: Box3DPrimitive[] = [];
  const verticalPlanes: VerticalPlanePrimitive[] = [];
  const nonOrthoAnnotations: NonOrthoAnnotation3D[] = [];
  let interpolatedCount = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let activeDrawings = 0;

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

  for (const d of drawings) {
    if (excludedDrawingIds.has(d.id)) continue;
    const entities = d.cadData?.entities || [];
    if (!Array.isArray(entities) || entities.length === 0) continue;

    // 混在シートから切り出したビュー定義（DrawingView）が存在する場合は、
    // レイヤー非依存で各ビューを縮尺正規化＋通り芯/レベル基準合わせして 3D 合成する（元 cadData は非破壊）
    if (Array.isArray(d.drawingViews) && d.drawingViews.length > 0) {
      let usedAnyView = false;
      for (const view of d.drawingViews) {
        if (!visibleDisciplines.has(view.discipline)) continue;
        const vDiscMeta = getDisciplineMeta(view.discipline);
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
        usedAnyView = true;

        if (view.kind === "plan") {
          const ax = view.planAnchor?.x ?? view.cropBounds.x;
          const ay = view.planAnchor?.y ?? view.cropBounds.y;
          const baseZ = Number.isFinite(view.planAnchor?.elevationMm)
            ? view.planAnchor!.elevationMm
            : 0;
          const extH =
            Number.isFinite(view.planAnchor?.extrusionHeightMm) &&
            Math.abs(view.planAnchor!.extrusionHeightMm) >= 20
              ? view.planAnchor!.extrusionHeightMm
              : 500;
          const zMin = Math.min(baseZ, baseZ + extH);
          const zMax = Math.max(baseZ, baseZ + extH);
          const viewInput: ModelDrawingInput = {
            ...d,
            title: `${d.title} / ${view.label}`,
            drawingKind: "PLAN",
            discipline: view.discipline,
            floorLabel: `${view.planAnchor?.gridLabelX || "X1"}-${view.planAnchor?.gridLabelY || "Y1"}`,
          };
          const lineW = Math.max(120, Math.min(360, vDiscMeta.defaultWidthMm));
          const planSegs2D: Segment2DInput[] = [];

          for (const seg of cropped.segments) {
            const wx1 = (seg.x1 - ax) * factor;
            const wy1 = (seg.y1 - ay) * factor;
            const wx2 = (seg.x2 - ax) * factor;
            const wy2 = (seg.y2 - ay) * factor;
            planSegs2D.push({ id: seg.id, x1: wx1, y1: wy1, x2: wx2, y2: wy2 });
            const box = makeSegmentBox(
              `${d.id}:${view.id}:${seg.id}`,
              viewInput,
              vDiscMeta.color,
              wx1,
              wy1,
              wx2,
              wy2,
              lineW,
              zMin,
              zMax,
              { source: "drawing", isInterpolated: false }
            );
            if (box) {
              boxes.push(box);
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
          const inferredSegs = generateInterpolatedSegments2D(planSegs2D);
          for (const inf of inferredSegs) {
            const box = makeSegmentBox(
              `${d.id}:${view.id}:${inf.id}`,
              viewInput,
              INTERPOLATED_LINE_COLOR,
              inf.x1,
              inf.y1,
              inf.x2,
              inf.y2,
              Math.max(110, lineW * 0.8),
              zMin,
              zMax,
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
                zMin,
                zMax
              );
            }
          }
          pushAnnotations(
            detectNonOrthogonalJunctions2D([...planSegs2D, ...inferredSegs], {
              drawingId: d.id,
              drawingTitle: viewInput.title,
              discipline: view.discipline,
              z: zMax,
            })
          );
          for (const c of cropped.circles) {
            const cyl = makeCylinderBox(
              `${d.id}:${view.id}:${c.id}`,
              viewInput,
              vDiscMeta.color,
              (c.cx - ax) * factor,
              (c.cy - ay) * factor,
              c.radius * factor,
              zMin,
              zMax
            );
            boxes.push(cyl);
            expandBounds(
              cyl.aabb2D.minX,
              cyl.aabb2D.maxX,
              cyl.aabb2D.minY,
              cyl.aabb2D.maxY,
              zMin,
              zMax
            );
          }
        } else {
          // section / detail vertical plane aligned to grid anchor & level elevation
          const sa = view.sectionAnchor;
          const sx = sa?.x ?? view.cropBounds.x;
          const sy = sa?.y ?? view.cropBounds.y;
          const elevZ = Number.isFinite(sa?.elevationMm) ? sa!.elevationMm : 0;
          const axis: SectionOrientationAxis =
            sa?.orientationAxis === "Y" ? "Y" : "X";
          const offset = Number.isFinite(sa?.planeOffsetMm)
            ? sa!.planeOffsetMm
            : 0;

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
            const u1 = (seg.x1 - sx) * factor;
            const v1 = elevZ + (seg.y1 - sy) * factor;
            const u2 = (seg.x2 - sx) * factor;
            const v2 = elevZ + (seg.y2 - sy) * factor;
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
                ? { x: offset, y: 0, z: elevZ }
                : { x: 0, y: offset, z: elevZ };
            verticalPlanes.push({
              id: `vp-${d.id}-${view.id}`,
              drawingId: d.id,
              drawingTitle: view.label,
              drawingKind: view.kind === "detail" ? "OTHER" : "SECTION",
              discipline: view.discipline,
              floorLabel: `${sa?.gridLabel || "X1"} ${sa?.levelLabel || "GL"}=${elevZ}`,
              color: view.kind === "detail" ? "#a855f7" : vDiscMeta.color,
              minX: pMinX,
              maxX: pMaxX,
              minY: pMinY,
              maxY: pMaxY,
              minZ: pMinZ,
              maxZ: pMaxZ,
              planeY: axis === "X" ? offset : (pMinY + pMaxY) / 2,
              planeX: axis === "Y" ? offset : (pMinX + pMaxX) / 2,
              orientationAxis: axis,
              anchorPoint,
              anchorLabel: `${sa?.gridLabel || "X1"} / ${sa?.levelLabel || "GL"}=${elevZ}`,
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
          }
        }
      }
      if (usedAnyView) {
        activeDrawings += 1;
      }
      continue;
    }

    if (!visibleDisciplines.has(d.discipline)) continue;

    activeDrawings += 1;
    const discMeta = getDisciplineMeta(d.discipline);
    const kindMeta = getDrawingKindMeta(d.drawingKind);
    const ox = Number.isFinite(d.originX) ? d.originX : 0;
    const oy = Number.isFinite(d.originY) ? d.originY : 0;
    const baseZ = Number.isFinite(d.baseElevationMm) ? d.baseElevationMm : 0;

    // Build layer map and prefer design/dashed geometry over auxiliary & non-structural elements
    const layerMap = new Map(
      (d.cadData?.layers || []).map((l) => [l.id, l] as const)
    );
    const nonStructAnalysis = d.cadData
      ? analyzeNonStructuralEntities(d.cadData)
      : undefined;
    const nonAnnot = entities.filter(
      (e) => e.type !== "text" && e.type !== "leader"
    );
    const hasPrimaryGeometry = nonAnnot.some((e) => {
      const cat = classifyEntityWithContext(e, layerMap, nonStructAnalysis);
      return cat === "design" || cat === "dashed";
    });
    const sorted = [...nonAnnot]
      .filter((e) => {
        if (!hasPrimaryGeometry) return true;
        const cat = classifyEntityWithContext(e, layerMap, nonStructAnalysis);
        return (
          cat !== "dimension" &&
          cat !== "gridAxis" &&
          cat !== "hatching" &&
          cat !== "sheetFrame" &&
          cat !== "symbolBox" &&
          cat !== "crossDiag"
        );
      })
      .sort((a, b) => entityWeight(b) - entityWeight(a));

    if (kindMeta.isVertical) {
      const segments: VerticalPlaneSegment3D[] = [];
      let pMinX = Infinity;
      let pMaxX = -Infinity;
      let pMinZ = Infinity;
      let pMaxZ = -Infinity;
      const planeY = -oy;

      const pushSeg = (x1: number, y1: number, x2: number, y2: number) => {
        if (segments.length >= MAX_VERTICAL_SEGMENTS_PER_DRAWING) return;
        const wx1 = x1 - ox;
        const wz1 = baseZ + y1;
        const wx2 = x2 - ox;
        const wz2 = baseZ + y2;
        if (Math.hypot(wx2 - wx1, wz2 - wz1) < 1) return;
        segments.push({
          a: { x: wx1, y: planeY, z: wz1 },
          b: { x: wx2, y: planeY, z: wz2 },
          source: "drawing",
          isInterpolated: false,
        });
        pMinX = Math.min(pMinX, wx1, wx2);
        pMaxX = Math.max(pMaxX, wx1, wx2);
        pMinZ = Math.min(pMinZ, wz1, wz2);
        pMaxZ = Math.max(pMaxZ, wz1, wz2);
      };

      for (const ent of sorted) {
        if (segments.length >= MAX_VERTICAL_SEGMENTS_PER_DRAWING) break;
        if (ent.type === "line" || ent.type === "gridAxis") {
          pushSeg(ent.p1.x, ent.p1.y, ent.p2.x, ent.p2.y);
        } else if (ent.type === "rect") {
          const x0 = ent.x;
          const y0 = ent.y;
          const x1 = x0 + ent.width;
          const y1 = y0 + ent.height;
          pushSeg(x0, y0, x1, y0);
          pushSeg(x1, y0, x1, y1);
          pushSeg(x1, y1, x0, y1);
          pushSeg(x0, y1, x0, y0);
        } else if (ent.type === "polyline" && ent.points.length >= 2) {
          for (let i = 1; i < ent.points.length; i++) {
            pushSeg(
              ent.points[i - 1].x,
              ent.points[i - 1].y,
              ent.points[i].x,
              ent.points[i].y
            );
          }
          if (ent.closed) {
            const first = ent.points[0];
            const last = ent.points[ent.points.length - 1];
            pushSeg(last.x, last.y, first.x, first.y);
          }
        }
      }

      if (segments.length > 0 && Number.isFinite(pMinX)) {
        verticalPlanes.push({
          id: `vp-${d.id}`,
          drawingId: d.id,
          drawingTitle: d.title,
          drawingKind: d.drawingKind,
          discipline: d.discipline,
          floorLabel: d.floorLabel,
          color: discMeta.color,
          minX: pMinX,
          maxX: pMaxX,
          minZ: pMinZ,
          maxZ: pMaxZ,
          planeY,
          segments,
        });
        expandBounds(pMinX, pMaxX, planeY - 200, planeY + 200, pMinZ, pMaxZ);
      }
      continue;
    }

    // Plan / Horizontal Extruded Drawing
    const extH =
      Number.isFinite(d.extrusionHeightMm) && Math.abs(d.extrusionHeightMm) >= 20
        ? d.extrusionHeightMm
        : kindMeta.defaultExtrusionMm || 300;
    const zMin = Math.min(baseZ, baseZ + extH);
    const zMax = Math.max(baseZ, baseZ + extH);
    const defaultWidth = discMeta.defaultWidthMm;
    let addedForDrawing = 0;
    const legacySegs2D: Segment2DInput[] = [];

    for (const ent of sorted) {
      if (addedForDrawing >= MAX_PRIMITIVES_PER_DRAWING) break;
      if (ent.type === "line" || ent.type === "gridAxis") {
        const w =
          d.drawingKind === "BEAM"
            ? Math.max(260, defaultWidth)
            : d.drawingKind === "RETAINING"
              ? Math.max(220, defaultWidth)
              : defaultWidth;
        const wx1 = ent.p1.x - ox;
        const wy1 = ent.p1.y - oy;
        const wx2 = ent.p2.x - ox;
        const wy2 = ent.p2.y - oy;
        legacySegs2D.push({ id: ent.id, x1: wx1, y1: wy1, x2: wx2, y2: wy2 });
        const box = makeSegmentBox(
          `${d.id}:${ent.id}`,
          d,
          discMeta.color,
          wx1,
          wy1,
          wx2,
          wy2,
          w,
          zMin,
          zMax,
          { source: "drawing", isInterpolated: false }
        );
        if (box) {
          boxes.push(box);
          expandBounds(box.aabb2D.minX, box.aabb2D.maxX, box.aabb2D.minY, box.aabb2D.maxY, zMin, zMax);
          addedForDrawing += 1;
        }
      } else if (ent.type === "rect") {
        const x0 = ent.x - ox;
        const y0 = ent.y - oy;
        const x1 = x0 + ent.width;
        const y1 = y0 + ent.height;
        const rMinX = Math.min(x0, x1);
        const rMaxX = Math.max(x0, x1);
        const rMinY = Math.min(y0, y1);
        const rMaxY = Math.max(y0, y1);
        const w = Math.max(60, rMaxX - rMinX);
        const h = Math.max(60, rMaxY - rMinY);
        legacySegs2D.push(
          { id: `${ent.id}-b`, x1: rMinX, y1: rMinY, x2: rMaxX, y2: rMinY },
          { id: `${ent.id}-r`, x1: rMaxX, y1: rMinY, x2: rMaxX, y2: rMaxY },
          { id: `${ent.id}-t`, x1: rMaxX, y1: rMaxY, x2: rMinX, y2: rMaxY },
          { id: `${ent.id}-l`, x1: rMinX, y1: rMaxY, x2: rMinX, y2: rMinY }
        );
        const box: Box3DPrimitive = {
          id: `${d.id}:${ent.id}`,
          drawingId: d.id,
          drawingTitle: d.title,
          drawingKind: d.drawingKind,
          discipline: d.discipline,
          floorLabel: d.floorLabel,
          color: discMeta.color,
          cx: (rMinX + rMaxX) / 2,
          cy: (rMinY + rMaxY) / 2,
          length: w,
          width: h,
          angleRad: 0,
          zMin,
          zMax,
          source: "drawing",
          isInterpolated: false,
          aabb2D: { minX: rMinX, maxX: rMaxX, minY: rMinY, maxY: rMaxY },
        };
        boxes.push(box);
        expandBounds(rMinX, rMaxX, rMinY, rMaxY, zMin, zMax);
        addedForDrawing += 1;
      } else if (ent.type === "circle") {
        const cyl = makeCylinderBox(
          `${d.id}:${ent.id}`,
          d,
          discMeta.color,
          ent.center.x - ox,
          ent.center.y - oy,
          ent.radius,
          zMin,
          zMax
        );
        boxes.push(cyl);
        expandBounds(cyl.aabb2D.minX, cyl.aabb2D.maxX, cyl.aabb2D.minY, cyl.aabb2D.maxY, zMin, zMax);
        addedForDrawing += 1;
      } else if (ent.type === "polyline" && ent.points.length >= 2) {
        const segLimit = Math.min(ent.points.length - 1, 24);
        for (let i = 0; i < segLimit; i++) {
          if (addedForDrawing >= MAX_PRIMITIVES_PER_DRAWING) break;
          const p0 = ent.points[i];
          const p1 = ent.points[i + 1];
          const wx1 = p0.x - ox;
          const wy1 = p0.y - oy;
          const wx2 = p1.x - ox;
          const wy2 = p1.y - oy;
          legacySegs2D.push({ id: `${ent.id}-${i}`, x1: wx1, y1: wy1, x2: wx2, y2: wy2 });
          const box = makeSegmentBox(
            `${d.id}:${ent.id}:${i}`,
            d,
            discMeta.color,
            wx1,
            wy1,
            wx2,
            wy2,
            defaultWidth,
            zMin,
            zMax,
            { source: "drawing", isInterpolated: false }
          );
          if (box) {
            boxes.push(box);
            expandBounds(box.aabb2D.minX, box.aabb2D.maxX, box.aabb2D.minY, box.aabb2D.maxY, zMin, zMax);
            addedForDrawing += 1;
          }
        }
      }
    }

    const legacyInferred = generateInterpolatedSegments2D(legacySegs2D);
    for (const inf of legacyInferred) {
      const box = makeSegmentBox(
        `${d.id}:${inf.id}`,
        d,
        INTERPOLATED_LINE_COLOR,
        inf.x1,
        inf.y1,
        inf.x2,
        inf.y2,
        Math.max(110, defaultWidth * 0.8),
        zMin,
        zMax,
        {
          source: "inferred",
          isInterpolated: true,
          interpolationReason: inf.interpolationReason,
        }
      );
      if (box) {
        boxes.push(box);
        interpolatedCount += 1;
        expandBounds(box.aabb2D.minX, box.aabb2D.maxX, box.aabb2D.minY, box.aabb2D.maxY, zMin, zMax);
      }
    }
    pushAnnotations(
      detectNonOrthogonalJunctions2D([...legacySegs2D, ...legacyInferred], {
        drawingId: d.id,
        drawingTitle: d.title,
        discipline: d.discipline,
        z: zMax,
      })
    );
  }

  if (!Number.isFinite(minX)) {
    return {
      boxes: [],
      verticalPlanes: [],
      nonOrthoAnnotations: [],
      bounds: { minX: -2000, maxX: 2000, minY: -2000, maxY: 2000, minZ: 0, maxZ: 3000 },
      stats: {
        drawingCount: activeDrawings,
        primitiveCount: 0,
        hasUnderground: false,
        interpolatedCount: 0,
        nonOrthoCount: 0,
      },
    };
  }

  return {
    boxes,
    verticalPlanes,
    nonOrthoAnnotations,
    bounds: { minX, maxX, minY, maxY, minZ, maxZ },
    stats: {
      drawingCount: activeDrawings,
      primitiveCount: boxes.length + verticalPlanes.length,
      hasUnderground: minZ < -10,
      interpolatedCount,
      nonOrthoCount: nonOrthoAnnotations.length,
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
