import type {
  ArcEntity,
  CadEntity,
  CircleEntity,
  LineEntity,
  Point2D,
  PolylineEntity,
} from "./types";
import {
  dist2D,
  extractEntitySegments,
  getEntityBoundingBox,
  getPolygonVertices,
  isAngleWithinArcSweep,
  normalizePositiveArcSweep,
  projectPointToSegment,
  rotateEntity,
  segmentIntersection,
  translateEntity,
} from "./geometry";

export type CircleSubMode =
  | "center_radius"
  | "center_diameter"
  | "two_point"
  | "three_point"
  | "ttr"
  | "ttt";

export type ArcSubMode =
  | "three_point"
  | "start_center_end"
  | "start_end_radius";

export type RectSubMode = "two_point" | "rotated";

export type ArraySubMode = "rectangular" | "polar";

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function roundPt(p: Point2D): Point2D {
  return { x: round2(p.x), y: round2(p.y) };
}

function solve2x2(
  a11: number,
  a12: number,
  b1: number,
  a21: number,
  a22: number,
  b2: number
): Point2D | null {
  const det = a11 * a22 - a12 * a21;
  if (Math.abs(det) < 1e-8) return null;
  return {
    x: (b1 * a22 - b2 * a12) / det,
    y: (a11 * b2 - a21 * b1) / det,
  };
}

function lineNormalForm(
  p1: Point2D,
  p2: Point2D
): { nx: number; ny: number; c: number; ux: number; uy: number } | null {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  // nx * x + ny * y + c = 0
  const c = -(nx * p1.x + ny * p1.y);
  return { nx, ny, c, ux, uy };
}

// ============================================================================
// A. 円作図ソルバー（中心+半径 / 中心+直径 / 2点 / 3点通過 / 2接線+半径 / 3接線）
// ============================================================================

export function computeCircleTwoPoints(
  p1: Point2D,
  p2: Point2D
): { center: Point2D; radius: number } | null {
  const d = dist2D(p1, p2);
  if (d < 1e-3) return null;
  return {
    center: roundPt({ x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }),
    radius: round2(d / 2),
  };
}

export function computeCircleThreePoints(
  p1: Point2D,
  p2: Point2D,
  p3: Point2D
): { center: Point2D; radius: number } | null {
  const d =
    2 *
    (p1.x * (p2.y - p3.y) +
      p2.x * (p3.y - p1.y) +
      p3.x * (p1.y - p2.y));
  if (Math.abs(d) < 1e-5) return null;

  const s1 = p1.x * p1.x + p1.y * p1.y;
  const s2 = p2.x * p2.x + p2.y * p2.y;
  const s3 = p3.x * p3.x + p3.y * p3.y;

  const ux =
    (s1 * (p2.y - p3.y) + s2 * (p3.y - p1.y) + s3 * (p1.y - p2.y)) / d;
  const uy =
    (s1 * (p3.x - p2.x) + s2 * (p1.x - p3.x) + s3 * (p2.x - p1.x)) / d;
  const center = { x: ux, y: uy };
  const r = dist2D(center, p1);
  if (!Number.isFinite(r) || r < 0.5 || r > 1e8) return null;
  return { center: roundPt(center), radius: round2(r) };
}

/**
 * 2接線＋半径（TTR）: 指定した2線分に接する半径 radiusMm の円を解析算出する。
 * クリック座標 hintA, hintB の象限および接点距離が最も近い候補を選択する。
 */
export function computeCircleTangentTangentRadius(
  lineA: { p1: Point2D; p2: Point2D },
  lineB: { p1: Point2D; p2: Point2D },
  radiusMm: number,
  hintA: Point2D,
  hintB: Point2D
): { center: Point2D; radius: number } | null {
  if (!Number.isFinite(radiusMm) || radiusMm <= 0) return null;
  const l1 = lineNormalForm(lineA.p1, lineA.p2);
  const l2 = lineNormalForm(lineB.p1, lineB.p2);
  if (!l1 || !l2) return null;

  const candidates: Array<{ center: Point2D; score: number }> = [];
  const signs: Array<1 | -1> = [1, -1];

  // Signed side of hintB relative to lineA, and hintA relative to lineB
  const sideHintBOn1 = l1.nx * hintB.x + l1.ny * hintB.y + l1.c;
  const sideHintAOn2 = l2.nx * hintA.x + l2.ny * hintA.y + l2.c;

  for (const s1 of signs) {
    for (const s2 of signs) {
      // l1.nx * x + l1.ny * y + l1.c = s1 * r
      // l2.nx * x + l2.ny * y + l2.c = s2 * r
      const center = solve2x2(
        l1.nx,
        l1.ny,
        s1 * radiusMm - l1.c,
        l2.nx,
        l2.ny,
        s2 * radiusMm - l2.c
      );
      if (!center) continue;
      const footA = projectPointToSegment(center, lineA.p1, lineA.p2).point;
      const footB = projectPointToSegment(center, lineB.p1, lineB.p2).point;
      let score = dist2D(footA, hintA) + dist2D(footB, hintB);
      // Penalize candidates in the wrong quadrant relative to user's pick points
      if (Math.abs(sideHintBOn1) > 1e-3 && sideHintBOn1 * s1 < 0) {
        score += 1e7;
      }
      if (Math.abs(sideHintAOn2) > 1e-3 && sideHintAOn2 * s2 < 0) {
        score += 1e7;
      }
      candidates.push({ center, score });
    }
  }

  // Parallel lines special case: tangent circle exists only when line distance == 2 * radiusMm
  if (candidates.length === 0) {
    const lineDist = Math.abs(
      l1.nx * lineB.p1.x + l1.ny * lineB.p1.y + l1.c
    );
    if (Math.abs(lineDist - 2 * radiusMm) <= Math.max(1, radiusMm * 0.02)) {
      const midHint = {
        x: (hintA.x + hintB.x) / 2,
        y: (hintA.y + hintB.y) / 2,
      };
      const pOn1 = projectPointToSegment(midHint, lineA.p1, lineA.p2).point;
      const signedTo2 =
        l1.nx * lineB.p1.x + l1.ny * lineB.p1.y + l1.c >= 0 ? 1 : -1;
      return {
        center: roundPt({
          x: pOn1.x + l1.nx * signedTo2 * radiusMm,
          y: pOn1.y + l1.ny * signedTo2 * radiusMm,
        }),
        radius: round2(radiusMm),
      };
    }
    return null;
  }

  candidates.sort((a, b) => a.score - b.score);
  return {
    center: roundPt(candidates[0].center),
    radius: round2(radiusMm),
  };
}

