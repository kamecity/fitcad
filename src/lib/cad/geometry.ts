import type {
  CadDocument,
  CadEntity,
  CadLayer,
  Point2D,
} from "./types";
import {
  getOrBuildSpatialIndex,
  type CadSpatialIndex,
} from "./spatial-index";

export interface SnapCandidate {
  point: Point2D;
  kind:
    | "endpoint"
    | "midpoint"
    | "intersection"
    | "center"
    | "perpendicular"
    | "nearest"
    | "gridAxis"
    | "grid";
  label: string;
}

export interface BoundingBox2D {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function dist2D(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function computePolarDeg(
  from: Point2D,
  to: Point2D
): { distance: number; angleDeg: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.round(Math.hypot(dx, dy) * 10) / 10;
  let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  if (Math.abs(deg - 360) < 1e-6) deg = 0;
  return {
    distance,
    angleDeg: Math.round(deg * 10) / 10,
  };
}

export function pointFromPolarDeg(
  origin: Point2D,
  distance: number,
  angleDeg: number
): Point2D {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: Math.round((origin.x + Math.cos(rad) * distance) * 10) / 10,
    y: Math.round((origin.y + Math.sin(rad) * distance) * 10) / 10,
  };
}

export function midpoint2D(a: Point2D, b: Point2D): Point2D {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function applyOrthoLock(anchor: Point2D, cursor: Point2D): Point2D {
  const dx = cursor.x - anchor.x;
  const dy = cursor.y - anchor.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return { x: cursor.x, y: anchor.y };
  }
  return { x: anchor.x, y: cursor.y };
}

export function projectPointToSegment(
  p: Point2D,
  a: Point2D,
  b: Point2D
): { point: Point2D; t: number; distance: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) {
    return { point: { ...a }, t: 0, distance: dist2D(p, a) };
  }
  const rawT = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  const t = Math.max(0, Math.min(1, rawT));
  const proj = { x: a.x + t * dx, y: a.y + t * dy };
  return { point: proj, t, distance: dist2D(p, proj) };
}

export function segmentIntersection(
  a1: Point2D,
  a2: Point2D,
  b1: Point2D,
  b2: Point2D,
  infinite = false
): Point2D | null {
  const d1x = a2.x - a1.x;
  const d1y = a2.y - a1.y;
  const d2x = b2.x - b1.x;
  const d2y = b2.y - b1.y;

  const denom = d1x * d2y - d1y * d2x;
  if (Math.abs(denom) < 1e-9) return null;

  const t = ((b1.x - a1.x) * d2y - (b1.y - a1.y) * d2x) / denom;
  const u = ((b1.x - a1.x) * d1y - (b1.y - a1.y) * d1x) / denom;

  if (!infinite) {
    if (t < -1e-6 || t > 1 + 1e-6 || u < -1e-6 || u > 1 + 1e-6) {
      return null;
    }
  }
  return {
    x: a1.x + t * d1x,
    y: a1.y + t * d1y,
  };
}

export function getPolygonVertices(ent: {
  center: Point2D;
  radius: number;
  sides: number;
  polygonMode?: "inscribed" | "circumscribed";
  rotation?: number;
}): Point2D[] {
  const n = Math.max(3, Math.floor(ent.sides || 6));
  const baseRad = ((ent.rotation || 0) * Math.PI) / 180;
  const vertexRadius =
    ent.polygonMode === "circumscribed"
      ? ent.radius / Math.max(0.2, Math.cos(Math.PI / n))
      : ent.radius;
  const pts: Point2D[] = [];
  for (let i = 0; i < n; i++) {
    const ang = baseRad + (Math.PI * 2 * i) / n;
    pts.push({
      x: ent.center.x + Math.cos(ang) * vertexRadius,
      y: ent.center.y + Math.sin(ang) * vertexRadius,
    });
  }
  return pts;
}
export function extractEntitySegments(
  ent: CadEntity
): Array<{ a: Point2D; b: Point2D; isAxis?: boolean; axisLabel?: string }> {
  if (ent.type === "line") {
    return [{ a: ent.p1, b: ent.p2 }];
  }
  if (ent.type === "gridAxis") {
    return [
      { a: ent.p1, b: ent.p2, isAxis: true, axisLabel: ent.label },
    ];
  }
  if (ent.type === "rect" || ent.type === "cloud" || ent.type === "hatch") {
    const p1 = { x: ent.x, y: ent.y };
    const p2 = { x: ent.x + ent.width, y: ent.y };
    const p3 = { x: ent.x + ent.width, y: ent.y + ent.height };
    const p4 = { x: ent.x, y: ent.y + ent.height };
    return [
      { a: p1, b: p2 },
      { a: p2, b: p3 },
      { a: p3, b: p4 },
      { a: p4, b: p1 },
    ];
  }
  if (ent.type === "polyline") {
    const segs: Array<{ a: Point2D; b: Point2D }> = [];
    for (let i = 0; i < ent.points.length - 1; i++) {
      segs.push({ a: ent.points[i], b: ent.points[i + 1] });
    }
    if (ent.closed && ent.points.length > 2) {
      segs.push({
        a: ent.points[ent.points.length - 1],
        b: ent.points[0],
      });
    }
    return segs;
  }
  if (ent.type === "polygon") {
    const pts = getPolygonVertices(ent);
    return pts.map((pt, idx) => ({
      a: pt,
      b: pts[(idx + 1) % pts.length],
    }));
  }
  if (ent.type === "leader") {
    return [
      { a: ent.arrowTip, b: ent.elbow },
      { a: ent.elbow, b: ent.landing },
    ];
  }
  return [];
}

