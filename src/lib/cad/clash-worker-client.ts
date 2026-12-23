import {
  detectModelClashes,
  type ModelClashItem,
  type Scene25D,
} from "./model-25d";

/**
 * クライアント完結の Web Worker 干渉チェック実行エンジン（サーバーCPU・メモリ消費ゼロ）
 * ブラウザ側スレッドで OBB / 円柱 SAT 交差判定を実行し、メインUIスレッドのブロッキングを防ぐ。
 */
const WORKER_SOURCE = `
const DISC_LABELS = {
  ARCHITECTURAL: "意匠",
  STRUCTURAL: "構造",
  ELECTRICAL: "電気",
  MECHANICAL: "機械",
  GROUND: "地盤基礎",
  OTHER: "その他"
};

function getBoxCorners2D(b) {
  const hw = b.length / 2;
  const hh = b.width / 2;
  const c = Math.cos(b.angleRad);
  const s = Math.sin(b.angleRad);
  return [
    { x: b.cx + (-hw * c - -hh * s), y: b.cy + (-hw * s + -hh * c) },
    { x: b.cx + (hw * c - -hh * s), y: b.cy + (hw * s + -hh * c) },
    { x: b.cx + (hw * c - hh * s), y: b.cy + (hw * s + hh * c) },
    { x: b.cx + (-hw * c - hh * s), y: b.cy + (-hw * s + hh * c) }
  ];
}

function obbOverlap2D(a, b) {
  if (a.isCylinder && b.isCylinder) {
    const rSum = (a.radius || a.width / 2) + (b.radius || b.width / 2);
    return Math.hypot(a.cx - b.cx, a.cy - b.cy) < rSum;
  }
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
    return Math.hypot(lx - clampedX, ly - clampedY) < (cyl.radius || cyl.width / 2);
  }
  const ca = getBoxCorners2D(a);
  const cb = getBoxCorners2D(b);
  const axes = [
    { x: Math.cos(a.angleRad), y: Math.sin(a.angleRad) },
    { x: -Math.sin(a.angleRad), y: Math.cos(a.angleRad) },
    { x: Math.cos(b.angleRad), y: Math.sin(b.angleRad) },
    { x: -Math.sin(b.angleRad), y: Math.cos(b.angleRad) }
  ];
  for (const axis of axes) {
    let minA = Infinity, maxA = -Infinity;
    for (const p of ca) {
      const proj = p.x * axis.x + p.y * axis.y;
      if (proj < minA) minA = proj;
      if (proj > maxA) maxA = proj;
    }
    let minB = Infinity, maxB = -Infinity;
    for (const p of cb) {
      const proj = p.x * axis.x + p.y * axis.y;
      if (proj < minB) minB = proj;
      if (proj > maxB) maxB = proj;
    }
    if (maxA <= minB + 1 || maxB <= minA + 1) return false;
  }
  return true;
}

self.onmessage = function(ev) {
  const { jobId, boxes } = ev.data;
  const rawClashes = [];
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i];
    for (let j = i + 1; j < boxes.length; j++) {
      const b = boxes[j];
      if (a.isInterpolated || b.isInterpolated) continue;
      if (a.discipline === b.discipline || a.drawingId === b.drawingId) continue;
      const overlapZMin = Math.max(a.zMin, b.zMin);
      const overlapZMax = Math.min(a.zMax, b.zMax);
      const overlapZMm = overlapZMax - overlapZMin;
      if (overlapZMm <= 1) continue;
      const oMinX = Math.max(a.aabb2D.minX, b.aabb2D.minX);
      const oMaxX = Math.min(a.aabb2D.maxX, b.aabb2D.maxX);
      const oMinY = Math.max(a.aabb2D.minY, b.aabb2D.minY);
      const oMaxY = Math.min(a.aabb2D.maxY, b.aabb2D.maxY);
      if (oMaxX <= oMinX + 1 || oMaxY <= oMinY + 1) continue;
      if (!obbOverlap2D(a, b)) continue;

      const cx = (oMinX + oMaxX) / 2;
      const cy = (oMinY + oMaxY) / 2;
      const cz = (overlapZMin + overlapZMax) / 2;
      const spanX = Math.min(900, Math.max(240, oMaxX - oMinX));
      const spanY = Math.min(900, Math.max(240, oMaxY - oMinY));
      const labelA = DISC_LABELS[a.discipline] || "その他";
      const labelB = DISC_LABELS[b.discipline] || "その他";
      const severity = (
        overlapZMm >= 200 ||
        (a.discipline === "STRUCTURAL" && (b.discipline === "MECHANICAL" || b.discipline === "ELECTRICAL")) ||
        (b.discipline === "STRUCTURAL" && (a.discipline === "MECHANICAL" || a.discipline === "ELECTRICAL")) ||
        a.discipline === "GROUND" || b.discipline === "GROUND"
      ) ? "HIGH" : "MEDIUM";

      rawClashes.push({
        id: "clash-" + a.id + "-" + b.id,
        x: Math.round(cx),
        y: Math.round(cy),
        z: Math.round(cz),
        bbox: {
          minX: cx - spanX / 2,
          maxX: cx + spanX / 2,
          minY: cy - spanY / 2,
          maxY: cy + spanY / 2,
          minZ: overlapZMin,
          maxZ: overlapZMax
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
        summary: labelA + "（" + a.drawingTitle + "）と " + labelB + "（" + b.drawingTitle + "）が Z重複 " + Math.round(overlapZMm) + "mm"
      });
    }
  }
  rawClashes.sort((a, b) => a.severity !== b.severity ? (a.severity === "HIGH" ? -1 : 1) : b.overlapZMm - a.overlapZMm);
  const clustered = [];
  for (const item of rawClashes) {
    const near = clustered.some(ex =>
      ((ex.drawingIdA === item.drawingIdA && ex.drawingIdB === item.drawingIdB) ||
       (ex.drawingIdA === item.drawingIdB && ex.drawingIdB === item.drawingIdA)) &&
      Math.hypot(ex.x - item.x, ex.y - item.y, ex.z - item.z) < 650
    );
    if (!near) {
      clustered.push(Object.assign({}, item, { index: clustered.length + 1 }));
      if (clustered.length >= 100) break;
    }
  }
  self.postMessage({ jobId, clashes: clustered });
};
`;