/**
 * 3接線（TTT）: 指定した3線分すべてに接する円（内接円・傍接円・平行2線挟み円）を解析算出する。
 */
export function computeCircleThreeTangents(
  lineA: { p1: Point2D; p2: Point2D },
  lineB: { p1: Point2D; p2: Point2D },
  lineC: { p1: Point2D; p2: Point2D },
  hintA: Point2D,
  hintB: Point2D,
  hintC: Point2D
): { center: Point2D; radius: number } | null {
  const l1 = lineNormalForm(lineA.p1, lineA.p2);
  const l2 = lineNormalForm(lineB.p1, lineB.p2);
  const l3 = lineNormalForm(lineC.p1, lineC.p2);
  if (!l1 || !l2 || !l3) return null;

  const signs: Array<1 | -1> = [1, -1];
  const candidates: Array<{ center: Point2D; radius: number; score: number }> =
    [];

  for (const s2 of signs) {
    for (const s3 of signs) {
      // (n1 - s2*n2)·C = s2*c2 - c1
      // (n1 - s3*n3)·C = s3*c3 - c1
      const center = solve2x2(
        l1.nx - s2 * l2.nx,
        l1.ny - s2 * l2.ny,
        s2 * l2.c - l1.c,
        l1.nx - s3 * l3.nx,
        l1.ny - s3 * l3.ny,
        s3 * l3.c - l1.c
      );
      if (!center) continue;
      const d1 = Math.abs(l1.nx * center.x + l1.ny * center.y + l1.c);
      const d2 = Math.abs(l2.nx * center.x + l2.ny * center.y + l2.c);
      const d3 = Math.abs(l3.nx * center.x + l3.ny * center.y + l3.c);
      if (d1 < 0.5 || d1 > 1e8) continue;
      if (Math.abs(d1 - d2) > 1e-2 || Math.abs(d1 - d3) > 1e-2) continue;

      const fA = projectPointToSegment(center, lineA.p1, lineA.p2).point;
      const fB = projectPointToSegment(center, lineB.p1, lineB.p2).point;
      const fC = projectPointToSegment(center, lineC.p1, lineC.p2).point;
      const score =
        dist2D(fA, hintA) + dist2D(fB, hintB) + dist2D(fC, hintC);
      candidates.push({ center, radius: d1, score });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.score - b.score);
  return {
    center: roundPt(candidates[0].center),
    radius: round2(candidates[0].radius),
  };
}

// ============================================================================
// B. 円弧作図ソルバー（3点通過 / 始点+中心+終点 / 始点+終点+半径）
// ============================================================================

export function computeArcThreePoints(
  pStart: Point2D,
  pThrough: Point2D,
  pEnd: Point2D
): { center: Point2D; radius: number; startAngle: number; endAngle: number } | null {
  const circ = computeCircleThreePoints(pStart, pThrough, pEnd);
  if (!circ) return null;
  const { center, radius } = circ;
  const a1 = Math.atan2(pStart.y - center.y, pStart.x - center.x);
  const a2 = Math.atan2(pThrough.y - center.y, pThrough.x - center.x);
  const a3 = Math.atan2(pEnd.y - center.y, pEnd.x - center.x);

  const twoPi = Math.PI * 2;
  const ccw12 = (((a2 - a1) % twoPi) + twoPi) % twoPi;
  const ccw13 = (((a3 - a1) % twoPi) + twoPi) % twoPi;

  if (ccw12 <= ccw13) {
    return { center, radius, startAngle: a1, endAngle: a3 };
  }
  return { center, radius, startAngle: a3, endAngle: a1 };
}

export function computeArcStartCenterEnd(
  pStart: Point2D,
  center: Point2D,
  pEndDir: Point2D
): { center: Point2D; radius: number; startAngle: number; endAngle: number } | null {
  const radius = dist2D(center, pStart);
  if (radius < 1 || dist2D(center, pEndDir) < 1e-3) return null;
  const startAngle = Math.atan2(pStart.y - center.y, pStart.x - center.x);
  const endAngle = Math.atan2(pEndDir.y - center.y, pEndDir.x - center.x);
  return {
    center: roundPt(center),
    radius: round2(radius),
    startAngle,
    endAngle,
  };
}

export function computeArcStartEndRadius(
  pStart: Point2D,
  pEnd: Point2D,
  radiusMm: number,
  bulgeSideHint?: Point2D
): { center: Point2D; radius: number; startAngle: number; endAngle: number } | null {
  const chord = dist2D(pStart, pEnd);
  if (chord < 1 || !Number.isFinite(radiusMm) || radiusMm <= 0) return null;
  if (radiusMm + 1e-3 < chord / 2) return null;

  const r = Math.max(chord / 2, radiusMm);
  const mid = { x: (pStart.x + pEnd.x) / 2, y: (pStart.y + pEnd.y) / 2 };
  const ux = (pEnd.x - pStart.x) / chord;
  const uy = (pEnd.y - pStart.y) / chord;
  // Left unit normal to pStart -> pEnd
  const nx = -uy;
  const ny = ux;
  const h = Math.sqrt(Math.max(0, r * r - (chord * chord) / 4));

  // If bulgeSideHint is to the LEFT of pStart -> pEnd, bulge left (center on right = mid - h*n, CCW from pEnd to pStart)
  // Otherwise bulge right (center on left = mid + h*n, CCW from pStart to pEnd)
  const hintCross = bulgeSideHint
    ? (bulgeSideHint.x - pStart.x) * nx + (bulgeSideHint.y - pStart.y) * ny
    : -1;

  if (hintCross > 0) {
    const center = roundPt({ x: mid.x - nx * h, y: mid.y - ny * h });
    return {
      center,
      radius: round2(r),
      startAngle: Math.atan2(pEnd.y - center.y, pEnd.x - center.x),
      endAngle: Math.atan2(pStart.y - center.y, pStart.x - center.x),
    };
  }
  const center = roundPt({ x: mid.x + nx * h, y: mid.y + ny * h });
  return {
    center,
    radius: round2(r),
    startAngle: Math.atan2(pStart.y - center.y, pStart.x - center.x),
    endAngle: Math.atan2(pEnd.y - center.y, pEnd.x - center.x),
  };
}

// ============================================================================
// C. 回転矩形ソルバー
// ============================================================================

export function computeRotatedRectPoints(
  p1: Point2D,
  p2: Point2D,
  pHeight: Point2D
): Point2D[] | null {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const baseLen = Math.hypot(dx, dy);
  if (baseLen < 1) return null;
  const nx = -dy / baseLen;
  const ny = dx / baseLen;
  const hSigned = (pHeight.x - p1.x) * nx + (pHeight.y - p1.y) * ny;
  if (Math.abs(hSigned) < 1) return null;
  return [
    roundPt(p1),
    roundPt(p2),
    roundPt({ x: p2.x + nx * hSigned, y: p2.y + ny * hSigned }),
    roundPt({ x: p1.x + nx * hSigned, y: p1.y + ny * hSigned }),
  ];
}

// ============================================================================
// D. 編集・作図補助（オフセット / フィレット / 面取り / トリム / 延長 / ミラー / 配列複写 / 分解 / 結合）
// ============================================================================

/**
 * 平行オフセット生成（線分・ポリライン・円弧・矩形・円のオフセット）
 */
export function createOffsetEntity(
  source: CadEntity,
  offsetDistMm: number,
  sidePoint: Point2D,
  newId: string,
  targetLayerId?: string
): CadEntity | null {
  if (!Number.isFinite(offsetDistMm) || offsetDistMm <= 0) {
    return null;
  }
  const layerId = targetLayerId || source.layerId;
  if (source.type === "line" || source.type === "gridAxis") {
    const dx = source.p2.x - source.p1.x;
    const dy = source.p2.y - source.p1.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return null;

    let nx = -dy / len;
    let ny = dx / len;
    const toSideX = sidePoint.x - source.p1.x;
    const toSideY = sidePoint.y - source.p1.y;
    if (nx * toSideX + ny * toSideY < 0) {
      nx = -nx;
      ny = -ny;
    }

    return {
      id: newId,
      type: "line",
      layerId,
      color: source.color,
      lineStyle: source.lineStyle,
      lineWidth: source.lineWidth,
      p1: roundPt({
        x: source.p1.x + nx * offsetDistMm,
        y: source.p1.y + ny * offsetDistMm,
      }),
      p2: roundPt({
        x: source.p2.x + nx * offsetDistMm,
        y: source.p2.y + ny * offsetDistMm,
      }),
    };
  }

  if (source.type === "circle") {
    const d = dist2D(sidePoint, source.center);
    const nextR =
      d >= source.radius ? source.radius + offsetDistMm : source.radius - offsetDistMm;
    if (nextR <= 1) return null;
    return {
      ...source,
      id: newId,
      layerId,
      radius: round2(nextR),
    };
  }

  if (source.type === "arc") {
    const d = dist2D(sidePoint, source.center);
    const nextR =
      d >= source.radius ? source.radius + offsetDistMm : source.radius - offsetDistMm;
    if (nextR <= 1) return null;
    return {
      ...source,
      id: newId,
      layerId,
      radius: round2(nextR),
    };
  }

  if (source.type === "rect") {
    const outside =
      sidePoint.x < source.x ||
      sidePoint.x > source.x + source.width ||
      sidePoint.y < source.y ||
      sidePoint.y > source.y + source.height;
    const sign = outside ? 1 : -1;
    const nextW = source.width + 2 * sign * offsetDistMm;
    const nextH = source.height + 2 * sign * offsetDistMm;
    if (nextW <= 2 || nextH <= 2) return null;
    return {
      ...source,
      id: newId,
      layerId,
      x: round2(source.x - sign * offsetDistMm),
      y: round2(source.y - sign * offsetDistMm),
      width: round2(nextW),
      height: round2(nextH),
    };
  }

  if (source.type === "polyline" && source.points.length >= 2) {
    const segs = extractEntitySegments(source);
    if (segs.length === 0) return null;
    // Pick nearest segment to determine left/right offset sign consistently along polyline
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < segs.length; i++) {
      const proj = projectPointToSegment(sidePoint, segs[i].a, segs[i].b);
      if (proj.distance < bestDist) {
        bestDist = proj.distance;
        bestIdx = i;
      }
    }
    const refSeg = segs[bestIdx];
    const rdx = refSeg.b.x - refSeg.a.x;
    const rdy = refSeg.b.y - refSeg.a.y;
    const cross =
      rdx * (sidePoint.y - refSeg.a.y) - rdy * (sidePoint.x - refSeg.a.x);
    const sign = cross >= 0 ? 1 : -1;

    const shiftedSegs = segs
      .map((s) => {
        const dx = s.b.x - s.a.x;
        const dy = s.b.y - s.a.y;
        const len = Math.hypot(dx, dy);
        if (len < 1e-5) return null;
        const nx = (-dy / len) * sign;
        const ny = (dx / len) * sign;
        return {
          a: { x: s.a.x + nx * offsetDistMm, y: s.a.y + ny * offsetDistMm },
          b: { x: s.b.x + nx * offsetDistMm, y: s.b.y + ny * offsetDistMm },
        };
      })
      .filter((s): s is { a: Point2D; b: Point2D } => s !== null);

    if (shiftedSegs.length === 0) return null;
    const outPts: Point2D[] = [];
    const isClosed = Boolean(source.closed && shiftedSegs.length >= 3);

    if (isClosed) {
      for (let i = 0; i < shiftedSegs.length; i++) {
        const prev = shiftedSegs[(i - 1 + shiftedSegs.length) % shiftedSegs.length];
        const curr = shiftedSegs[i];
        const hit = segmentIntersection(prev.a, prev.b, curr.a, curr.b, true);
        outPts.push(roundPt(hit || curr.a));
      }
    } else {
      outPts.push(roundPt(shiftedSegs[0].a));
      for (let i = 1; i < shiftedSegs.length; i++) {
        const hit = segmentIntersection(
          shiftedSegs[i - 1].a,
          shiftedSegs[i - 1].b,
          shiftedSegs[i].a,
          shiftedSegs[i].b,
          true
        );
        outPts.push(roundPt(hit || shiftedSegs[i].a));
      }
      outPts.push(roundPt(shiftedSegs[shiftedSegs.length - 1].b));
    }

    return {
      ...source,
      id: newId,
      layerId,
      points: outPts,
      closed: isClosed,
    };
  }

  return null;
}