export function normalizePositiveArcSweep(
  startAngle: number,
  endAngle: number
): number {
  let sweep = endAngle - startAngle;
  if (!Number.isFinite(sweep)) return Math.PI * 2;
  if (Math.abs(sweep) >= Math.PI * 2 - 1e-9 && sweep > 0) {
    return Math.PI * 2;
  }
  while (sweep <= 0) sweep += Math.PI * 2;
  if (sweep > Math.PI * 2) sweep = Math.PI * 2;
  return sweep;
}

export function isAngleWithinArcSweep(
  angleRad: number,
  startAngle: number,
  endAngle: number,
  eps = 1e-6
): boolean {
  const sweep = normalizePositiveArcSweep(startAngle, endAngle);
  if (sweep >= Math.PI * 2 - eps) return true;
  const twoPi = Math.PI * 2;
  let rel = (angleRad - startAngle) % twoPi;
  if (rel < 0) rel += twoPi;
  if (rel <= sweep + eps) return true;
  if (twoPi - rel <= eps) return true;
  return false;
}

export function getEntityBoundingBox(ent: CadEntity): BoundingBox2D {
  if (ent.type === "line" || ent.type === "gridAxis" || ent.type === "dimension") {
    return {
      minX: Math.min(ent.p1.x, ent.p2.x),
      minY: Math.min(ent.p1.y, ent.p2.y),
      maxX: Math.max(ent.p1.x, ent.p2.x),
      maxY: Math.max(ent.p1.y, ent.p2.y),
    };
  }
  if (ent.type === "rect" || ent.type === "cloud" || ent.type === "hatch") {
    return {
      minX: Math.min(ent.x, ent.x + ent.width),
      minY: Math.min(ent.y, ent.y + ent.height),
      maxX: Math.max(ent.x, ent.x + ent.width),
      maxY: Math.max(ent.y, ent.y + ent.height),
    };
  }
  if (ent.type === "arc") {
    const sweep = normalizePositiveArcSweep(ent.startAngle, ent.endAngle);
    if (sweep >= Math.PI * 2 - 1e-6) {
      return {
        minX: ent.center.x - ent.radius,
        minY: ent.center.y - ent.radius,
        maxX: ent.center.x + ent.radius,
        maxY: ent.center.y + ent.radius,
      };
    }
    const endRad = ent.startAngle + sweep;
    const xStart = ent.center.x + Math.cos(ent.startAngle) * ent.radius;
    const yStart = ent.center.y + Math.sin(ent.startAngle) * ent.radius;
    const xEnd = ent.center.x + Math.cos(endRad) * ent.radius;
    const yEnd = ent.center.y + Math.sin(endRad) * ent.radius;
    let minX = Math.min(xStart, xEnd);
    let minY = Math.min(yStart, yEnd);
    let maxX = Math.max(xStart, xEnd);
    let maxY = Math.max(yStart, yEnd);

    const cardinals = [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2];
    for (const c of cardinals) {
      if (isAngleWithinArcSweep(c, ent.startAngle, ent.endAngle)) {
        const cx = ent.center.x + Math.cos(c) * ent.radius;
        const cy = ent.center.y + Math.sin(c) * ent.radius;
        if (cx < minX) minX = cx;
        if (cy < minY) minY = cy;
        if (cx > maxX) maxX = cx;
        if (cy > maxY) maxY = cy;
      }
    }
    return { minX, minY, maxX, maxY };
  }
  if (ent.type === "circle") {
    return {
      minX: ent.center.x - ent.radius,
      minY: ent.center.y - ent.radius,
      maxX: ent.center.x + ent.radius,
      maxY: ent.center.y + ent.radius,
    };
  }
  if (ent.type === "polygon") {
    const pts = getPolygonVertices(ent);
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    return {
      minX: Math.min(...xs),
      minY: Math.min(...ys),
      maxX: Math.max(...xs),
      maxY: Math.max(...ys),
    };
  }
  if (ent.type === "polyline") {
    const xs = ent.points.map((p) => p.x);
    const ys = ent.points.map((p) => p.y);
    return {
      minX: Math.min(...xs),
      minY: Math.min(...ys),
      maxX: Math.max(...xs),
      maxY: Math.max(...ys),
    };
  }
  if (ent.type === "leader") {
    const xs = [ent.arrowTip.x, ent.elbow.x, ent.landing.x];
    const ys = [ent.arrowTip.y, ent.elbow.y, ent.landing.y];
    return {
      minX: Math.min(...xs),
      minY: Math.min(...ys),
      maxX: Math.max(...xs),
      maxY: Math.max(...ys),
    };
  }
  if (ent.type === "image") {
    return {
      minX: ent.x,
      minY: ent.y,
      maxX: ent.x + ent.width,
      maxY: ent.y + ent.height,
    };
  }
  const textLines = ent.text.split(/\r?\n/);
  const estimateUnits = (s: string) => {
    let u = 0;
    for (let i = 0; i < s.length; i++) {
      u += s.charCodeAt(i) > 0xff ? 1.05 : 0.62;
    }
    return Math.max(0.8, u);
  };
  const maxUnits = textLines.reduce((m, line) => Math.max(m, estimateUnits(line)), 1);
  const lineCount = Math.max(1, textLines.length);
  const boxW = maxUnits * ent.fontSize;
  const boxH = ent.fontSize * (1 + (lineCount - 1) * 1.3);

  const alignH = ent.alignH || "left";
  const localMinX =
    alignH === "center" ? -boxW / 2 : alignH === "right" ? -boxW : 0;
  const localMaxX = localMinX + boxW;

  // World +Y is UP; canvas +Y is DOWN:
  // alignV === "top" -> hangs below position.y => [ -boxH, 0 ]
  // alignV === "middle" -> centered => [ -boxH/2, +boxH/2 ]
  // alignV === "bottom" -> sits above position.y => [ 0, +boxH ]
  // undefined (legacy baseline) -> line 0 sits above position.y, extra lines grow downward
  let localMinY: number;
  let localMaxY: number;
  if (ent.alignV === "top") {
    localMinY = -boxH;
    localMaxY = 0;
  } else if (ent.alignV === "middle") {
    localMinY = -boxH / 2;
    localMaxY = boxH / 2;
  } else if (ent.alignV === "bottom") {
    localMinY = -ent.fontSize * 0.15;
    localMaxY = boxH;
  } else {
    localMinY = -ent.fontSize * ((lineCount - 1) * 1.3 + 0.25);
    localMaxY = ent.fontSize * 1.05;
  }

  const corners: Point2D[] = [
    { x: ent.position.x + localMinX, y: ent.position.y + localMinY },
    { x: ent.position.x + localMaxX, y: ent.position.y + localMinY },
    { x: ent.position.x + localMaxX, y: ent.position.y + localMaxY },
    { x: ent.position.x + localMinX, y: ent.position.y + localMaxY },
  ].map((c) =>
    ent.rotation ? rotatePointAround(c, ent.position, ent.rotation) : c
  );

  return {
    minX: Math.min(...corners.map((c) => c.x)),
    minY: Math.min(...corners.map((c) => c.y)),
    maxX: Math.max(...corners.map((c) => c.x)),
    maxY: Math.max(...corners.map((c) => c.y)),
  };
}

