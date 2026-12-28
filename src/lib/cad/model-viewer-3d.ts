import {
  drawTeardropPin,
  hitTestTeardropPinScreen,
  type CommentDisplayMode,
} from "./renderer";
import type {
  Box3DPrimitive,
  Bounds3D,
  ModelClashItem,
  NonOrthoAnnotation3D,
  PlanSheet3DPrimitive,
  Scene25D,
  Vec3,
  VerticalPlanePrimitive,
} from "./model-25d";

export interface Camera3D {
  yaw: number; // radians around Z axis
  pitch: number; // radians elevation angle (-1.45 .. 1.45)
  dist: number; // distance from target in mm
  targetX: number;
  targetY: number;
  targetZ: number;
}

export interface SpatialCommentOverlayItem {
  id: string;
  pinNo: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  body: string;
  status: "OPEN" | "ANSWERED" | "RESOLVED";
  authorName: string;
  replyCount: number;
  cameraYaw: number;
  cameraPitch: number;
  cameraDist: number;
  cameraTargetX: number;
  cameraTargetY: number;
  cameraTargetZ: number;
}

export interface ProjectedPoint {
  sx: number;
  sy: number;
  depth: number;
  visible: boolean;
}

interface CameraBasis {
  pos: Vec3;
  right: Vec3;
  up: Vec3;
  forward: Vec3;
  focalPx: number;
}

function getCameraBasis(cam: Camera3D, width: number, height: number): CameraBasis {
  const cosP = Math.cos(cam.pitch);
  const sinP = Math.sin(cam.pitch);
  const cosY = Math.cos(cam.yaw);
  const sinY = Math.sin(cam.yaw);

  const pos: Vec3 = {
    x: cam.targetX + cam.dist * cosP * cosY,
    y: cam.targetY + cam.dist * cosP * sinY,
    z: cam.targetZ + cam.dist * sinP,
  };

  // Forward vector from camera to target
  const fx = cam.targetX - pos.x;
  const fy = cam.targetY - pos.y;
  const fz = cam.targetZ - pos.z;
  const fLen = Math.hypot(fx, fy, fz) || 1;
  const forward: Vec3 = { x: fx / fLen, y: fy / fLen, z: fz / fLen };

  // World Z-up cross product: right = forward × (0, 0, 1)
  let rx = forward.y;
  let ry = -forward.x;
  let rz = 0;
  let rLen = Math.hypot(rx, ry, rz);
  if (rLen < 1e-5) {
    rx = -sinY;
    ry = cosY;
    rz = 0;
    rLen = Math.hypot(rx, ry, rz) || 1;
  }
  const right: Vec3 = { x: rx / rLen, y: ry / rLen, z: rz / rLen };

  // up = right × forward
  const up: Vec3 = {
    x: right.y * forward.z - right.z * forward.y,
    y: right.z * forward.x - right.x * forward.z,
    z: right.x * forward.y - right.y * forward.x,
  };

  const focalPx = Math.min(width, height) * 1.15;
  return { pos, right, up, forward, focalPx };
}

export function projectPoint3D(
  pt: Vec3,
  cam: Camera3D,
  width: number,
  height: number,
  basisOverride?: CameraBasis
): ProjectedPoint {
  const b = basisOverride || getCameraBasis(cam, width, height);
  const dx = pt.x - b.pos.x;
  const dy = pt.y - b.pos.y;
  const dz = pt.z - b.pos.z;

  const depth = dx * b.forward.x + dy * b.forward.y + dz * b.forward.z;
  if (depth < 50) {
    return { sx: -9999, sy: -9999, depth, visible: false };
  }
  const cx = dx * b.right.x + dy * b.right.y + dz * b.right.z;
  const cy = dx * b.up.x + dy * b.up.y + dz * b.up.z;

  const scale = b.focalPx / depth;
  return {
    sx: width / 2 + cx * scale,
    sy: height / 2 - cy * scale,
    depth,
    visible: true,
  };
}

/**
 * 画面座標(sx, sy)から水平面 Z = planeZ 上の 3D 座標を逆投影（レイ平面交差）
 */
export function unprojectScreenToHorizontalPlane(
  sx: number,
  sy: number,
  planeZ: number,
  cam: Camera3D,
  width: number,
  height: number
): Vec3 | null {
  const b = getCameraBasis(cam, width, height);
  const nx = (sx - width / 2) / b.focalPx;
  const ny = (height / 2 - sy) / b.focalPx;
  const dir: Vec3 = {
    x: b.forward.x + nx * b.right.x + ny * b.up.x,
    y: b.forward.y + nx * b.right.y + ny * b.up.y,
    z: b.forward.z + nx * b.right.z + ny * b.up.z,
  };
  if (Math.abs(dir.z) < 1e-4) return null;
  const t = (planeZ - b.pos.z) / dir.z;
  if (t <= 0 || !Number.isFinite(t)) return null;
  return {
    x: Math.round((b.pos.x + dir.x * t) * 10) / 10,
    y: Math.round((b.pos.y + dir.y * t) * 10) / 10,
    z: Math.round(planeZ * 10) / 10,
  };
}