function chooseKeptEndpoint(
  line: LineEntity,
  corner: Point2D,
  pickHint?: Point2D
): Point2D {
  if (pickHint) {
    const proj = projectPointToSegment(pickHint, line.p1, line.p2).point;
    const d1 = dist2D(line.p1, corner);
    const d2 = dist2D(line.p2, corner);
    const v1 = { x: line.p1.x - corner.x, y: line.p1.y - corner.y };
    const v2 = { x: line.p2.x - corner.x, y: line.p2.y - corner.y };
    const vp = { x: proj.x - corner.x, y: proj.y - corner.y };
    const dot1 = v1.x * vp.x + v1.y * vp.y;
    const dot2 = v2.x * vp.x + v2.y * vp.y;
    if (dot1 > 1e-3 && dot2 <= 1e-3 && d1 > 1e-3) return line.p1;
    if (dot2 > 1e-3 && dot1 <= 1e-3 && d2 > 1e-3) return line.p2;
  }
  return dist2D(line.p1, corner) >= dist2D(line.p2, corner) ? line.p1 : line.p2;
}

/**
 * フィレット処理（2本の線分の交点でコーナー接続または指定半径Rの円弧フィレットを生成）
 */
export function applyFilletBetweenLines(
  lineA: LineEntity,
  lineB: LineEntity,
  radiusMm: number,
  arcId: string,
  pickHintA?: Point2D,
  pickHintB?: Point2D
): { updatedA: LineEntity; updatedB: LineEntity; filletArc?: ArcEntity } | null {
  const corner = segmentIntersection(
    lineA.p1,
    lineA.p2,
    lineB.p1,
    lineB.p2,
    true
  );
  if (!corner) return null;

  const farA = chooseKeptEndpoint(lineA, corner, pickHintA);
  const farB = chooseKeptEndpoint(lineB, corner, pickHintB);

  if (radiusMm <= 0) {
    return {
      updatedA: { ...lineA, p1: farA, p2: roundPt(corner) },
      updatedB: { ...lineB, p1: farB, p2: roundPt(corner) },
    };
  }

  const lenA = dist2D(farA, corner);
  const lenB = dist2D(farB, corner);
  if (lenA < 1e-3 || lenB < 1e-3) return null;

  const uA = { x: (farA.x - corner.x) / lenA, y: (farA.y - corner.y) / lenA };
  const uB = { x: (farB.x - corner.x) / lenB, y: (farB.y - corner.y) / lenB };

  const dot = Math.max(-0.999, Math.min(0.999, uA.x * uB.x + uA.y * uB.y));
  const halfAngle = Math.acos(dot) / 2;
  if (halfAngle < 0.02) return null;

  const tangentDist = radiusMm / Math.tan(halfAngle);
  if (tangentDist > lenA + 1e-3 || tangentDist > lenB + 1e-3) return null;

  const tanPtA = roundPt({
    x: corner.x + uA.x * tangentDist,
    y: corner.y + uA.y * tangentDist,
  });
  const tanPtB = roundPt({
    x: corner.x + uB.x * tangentDist,
    y: corner.y + uB.y * tangentDist,
  });

  const bisectorLen = Math.hypot(uA.x + uB.x, uA.y + uB.y);
  if (bisectorLen < 1e-5) return null;
  const centerDist = radiusMm / Math.sin(halfAngle);
  const center = roundPt({
    x: corner.x + ((uA.x + uB.x) / bisectorLen) * centerDist,
    y: corner.y + ((uA.y + uB.y) / bisectorLen) * centerDist,
  });

  const angA = Math.atan2(tanPtA.y - center.y, tanPtA.x - center.x);
  const angB = Math.atan2(tanPtB.y - center.y, tanPtB.x - center.x);

  let diff = angB - angA;
  while (diff <= -Math.PI) diff += Math.PI * 2;
  while (diff > Math.PI) diff -= Math.PI * 2;

  const startAngle = diff >= 0 ? angA : angB;
  const endAngle = diff >= 0 ? angB : angA;

  return {
    updatedA: { ...lineA, p1: farA, p2: tanPtA },
    updatedB: { ...lineB, p1: farB, p2: tanPtB },
    filletArc: {
      id: arcId,
      type: "arc",
      layerId: lineA.layerId,
      color: lineA.color,
      lineStyle: lineA.lineStyle,
      lineWidth: lineA.lineWidth,
      center,
      radius: round2(radiusMm),
      startAngle,
      endAngle,
    },
  };
}