let sharedWorker: Worker | null = null;
let nextJobId = 1;
const pendingJobs = new Map<number, (clashes: ModelClashItem[]) => void>();

function getOrCreateClashWorker(): Worker | null {
  if (typeof window === "undefined" || typeof Worker === "undefined") {
    return null;
  }
  if (sharedWorker) return sharedWorker;
  try {
    const blob = new Blob([WORKER_SOURCE], { type: "application/javascript" });
    const url = URL.createObjectURL(blob);
    sharedWorker = new Worker(url);
    sharedWorker.onmessage = (ev: MessageEvent<{ jobId: number; clashes: ModelClashItem[] }>) => {
      const cb = pendingJobs.get(ev.data.jobId);
      if (cb) {
        pendingJobs.delete(ev.data.jobId);
        cb(ev.data.clashes);
      }
    };
    return sharedWorker;
  } catch {
    return null;
  }
}

export function runClashCheckInWorker(scene: Scene25D): Promise<ModelClashItem[]> {
  if (scene.boxes.length === 0) {
    return Promise.resolve([]);
  }
  const worker = getOrCreateClashWorker();
  if (!worker) {
    return Promise.resolve(detectModelClashes(scene));
  }
  return new Promise((resolve) => {
    const jobId = nextJobId++;
    pendingJobs.set(jobId, resolve);
    worker.postMessage({ jobId, boxes: scene.boxes });
  });
}