const MAX_INTERSECTION_SEGMENTS = 48;
const MAX_INTERSECTION_PAIRS = 1000;

export function findBestSnapPoint(
  doc: CadDocument,
  cursorWorld: Point2D,
  toleranceWorld: number,
  referencePoint?: Point2D | null,
  enableSnaps = true,
  spatialIndex?: CadSpatialIndex | null
): SnapCandidate | null {
  if (!enableSnaps) return null;

  const index = spatialIndex ?? getOrBuildSpatialIndex(doc);
  const searchRadius = Math.max(toleranceWorld * 1.15, 1e-3);
  const queryBox: BoundingBox2D = {
    minX: cursorWorld.x - searchRadius,
    minY: cursorWorld.y - searchRadius,
    maxX: cursorWorld.x + searchRadius,
    maxY: cursorWorld.y + searchRadius,
  };
  const nearbyItems = index.queryBBox(queryBox);
  if (nearbyItems.length === 0) return null;

  const candidates: Array<SnapCandidate & { dist: number; priority: number }> =
    [];

  const nearbySegments: Array<{
    a: Point2D;
    b: Point2D;
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    isAxis?: boolean;
    axisLabel?: string;
  }> = [];

  for (let k = 0; k < nearbyItems.length; k++) {
    const ent = nearbyItems[k].entity;
    const segs = extractEntitySegments(ent);

    for (let s = 0; s < segs.length; s++) {
      const seg = segs[s];
      const segMinX = seg.a.x < seg.b.x ? seg.a.x : seg.b.x;
      const segMaxX = seg.a.x > seg.b.x ? seg.a.x : seg.b.x;
      const segMinY = seg.a.y < seg.b.y ? seg.a.y : seg.b.y;
      const segMaxY = seg.a.y > seg.b.y ? seg.a.y : seg.b.y;
      if (
        segMaxX < queryBox.minX ||
        segMinX > queryBox.maxX ||
        segMaxY < queryBox.minY ||
        segMinY > queryBox.maxY
      ) {
        continue;
      }

      if (nearbySegments.length < MAX_INTERSECTION_SEGMENTS) {
        nearbySegments.push({
          a: seg.a,
          b: seg.b,
          minX: segMinX,
          minY: segMinY,
          maxX: segMaxX,
          maxY: segMaxY,
          isAxis: seg.isAxis,
          axisLabel: seg.axisLabel,
        });
      }

      // Endpoint
      for (const ep of [seg.a, seg.b]) {
        const d = dist2D(cursorWorld, ep);
        if (d <= toleranceWorld) {
          candidates.push({
            point: ep,
            kind: seg.isAxis ? "gridAxis" : "endpoint",
            label: seg.isAxis ? `通り芯端 (${seg.axisLabel})` : "端点",
            dist: d,
            priority: 1,
          });
        }
      }
      // Midpoint
      const mid = midpoint2D(seg.a, seg.b);
      const dm = dist2D(cursorWorld, mid);
      if (dm <= toleranceWorld) {
        candidates.push({
          point: mid,
          kind: "midpoint",
          label: "中点",
          dist: dm,
          priority: 2,
        });
      }

      // Grid Axis line snap
      if (seg.isAxis) {
        const proj = projectPointToSegment(cursorWorld, seg.a, seg.b);
        if (proj.distance <= toleranceWorld) {
          candidates.push({
            point: proj.point,
            kind: "gridAxis",
            label: `通り芯 (${seg.axisLabel})`,
            dist: proj.distance,
            priority: 3,
          });
        }
      }

      // Perpendicular snap from referencePoint
      if (referencePoint) {
        const perp = projectPointToSegment(referencePoint, seg.a, seg.b);
        if (perp.t > 0 && perp.t < 1) {
          const dp = dist2D(cursorWorld, perp.point);
          if (dp <= toleranceWorld) {
            candidates.push({
              point: perp.point,
              kind: "perpendicular",
              label: "垂線",
              dist: dp,
              priority: 2,
            });
          }
        }
      }

      // Nearest point on segment
      if (!seg.isAxis) {
        const near = projectPointToSegment(cursorWorld, seg.a, seg.b);
        if (near.distance <= toleranceWorld) {
          candidates.push({
            point: near.point,
            kind: "nearest",
            label: "最近接",
            dist: near.distance,
            priority: 4,
          });
        }
      }
    }

    if (ent.type === "rect" || ent.type === "cloud" || ent.type === "hatch") {
      const centerPt = {
        x: ent.x + ent.width / 2,
        y: ent.y + ent.height / 2,
      };
      const dc = dist2D(cursorWorld, centerPt);
      if (dc <= toleranceWorld) {
        candidates.push({
          point: centerPt,
          kind: "center",
          label: "中心",
          dist: dc,
          priority: 2,
        });
      }
    }

    if (ent.type === "circle" || ent.type === "arc" || ent.type === "polygon") {
      const dc = dist2D(cursorWorld, ent.center);
      if (dc <= toleranceWorld) {
        candidates.push({
          point: ent.center,
          kind: "center",
          label: "中心",
          dist: dc,
          priority: 1,
        });
      }

      if (ent.type === "arc") {
        const sPt = {
          x: ent.center.x + Math.cos(ent.startAngle) * ent.radius,
          y: ent.center.y + Math.sin(ent.startAngle) * ent.radius,
        };
        const ePt = {
          x: ent.center.x + Math.cos(ent.endAngle) * ent.radius,
          y: ent.center.y + Math.sin(ent.endAngle) * ent.radius,
        };
        for (const ep of [sPt, ePt]) {
          const de = dist2D(cursorWorld, ep);
          if (de <= toleranceWorld) {
            candidates.push({
              point: ep,
              kind: "endpoint",
              label: "端点",
              dist: de,
              priority: 1,
            });
          }
        }
      }

      if (ent.type === "circle") {
        const dRim = Math.abs(dist2D(cursorWorld, ent.center) - ent.radius);
        if (dRim <= toleranceWorld) {
          const ang = Math.atan2(
            cursorWorld.y - ent.center.y,
            cursorWorld.x - ent.center.x
          );
          candidates.push({
            point: {
              x: ent.center.x + Math.cos(ang) * ent.radius,
              y: ent.center.y + Math.sin(ang) * ent.radius,
            },
            kind: "nearest",
            label: "最近接",
            dist: dRim,
            priority: 4,
          });
        }
      }
    }
  }

  // Segment intersections guarded by viewport culling + AABB overlap + pair cap
  let pairChecks = 0;
  for (let i = 0; i < nearbySegments.length; i++) {
    const sA = nearbySegments[i];
    for (let j = i + 1; j < nearbySegments.length; j++) {
      if (pairChecks >= MAX_INTERSECTION_PAIRS) break;
      const sB = nearbySegments[j];
      if (
        sA.maxX < sB.minX ||
        sB.maxX < sA.minX ||
        sA.maxY < sB.minY ||
        sB.maxY < sA.minY
      ) {
        continue;
      }
      pairChecks++;
      const pt = segmentIntersection(sA.a, sA.b, sB.a, sB.b);
      if (pt) {
        const d = dist2D(cursorWorld, pt);
        if (d <= toleranceWorld) {
          const bothAxis = sA.isAxis && sB.isAxis;
          candidates.push({
            point: pt,
            kind: bothAxis ? "gridAxis" : "intersection",
            label: bothAxis
              ? `通り芯交点 (${sA.axisLabel}-${sB.axisLabel})`
              : "交点",
            dist: d,
            priority: 0,
          });
        }
      }
    }
    if (pairChecks >= MAX_INTERSECTION_PAIRS) break;
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) =>
    a.priority !== b.priority ? a.priority - b.priority : a.dist - b.dist
  );
  return {
    point: {
      x: Math.round(candidates[0].point.x * 100) / 100,
      y: Math.round(candidates[0].point.y * 100) / 100,
    },
    kind: candidates[0].kind,
    label: candidates[0].label,
  };
}