/**
 * 面取り処理（C付け: 2本の線分の交点から指定距離 distAMm, distBMm で直線接続）
 */
export function applyChamferBetweenLines(
  lineA: LineEntity,
  lineB: LineEntity,
  distAMm: number,
  distBMm: number,
  chamferId: string,
  pickHintA?: Point2D,
  pickHintB?: Point2D
): { updatedA: LineEntity; updatedB: LineEntity; chamferLine?: LineEntity } | null {
  if (!Number.isFinite(distAMm) || !Number.isFinite(distBMm) || distAMm < 0 || distBMm < 0) {
    return null;
  }
  const corner = segmentIntersection(
    lineA.p1,
    lineA.p2,
    lineB.p1,
    lineB.p2,
    true
  );
  if (!corner) return null;

  const farA = chooseKeptEndpoint(lineA, corner, pickHintA);
  const farB = chooseKeptEndpoint(lineB, corner, pickHintB);

  if (distAMm === 0 && distBMm === 0) {
    return {
      updatedA: { ...lineA, p1: farA, p2: roundPt(corner) },
      updatedB: { ...lineB, p1: farB, p2: roundPt(corner) },
    };
  }

  const lenA = dist2D(farA, corner);
  const lenB = dist2D(farB, corner);
  if (lenA < 1e-3 || lenB < 1e-3) return null;
  if (distAMm > lenA + 1e-3 || distBMm > lenB + 1e-3) return null;

  const ptA = roundPt({
    x: corner.x + ((farA.x - corner.x) / lenA) * distAMm,
    y: corner.y + ((farA.y - corner.y) / lenA) * distAMm,
  });
  const ptB = roundPt({
    x: corner.x + ((farB.x - corner.x) / lenB) * distBMm,
    y: corner.y + ((farB.y - corner.y) / lenB) * distBMm,
  });

  return {
    updatedA: { ...lineA, p1: farA, p2: ptA },
    updatedB: { ...lineB, p1: farB, p2: ptB },
    chamferLine: {
      id: chamferId,
      type: "line",
      layerId: lineA.layerId,
      color: lineA.color,
      lineStyle: lineA.lineStyle,
      lineWidth: lineA.lineWidth,
      p1: ptA,
      p2: ptB,
    },
  };
}