export function panCameraByScreenDelta(
  cam: Camera3D,
  deltaSx: number,
  deltaSy: number,
  width: number,
  height: number
): Camera3D {
  const b = getCameraBasis(cam, width, height);
  const worldPerPx = cam.dist / b.focalPx;
  return {
    ...cam,
    targetX: cam.targetX - (b.right.x * deltaSx - b.up.x * deltaSy) * worldPerPx,
    targetY: cam.targetY - (b.right.y * deltaSx - b.up.y * deltaSy) * worldPerPx,
    targetZ: cam.targetZ - (b.right.z * deltaSx - b.up.z * deltaSy) * worldPerPx,
  };
}

export function computeFitCamera3D(bounds: Bounds3D): Camera3D {
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const cz = (bounds.minZ + bounds.maxZ) / 2;
  const spanX = Math.max(1000, bounds.maxX - bounds.minX);
  const spanY = Math.max(1000, bounds.maxY - bounds.minY);
  const spanZ = Math.max(1000, bounds.maxZ - bounds.minZ);
  const diag = Math.hypot(spanX, spanY, spanZ);
  return {
    yaw: 0.72,
    pitch: 0.5,
    dist: Math.max(2500, Math.min(200000, diag * 1.45)),
    targetX: cx,
    targetY: cy,
    targetZ: cz,
  };
}