/**
 * 空間インデックスからカーソル直下で最も距離が近い（辺・線分基準）エンティティを検索する
 */
export function pickEntityFromIndex(
  index: CadSpatialIndex,
  pt: Point2D,
  tolerance: number
): CadEntity | undefined {
  const nearby = index.queryPoint(pt, tolerance * 1.5);
  if (nearby.length === 0) return undefined;
  let best: { entity: CadEntity; index: number; dist: number } | undefined;
  for (let i = 0; i < nearby.length; i++) {
    const item = nearby[i];
    const dist = entityDistanceToPoint(item.entity, pt, tolerance);
    if (dist > tolerance) continue;
    if (
      !best ||
      dist < best.dist - 1e-4 ||
      (Math.abs(dist - best.dist) <= 1e-4 && item.index > best.index)
    ) {
      best = { entity: item.entity, index: item.index, dist };
    }
  }
  return best?.entity;
}

/**
 * エンティティの辺（ストローク）から指定点までの最短距離を返す。
 * 閉じた矩形・ポリライン・多角形・円などの内側（fill / BBox 内部）はヒットさせず、
 * 文字（text）のみ外接矩形で判定する。
 */
export function entityDistanceToPoint(
  ent: CadEntity,
  pt: Point2D,
  tolerance: number
): number {
  const segs = extractEntitySegments(ent);
  if (segs.length > 0) {
    let minD = Infinity;
    for (const s of segs) {
      const d = projectPointToSegment(pt, s.a, s.b).distance;
      if (d < minD) minD = d;
    }
    return minD;
  }
  if (ent.type === "circle") {
    return Math.abs(dist2D(pt, ent.center) - ent.radius);
  }
  if (ent.type === "arc") {
    const d = Math.abs(dist2D(pt, ent.center) - ent.radius);
    if (d > tolerance * 1.3) return Infinity;
    const ang = Math.atan2(pt.y - ent.center.y, pt.x - ent.center.x);
    const angTol = ent.radius > 1e-3 ? (tolerance * 1.5) / ent.radius : 0.05;
    return isAngleWithinArcSweep(ang, ent.startAngle, ent.endAngle, angTol)
      ? d
      : Infinity;
  }
  if (ent.type === "dimension") {
    const a = { x: ent.p1.x, y: ent.p1.y + ent.offset };
    const b = { x: ent.p2.x, y: ent.p2.y + ent.offset };
    return Math.min(
      projectPointToSegment(pt, a, b).distance,
      projectPointToSegment(pt, ent.p1, a).distance,
      projectPointToSegment(pt, ent.p2, b).distance
    );
  }
  if (ent.type === "text") {
    const bb = getEntityBoundingBox(ent);
    const dx = Math.max(bb.minX - pt.x, 0, pt.x - bb.maxX);
    const dy = Math.max(bb.minY - pt.y, 0, pt.y - bb.maxY);
    const outsideDist = Math.hypot(dx, dy);
    if (outsideDist > tolerance) return Infinity;
    // Slight tie-break margin when strictly inside text box so overlapping sharp lines remain easy to pick
    return outsideDist > 0 ? outsideDist : tolerance * 0.5;
  }
  return Infinity;
}