function lineCircleIntersections(
  p1: Point2D,
  p2: Point2D,
  center: Point2D,
  radius: number
): number[] {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const fx = p1.x - center.x;
  const fy = p1.y - center.y;
  const a = dx * dx + dy * dy;
  if (a < 1e-8) return [];
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - radius * radius;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return [];
  const sq = Math.sqrt(Math.max(0, disc));
  return [(-b - sq) / (2 * a), (-b + sq) / (2 * a)];
}

function collectLineBoundaryParameters(
  p1: Point2D,
  p2: Point2D,
  targetId: string,
  boundaries: CadEntity[],
  allowInfiniteRay: boolean
): number[] {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return [];

  const ts: number[] = [];
  for (const other of boundaries) {
    if (other.id === targetId) continue;
    if (other.type === "circle" || other.type === "arc") {
      const candTs = lineCircleIntersections(p1, p2, other.center, other.radius);
      for (const t of candTs) {
        if (!allowInfiniteRay && (t <= 0.001 || t >= 0.999)) continue;
        const pt = { x: p1.x + dx * t, y: p1.y + dy * t };
        if (other.type === "arc") {
          const ang = Math.atan2(pt.y - other.center.y, pt.x - other.center.x);
          if (!isAngleWithinArcSweep(ang, other.startAngle, other.endAngle, 1e-4)) {
            continue;
          }
        }
        ts.push(t);
      }
      continue;
    }

    const segs = extractEntitySegments(other);
    for (const seg of segs) {
      if (!allowInfiniteRay) {
        const hit = segmentIntersection(p1, p2, seg.a, seg.b, false);
        if (hit) {
          const t = ((hit.x - p1.x) * dx + (hit.y - p1.y) * dy) / lenSq;
          if (t > 0.001 && t < 0.999) ts.push(t);
        }
      } else {
        // Ray on target line vs finite boundary segment seg.a..seg.b
        const hit = segmentIntersection(p1, p2, seg.a, seg.b, true);
        if (!hit) continue;
        const sdx = seg.b.x - seg.a.x;
        const sdy = seg.b.y - seg.a.y;
        const sLenSq = sdx * sdx + sdy * sdy;
        if (sLenSq < 1e-6) continue;
        const u = ((hit.x - seg.a.x) * sdx + (hit.y - seg.a.y) * sdy) / sLenSq;
        if (u < -1e-4 || u > 1 + 1e-4) continue;
        const t = ((hit.x - p1.x) * dx + (hit.y - p1.y) * dy) / lenSq;
        ts.push(t);
      }
    }
  }
  return ts;
}

/**
 * トリム処理（クリック箇所を含む線分区間を境界図形群で切断除去）
 */
export function trimLineEntityAtClick(
  target: LineEntity,
  clickPt: Point2D,
  boundaryEntities: CadEntity[]
): LineEntity[] {
  const dx = target.p2.x - target.p1.x;
  const dy = target.p2.y - target.p1.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return [target];

  const cutTs = collectLineBoundaryParameters(
    target.p1,
    target.p2,
    target.id,
    boundaryEntities,
    false
  );
  if (cutTs.length === 0) return [target];

  const tValues = [0, 1, ...cutTs].sort((a, b) => a - b);
  const clickT = projectPointToSegment(clickPt, target.p1, target.p2).t;

  const remaining: LineEntity[] = [];
  for (let i = 0; i < tValues.length - 1; i++) {
    const tA = tValues[i];
    const tB = tValues[i + 1];
    if (tB - tA < 0.001) continue;
    if (clickT >= tA - 1e-4 && clickT <= tB + 1e-4) {
      continue;
    }
    remaining.push({
      ...target,
      id: remaining.length === 0 ? target.id : `${target.id}-tr-${i}-${Date.now()}`,
      p1: roundPt({
        x: target.p1.x + dx * tA,
        y: target.p1.y + dy * tA,
      }),
      p2: roundPt({
        x: target.p1.x + dx * tB,
        y: target.p1.y + dy * tB,
      }),
    });
  }

  return remaining;
}

/**
 * 延長処理（クリックに近い側の線分端点を最も手前の境界図形まで延長）
 */
