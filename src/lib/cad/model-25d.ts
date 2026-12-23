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
  bounds: Bounds3D;
  stats: {
    drawingCount: number;
    primitiveCount: number;
    hasUnderground: boolean;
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
  zMax: number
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
    aabb2D: {
      minX: cx - halfX,
      maxX: cx + halfX,
      minY: cy - halfY,
      maxY: cy + halfY,
    },
  };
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
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let activeDrawings = 0;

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

          for (const seg of cropped.segments) {
            const box = makeSegmentBox(
              `${d.id}:${view.id}:${seg.id}`,
              viewInput,
              vDiscMeta.color,
              (seg.x1 - ax) * factor,
              (seg.y1 - ay) * factor,
              (seg.x2 - ax) * factor,
              (seg.y2 - ay) * factor,
              lineW,
              zMin,
              zMax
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

            const a: Vec3 =
              axis === "Y"
                ? { x: offset, y: u1, z: v1 }
                : { x: u1, y: offset, z: v1 };
            const b: Vec3 =
              axis === "Y"
                ? { x: offset, y: u2, z: v2 }
                : { x: u2, y: offset, z: v2 };
            segments.push({ a, b });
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

    for (const ent of sorted) {
      if (addedForDrawing >= MAX_PRIMITIVES_PER_DRAWING) break;
      if (ent.type === "line" || ent.type === "gridAxis") {
        const w =
          d.drawingKind === "BEAM"
            ? Math.max(260, defaultWidth)
            : d.drawingKind === "RETAINING"
              ? Math.max(220, defaultWidth)
              : defaultWidth;
        const box = makeSegmentBox(
          `${d.id}:${ent.id}`,
          d,
          discMeta.color,
          ent.p1.x - ox,
          ent.p1.y - oy,
          ent.p2.x - ox,
          ent.p2.y - oy,
          w,
          zMin,
          zMax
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
          const box = makeSegmentBox(
            `${d.id}:${ent.id}:${i}`,
            d,
            discMeta.color,
            p0.x - ox,
            p0.y - oy,
            p1.x - ox,
            p1.y - oy,
            defaultWidth,
            zMin,
            zMax
          );
          if (box) {
            boxes.push(box);
            expandBounds(box.aabb2D.minX, box.aabb2D.maxX, box.aabb2D.minY, box.aabb2D.maxY, zMin, zMax);
            addedForDrawing += 1;
          }
        }
      }
    }
  }

  if (!Number.isFinite(minX)) {
    return {
      boxes: [],
      verticalPlanes: [],
      bounds: { minX: -2000, maxX: 2000, minY: -2000, maxY: 2000, minZ: 0, maxZ: 3000 },
      stats: { drawingCount: activeDrawings, primitiveCount: 0, hasUnderground: false },
    };
  }

  return {
    boxes,
    verticalPlanes,
    bounds: { minX, maxX, minY, maxY, minZ, maxZ },
    stats: {
      drawingCount: activeDrawings,
      primitiveCount: boxes.length + verticalPlanes.length,
      hasUnderground: minZ < -10,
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