export function hitTestEntity(
  ent: CadEntity,
  pt: Point2D,
  tolerance: number
): boolean {
  return entityDistanceToPoint(ent, pt, tolerance) <= tolerance;
}

function pointInBox(pt: Point2D, box: BoundingBox2D): boolean {
  return (
    pt.x >= box.minX - 1e-6 &&
    pt.x <= box.maxX + 1e-6 &&
    pt.y >= box.minY - 1e-6 &&
    pt.y <= box.maxY + 1e-6
  );
}

function bboxContainedInBox(inner: BoundingBox2D, outer: BoundingBox2D): boolean {
  return (
    inner.minX >= outer.minX - 1e-6 &&
    inner.maxX <= outer.maxX + 1e-6 &&
    inner.minY >= outer.minY - 1e-6 &&
    inner.maxY <= outer.maxY + 1e-6
  );
}

function bboxOverlapsBox(a: BoundingBox2D, b: BoundingBox2D): boolean {
  return !(
    a.maxX < b.minX - 1e-6 ||
    a.minX > b.maxX + 1e-6 ||
    a.maxY < b.minY - 1e-6 ||
    a.minY > b.maxY + 1e-6
  );
}

function segmentIntersectsBox(a: Point2D, b: Point2D, box: BoundingBox2D): boolean {
  if (pointInBox(a, box) || pointInBox(b, box)) return true;
  const c1 = { x: box.minX, y: box.minY };
  const c2 = { x: box.maxX, y: box.minY };
  const c3 = { x: box.maxX, y: box.maxY };
  const c4 = { x: box.minX, y: box.maxY };
  return Boolean(
    segmentIntersection(a, b, c1, c2) ||
      segmentIntersection(a, b, c2, c3) ||
      segmentIntersection(a, b, c3, c4) ||
      segmentIntersection(a, b, c4, c1)
  );
}