export function extendLineEntityAtClick(
  target: LineEntity,
  clickPt: Point2D,
  boundaryEntities: CadEntity[]
): LineEntity | null {
  const extendP2 =
    dist2D(clickPt, target.p2) <= dist2D(clickPt, target.p1);
  const start = extendP2 ? target.p1 : target.p2;
  const end = extendP2 ? target.p2 : target.p1;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (Math.hypot(dx, dy) < 1e-4) return null;

  const ts = collectLineBoundaryParameters(
    start,
    end,
    target.id,
    boundaryEntities,
    true
  ).filter((t) => t > 1.0005);

  if (ts.length === 0) return null;
  const minT = Math.min(...ts);
  const extendedEnd = roundPt({
    x: start.x + dx * minT,
    y: start.y + dy * minT,
  });

  return extendP2
    ? { ...target, p2: extendedEnd }
    : { ...target, p1: extendedEnd };
}

export function reflectPointAcrossAxis(
  pt: Point2D,
  axisA: Point2D,
  axisB: Point2D
): Point2D {
  const dx = axisB.x - axisA.x;
  const dy = axisB.y - axisA.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-8) return { ...pt };
  const t = ((pt.x - axisA.x) * dx + (pt.y - axisA.y) * dy) / lenSq;
  const projX = axisA.x + t * dx;
  const projY = axisA.y + t * dy;
  return roundPt({
    x: 2 * projX - pt.x,
    y: 2 * projY - pt.y,
  });
}

/**
 * ミラー（鏡像）変換: 任意の対称軸 (axisA, axisB) に対して図形を反転する
 */
export function mirrorEntityAcrossAxis(
  ent: CadEntity,
  axisA: Point2D,
  axisB: Point2D,
  newId: string
): CadEntity {
  const axisAngle = Math.atan2(axisB.y - axisA.y, axisB.x - axisA.x);
  const reflectAngle = (ang: number) => 2 * axisAngle - ang;
  const isAxisAligned =
    Math.abs(axisB.x - axisA.x) < 1e-5 || Math.abs(axisB.y - axisA.y) < 1e-5;

  switch (ent.type) {
    case "line":
    case "gridAxis":
      return {
        ...ent,
        id: newId,
        p1: reflectPointAcrossAxis(ent.p1, axisA, axisB),
        p2: reflectPointAcrossAxis(ent.p2, axisA, axisB),
      };
    case "dimension":
      return {
        ...ent,
        id: newId,
        p1: reflectPointAcrossAxis(ent.p1, axisA, axisB),
        p2: reflectPointAcrossAxis(ent.p2, axisA, axisB),
        offset: -ent.offset,
      };
    case "polyline":
      return {
        ...ent,
        id: newId,
        points: ent.points.map((p) => reflectPointAcrossAxis(p, axisA, axisB)),
      };
    case "rect": {
      const corners = [
        { x: ent.x, y: ent.y },
        { x: ent.x + ent.width, y: ent.y },
        { x: ent.x + ent.width, y: ent.y + ent.height },
        { x: ent.x, y: ent.y + ent.height },
      ].map((c) => reflectPointAcrossAxis(c, axisA, axisB));
      if (isAxisAligned) {
        const xs = corners.map((c) => c.x);
        const ys = corners.map((c) => c.y);
        const minX = Math.min(...xs);
        const minY = Math.min(...ys);
        return {
          ...ent,
          id: newId,
          x: minX,
          y: minY,
          width: round2(Math.max(...xs) - minX),
          height: round2(Math.max(...ys) - minY),
        };
      }
      return {
        id: newId,
        type: "polyline",
        layerId: ent.layerId,
        color: ent.color,
        lineStyle: ent.lineStyle,
        lineWidth: ent.lineWidth,
        points: corners,
        closed: true,
      };
    }
    case "cloud":
    case "hatch": {
      const c1 = reflectPointAcrossAxis({ x: ent.x, y: ent.y }, axisA, axisB);
      const c2 = reflectPointAcrossAxis(
        { x: ent.x + ent.width, y: ent.y + ent.height },
        axisA,
        axisB
      );
      return {
        ...ent,
        id: newId,
        x: Math.min(c1.x, c2.x),
        y: Math.min(c1.y, c2.y),
        width: round2(Math.abs(c2.x - c1.x) || ent.width),
        height: round2(Math.abs(c2.y - c1.y) || ent.height),
      };
    }
    case "circle":
      return {
        ...ent,
        id: newId,
        center: reflectPointAcrossAxis(ent.center, axisA, axisB),
      };
    case "polygon": {
      const axisDeg = (axisAngle * 180) / Math.PI;
      return {
        ...ent,
        id: newId,
        center: reflectPointAcrossAxis(ent.center, axisA, axisB),
        rotation: round2(2 * axisDeg - (ent.rotation || 0)),
      };
    }
    case "arc": {
      // Reflection reverses orientation, so swap reflected start & end to keep CCW sweep
      const sweep = normalizePositiveArcSweep(ent.startAngle, ent.endAngle);
      const rStart = reflectAngle(ent.startAngle);
      const rEnd = reflectAngle(ent.startAngle + sweep);
      return {
        ...ent,
        id: newId,
        center: reflectPointAcrossAxis(ent.center, axisA, axisB),
        startAngle: rEnd,
        endAngle: rStart,
      };
    }
    case "leader":
      return {
        ...ent,
        id: newId,
        arrowTip: reflectPointAcrossAxis(ent.arrowTip, axisA, axisB),
        elbow: reflectPointAcrossAxis(ent.elbow, axisA, axisB),
        landing: reflectPointAcrossAxis(ent.landing, axisA, axisB),
      };
    case "text":
      return {
        ...ent,
        id: newId,
        position: reflectPointAcrossAxis(ent.position, axisA, axisB),
      };
    case "image": {
      const c1 = reflectPointAcrossAxis({ x: ent.x, y: ent.y }, axisA, axisB);
      const c2 = reflectPointAcrossAxis(
        { x: ent.x + ent.width, y: ent.y + ent.height },
        axisA,
        axisB
      );
      return {
        ...ent,
        id: newId,
        x: Math.min(c1.x, c2.x),
        y: Math.min(c1.y, c2.y),
        width: Math.abs(c2.x - c1.x),
        height: Math.abs(c2.y - c1.y),
      };
    }
  }
}