function getBoxCorners3D(b: Box3DPrimitive): Vec3[] {
  const hw = b.length / 2;
  const hh = b.width / 2;
  const c = Math.cos(b.angleRad);
  const s = Math.sin(b.angleRad);
  const basePts = [
    { x: b.cx + (-hw * c + hh * s), y: b.cy + (-hw * s - hh * c) },
    { x: b.cx + (hw * c + hh * s), y: b.cy + (hw * s - hh * c) },
    { x: b.cx + (hw * c - hh * s), y: b.cy + (hw * s + hh * c) },
    { x: b.cx + (-hw * c - hh * s), y: b.cy + (-hw * s + hh * c) },
  ];
  return [
    ...basePts.map((p) => ({ x: p.x, y: p.y, z: b.zMin })),
    ...basePts.map((p) => ({ x: p.x, y: p.y, z: b.zMax })),
  ];
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(148, 163, 184, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const bl = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${bl}, ${alpha})`;
}

function shadeHex(hex: string, factor: number, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(148, 163, 184, ${alpha})`;
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const r = clamp(parseInt(clean.slice(0, 2), 16) * factor);
  const g = clamp(parseInt(clean.slice(2, 4), 16) * factor);
  const b = clamp(parseInt(clean.slice(4, 6), 16) * factor);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const BOX_FACES: { indices: [number, number, number, number]; shade: number }[] = [
  { indices: [4, 5, 6, 7], shade: 1.15 }, // top
  { indices: [0, 1, 2, 3], shade: 0.62 }, // bottom
  { indices: [0, 1, 5, 4], shade: 0.88 }, // front
  { indices: [1, 2, 6, 5], shade: 0.78 }, // right
  { indices: [2, 3, 7, 6], shade: 0.72 }, // back
  { indices: [3, 0, 4, 7], shade: 0.94 }, // left
];

function drawRoundedBox(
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

export interface Render3DOptions {
  darkCanvas: boolean;
  showClashes: boolean;
  showViewLabels?: boolean;
  showNonOrthoAnnotations?: boolean;
  showUpperPlanWalls?: boolean;
  showDrawingSheets?: boolean;
  showSectionSheets?: boolean;
  showPlanSheets?: boolean;
  hiddenSheetIds?: Set<string>;
  activeClashId: string | null;
  activeNonOrthoId?: string | null;
  commentDisplayMode: CommentDisplayMode;
  activeCommentId: string | null;
  hoveredCommentId: string | null;
  draggingCommentOverride: {
    id: string;
    worldX: number;
    worldY: number;
    worldZ: number;
  } | null;
}

export function hitTestNonOrtho3D(
  sx: number,
  sy: number,
  annotations: NonOrthoAnnotation3D[],
  cam: Camera3D,
  width: number,
  height: number
): NonOrthoAnnotation3D | null {
  const b = getCameraBasis(cam, width, height);
  let best: NonOrthoAnnotation3D | null = null;
  let bestDist = 20;
  for (const ann of annotations) {
    const p = projectPoint3D(
      { x: ann.x, y: ann.y, z: ann.z + 180 },
      cam,
      width,
      height,
      b
    );
    if (!p.visible) continue;
    const d = Math.hypot(sx - p.sx, sy - p.sy);
    if (d <= bestDist) {
      bestDist = d;
      best = ann;
    }
  }
  return best;
}

export function hitTestClash3D(
  sx: number,
  sy: number,
  clashes: ModelClashItem[],
  cam: Camera3D,
  width: number,
  height: number
): ModelClashItem | null {
  const b = getCameraBasis(cam, width, height);
  let best: ModelClashItem | null = null;
  let bestDist = 22;
  for (const c of clashes) {
    const p = projectPoint3D({ x: c.x, y: c.y, z: c.z }, cam, width, height, b);
    if (!p.visible) continue;
    const d = Math.hypot(sx - p.sx, sy - p.sy);
    if (d <= bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

export function hitTestSpatialCommentPin3D(
  sx: number,
  sy: number,
  comments: SpatialCommentOverlayItem[],
  commentDisplayMode: CommentDisplayMode,
  cam: Camera3D,
  width: number,
  height: number
): SpatialCommentOverlayItem | null {
  if (commentDisplayMode === "none") return null;
  const b = getCameraBasis(cam, width, height);
  // Test from nearest to farthest? Project and iterate reverse draw order (nearest on top)
  const projected = comments
    .map((c) => ({
      c,
      p: projectPoint3D(
        { x: c.worldX, y: c.worldY, z: c.worldZ },
        cam,
        width,
        height,
        b
      ),
    }))
    .filter((item) => item.p.visible)
    .sort((a, z) => a.p.depth - z.p.depth);

  for (const item of projected) {
    if (hitTestTeardropPinScreen(sx, sy, item.p.sx, item.p.sy)) {
      return item.c;
    }
  }
  return null;
}

interface ScreenLabelCandidate {
  x: number;
  y: number;
  text: string;
  color: string;
  textColor?: string;
  kind: "header" | "anchor";
}

function getDrawingSheetPalette(darkCanvas: boolean) {
  return {
    primary: darkCanvas ? "#22c55e" : "#15803d",
    guide: darkCanvas ? "rgba(74, 222, 128, 0.36)" : "rgba(22, 163, 74, 0.34)",
    anchor: darkCanvas ? "#4ade80" : "#15803d",
    fill: darkCanvas ? "rgba(34, 197, 94, 0.08)" : "rgba(22, 163, 74, 0.09)",
    border: darkCanvas ? "rgba(34, 197, 94, 0.75)" : "rgba(21, 128, 61, 0.72)",
    line: darkCanvas ? "rgba(74, 222, 128, 0.92)" : "rgba(21, 128, 61, 0.9)",
  };
}

function drawVerticalPlane(
  ctx: CanvasRenderingContext2D,
  vp: VerticalPlanePrimitive,
  cam: Camera3D,
  width: number,
  height: number,
  basis: CameraBasis,
  darkCanvas: boolean,
  labelCandidates: ScreenLabelCandidate[]
) {
  const isYAxis = vp.orientationAxis === "Y";
  const planeX = vp.planeX ?? 0;
  const minY = vp.minY ?? vp.planeY;
  const maxY = vp.maxY ?? vp.planeY;
  const palette = getDrawingSheetPalette(darkCanvas);

  // Thin dashed guide lines linking the original model position to the offset sheet (softer green)
  if (vp.guideLines && vp.guideLines.length > 0) {
    ctx.save();
    ctx.strokeStyle = palette.guide;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    for (const gl of vp.guideLines) {
      const p1 = projectPoint3D(gl.from, cam, width, height, basis);
      const p2 = projectPoint3D(gl.to, cam, width, height, basis);
      if (!p1.visible || !p2.visible) continue;
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  const corners = isYAxis
    ? [
        projectPoint3D({ x: planeX, y: minY, z: vp.minZ }, cam, width, height, basis),
        projectPoint3D({ x: planeX, y: maxY, z: vp.minZ }, cam, width, height, basis),
        projectPoint3D({ x: planeX, y: maxY, z: vp.maxZ }, cam, width, height, basis),
        projectPoint3D({ x: planeX, y: minY, z: vp.maxZ }, cam, width, height, basis),
      ]
    : [
        projectPoint3D({ x: vp.minX, y: vp.planeY, z: vp.minZ }, cam, width, height, basis),
        projectPoint3D({ x: vp.maxX, y: vp.planeY, z: vp.minZ }, cam, width, height, basis),
        projectPoint3D({ x: vp.maxX, y: vp.planeY, z: vp.maxZ }, cam, width, height, basis),
        projectPoint3D({ x: vp.minX, y: vp.planeY, z: vp.maxZ }, cam, width, height, basis),
      ];
  if (corners.every((c) => c.visible)) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(corners[0].sx, corners[0].sy);
    ctx.lineTo(corners[1].sx, corners[1].sy);
    ctx.lineTo(corners[2].sx, corners[2].sy);
    ctx.lineTo(corners[3].sx, corners[3].sy);
    ctx.closePath();
    ctx.fillStyle = palette.fill;
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Projected vertical linework (unified green; separate blue interpolated segments)
  ctx.save();
  ctx.strokeStyle = palette.line;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (const seg of vp.segments) {
    if (seg.isInterpolated) continue;
    const p1 = projectPoint3D(seg.a, cam, width, height, basis);
    const p2 = projectPoint3D(seg.b, cam, width, height, basis);
    if (!p1.visible || !p2.visible) continue;
    ctx.moveTo(p1.sx, p1.sy);
    ctx.lineTo(p2.sx, p2.sy);
  }
  ctx.stroke();

  // Blue interpolated / inferred segments on vertical planes
  const hasInferredSegs = vp.segments.some((s) => s.isInterpolated);
  if (hasInferredSegs) {
    ctx.strokeStyle = "#3b82f6";
    ctx.lineWidth = 2.0;
    ctx.setLineDash([6, 3]);
    ctx.beginPath();
    for (const seg of vp.segments) {
      if (!seg.isInterpolated) continue;
      const p1 = projectPoint3D(seg.a, cam, width, height, basis);
      const p2 = projectPoint3D(seg.b, cam, width, height, basis);
      if (!p1.visible || !p2.visible) continue;
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Anchor crosshair marker (通り芯・レベル基準点) in matching green
  if (vp.anchorPoint) {
    const ap = projectPoint3D(vp.anchorPoint, cam, width, height, basis);
    if (ap.visible) {
      ctx.fillStyle = palette.anchor;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(ap.sx, ap.sy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (vp.anchorLabel) {
        labelCandidates.push({
          x: ap.sx,
          y: ap.sy - 14,
          text: vp.anchorLabel,
          color: palette.primary,
          textColor: palette.anchor,
          kind: "anchor",
        });
      }
    }
  }

  // Header label at top center (deferred for collision-free placement)
  const labelPt = projectPoint3D(
    isYAxis
      ? { x: planeX, y: (minY + maxY) / 2, z: vp.maxZ + 220 }
      : { x: (vp.minX + vp.maxX) / 2, y: vp.planeY, z: vp.maxZ + 220 },
    cam,
    width,
    height,
    basis
  );
  if (labelPt.visible) {
    labelCandidates.push({
      x: labelPt.sx,
      y: labelPt.sy,
      text: `${vp.drawingTitle} [${vp.floorLabel}]`,
      color: palette.primary,
      kind: "header",
    });
  }
  ctx.restore();
}

function drawPlanSheet3D(
  ctx: CanvasRenderingContext2D,
  sheet: PlanSheet3DPrimitive,
  cam: Camera3D,
  width: number,
  height: number,
  basis: CameraBasis,
  darkCanvas: boolean,
  labelCandidates: ScreenLabelCandidate[]
) {
  const palette = getDrawingSheetPalette(darkCanvas);

  // Thin dashed guide lines linking model footprint corners to floating plan sheet (softer green)
  if (sheet.guideLines.length > 0) {
    ctx.save();
    ctx.strokeStyle = palette.guide;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    for (const gl of sheet.guideLines) {
      const p1 = projectPoint3D(gl.from, cam, width, height, basis);
      const p2 = projectPoint3D(gl.to, cam, width, height, basis);
      if (!p1.visible || !p2.visible) continue;
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Translucent horizontal sheet plane border (unified green)
  const corners = [
    projectPoint3D({ x: sheet.minX, y: sheet.minY, z: sheet.sheetZ }, cam, width, height, basis),
    projectPoint3D({ x: sheet.maxX, y: sheet.minY, z: sheet.sheetZ }, cam, width, height, basis),
    projectPoint3D({ x: sheet.maxX, y: sheet.maxY, z: sheet.sheetZ }, cam, width, height, basis),
    projectPoint3D({ x: sheet.minX, y: sheet.maxY, z: sheet.sheetZ }, cam, width, height, basis),
  ];
  if (corners.every((c) => c.visible)) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(corners[0].sx, corners[0].sy);
    ctx.lineTo(corners[1].sx, corners[1].sy);
    ctx.lineTo(corners[2].sx, corners[2].sy);
    ctx.lineTo(corners[3].sx, corners[3].sy);
    ctx.closePath();
    ctx.fillStyle = palette.fill;
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.25;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 2D linework projected onto sheetZ (unified green)
  ctx.save();
  ctx.strokeStyle = palette.line;
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  for (const seg of sheet.segments) {
    const p1 = projectPoint3D({ x: seg.x1, y: seg.y1, z: sheet.sheetZ }, cam, width, height, basis);
    const p2 = projectPoint3D({ x: seg.x2, y: seg.y2, z: sheet.sheetZ }, cam, width, height, basis);
    if (!p1.visible || !p2.visible) continue;
    ctx.moveTo(p1.sx, p1.sy);
    ctx.lineTo(p2.sx, p2.sy);
  }
  ctx.stroke();
  ctx.restore();

  const labelPt = projectPoint3D(
    { x: (sheet.minX + sheet.maxX) / 2, y: sheet.maxY + 120, z: sheet.sheetZ },
    cam,
    width,
    height,
    basis
  );
  if (labelPt.visible) {
    const placeLabel = sheet.placement === "sky" ? "上空配置" : "地中配置";
    labelCandidates.push({
      x: labelPt.sx,
      y: labelPt.sy,
      text: `${sheet.drawingTitle} [${placeLabel}]`,
      color: palette.primary,
      kind: "header",
    });
  }
}

/**
 * 2.5D 空間モデル本体・垂直参照板・干渉ボックス・ティアドロップ空間コメントピンを描画
 */
export function renderScene3D(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: Scene25D,
  clashes: ModelClashItem[],
  comments: SpatialCommentOverlayItem[],
  cam: Camera3D,
  opts: Render3DOptions
) {
  const basis = getCameraBasis(cam, width, height);

  // 1. Background gradient
  ctx.save();
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  if (opts.darkCanvas) {
    grad.addColorStop(0, "#0b1120");
    grad.addColorStop(1, "#111827");
  } else {
    grad.addColorStop(0, "#f1f5f9");
    grad.addColorStop(1, "#e2e8f0");
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  // 2. GL = 0 reference ground grid
  const b = scene.bounds;
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const span = Math.max(4000, Math.max(b.maxX - b.minX, b.maxY - b.minY) * 1.4);
  const gridStep = span > 25000 ? 5000 : span > 12000 ? 2000 : 1000;
  const half = Math.ceil(span / 2 / gridStep) * gridStep;

  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = opts.darkCanvas
    ? "rgba(148, 163, 184, 0.16)"
    : "rgba(71, 85, 105, 0.16)";
  ctx.beginPath();
  for (let gx = -half; gx <= half; gx += gridStep) {
    const x = Math.round(cx / gridStep) * gridStep + gx;
    const p1 = projectPoint3D({ x, y: cy - half, z: 0 }, cam, width, height, basis);
    const p2 = projectPoint3D({ x, y: cy + half, z: 0 }, cam, width, height, basis);
    if (p1.visible && p2.visible) {
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
    }
  }
  for (let gy = -half; gy <= half; gy += gridStep) {
    const y = Math.round(cy / gridStep) * gridStep + gy;
    const p1 = projectPoint3D({ x: cx - half, y, z: 0 }, cam, width, height, basis);
    const p2 = projectPoint3D({ x: cx + half, y, z: 0 }, cam, width, height, basis);
    if (p1.visible && p2.visible) {
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
    }
  }
  ctx.stroke();

  // Origin axes (X=red, Y=green, Z=blue)
  const origin = projectPoint3D({ x: 0, y: 0, z: 0 }, cam, width, height, basis);
  const axisLen = Math.min(2500, Math.max(900, span * 0.16));
  const axes: { pt: Vec3; color: string; label: string }[] = [
    { pt: { x: axisLen, y: 0, z: 0 }, color: "#ef4444", label: "X" },
    { pt: { x: 0, y: axisLen, z: 0 }, color: "#22c55e", label: "Y" },
    { pt: { x: 0, y: 0, z: axisLen }, color: "#3b82f6", label: "Z (GL+)" },
  ];
  if (origin.visible) {
    for (const a of axes) {
      const endP = projectPoint3D(a.pt, cam, width, height, basis);
      if (!endP.visible) continue;
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(origin.sx, origin.sy);
      ctx.lineTo(endP.sx, endP.sy);
      ctx.stroke();
      ctx.fillStyle = a.color;
      ctx.font = "bold 10px sans-serif";
      ctx.fillText(a.label, endP.sx + 4, endP.sy - 2);
    }
  }
  ctx.restore();

  // 2b. Flat z=0 ground reference wireframes for plan-only parts without section/elevation height info
  if (scene.groundLines && scene.groundLines.length > 0) {
    ctx.save();
    ctx.lineWidth = 1.25;
    for (const gl of scene.groundLines) {
      const p1 = projectPoint3D(gl.a, cam, width, height, basis);
      const p2 = projectPoint3D(gl.b, cam, width, height, basis);
      if (!p1.visible || !p2.visible) continue;
      ctx.strokeStyle = hexToRgba(gl.color, opts.darkCanvas ? 0.65 : 0.75);
      ctx.beginPath();
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. Collect all solid faces + clash highlight faces for painter's algorithm depth sort
  type DrawFace = {
    depth: number;
    pts: ProjectedPoint[];
    fill: string;
    stroke: string;
    lineWidth: number;
  };
  const faces: DrawFace[] = [];

  for (const box of scene.boxes) {
    if (box.isUpperPlanWall && opts.showUpperPlanWalls === false) continue;
    const corners3D = getBoxCorners3D(box);
    const projected = corners3D.map((c) => projectPoint3D(c, cam, width, height, basis));
    if (projected.some((p) => !p.visible)) continue;
    const isUnderground = box.zMin < -10;
    const isInferred = Boolean(box.isInterpolated);
    const isUpperWall = Boolean(box.isUpperPlanWall);
    const isColumnOrFooting =
      box.memberKind === "column" || box.memberKind === "footing";
    const alpha = isUpperWall
      ? opts.darkCanvas
        ? 0.22
        : 0.28
      : isInferred
        ? 0.36
        : isColumnOrFooting
          ? 0.84
          : box.isCylinder
            ? 0.85
            : isUnderground
              ? 0.68
              : 0.78;
    for (const f of BOX_FACES) {
      const p0 = projected[f.indices[0]];
      const p1 = projected[f.indices[1]];
      const p2 = projected[f.indices[2]];
      const p3 = projected[f.indices[3]];
      const avgDepth = (p0.depth + p1.depth + p2.depth + p3.depth) / 4;
      faces.push({
        depth: avgDepth,
        pts: [p0, p1, p2, p3],
        fill: isInferred
          ? "rgba(37, 99, 235, 0.36)"
          : shadeHex(box.color, f.shade, alpha),
        stroke: isUpperWall
          ? opts.darkCanvas
            ? "rgba(125, 211, 252, 0.85)"
            : "rgba(2, 132, 199, 0.82)"
          : isInferred
            ? "#3b82f6"
            : shadeHex(box.color, 0.45, 0.85),
        lineWidth: isUpperWall
          ? 1.25
          : isInferred
            ? 1.8
            : isColumnOrFooting
              ? 1.05
              : 0.9,
      });
    }
  }

  // Translucent red / orange 3D clash bounding boxes
  if (opts.showClashes) {
    for (const cl of clashes) {
      const isActive = opts.activeClashId === cl.id;
      const bb = cl.bbox;
      const pad = isActive ? 140 : 60;
      const c3: Vec3[] = [
        { x: bb.minX - pad, y: bb.minY - pad, z: bb.minZ - pad },
        { x: bb.maxX + pad, y: bb.minY - pad, z: bb.minZ - pad },
        { x: bb.maxX + pad, y: bb.maxY + pad, z: bb.minZ - pad },
        { x: bb.minX - pad, y: bb.maxY + pad, z: bb.minZ - pad },
        { x: bb.minX - pad, y: bb.minY - pad, z: bb.maxZ + pad },
        { x: bb.maxX + pad, y: bb.minY - pad, z: bb.maxZ + pad },
        { x: bb.maxX + pad, y: bb.maxY + pad, z: bb.maxZ + pad },
        { x: bb.minX - pad, y: bb.maxY + pad, z: bb.maxZ + pad },
      ];
      const proj = c3.map((pt) => projectPoint3D(pt, cam, width, height, basis));
      if (proj.some((p) => !p.visible)) continue;
      const fillBase =
        cl.severity === "HIGH"
          ? isActive
            ? "rgba(239, 68, 68, 0.48)"
            : "rgba(239, 68, 68, 0.30)"
          : isActive
            ? "rgba(249, 115, 22, 0.48)"
            : "rgba(249, 115, 22, 0.28)";
      const strokeBase = cl.severity === "HIGH" ? "#dc2626" : "#ea580c";

      for (const f of BOX_FACES) {
        const p0 = proj[f.indices[0]];
        const p1 = proj[f.indices[1]];
        const p2 = proj[f.indices[2]];
        const p3 = proj[f.indices[3]];
        const avgDepth = (p0.depth + p1.depth + p2.depth + p3.depth) / 4 - 2;
        faces.push({
          depth: avgDepth,
          pts: [p0, p1, p2, p3],
          fill: fillBase,
          stroke: strokeBase,
          lineWidth: isActive ? 2.1 : 1.3,
        });
      }
    }
  }

  // Draw faces back-to-front (painter's algorithm)
  faces.sort((a, b) => b.depth - a.depth);
  ctx.save();
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i];
    ctx.beginPath();
    ctx.moveTo(f.pts[0].sx, f.pts[0].sy);
    ctx.lineTo(f.pts[1].sx, f.pts[1].sy);
    ctx.lineTo(f.pts[2].sx, f.pts[2].sy);
    ctx.lineTo(f.pts[3].sx, f.pts[3].sy);
    ctx.closePath();
    ctx.fillStyle = f.fill;
    ctx.fill();
    ctx.strokeStyle = f.stroke;
    ctx.lineWidth = f.lineWidth;
    ctx.stroke();
  }
  ctx.restore();

  // 3b. Crisp blue dashed wireframe overlay for interpolated / inferred lines
  const inferredBoxes = scene.boxes.filter((bx) => bx.isInterpolated);
  if (inferredBoxes.length > 0) {
    ctx.save();
    ctx.strokeStyle = "#3b82f6";
    ctx.lineWidth = 2.0;
    ctx.setLineDash([6, 3]);
    ctx.beginPath();
    for (const bx of inferredBoxes) {
      const c = getBoxCorners3D(bx).map((pt) =>
        projectPoint3D(pt, cam, width, height, basis)
      );
      if (c.some((p) => !p.visible)) continue;
      // Top loop + bottom loop + verticals
      const edges: [number, number][] = [
        [4, 5],
        [5, 6],
        [6, 7],
        [7, 4],
        [0, 1],
        [1, 2],
        [2, 3],
        [3, 0],
        [0, 4],
        [1, 5],
        [2, 6],
        [3, 7],
      ];
      for (const [e0, e1] of edges) {
        ctx.moveTo(c[e0].sx, c[e0].sy);
        ctx.lineTo(c[e1].sx, c[e1].sy);
      }
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 3c. Crisp outline edge emphasis for translucent upper-floor walls (平面図(上階))
  if (opts.showUpperPlanWalls !== false) {
    const upperBoxes = scene.boxes.filter((bx) => bx.isUpperPlanWall);
    if (upperBoxes.length > 0) {
      ctx.save();
      ctx.strokeStyle = opts.darkCanvas
        ? "rgba(186, 230, 253, 0.68)"
        : "rgba(3, 105, 161, 0.62)";
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      const edges: [number, number][] = [
        [4, 5],
        [5, 6],
        [6, 7],
        [7, 4],
        [0, 1],
        [1, 2],
        [2, 3],
        [3, 0],
        [0, 4],
        [1, 5],
        [2, 6],
        [3, 7],
      ];
      for (const bx of upperBoxes) {
        const c = getBoxCorners3D(bx).map((pt) =>
          projectPoint3D(pt, cam, width, height, basis)
        );
        if (c.some((p) => !p.visible)) continue;
        for (const [e0, e1] of edges) {
          ctx.moveTo(c[e0].sx, c[e0].sy);
          ctx.lineTo(c[e1].sx, c[e1].sy);
        }
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  // 4. Upright vertical reference planes (Elevations, Sections, Boring logs) + Horizontal floating plan sheets
  const labelCandidates: ScreenLabelCandidate[] = [];
  const sheetsVisible = opts.showDrawingSheets !== false;
  if (sheetsVisible && opts.showSectionSheets !== false) {
    for (const vp of scene.verticalPlanes) {
      if (opts.hiddenSheetIds?.has(vp.id)) continue;
      drawVerticalPlane(
        ctx,
        vp,
        cam,
        width,
        height,
        basis,
        opts.darkCanvas,
        labelCandidates
      );
    }
  }
  if (sheetsVisible && opts.showPlanSheets !== false && scene.planSheets && scene.planSheets.length > 0) {
    for (const ps of scene.planSheets) {
      if (opts.hiddenSheetIds?.has(ps.id)) continue;
      drawPlanSheet3D(
        ctx,
        ps,
        cam,
        width,
        height,
        basis,
        opts.darkCanvas,
        labelCandidates
      );
    }
  }

  // 4b. Collision-free view / anchor labels with pill backing
  if (opts.showViewLabels !== false && labelCandidates.length > 0) {
    const deduped: ScreenLabelCandidate[] = [];
    for (const cand of labelCandidates) {
      if (cand.kind === "anchor") {
        const dup = deduped.some(
          (prev) =>
            prev.kind === "anchor" &&
            prev.text === cand.text &&
            Math.hypot(prev.x - cand.x, prev.y - cand.y) < 14
        );
        if (dup) continue;
      }
      deduped.push(cand);
    }
    // Headers first so primary view names claim their preferred spot
    deduped.sort((a, b) =>
      a.kind === b.kind ? a.y - b.y : a.kind === "header" ? -1 : 1
    );

    const placedRects: { x: number; y: number; w: number; h: number }[] = [];
    const margin = 3;
    const offsetSteps = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5];

    ctx.save();
    for (const lbl of deduped) {
      const fontSize = lbl.kind === "header" ? 10 : 9;
      ctx.font = `bold ${fontSize}px sans-serif`;
      const tw = ctx.measureText(lbl.text).width;
      const pw = tw + 10;
      const ph = lbl.kind === "header" ? 17 : 15;
      const clampedX = Math.max(4, Math.min(width - pw - 4, lbl.x - pw / 2));

      let chosenY = Math.max(4, Math.min(height - ph - 4, lbl.y - ph / 2));
      let shifted = false;
      for (const step of offsetSteps) {
        const tryY = Math.max(
          4,
          Math.min(height - ph - 4, lbl.y - ph / 2 + step * (ph + 4))
        );
        const overlaps = placedRects.some(
          (r) =>
            clampedX < r.x + r.w + margin &&
            clampedX + pw + margin > r.x &&
            tryY < r.y + r.h + margin &&
            tryY + ph + margin > r.y
        );
        if (!overlaps) {
          chosenY = tryY;
          shifted = step !== 0;
          break;
        }
      }
      placedRects.push({ x: clampedX, y: chosenY, w: pw, h: ph });

      if (shifted) {
        ctx.strokeStyle = hexToRgba(lbl.color, 0.55);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(lbl.x, lbl.y);
        ctx.lineTo(clampedX + pw / 2, chosenY + ph / 2);
        ctx.stroke();
      }

      drawRoundedBox(ctx, clampedX, chosenY, pw, ph, 4);
      ctx.fillStyle = opts.darkCanvas
        ? "rgba(15, 23, 42, 0.86)"
        : "rgba(255, 255, 255, 0.90)";
      ctx.fill();
      ctx.strokeStyle = hexToRgba(lbl.color, 0.8);
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle =
        lbl.textColor ??
        (lbl.kind === "anchor"
          ? opts.darkCanvas
            ? "#4ade80"
            : "#15803d"
          : opts.darkCanvas
            ? "#f1f5f9"
            : "#0f172a");
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(lbl.text, clampedX + pw / 2, chosenY + ph / 2 + 0.5);
    }
    ctx.restore();
  }

  // 5. Clash marker badges on top of geometry
  if (opts.showClashes) {
    for (const cl of clashes) {
      const p = projectPoint3D({ x: cl.x, y: cl.y, z: cl.bbox.maxZ + 120 }, cam, width, height, basis);
      if (!p.visible) continue;
      const isActive = opts.activeClashId === cl.id;
      ctx.save();
      const label = `干渉${cl.index}`;
      ctx.font = `bold ${isActive ? 11 : 10}px sans-serif`;
      const tw = ctx.measureText(label).width;
      const bw = tw + 12;
      const bh = 18;
      const bx = p.sx - bw / 2;
      const by = p.sy - bh / 2;
      drawRoundedBox(ctx, bx, by, bw, bh, 5);
      ctx.fillStyle = cl.severity === "HIGH" ? "#dc2626" : "#ea580c";
      ctx.fill();
      ctx.lineWidth = isActive ? 2 : 1.2;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, p.sx, p.sy + 0.5);
      ctx.restore();
    }
  }

  // 5b. Non-orthogonal angle check annotations (90° / 180° outside tolerance)
  if (
    opts.showNonOrthoAnnotations !== false &&
    scene.nonOrthoAnnotations &&
    scene.nonOrthoAnnotations.length > 0
  ) {
    const placedAngleRects: { x: number; y: number; w: number; h: number }[] = [];
    const angleSteps = [0, -1, 1, -2, 2, -3, 3];
    ctx.save();
    for (const ann of scene.nonOrthoAnnotations) {
      const p = projectPoint3D(
        { x: ann.x, y: ann.y, z: ann.z + 180 },
        cam,
        width,
        height,
        basis
      );
      if (!p.visible) continue;
      const isActive = opts.activeNonOrthoId === ann.id;

      // Anchor dot at junction
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, isActive ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = "#f59e0b";
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();

      ctx.font = `bold ${isActive ? 10.5 : 9.5}px sans-serif`;
      const tw = ctx.measureText(ann.label).width;
      const bw = tw + 10;
      const bh = 16;
      const bx = Math.max(4, Math.min(width - bw - 4, p.sx - bw / 2));
      let by = Math.max(4, Math.min(height - bh - 4, p.sy - bh - 6));
      let shifted = false;
      for (const step of angleSteps) {
        const tryY = Math.max(
          4,
          Math.min(height - bh - 4, p.sy - bh - 6 + step * (bh + 3))
        );
        const overlaps = placedAngleRects.some(
          (r) =>
            bx < r.x + r.w + 3 &&
            bx + bw + 3 > r.x &&
            tryY < r.y + r.h + 3 &&
            tryY + bh + 3 > r.y
        );
        if (!overlaps) {
          by = tryY;
          shifted = step !== 0;
          break;
        }
      }
      placedAngleRects.push({ x: bx, y: by, w: bw, h: bh });

      if (shifted || Math.abs(by + bh - p.sy) > 8) {
        ctx.strokeStyle = "#fbbf24";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(p.sx, p.sy);
        ctx.lineTo(bx + bw / 2, by + bh / 2);
        ctx.stroke();
      }

      drawRoundedBox(ctx, bx, by, bw, bh, 4);
      ctx.fillStyle = isActive
        ? "rgba(180, 83, 9, 0.96)"
        : "rgba(120, 53, 15, 0.92)";
      ctx.fill();
      ctx.lineWidth = isActive ? 2 : 1.1;
      ctx.strokeStyle = "#fbbf24";
      ctx.stroke();

      ctx.fillStyle = "#fef3c7";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(ann.label, bx + bw / 2, by + bh / 2 + 0.5);
    }
    ctx.restore();
  }

  // 6. 3D Spatial Comment Teardrop Pins (strictly tip-anchored at projected X, Y, Z)
  if (opts.commentDisplayMode !== "none" && comments.length > 0) {
    const statusPalette = {
      OPEN: { bg: "#e11d48", label: "依頼中", text: "#be123c" },
      ANSWERED: { bg: "#d97706", label: "回答あり", text: "#b45309" },
      RESOLVED: { bg: "#059669", label: "クローズ", text: "#047857" },
    };

    const items = comments
      .map((c) => {
        const isDragging = opts.draggingCommentOverride?.id === c.id;
        const wx = isDragging ? opts.draggingCommentOverride!.worldX : c.worldX;
        const wy = isDragging ? opts.draggingCommentOverride!.worldY : c.worldY;
        const wz = isDragging ? opts.draggingCommentOverride!.worldZ : c.worldZ;
        const p = projectPoint3D({ x: wx, y: wy, z: wz }, cam, width, height, basis);
        return { c, p, isDragging };
      })
      .filter((it) => it.p.visible)
      .sort((a, z) => {
        if (a.isDragging) return 1;
        if (z.isDragging) return -1;
        return z.p.depth - a.p.depth;
      });

    for (const { c, p, isDragging } of items) {
      const pal = statusPalette[c.status] || statusPalette.OPEN;
      const isHot = c.id === opts.activeCommentId || c.id === opts.hoveredCommentId;
      const pinLabel = c.status === "RESOLVED" ? `✓${c.pinNo}` : String(c.pinNo);
      const { headCenterY, headRadius } = drawTeardropPin(
        ctx,
        p.sx,
        p.sy,
        pal.bg,
        pinLabel,
        { isHot, isDragging }
      );

      if (opts.commentDisplayMode === "balloons" && !isDragging) {
        ctx.save();
        const bodyRaw = c.body.replace(/\s+/g, " ").trim();
        const bodyShort = bodyRaw.length > 20 ? bodyRaw.slice(0, 20) + "…" : bodyRaw;
        const meta = `#${c.pinNo} ${pal.label} | ${c.authorName}`;
        ctx.font = "bold 10px sans-serif";
        const mw = ctx.measureText(meta).width;
        ctx.font = "11px sans-serif";
        const bwText = ctx.measureText(bodyShort).width;
        const boxW = Math.min(240, Math.max(132, Math.max(mw, bwText) + 16));
        const boxH = 38;
        const bx = p.sx + headRadius + 8;
        const by = headCenterY - boxH / 2;

        ctx.strokeStyle = pal.bg;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(p.sx + headRadius - 1, headCenterY);
        ctx.lineTo(bx, by + boxH * 0.52);
        ctx.stroke();

        ctx.fillStyle = opts.darkCanvas
          ? "rgba(15, 23, 42, 0.96)"
          : "rgba(255, 255, 255, 0.98)";
        drawRoundedBox(ctx, bx, by, boxW, boxH, 7);
        ctx.fill();
        ctx.lineWidth = isHot ? 2 : 1.2;
        ctx.strokeStyle = pal.bg;
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.font = "bold 10px sans-serif";
        ctx.fillStyle = opts.darkCanvas ? "#f8fafc" : pal.text;
        ctx.fillText(meta, bx + 8, by + 5, boxW - 16);
        ctx.font = "11px sans-serif";
        ctx.fillStyle = opts.darkCanvas ? "#cbd5e1" : "#1e293b";
        ctx.fillText(bodyShort, bx + 8, by + 19, boxW - 16);
        ctx.restore();
      }
    }
  }
}