export function entityIntersectsBox(ent: CadEntity, box: BoundingBox2D): boolean {
  const bb = getEntityBoundingBox(ent);
  if (!bboxOverlapsBox(bb, box)) return false;
  if (bboxContainedInBox(bb, box)) return true;

  const segs = extractEntitySegments(ent);
  if (segs.length > 0) {
    return segs.some((s) => segmentIntersectsBox(s.a, s.b, box));
  }

  if (ent.type === "circle") {
    const clampedX = Math.max(box.minX, Math.min(ent.center.x, box.maxX));
    const clampedY = Math.max(box.minY, Math.min(ent.center.y, box.maxY));
    const minDist = Math.hypot(ent.center.x - clampedX, ent.center.y - clampedY);
    const maxDist = Math.max(
      Math.hypot(ent.center.x - box.minX, ent.center.y - box.minY),
      Math.hypot(ent.center.x - box.maxX, ent.center.y - box.minY),
      Math.hypot(ent.center.x - box.maxX, ent.center.y - box.maxY),
      Math.hypot(ent.center.x - box.minX, ent.center.y - box.maxY)
    );
    return minDist <= ent.radius + 1e-6 && maxDist >= ent.radius - 1e-6;
  }

  if (ent.type === "arc") {
    // Sample points along arc sweep for accurate crossing test
    let sweep = ent.endAngle - ent.startAngle;
    while (sweep <= 0) sweep += Math.PI * 2;
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const ang = ent.startAngle + (sweep * i) / steps;
      const pt = {
        x: ent.center.x + Math.cos(ang) * ent.radius,
        y: ent.center.y + Math.sin(ang) * ent.radius,
      };
      if (pointInBox(pt, box)) return true;
    }
    return false;
  }

  return true;
}

/**
 * 窓選択（mode="window": 完全に含まれる図形のみ）および
 * 交差選択（mode="crossing": 完全に含まれるか枠に触れている図形）の幾何判定
 */
export function selectEntitiesByMarquee(
  doc: CadDocument,
  boxWorld: BoundingBox2D,
  mode: "window" | "crossing"
): string[] {
  const normalized: BoundingBox2D = {
    minX: Math.min(boxWorld.minX, boxWorld.maxX),
    minY: Math.min(boxWorld.minY, boxWorld.maxY),
    maxX: Math.max(boxWorld.minX, boxWorld.maxX),
    maxY: Math.max(boxWorld.minY, boxWorld.maxY),
  };

  const selectableLayerIds = new Set(
    doc.layers.filter((l) => l.visible && !l.locked).map((l) => l.id)
  );

  const matched: string[] = [];
  for (const ent of doc.entities) {
    if (!selectableLayerIds.has(ent.layerId)) continue;
    const bb = getEntityBoundingBox(ent);
    if (mode === "window") {
      if (bboxContainedInBox(bb, normalized)) {
        matched.push(ent.id);
      }
    } else if (entityIntersectsBox(ent, normalized)) {
      matched.push(ent.id);
    }
  }
  return matched;
}

export function translateEntity(
  ent: CadEntity,
  dx: number,
  dy: number
): CadEntity {
  switch (ent.type) {
    case "line":
    case "gridAxis":
    case "dimension":
      return {
        ...ent,
        p1: { x: ent.p1.x + dx, y: ent.p1.y + dy },
        p2: { x: ent.p2.x + dx, y: ent.p2.y + dy },
      };
    case "rect":
    case "cloud":
    case "hatch":
      return { ...ent, x: ent.x + dx, y: ent.y + dy };
    case "circle":
    case "arc":
    case "polygon":
      return {
        ...ent,
        center: { x: ent.center.x + dx, y: ent.center.y + dy },
      };
    case "polyline":
      return {
        ...ent,
        points: ent.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
      };
    case "leader":
      return {
        ...ent,
        arrowTip: { x: ent.arrowTip.x + dx, y: ent.arrowTip.y + dy },
        elbow: { x: ent.elbow.x + dx, y: ent.elbow.y + dy },
        landing: { x: ent.landing.x + dx, y: ent.landing.y + dy },
      };
    case "text":
      return {
        ...ent,
        position: { x: ent.position.x + dx, y: ent.position.y + dy },
      };
    case "image":
      return {
        ...ent,
        x: ent.x + dx,
        y: ent.y + dy,
      };
  }
}

export function rotatePointAround(
  pt: Point2D,
  pivot: Point2D,
  angleDeg: number
): Point2D {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = pt.x - pivot.x;
  const dy = pt.y - pivot.y;
  return {
    x: Math.round((pivot.x + dx * cos - dy * sin) * 100) / 100,
    y: Math.round((pivot.y + dx * sin + dy * cos) * 100) / 100,
  };
}