/**
 * 矩形配列複写（行数 × 列数 × 行間隔 × 列間隔。元の (0,0) は除外して新規複写分のみ返す）
 */
export function createRectangularArray(
  sources: CadEntity[],
  opts: {
    rows: number;
    cols: number;
    rowSpacingMm: number;
    colSpacingMm: number;
  },
  idPrefix: string
): CadEntity[] {
  const rows = Math.max(1, Math.min(100, Math.floor(opts.rows)));
  const cols = Math.max(1, Math.min(100, Math.floor(opts.cols)));
  if (sources.length === 0 || (rows === 1 && cols === 1)) return [];

  const out: CadEntity[] = [];
  let seq = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r === 0 && c === 0) continue;
      const dx = round2(c * opts.colSpacingMm);
      const dy = round2(r * opts.rowSpacingMm);
      for (const src of sources) {
        out.push({
          ...translateEntity(src, dx, dy),
          id: `${idPrefix}-${seq++}`,
        });
      }
    }
  }
  return out;
}

/**
 * 円形配列複写（中心 × 総個数 × 全体角度。元の i=0 は除外して新規複写分のみ返す）
 */
export function createPolarArray(
  sources: CadEntity[],
  opts: {
    center: Point2D;
    count: number;
    totalAngleDeg?: number;
    rotateItems?: boolean;
  },
  idPrefix: string
): CadEntity[] {
  const count = Math.max(2, Math.min(360, Math.floor(opts.count)));
  if (sources.length === 0) return [];
  const totalDeg = opts.totalAngleDeg ?? 360;
  const isFullCircle = Math.abs(Math.abs(totalDeg) - 360) < 1e-3;
  const stepDeg = isFullCircle ? totalDeg / count : totalDeg / (count - 1);
  const rotateItems = opts.rotateItems !== false;

  const out: CadEntity[] = [];
  let seq = 0;
  for (let i = 1; i < count; i++) {
    const ang = stepDeg * i;
    for (const src of sources) {
      if (rotateItems) {
        out.push({
          ...rotateEntity(src, opts.center, ang),
          id: `${idPrefix}-${seq++}`,
        });
      } else {
        const bb = getEntityBoundingBox(src);
        const cx = (bb.minX + bb.maxX) / 2;
        const cy = (bb.minY + bb.maxY) / 2;
        const rad = (ang * Math.PI) / 180;
        const rx =
          opts.center.x +
          (cx - opts.center.x) * Math.cos(rad) -
          (cy - opts.center.y) * Math.sin(rad);
        const ry =
          opts.center.y +
          (cx - opts.center.x) * Math.sin(rad) +
          (cy - opts.center.y) * Math.cos(rad);
        out.push({
          ...translateEntity(src, round2(rx - cx), round2(ry - cy)),
          id: `${idPrefix}-${seq++}`,
        });
      }
    }
  }
  return out;
}

/**
 * 分解（Explode）: 矩形・ポリライン・正多角形を個別線分（LineEntity）へ分解する
 */
export function explodeEntities(
  entities: CadEntity[],
  idPrefix: string
): { result: CadEntity[]; explodedCount: number; generatedCount: number } {
  const result: CadEntity[] = [];
  let explodedCount = 0;
  let generatedCount = 0;
  let seq = 0;

  for (const ent of entities) {
    if (ent.type === "rect" || ent.type === "polyline" || ent.type === "polygon") {
      const segs =
        ent.type === "polygon"
          ? getPolygonVertices(ent).map((pt, i, arr) => ({
              a: pt,
              b: arr[(i + 1) % arr.length],
            }))
          : extractEntitySegments(ent);
      if (segs.length > 0) {
        explodedCount += 1;
        for (const s of segs) {
          if (dist2D(s.a, s.b) < 1e-4) continue;
          generatedCount += 1;
          result.push({
            id: `${idPrefix}-${seq++}`,
            type: "line",
            layerId: ent.layerId,
            color: ent.color,
            lineStyle: ent.lineStyle,
            lineWidth: ent.lineWidth,
            p1: roundPt(s.a),
            p2: roundPt(s.b),
          });
        }
        continue;
      }
    }
    result.push(ent);
  }

  return { result, explodedCount, generatedCount };
}

/**
 * 結合（Join）: 端点が一致する線分・開いたポリラインを連結してポリラインへ統合する
 */
