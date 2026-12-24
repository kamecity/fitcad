import type { CadEntity, LineEntity, Point2D } from "./types";
import {
  dist2D,
  extractEntitySegments,
  getEntityBoundingBox,
  projectPointToSegment,
  segmentIntersection,
  translateEntity,
} from "./geometry";

/**
 * 平行オフセット生成（線分・矩形・円のオフセット）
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

    // Unit normal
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
      p1: {
        x: Math.round((source.p1.x + nx * offsetDistMm) * 100) / 100,
        y: Math.round((source.p1.y + ny * offsetDistMm) * 100) / 100,
      },
      p2: {
        x: Math.round((source.p2.x + nx * offsetDistMm) * 100) / 100,
        y: Math.round((source.p2.y + ny * offsetDistMm) * 100) / 100,
      },
    };
  }

  if (source.type === "circle") {
    const d = dist2D(sidePoint, source.center);
    const nextR =
      d >= source.radius
        ? source.radius + offsetDistMm
        : Math.max(10, source.radius - offsetDistMm);
    return {
      ...source,
      id: newId,
      layerId,
      radius: Math.round(nextR * 100) / 100,
    };
  }

  if (source.type === "rect") {
    const cx = source.x + source.width / 2;
    const cy = source.y + source.height / 2;
    const outside =
      Math.abs(sidePoint.x - cx) > source.width / 2 ||
      Math.abs(sidePoint.y - cy) > source.height / 2;
    const sign = outside ? 1 : -1;
    const nextW = Math.max(20, source.width + 2 * sign * offsetDistMm);
    const nextH = Math.max(20, source.height + 2 * sign * offsetDistMm);
    return {
      ...source,
      id: newId,
      layerId,
      x: source.x - sign * offsetDistMm,
      y: source.y - sign * offsetDistMm,
      width: nextW,
      height: nextH,
    };
  }

  return null;
}

/**
 * トリム処理（クリック箇所を含む線分区間を他の全交差要素で切断除去）
 */
export function trimLineEntityAtClick(
  target: LineEntity,
  clickPt: Point2D,
  allEntities: CadEntity[]
): LineEntity[] {
  const dx = target.p2.x - target.p1.x;
  const dy = target.p2.y - target.p1.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return [target];

  const tValues: number[] = [0, 1];

  for (const other of allEntities) {
    if (other.id === target.id) continue;
    const segs = extractEntitySegments(other);
    for (const seg of segs) {
      const hit = segmentIntersection(target.p1, target.p2, seg.a, seg.b);
      if (hit) {
        const t = ((hit.x - target.p1.x) * dx + (hit.y - target.p1.y) * dy) / lenSq;
        if (t > 0.001 && t < 0.999) {
          tValues.push(t);
        }
      }
    }
  }

  if (tValues.length <= 2) {
    // No crossing boundaries -> keeps original
    return [target];
  }

  tValues.sort((a, b) => a - b);
  const projClick = projectPointToSegment(clickPt, target.p1, target.p2);
  const clickT = projClick.t;

  const remaining: LineEntity[] = [];
  for (let i = 0; i < tValues.length - 1; i++) {
    const tA = tValues[i];
    const tB = tValues[i + 1];
    if (tB - tA < 0.001) continue;
    // Skip the sub-segment clicked by user
    if (clickT >= tA - 1e-4 && clickT <= tB + 1e-4) {
      continue;
    }
    remaining.push({
      ...target,
      id: i === 0 ? target.id : `${target.id}-tr-${i}-${Date.now()}`,
      p1: {
        x: Math.round((target.p1.x + dx * tA) * 100) / 100,
        y: Math.round((target.p1.y + dy * tA) * 100) / 100,
      },
      p2: {
        x: Math.round((target.p1.x + dx * tB) * 100) / 100,
        y: Math.round((target.p1.y + dy * tB) * 100) / 100,
      },
    });
  }

  return remaining;
}

/**
 * フィレット処理（2本の線分の交点でコーナー接続または指定半径Rの円弧フィレットを生成）
 */
export function applyFilletBetweenLines(
  lineA: LineEntity,
  lineB: LineEntity,
  radiusMm: number,
  arcId: string
): { updatedA: LineEntity; updatedB: LineEntity; filletArc?: CadEntity } | null {
  const corner = segmentIntersection(
    lineA.p1,
    lineA.p2,
    lineB.p1,
    lineB.p2,
    true
  );
  if (!corner) return null;

  // Determine far endpoints of A and B relative to corner
  const farA =
    dist2D(lineA.p1, corner) >= dist2D(lineA.p2, corner)
      ? lineA.p1
      : lineA.p2;
  const farB =
    dist2D(lineB.p1, corner) >= dist2D(lineB.p2, corner)
      ? lineB.p1
      : lineB.p2;

  if (radiusMm <= 0) {
    // R=0 Corner Trim/Extend
    return {
      updatedA: { ...lineA, p1: farA, p2: corner },
      updatedB: { ...lineB, p1: farB, p2: corner },
    };
  }

  // Unit vectors from corner toward farA and farB
  const lenA = dist2D(farA, corner);
  const lenB = dist2D(farB, corner);
  if (lenA < 1e-3 || lenB < 1e-3) return null;

  const uA = { x: (farA.x - corner.x) / lenA, y: (farA.y - corner.y) / lenA };
  const uB = { x: (farB.x - corner.x) / lenB, y: (farB.y - corner.y) / lenB };

  const dot = Math.max(-0.999, Math.min(0.999, uA.x * uB.x + uA.y * uB.y));
  const halfAngle = Math.acos(dot) / 2;
  if (halfAngle < 0.05) return null;

  const tangentDist = radiusMm / Math.tan(halfAngle);
  if (tangentDist > lenA || tangentDist > lenB) return null;

  const tanPtA = {
    x: corner.x + uA.x * tangentDist,
    y: corner.y + uA.y * tangentDist,
  };
  const tanPtB = {
    x: corner.x + uB.x * tangentDist,
    y: corner.y + uB.y * tangentDist,
  };

  const bisectorLen = Math.hypot(uA.x + uB.x, uA.y + uB.y);
  if (bisectorLen < 1e-5) return null;
  const centerDist = radiusMm / Math.sin(halfAngle);
  const center = {
    x: corner.x + ((uA.x + uB.x) / bisectorLen) * centerDist,
    y: corner.y + ((uA.y + uB.y) / bisectorLen) * centerDist,
  };

  const angA = Math.atan2(tanPtA.y - center.y, tanPtA.x - center.x);
  const angB = Math.atan2(tanPtB.y - center.y, tanPtB.x - center.x);

  // Choose shorter CCW sweep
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
      lineStyle: "BYLAYER",
      lineWidth: lineA.lineWidth,
      center,
      radius: radiusMm,
      startAngle,
      endAngle,
    },
  };
}

/**
 * 包絡処理（躯体壁の十字・T字交差部における内部交差線の一括中抜き整理）
 * 選択された平行二重線同士の交差内部にある線分区間を自動でトリム中抜きする
 */
export function applyWallEnvelopeClean(
  selectedLines: LineEntity[]
): LineEntity[] {
  if (selectedLines.length < 3) return selectedLines;

  // Separate roughly horizontal vs vertical lines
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