export function rotateEntity(
  ent: CadEntity,
  pivot: Point2D,
  angleDeg: number
): CadEntity {
  switch (ent.type) {
    case "line":
    case "gridAxis":
    case "dimension":
      return {
        ...ent,
        p1: rotatePointAround(ent.p1, pivot, angleDeg),
        p2: rotatePointAround(ent.p2, pivot, angleDeg),
      };
    case "polyline":
      return {
        ...ent,
        points: ent.points.map((p) => rotatePointAround(p, pivot, angleDeg)),
      };
    case "circle":
    case "polygon":
      return {
        ...ent,
        center: rotatePointAround(ent.center, pivot, angleDeg),
      };
    case "arc": {
      const rad = (angleDeg * Math.PI) / 180;
      return {
        ...ent,
        center: rotatePointAround(ent.center, pivot, angleDeg),
        startAngle: ent.startAngle + rad,
        endAngle: ent.endAngle + rad,
      };
    }
    case "rect": {
      // Convert rotated rect to closed polyline so geometry stays exact
      const corners = [
        { x: ent.x, y: ent.y },
        { x: ent.x + ent.width, y: ent.y },
        { x: ent.x + ent.width, y: ent.y + ent.height },
        { x: ent.x, y: ent.y + ent.height },
      ].map((c) => rotatePointAround(c, pivot, angleDeg));
      return {
        id: ent.id,
        type: "polyline",
        layerId: ent.layerId,
        color: ent.color,
        lineStyle: ent.lineStyle,
        lineWidth: ent.lineWidth,
        points: corners,
        closed: true,
      };
    }
    case "leader":
      return {
        ...ent,
        arrowTip: rotatePointAround(ent.arrowTip, pivot, angleDeg),
        elbow: rotatePointAround(ent.elbow, pivot, angleDeg),
        landing: rotatePointAround(ent.landing, pivot, angleDeg),
      };
    case "text":
      return {
        ...ent,
        position: rotatePointAround(ent.position, pivot, angleDeg),
        rotation: ((ent.rotation || 0) + angleDeg) % 360,
      };
    default:
      return ent;
  }
}

/**
 * ダークモード時のキャンバス線色自動反転表示（出力データの実色は変更しない表示専用変換）
 */
export function resolveEntityDisplayColor(
  ent: CadEntity,
  layer: CadLayer | undefined,
  darkCanvas: boolean
): string {
  const raw =
    ent.color === "BYLAYER" || !ent.color
      ? layer?.color || "#0f172a"
      : ent.color;

  if (!darkCanvas) {
    // Light canvas: convert pure white lines to dark slate so they stay visible
    if (
      raw.toLowerCase() === "#ffffff" ||
      raw.toLowerCase() === "#f8fafc" ||
      raw.toLowerCase() === "#f1f5f9"
    ) {
      return "#0f172a";
    }
    return raw;
  }

  // Dark canvas: invert dark / black strokes to crisp light slate while preserving chromatic colors
  const hex = raw.replace("#", "");
  if (hex.length === 6) {
    const r = Number.parseInt(hex.slice(0, 2), 16);
    const g = Number.parseInt(hex.slice(2, 4), 16);
    const b = Number.parseInt(hex.slice(4, 6), 16);
    const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
    const maxDiff = Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
    if (luminance < 75 && maxDiff < 40) {
      return "#f1f5f9";
    }
    if (luminance < 85) {
      // Lighten dark chromatic colors slightly for dark canvas contrast
      return `rgb(${Math.min(255, r + 95)}, ${Math.min(255, g + 95)}, ${Math.min(255, b + 95)})`;
    }
  }
  return raw;
}

/**
 * 干渉チェック（2つの指定レイヤー間の線分交差・近接・包含衝突ポイントを検出）
 */
export function detectLayerInterferences(doc: CadDocument): Point2D[] {
  if (!doc.interference?.enabled || !doc.interference.highlightCollisions) {
    return [];
  }
  const { primaryLayerId, secondaryLayerId, toleranceMm } = doc.interference;
  if (!primaryLayerId || !secondaryLayerId || primaryLayerId === secondaryLayerId) {
    return [];
  }

  const primaryEnts = doc.entities.filter((e) => e.layerId === primaryLayerId);
  const secondaryEnts = doc.entities.filter(
    (e) => e.layerId === secondaryLayerId
  );

  const collisions: Point2D[] = [];
  const tol = Math.max(5, toleranceMm || 10);

  for (const a of primaryEnts) {
    const bbA = getEntityBoundingBox(a);
    const segsA = extractEntitySegments(a);

    for (const b of secondaryEnts) {
      const bbB = getEntityBoundingBox(b);
      if (
        bbA.maxX + tol < bbB.minX ||
        bbB.maxX + tol < bbA.minX ||
        bbA.maxY + tol < bbB.minY ||
        bbB.maxY + tol < bbA.minY
      ) {
        continue;
      }

      const segsB = extractEntitySegments(b);
      let foundPair = false;

      for (const sa of segsA) {
        for (const sb of segsB) {
          const hit = segmentIntersection(sa.a, sa.b, sb.a, sb.b);
          if (hit) {
            collisions.push(hit);
            foundPair = true;
          }
        }
      }

      // Circle (e.g. MEP sleeve) vs structural wall segment clash
      if (!foundPair && b.type === "circle") {
        for (const sa of segsA) {
          const proj = projectPointToSegment(b.center, sa.a, sa.b);
          if (proj.distance <= b.radius + tol) {
            collisions.push(b.center);
            foundPair = true;
            break;
          }
        }
      }
      if (!foundPair && a.type === "circle") {
        for (const sb of segsB) {
          const proj = projectPointToSegment(a.center, sb.a, sb.b);
          if (proj.distance <= a.radius + tol) {
            collisions.push(a.center);
            break;
          }
        }
      }
    }
  }

  // Deduplicate close collision markers
  const unique: Point2D[] = [];
  for (const pt of collisions) {
    if (!unique.some((u) => dist2D(u, pt) < 80)) {
      unique.push(pt);
    }
  }
  return unique;
}