export function joinEntitiesToPolylines(
  candidates: CadEntity[],
  idPrefix: string,
  toleranceMm = 1.0
): { polylines: PolylineEntity[]; consumedIds: Set<string> } {
  interface ChainItem {
    id: string;
    pts: Point2D[];
    template: CadEntity;
    sourceIds: string[];
  }

  const pool: ChainItem[] = [];
  for (const ent of candidates) {
    if (ent.type === "line") {
      if (dist2D(ent.p1, ent.p2) >= 1e-4) {
        pool.push({
          id: ent.id,
          pts: [ent.p1, ent.p2],
          template: ent,
          sourceIds: [ent.id],
        });
      }
    } else if (ent.type === "polyline" && !ent.closed && ent.points.length >= 2) {
      pool.push({
        id: ent.id,
        pts: [...ent.points],
        template: ent,
        sourceIds: [ent.id],
      });
    }
  }

  const used = new Array<boolean>(pool.length).fill(false);
  const polylines: PolylineEntity[] = [];
  const consumedIds = new Set<string>();
  let seq = 0;

  for (let i = 0; i < pool.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    let pts = [...pool[i].pts];
    const sourceIds = [...pool[i].sourceIds];
    const tpl = pool[i].template;

    let merged = true;
    while (merged) {
      merged = false;
      const head = pts[0];
      const tail = pts[pts.length - 1];
      for (let j = 0; j < pool.length; j++) {
        if (used[j]) continue;
        const other = pool[j].pts;
        const oHead = other[0];
        const oTail = other[other.length - 1];

        if (dist2D(tail, oHead) <= toleranceMm) {
          pts = [...pts, ...other.slice(1)];
        } else if (dist2D(tail, oTail) <= toleranceMm) {
          pts = [...pts, ...[...other].reverse().slice(1)];
        } else if (dist2D(head, oTail) <= toleranceMm) {
          pts = [...other.slice(0, -1), ...pts];
        } else if (dist2D(head, oHead) <= toleranceMm) {
          pts = [...[...other].reverse().slice(0, -1), ...pts];
        } else {
          continue;
        }
        used[j] = true;
        sourceIds.push(...pool[j].sourceIds);
        merged = true;
        break;
      }
    }

    if (sourceIds.length >= 2) {
      let closed = false;
      if (pts.length >= 4 && dist2D(pts[0], pts[pts.length - 1]) <= toleranceMm) {
        closed = true;
        pts = pts.slice(0, -1);
      }
      for (const sid of sourceIds) consumedIds.add(sid);
      polylines.push({
        id: `${idPrefix}-${seq++}`,
        type: "polyline",
        layerId: tpl.layerId,
        color: tpl.color,
        lineStyle: tpl.lineStyle,
        lineWidth: tpl.lineWidth,
        points: pts.map(roundPt),
        closed,
      });
    }
  }

  return { polylines, consumedIds };
}

/**
 * 包絡処理（躯体壁の十字・T字交差部における内部交差線の一括中抜き整理）
 */
export function applyWallEnvelopeClean(
  selectedLines: LineEntity[]
): LineEntity[] {
  if (selectedLines.length < 3) return selectedLines;

  const horiz = selectedLines.filter(
    (l) => Math.abs(l.p2.x - l.p1.x) >= Math.abs(l.p2.y - l.p1.y)
  );
  const vert = selectedLines.filter(
    (l) => Math.abs(l.p2.x - l.p1.x) < Math.abs(l.p2.y - l.p1.y)
  );

  if (horiz.length < 2 || vert.length < 2) {
    return selectedLines;
  }

  const hYs = horiz.flatMap((l) => [l.p1.y, l.p2.y]);
  const minHY = Math.min(...hYs);
  const maxHY = Math.max(...hYs);

  const vXs = vert.flatMap((l) => [l.p1.x, l.p2.x]);
  const minVX = Math.min(...vXs);
  const maxVX = Math.max(...vXs);

  const out: LineEntity[] = [];

  const splitOutOverlapInterval = (
    line: LineEntity,
    isHoriz: boolean,
    bandMin: number,
    bandMax: number
  ) => {
    if (isHoriz) {
      const x1 = Math.min(line.p1.x, line.p2.x);
      const x2 = Math.max(line.p1.x, line.p2.x);
      const y = (line.p1.y + line.p2.y) / 2;
      if (x2 <= bandMin || x1 >= bandMax) {
        out.push(line);
        return;
      }
      if (x1 < bandMin - 1) {
        out.push({
          ...line,
          id: `${line.id}-envL`,
          p1: { x: x1, y },
          p2: { x: bandMin, y },
        });
      }
      if (x2 > bandMax + 1) {
        out.push({
          ...line,
          id: `${line.id}-envR`,
          p1: { x: bandMax, y },
          p2: { x: x2, y },
        });
      }
    } else {
      const y1 = Math.min(line.p1.y, line.p2.y);
      const y2 = Math.max(line.p1.y, line.p2.y);
      const x = (line.p1.x + line.p2.x) / 2;
      if (y2 <= bandMin || y1 >= bandMax) {
        out.push(line);
        return;
      }
      if (y1 < bandMin - 1) {
        out.push({
          ...line,
          id: `${line.id}-envB`,
          p1: { x, y: y1 },
          p2: { x, y: bandMin },
        });
      }
      if (y2 > bandMax + 1) {
        out.push({
          ...line,
          id: `${line.id}-envT`,
          p1: { x, y: bandMax },
          p2: { x, y: y2 },
        });
      }
    }
  };

  for (const hl of horiz) {
    splitOutOverlapInterval(hl, true, minVX, maxVX);
  }
  for (const vl of vert) {
    splitOutOverlapInterval(vl, false, minHY, maxHY);
  }
  return out;
}

/**
 * 選択要素群の整列（アライン: 左揃え / 右揃え / 上揃え / 下揃え / 中央揃え）
 */
export function alignEntities(
  entities: CadEntity[],
  mode: "left" | "right" | "top" | "bottom" | "centerX" | "centerY"
): CadEntity[] {
  if (entities.length < 2) return entities;
  const boxes = entities.map((e) => ({ ent: e, bb: getEntityBoundingBox(e) }));

  const globalMinX = Math.min(...boxes.map((b) => b.bb.minX));
  const globalMaxX = Math.max(...boxes.map((b) => b.bb.maxX));
  const globalMinY = Math.min(...boxes.map((b) => b.bb.minY));
  const globalMaxY = Math.max(...boxes.map((b) => b.bb.maxY));
  const globalCenterX = (globalMinX + globalMaxX) / 2;
  const globalCenterY = (globalMinY + globalMaxY) / 2;

  return boxes.map(({ ent, bb }) => {
    let dx = 0;
    let dy = 0;
    if (mode === "left") dx = globalMinX - bb.minX;
    else if (mode === "right") dx = globalMaxX - bb.maxX;
    else if (mode === "bottom") dy = globalMinY - bb.minY;
    else if (mode === "top") dy = globalMaxY - bb.maxY;
    else if (mode === "centerX") dx = globalCenterX - (bb.minX + bb.maxX) / 2;
    else if (mode === "centerY") dy = globalCenterY - (bb.minY + bb.maxY) / 2;
    return translateEntity(ent, dx, dy);
  });
}

// Re-export CircleEntity for callers
export type { CircleEntity };