function scalePointAround(p: Point2D, origin: Point2D, factor: number): Point2D {
  return {
    x: origin.x + (p.x - origin.x) * factor,
    y: origin.y + (p.y - origin.y) * factor,
  };
}

/**
 * 基準点を中心にエンティティを等倍スケーリング（JWWスタイル移動/複写の倍率適用用）
 */
export function scaleEntityAround(
  ent: CadEntity,
  origin: Point2D,
  factor: number
): CadEntity {
  if (!Number.isFinite(factor) || factor <= 0 || Math.abs(factor - 1) < 1e-6) {
    return ent;
  }
  switch (ent.type) {
    case "line":
    case "dimension":
      return {
        ...ent,
        p1: scalePointAround(ent.p1, origin, factor),
        p2: scalePointAround(ent.p2, origin, factor),
        ...(ent.type === "dimension"
          ? { offset: ent.offset * factor }
          : {}),
      };
    case "rect":
    case "cloud":
    case "hatch": {
      const originCorner = scalePointAround(
        { x: ent.x, y: ent.y },
        origin,
        factor
      );
      return {
        ...ent,
        x: originCorner.x,
        y: originCorner.y,
        width: ent.width * factor,
        height: ent.height * factor,
        ...(ent.type === "hatch" ? { pitch: ent.pitch * factor } : {}),
      };
    }
    case "circle":
      return {
        ...ent,
        center: scalePointAround(ent.center, origin, factor),
        radius: ent.radius * factor,
      };
    case "arc":
      return {
        ...ent,
        center: scalePointAround(ent.center, origin, factor),
        radius: ent.radius * factor,
      };
    case "polyline":
      return {
        ...ent,
        points: ent.points.map((p) => scalePointAround(p, origin, factor)),
      };
    case "polygon":
      return {
        ...ent,
        center: scalePointAround(ent.center, origin, factor),
        radius: ent.radius * factor,
      };
    case "gridAxis":
      return {
        ...ent,
        p1: scalePointAround(ent.p1, origin, factor),
        p2: scalePointAround(ent.p2, origin, factor),
      };
    case "leader":
      return {
        ...ent,
        arrowTip: scalePointAround(ent.arrowTip, origin, factor),
        elbow: scalePointAround(ent.elbow, origin, factor),
        landing: scalePointAround(ent.landing, origin, factor),
      };
    case "text":
      return {
        ...ent,
        position: scalePointAround(ent.position, origin, factor),
        fontSize: ent.fontSize * factor,
      };
    case "image": {
      const p1 = scalePointAround({ x: ent.x, y: ent.y }, origin, factor);
      return {
        ...ent,
        x: p1.x,
        y: p1.y,
        width: ent.width * factor,
        height: ent.height * factor,
      };
    }
    default:
      return ent;
  }
}

/**
 * 右クリック読取点取得用：交点・端点を優先して最寄りスナップ点を返す
 */
export function findEndpointOrIntersectionSnap(
  doc: CadDocument,
  worldPt: Point2D,
  toleranceWorld: number,
  spatialIndex?: CadSpatialIndex | null
): SnapCandidate | null {
  const best = findBestSnapPoint(
    doc,
    worldPt,
    toleranceWorld,
    null,
    true,
    spatialIndex
  );
  if (best && (best.kind === "endpoint" || best.kind === "intersection")) {
    return best;
  }
  const idx = spatialIndex ?? getOrBuildSpatialIndex(doc);
  const candidates = idx.queryBBox({
    minX: worldPt.x - toleranceWorld,
    minY: worldPt.y - toleranceWorld,
    maxX: worldPt.x + toleranceWorld,
    maxY: worldPt.y + toleranceWorld,
  });
  let nearest: SnapCandidate | null = null;
  let nearestDist = toleranceWorld;
  for (const item of candidates) {
    const segs = extractEntitySegments(item.entity);
    for (const s of segs) {
      for (const p of [s.a, s.b]) {
        const d = dist2D(worldPt, p);
        if (d <= nearestDist) {
          nearestDist = d;
          nearest = { point: p, kind: "endpoint", label: "端点" };
        }
      }
    }
  }
  return nearest ?? best;
}
