import type { CadDocument, CadEntity, CadLayer } from "./types";
import {
  analyzeNonStructuralEntities,
  classifyEntityWithContext,
  clipSegmentToRect,
  computeDefaultSectionGlY,
  getEntityEffectiveAttributes,
  isPlanLikeViewKind,
  normalizeColorKey,
  normalizeEntityFilter,
  type CanvasPosition,
  type DrawingViewCropBounds,
  type DrawingViewDefinition,
  type ExtractedEntityCategory,
  type GridAnchorSide,
  type PreModelGridConnection,
  type PreModelSlotId,
  type SavedGridLineSnapshot,
  type SectionOrientationAxis,
} from "./drawing-views";

export const PREMODEL_VB_W = 1200;
export const PREMODEL_VB_H = 760;
export const PART_PLAN_W = 360;
export const PART_PLAN_H = 240;
export const PART_OTHER_W = 280;
export const PART_OTHER_H = 185;
export const PART_HEADER_H = 24;

export function getPartCardDimensions(view: DrawingViewDefinition): {
  w: number;
  h: number;
} {
  if (view.kind === "plan") {
    return { w: PART_PLAN_W, h: PART_PLAN_H };
  }
  return { w: PART_OTHER_W, h: PART_OTHER_H };
}

export interface PreModelSlotMeta {
  id: PreModelSlotId;
  label: string;
  placeholder: string;
}

export const PREMODEL_SLOTS: PreModelSlotMeta[] = [
  {
    id: "center",
    label: "中央（平面図）",
    placeholder: "中央（平面図 基準ビュー）",
  },
  {
    id: "top",
    label: "上側（断面 / 立面）",
    placeholder: "上側（断面 / 立面）",
  },
  {
    id: "bottom",
    label: "下側（断面 / 立面）",
    placeholder: "下側（断面 / 立面）",
  },
  {
    id: "left",
    label: "左側（断面 / 立面）",
    placeholder: "左側（断面 / 立面）",
  },
  {
    id: "right",
    label: "右側（断面 / 立面）",
    placeholder: "右側（断面 / 立面）",
  },
  {
    id: "top_right",
    label: "右上（伏図）",
    placeholder: "右上（基礎伏図 / 床伏図）",
  },
];

export interface PreModelSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  dashed?: boolean;
  entityId?: string;
  color?: string;
  lineStyle?: string;
  layerId?: string;
  layerName?: string;
  category?: ExtractedEntityCategory;
  excluded?: boolean;
}

export interface PreModelCircle {
  cx: number;
  cy: number;
  radius: number;
  entityId?: string;
  color?: string;
  lineStyle?: string;
  layerId?: string;
  layerName?: string;
  category?: ExtractedEntityCategory;
  excluded?: boolean;
}

export interface ViewGridLine {
  id: string;
  viewId: string;
  orientation: "vertical" | "horizontal" | "oblique";
  posOnAxis: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  midX: number;
  midY: number;
  label: string;
  isFallback?: boolean;
  sourceEntityIds?: string[];
  excluded?: boolean;
  starred?: boolean;
  isManual?: boolean;
}

export interface PreModelViewGeometry {
  viewId: string;
  width: number;
  height: number;
  designSegments: PreModelSegment[];
  designCircles: PreModelCircle[];
  gridLines: ViewGridLine[];
  allGridLines: ViewGridLine[];
}

export interface ConnectionCheckResult {
  connectionId: string;
  status: "single" | "ok" | "mismatch";
  diffMm: number | null;
  ratioDiffPct: number | null;
  message: string;
}

export interface ViewPairAlignment {
  targetViewId: string;
  baseViewId: string;
  connectionCount: number;
  autoDisplayScaleRatio: number;
  recommendedCalibrationFactor: number | null;
  recommendedScaleDenominator: number | null;
  status: "none" | "single" | "ok" | "mismatch";
  inconsistentDrawing: boolean;
  maxDiffMm: number;
  summary: string;
  anchorOffsetLocal: { dx: number; dy: number } | null;
}

interface RawGridFrag {
  entityId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  explicitLabel?: string;
  hasGridLayer: boolean;
  isGenericUnnamedLayer: boolean;
}

const CHAIN_LINE_STYLES = new Set([
  "center",
  "center2",
  "dashdot",
  "dashdotdot",
  "phantom",
]);

const GRID_LAYER_NAME_RE = /通り|芯|grid|axis|center/i;
const GENERIC_UNNAMED_LAYER_RE =
  /^(?:0|default|layer[-_\s]?\d+|\d+[-_]\d+|レイヤー\s*\d+|既定|既定レイヤー)$/i;
const GRID_LABEL_TEXT_RE = /^(?:[XY]\d{1,2}[A-Z']?|[XY][A-Z]|通\d{1,2}|[XY]\d{1,2}通り?)$/i;

function normalizeGridLabelText(raw: string): string | null {
  const half = raw
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
    )
    .replace(/＇/g, "'")
    .trim();
  if (!half || !GRID_LABEL_TEXT_RE.test(half)) return null;
  if (/^[XY]\d{1,2}通り?$/i.test(half)) {
    return half.replace(/通り?$/, "").toUpperCase();
  }
  return half.toUpperCase();
}

export function buildSavedGridLinesSnapshot(
  allGridLines: ViewGridLine[]
): SavedGridLineSnapshot[] {
  return allGridLines.map((g) => ({
    id: g.id,
    orientation: g.orientation,
    posOnAxis: g.posOnAxis,
    x1: g.x1,
    y1: g.y1,
    x2: g.x2,
    y2: g.y2,
    midX: g.midX,
    midY: g.midY,
    label: g.label,
    ...(g.sourceEntityIds && g.sourceEntityIds.length > 0
      ? { sourceEntityIds: Array.from(new Set(g.sourceEntityIds)) }
      : {}),
    ...(g.excluded ? { excluded: true } : {}),
    ...(g.starred ? { starred: true } : {}),
    ...(g.id.startsWith("grid-p-") || g.isManual ? { isManual: true } : {}),
  }));
}

export function ensureSavedGridSnapshot(
  view: DrawingViewDefinition,
  allGridLines: ViewGridLine[]
): DrawingViewDefinition {
  if (Array.isArray(view.savedGridLines)) return view;
  return {
    ...view,
    savedGridLines: buildSavedGridLinesSnapshot(allGridLines),
  };
}

export function shiftSavedGridLinesForCropChange(
  saved: SavedGridLineSnapshot[],
  oldBounds: DrawingViewCropBounds,
  newBounds: DrawingViewCropBounds
): SavedGridLineSnapshot[] {
  const oldMinX = Math.min(oldBounds.x, oldBounds.x + oldBounds.width);
  const oldMinY = Math.min(oldBounds.y, oldBounds.y + oldBounds.height);
  const newMinX = Math.min(newBounds.x, newBounds.x + newBounds.width);
  const newMinY = Math.min(newBounds.y, newBounds.y + newBounds.height);
  const newW = Math.max(1, Math.abs(newBounds.width));
  const newH = Math.max(1, Math.abs(newBounds.height));
  const newLocalRect: DrawingViewCropBounds = {
    x: 0,
    y: 0,
    width: newW,
    height: newH,
  };
  const dxShift = oldMinX - newMinX;
  const dyShift = oldMinY - newMinY;

  const out: SavedGridLineSnapshot[] = [];
  for (const s of saved) {
    const clipped = clipSegmentToRect(
      s.x1 + dxShift,
      s.y1 + dyShift,
      s.x2 + dxShift,
      s.y2 + dyShift,
      newLocalRect
    );
    if (!clipped) continue;
    if (Math.hypot(clipped.x2 - clipped.x1, clipped.y2 - clipped.y1) < 1) {
      continue;
    }
    const midX = (clipped.x1 + clipped.x2) / 2;
    const midY = (clipped.y1 + clipped.y2) / 2;
    const posOnAxis =
      s.orientation === "vertical"
        ? midX
        : s.orientation === "horizontal"
          ? midY
          : Math.hypot(midX, midY);
    out.push({
      ...s,
      x1: clipped.x1,
      y1: clipped.y1,
      x2: clipped.x2,
      y2: clipped.y2,
      midX,
      midY,
      posOnAxis,
    });
  }
  return out;
}

export function allocateProvisionalGridLabel(
  usedLabels: Set<string>,
  prefix = "G"
): string {
  const safePrefix = (prefix || "G").trim().toUpperCase();
  let n = 1;
  while (usedLabels.has(`${safePrefix}${n}`)) {
    n += 1;
  }
  const label = `${safePrefix}${n}`;
  usedLabels.add(label.toUpperCase());
  return label;
}

export function findDuplicateActiveGridLabels(
  gridLines: ViewGridLine[]
): Map<string, ViewGridLine[]> {
  const groups = new Map<string, ViewGridLine[]>();
  for (const g of gridLines) {
    if (g.excluded) continue;
    const norm = g.label.trim().toUpperCase();
    if (!norm) continue;
    const list = groups.get(norm);
    if (list) list.push(g);
    else groups.set(norm, [g]);
  }
  const duplicates = new Map<string, ViewGridLine[]>();
  for (const [key, list] of groups.entries()) {
    if (list.length >= 2) duplicates.set(key, list);
  }
  return duplicates;
}

export function dedupeGridLinesInView(
  view: DrawingViewDefinition,
  allGridLines: ViewGridLine[]
): {
  nextView: DrawingViewDefinition;
  renamedCount: number;
  renames: { gridId: string; from: string; to: string }[];
} {
  const snapped = ensureSavedGridSnapshot(view, allGridLines);
  const duplicates = findDuplicateActiveGridLabels(allGridLines);
  if (duplicates.size === 0) {
    return { nextView: snapped, renamedCount: 0, renames: [] };
  }

  const usedLabels = new Set<string>();
  for (const g of allGridLines) {
    const norm = g.label.trim().toUpperCase();
    if (norm) usedLabels.add(norm);
  }

  const renameMap = new Map<string, string>();
  const renames: { gridId: string; from: string; to: string }[] = [];
  for (const list of duplicates.values()) {
    // Keep starred entry first; otherwise keep first in existing order
    const ordered = [...list].sort(
      (a, b) => (b.starred ? 1 : 0) - (a.starred ? 1 : 0)
    );
    for (let i = 1; i < ordered.length; i++) {
      const target = ordered[i];
      const nextLabel = allocateProvisionalGridLabel(usedLabels, "G");
      renameMap.set(target.id, nextLabel);
      renames.push({ gridId: target.id, from: target.label, to: nextLabel });
    }
  }

  const nextGridLabels: Record<string, string> = { ...(snapped.gridLabels || {}) };
  for (const [gridId, label] of renameMap.entries()) {
    nextGridLabels[gridId] = label;
  }

  const nextSaved = Array.isArray(snapped.savedGridLines)
    ? snapped.savedGridLines.map((s) => {
        const renamed = renameMap.get(s.id);
        return renamed ? { ...s, label: renamed } : s;
      })
    : undefined;

  return {
    nextView: {
      ...snapped,
      gridLabels: nextGridLabels,
      ...(nextSaved !== undefined ? { savedGridLines: nextSaved } : {}),
    },
    renamedCount: renames.length,
    renames,
  };
}

export function buildPromotedGridLineFromEntity(
  cadData: CadDocument,
  view: DrawingViewDefinition,
  entityId: string,
  existingLabels?: Iterable<string>
): ViewGridLine | null {
  const ent = (cadData?.entities || []).find((item) => item.id === entityId);
  if (!ent) return null;
  if (
    ent.type === "circle" ||
    ent.type === "arc" ||
    ent.type === "text" ||
    ent.type === "leader" ||
    ent.type === "cloud" ||
    ent.type === "hatch"
  ) {
    return null;
  }

  const bounds = view.cropBounds;
  const minX = Math.min(bounds.x, bounds.x + bounds.width);
  const minY = Math.min(bounds.y, bounds.y + bounds.height);

  const segs: { x1: number; y1: number; x2: number; y2: number; label?: string }[] = [];
  if (ent.type === "line" || ent.type === "gridAxis" || ent.type === "dimension") {
    const clipped = clipSegmentToRect(ent.p1.x, ent.p1.y, ent.p2.x, ent.p2.y, bounds);
    if (clipped && Math.hypot(clipped.x2 - clipped.x1, clipped.y2 - clipped.y1) >= 1) {
      segs.push({
        x1: clipped.x1 - minX,
        y1: clipped.y1 - minY,
        x2: clipped.x2 - minX,
        y2: clipped.y2 - minY,
        label: ent.type === "gridAxis" ? ent.label : undefined,
      });
    }
  } else if (ent.type === "polyline" && ent.points.length >= 2) {
    for (let i = 1; i < ent.points.length; i++) {
      const clipped = clipSegmentToRect(
        ent.points[i - 1].x,
        ent.points[i - 1].y,
        ent.points[i].x,
        ent.points[i].y,
        bounds
      );
      if (clipped && Math.hypot(clipped.x2 - clipped.x1, clipped.y2 - clipped.y1) >= 1) {
        segs.push({
          x1: clipped.x1 - minX,
          y1: clipped.y1 - minY,
          x2: clipped.x2 - minX,
          y2: clipped.y2 - minY,
        });
      }
    }
  } else if (ent.type === "rect") {
    const x0 = ent.x;
    const y0 = ent.y;
    const x1 = x0 + ent.width;
    const y1 = y0 + ent.height;
    const edges: [number, number, number, number][] = [
      [x0, y0, x1, y0],
      [x1, y0, x1, y1],
      [x1, y1, x0, y1],
      [x0, y1, x0, y0],
    ];
    for (const [ax, ay, bx, by] of edges) {
      const clipped = clipSegmentToRect(ax, ay, bx, by, bounds);
      if (clipped && Math.hypot(clipped.x2 - clipped.x1, clipped.y2 - clipped.y1) >= 1) {
        segs.push({
          x1: clipped.x1 - minX,
          y1: clipped.y1 - minY,
          x2: clipped.x2 - minX,
          y2: clipped.y2 - minY,
        });
      }
    }
  }

  if (segs.length === 0) return null;
  const x1 = segs[0].x1;
  const y1 = segs[0].y1;
  const x2 = segs[segs.length - 1].x2;
  const y2 = segs[segs.length - 1].y2;
  const dx = Math.abs(x2 - x1);
  const dy = Math.abs(y2 - y1);
  const orientation: ViewGridLine["orientation"] = isStrictVerticalDelta(dx, dy)
    ? "vertical"
    : isStrictHorizontalDelta(dx, dy)
      ? "horizontal"
      : "oblique";

  const usedLabels = new Set<string>();
  if (existingLabels) {
    for (const l of existingLabels) {
      const norm = l.trim().toUpperCase();
      if (norm) usedLabels.add(norm);
    }
  }
  for (const sg of view.savedGridLines || []) {
    const norm = sg.label.trim().toUpperCase();
    if (norm) usedLabels.add(norm);
  }
  for (const ov of Object.values(view.gridLabels || {})) {
    const norm = ov.trim().toUpperCase();
    if (norm) usedLabels.add(norm);
  }
  const rawLabel = segs[0].label?.trim() || "";
  const finalLabel =
    rawLabel && !usedLabels.has(rawLabel.toUpperCase())
      ? rawLabel
      : allocateProvisionalGridLabel(usedLabels, "G");

  return {
    id: `grid-p-${ent.id}`,
    viewId: view.id,
    orientation,
    posOnAxis:
      orientation === "vertical"
        ? (x1 + x2) / 2
        : orientation === "horizontal"
          ? (y1 + y2) / 2
          : Math.hypot((x1 + x2) / 2, (y1 + y2) / 2),
    x1,
    y1,
    x2,
    y2,
    midX: (x1 + x2) / 2,
    midY: (y1 + y2) / 2,
    label: finalLabel,
    sourceEntityIds: [ent.id],
    isManual: true,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function formatSignedMm(mm: number): string {
  const rounded = Math.round(mm);
  return rounded > 0 ? `+${rounded}mm` : `${rounded}mm`;
}

function pointToSegDistLocal(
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
  if (lenSq < 1e-9) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
}

function isCyanLikeColor(hexColor: string): boolean {
  const clean = hexColor.replace("#", "").trim().toLowerCase();
  if (!/^[0-9a-f]{6}$/.test(clean)) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return r <= 110 && g >= 160 && b >= 160;
}

export function isGridLineExcluded(
  g: ViewGridLine,
  gridExcludedSet: Set<string>
): boolean {
  if (gridExcludedSet.has(g.id)) return true;
  if (g.sourceEntityIds && g.sourceEntityIds.some((eid) => gridExcludedSet.has(eid))) {
    return true;
  }
  return false;
}

const GRID_ORIENT_RANK: Record<ViewGridLine["orientation"], number> = {
  vertical: 0,
  horizontal: 1,
  oblique: 2,
};

export function sortGridLinesWithStarredFirst(lines: ViewGridLine[]): ViewGridLine[] {
  return [...lines].sort((a, b) => {
    const starDiff = (b.starred ? 1 : 0) - (a.starred ? 1 : 0);
    if (starDiff !== 0) return starDiff;
    const orientDiff = GRID_ORIENT_RANK[a.orientation] - GRID_ORIENT_RANK[b.orientation];
    if (orientDiff !== 0) return orientDiff;
    return a.label.localeCompare(b.label, "ja", {
      numeric: true,
      sensitivity: "base",
    });
  });
}

export function toggleStarredGridInView(
  view: DrawingViewDefinition,
  gridId: string
): DrawingViewDefinition {
  const nextSet = new Set(view.starredGridIds || []);
  const snapHasStar = Boolean(
    Array.isArray(view.savedGridLines) &&
      view.savedGridLines.some((s) => s.id === gridId && s.starred)
  );
  const wasStarred = nextSet.has(gridId) || snapHasStar;
  if (wasStarred) {
    nextSet.delete(gridId);
  } else {
    nextSet.add(gridId);
  }
  const rest: DrawingViewDefinition = { ...view };
  if (nextSet.size > 0) rest.starredGridIds = Array.from(nextSet);
  else delete rest.starredGridIds;
  if (Array.isArray(view.savedGridLines)) {
    rest.savedGridLines = view.savedGridLines.map((s) => {
      if (s.id !== gridId) return s;
      const copy: SavedGridLineSnapshot = { ...s };
      if (!wasStarred) copy.starred = true;
      else delete copy.starred;
      return copy;
    });
  }
  return rest;
}

export function excludeNonStarredGridLinesFromView(
  view: DrawingViewDefinition,
  activeGridLines: ViewGridLine[]
): { nextView: DrawingViewDefinition; excludedCount: number } {
  const hasStarred = activeGridLines.some((g) => Boolean(g.starred));
  if (!hasStarred) {
    return { nextView: view, excludedCount: 0 };
  }
  const nonStarred = activeGridLines.filter((g) => !g.starred);
  if (nonStarred.length === 0) {
    return { nextView: view, excludedCount: 0 };
  }
  return {
    nextView: excludeGridLinesFromView(view, nonStarred),
    excludedCount: nonStarred.length,
  };
}

export function reopenPartForReediting(
  view: DrawingViewDefinition
): DrawingViewDefinition {
  return {
    ...view,
    partStatus: "selecting",
  };
}

export function excludeGridLinesFromView(
  view: DrawingViewDefinition,
  targets: ViewGridLine[],
  extraEntityIds: string[] = []
): DrawingViewDefinition {
  const nextExcluded = new Set(view.gridExcludedIds || []);
  const targetGridIds = new Set<string>();
  const targetEntityIds = new Set<string>();
  const removePromoted = new Set<string>();
  for (const t of targets) {
    nextExcluded.add(t.id);
    targetGridIds.add(t.id);
    for (const eid of t.sourceEntityIds || []) {
      nextExcluded.add(eid);
      targetEntityIds.add(eid);
      removePromoted.add(eid);
    }
  }
  for (const eid of extraEntityIds) {
    if (eid) {
      nextExcluded.add(eid);
      targetEntityIds.add(eid);
      removePromoted.add(eid);
    }
  }
  const nextPromoted = (view.promotedGridEntityIds || []).filter(
    (id) => !removePromoted.has(id)
  );
  const rest: DrawingViewDefinition = {
    ...view,
    gridExcludedIds: Array.from(nextExcluded),
  };
  if (nextPromoted.length > 0) rest.promotedGridEntityIds = nextPromoted;
  else delete rest.promotedGridEntityIds;
  if (Array.isArray(view.savedGridLines)) {
    rest.savedGridLines = view.savedGridLines.map((s) => {
      const matched =
        targetGridIds.has(s.id) ||
        (s.sourceEntityIds || []).some((eid) => targetEntityIds.has(eid));
      return matched ? { ...s, excluded: true } : s;
    });
  }
  return rest;
}

export function restoreGridLineInView(
  view: DrawingViewDefinition,
  target: ViewGridLine
): DrawingViewDefinition {
  const clearIds = new Set<string>([target.id, ...(target.sourceEntityIds || [])]);
  const nextGridExcluded = (view.gridExcludedIds || []).filter(
    (id) => !clearIds.has(id)
  );
  const nextManualExcluded = (view.excludedEntityIds || []).filter(
    (id) => !clearIds.has(id)
  );
  const nextPromoted = new Set(view.promotedGridEntityIds || []);
  const rest: DrawingViewDefinition = { ...view };
  if (Array.isArray(view.savedGridLines)) {
    rest.savedGridLines = view.savedGridLines.map((s) => {
      const matched =
        s.id === target.id ||
        (s.sourceEntityIds || []).some((eid) => clearIds.has(eid));
      if (!matched) return s;
      const copy: SavedGridLineSnapshot = { ...s };
      delete copy.excluded;
      if (copy.isManual || copy.id.startsWith("grid-p-")) {
        for (const eid of copy.sourceEntityIds || []) nextPromoted.add(eid);
      }
      return copy;
    });
  }
  if (target.isManual || target.id.startsWith("grid-p-")) {
    for (const eid of target.sourceEntityIds || []) nextPromoted.add(eid);
  }
  if (nextGridExcluded.length > 0) rest.gridExcludedIds = nextGridExcluded;
  else delete rest.gridExcludedIds;
  if (nextManualExcluded.length > 0) rest.excludedEntityIds = nextManualExcluded;
  else delete rest.excludedEntityIds;
  if (nextPromoted.size > 0) rest.promotedGridEntityIds = Array.from(nextPromoted);
  else delete rest.promotedGridEntityIds;
  return rest;
}

export function restoreAllGridLinesInView(
  view: DrawingViewDefinition,
  allGridLines: ViewGridLine[]
): DrawingViewDefinition {
  const clearEntityIds = new Set<string>();
  const nextPromoted = new Set(view.promotedGridEntityIds || []);
  for (const g of allGridLines) {
    for (const eid of g.sourceEntityIds || []) {
      clearEntityIds.add(eid);
      if (g.isManual || g.id.startsWith("grid-p-")) nextPromoted.add(eid);
    }
  }
  const nextManualExcluded = (view.excludedEntityIds || []).filter(
    (id) => !clearEntityIds.has(id)
  );
  const rest: DrawingViewDefinition = { ...view };
  delete rest.gridExcludedIds;
  if (Array.isArray(view.savedGridLines)) {
    rest.savedGridLines = view.savedGridLines.map((s) => {
      if (s.isManual || s.id.startsWith("grid-p-")) {
        for (const eid of s.sourceEntityIds || []) nextPromoted.add(eid);
      }
      if (!s.excluded) return s;
      const copy: SavedGridLineSnapshot = { ...s };
      delete copy.excluded;
      return copy;
    });
  }
  if (nextManualExcluded.length > 0) rest.excludedEntityIds = nextManualExcluded;
  else delete rest.excludedEntityIds;
  if (nextPromoted.size > 0) rest.promotedGridEntityIds = Array.from(nextPromoted);
  else delete rest.promotedGridEntityIds;
  return rest;
}

export function findGridLineForEntity(
  allGridLines: ViewGridLine[],
  entityId: string,
  clickLocalPt?: { x: number; y: number }
): ViewGridLine | null {
  const matches = allGridLines.filter(
    (g) => g.id === entityId || (g.sourceEntityIds || []).includes(entityId)
  );
  if (matches.length === 0) return null;
  if (matches.length === 1 || !clickLocalPt) return matches[0];
  let best = matches[0];
  let bestDist = Infinity;
  for (const g of matches) {
    const d = pointToSegDistLocal(
      clickLocalPt.x,
      clickLocalPt.y,
      g.x1,
      g.y1,
      g.x2,
      g.y2
    );
    if (d < bestDist) {
      bestDist = d;
      best = g;
    }
  }
  return best;
}

export function toggleGridEntityInView(
  view: DrawingViewDefinition,
  entityId: string,
  baseCategory: ExtractedEntityCategory,
  allGridLines: ViewGridLine[],
  preferredGridId?: string
): { nextView: DrawingViewDefinition; action: "excluded" | "restored" | "promoted" } {
  const matched =
    (preferredGridId
      ? allGridLines.find((g) => g.id === preferredGridId) || null
      : null) || findGridLineForEntity(allGridLines, entityId);
  if (matched) {
    if (!matched.excluded) {
      return {
        nextView: excludeGridLinesFromView(view, [matched], [entityId]),
        action: "excluded",
      };
    }
    return {
      nextView: restoreGridLineInView(view, matched),
      action: "restored",
    };
  }
  const promoted = new Set(view.promotedGridEntityIds || []);
  const gridExcluded = new Set(view.gridExcludedIds || []);
  const manualExcluded = new Set(view.excludedEntityIds || []);
  if (baseCategory === "gridAxis" && !gridExcluded.has(entityId) && !manualExcluded.has(entityId)) {
    gridExcluded.add(entityId);
    promoted.delete(entityId);
    const rest: DrawingViewDefinition = {
      ...view,
      gridExcludedIds: Array.from(gridExcluded),
    };
    if (promoted.size > 0) rest.promotedGridEntityIds = Array.from(promoted);
    else delete rest.promotedGridEntityIds;
    return { nextView: rest, action: "excluded" };
  }
  gridExcluded.delete(entityId);
  manualExcluded.delete(entityId);
  if (baseCategory !== "gridAxis") promoted.add(entityId);
  const rest: DrawingViewDefinition = { ...view };
  if (gridExcluded.size > 0) rest.gridExcludedIds = Array.from(gridExcluded);
  else delete rest.gridExcludedIds;
  if (manualExcluded.size > 0) rest.excludedEntityIds = Array.from(manualExcluded);
  else delete rest.excludedEntityIds;
  if (promoted.size > 0) rest.promotedGridEntityIds = Array.from(promoted);
  else delete rest.promotedGridEntityIds;
  return {
    nextView: rest,
    action: baseCategory === "gridAxis" ? "restored" : "promoted",
  };
}

export function promoteEntityAsNewGridInView(
  view: DrawingViewDefinition,
  entityId: string,
  cadData?: CadDocument
): { nextView: DrawingViewDefinition; createdGridId: string } {
  const createdGridId = `grid-p-${entityId}`;
  const promoted = new Set(view.promotedGridEntityIds || []);
  promoted.add(entityId);
  const gridExcluded = (view.gridExcludedIds || []).filter(
    (id) => id !== entityId && id !== createdGridId
  );
  const manualExcluded = (view.excludedEntityIds || []).filter(
    (id) => id !== entityId && id !== createdGridId
  );
  const rest: DrawingViewDefinition = {
    ...view,
    promotedGridEntityIds: Array.from(promoted),
  };
  if (gridExcluded.length > 0) rest.gridExcludedIds = gridExcluded;
  else delete rest.gridExcludedIds;
  if (manualExcluded.length > 0) rest.excludedEntityIds = manualExcluded;
  else delete rest.excludedEntityIds;

  if (Array.isArray(view.savedGridLines)) {
    const existingIdx = view.savedGridLines.findIndex(
      (s) => s.id === createdGridId || (s.sourceEntityIds || []).includes(entityId)
    );
    if (existingIdx >= 0) {
      rest.savedGridLines = view.savedGridLines.map((s, i) => {
        if (i !== existingIdx) return s;
        const copy: SavedGridLineSnapshot = { ...s };
        delete copy.excluded;
        copy.isManual = true;
        return copy;
      });
    } else if (cadData) {
      const existingLabels = [
        ...view.savedGridLines.map((s) => s.label),
        ...Object.values(view.gridLabels || {}),
      ];
      const built = buildPromotedGridLineFromEntity(
        cadData,
        rest,
        entityId,
        existingLabels
      );
      if (built) {
        rest.savedGridLines = [
          ...view.savedGridLines,
          ...buildSavedGridLinesSnapshot([built]),
        ];
      }
    }
  }
  return { nextView: rest, createdGridId };
}

function isStrictVerticalDelta(dx: number, dy: number): boolean {
  return dy >= 2 && dx <= Math.max(1.5, dy * 0.015);
}

function isStrictHorizontalDelta(dx: number, dy: number): boolean {
  return dx >= 2 && dy <= Math.max(1.5, dx * 0.015);
}

export function isObliqueEntityInGridTab(ent: CadEntity): boolean {
  if (ent.type === "line" || ent.type === "gridAxis" || ent.type === "dimension") {
    const dx = Math.abs(ent.p2.x - ent.p1.x);
    const dy = Math.abs(ent.p2.y - ent.p1.y);
    if (Math.hypot(dx, dy) < 1) return false;
    return !isStrictVerticalDelta(dx, dy) && !isStrictHorizontalDelta(dx, dy);
  }
  if (ent.type === "polyline" && ent.points.length >= 2) {
    let validCount = 0;
    for (let i = 1; i < ent.points.length; i++) {
      const dx = Math.abs(ent.points[i].x - ent.points[i - 1].x);
      const dy = Math.abs(ent.points[i].y - ent.points[i - 1].y);
      if (Math.hypot(dx, dy) < 1) continue;
      validCount += 1;
      if (isStrictVerticalDelta(dx, dy) || isStrictHorizontalDelta(dx, dy)) {
        return false;
      }
    }
    return validCount > 0;
  }
  return false;
}

export function resolveGridTabEntitySets(
  cadData: CadDocument,
  view: DrawingViewDefinition,
  allGridLines: ViewGridLine[],
  opts?: {
    excludeGridCircles?: boolean;
    excludeGridObliques?: boolean;
  }
): {
  activeGridEntityIds: Set<string>;
  excludedGridEntityIds: Set<string>;
  excludedGridTextIds: Set<string>;
  excludedByRuleEntityIds: Set<string>;
} {
  const excludeGridCircles = opts?.excludeGridCircles ?? true;
  const excludeGridObliques = opts?.excludeGridObliques ?? true;
  const activeGridEntityIds = new Set<string>();
  const excludedGridEntityIds = new Set<string>();
  const excludedGridTextIds = new Set<string>();
  const excludedByRuleEntityIds = new Set<string>();

  const bounds = view.cropBounds;
  const minX = Math.min(bounds.x, bounds.x + bounds.width);
  const minY = Math.min(bounds.y, bounds.y + bounds.height);
  const maxX = Math.max(bounds.x, bounds.x + bounds.width);
  const maxY = Math.max(bounds.y, bounds.y + bounds.height);
  const gridExcludedSet = new Set(view.gridExcludedIds || []);

  const worldGrids = allGridLines.map((g) => ({
    grid: g,
    x1: minX + g.x1,
    y1: minY + g.y1,
    x2: minX + g.x2,
    y2: minY + g.y2,
    excluded: Boolean(g.excluded),
  }));

  for (const wg of worldGrids) {
    for (const eid of wg.grid.sourceEntityIds || []) {
      if (wg.excluded) excludedGridEntityIds.add(eid);
      else activeGridEntityIds.add(eid);
    }
  }

  for (const eid of gridExcludedSet) {
    if (!activeGridEntityIds.has(eid)) {
      excludedGridEntityIds.add(eid);
    }
  }

  const activeWorldGrids = worldGrids.filter((wg) => !wg.excluded);
  const excludedWorldGrids = worldGrids.filter((wg) => wg.excluded);

  const layerMap = new Map<string, CadLayer>();
  for (const l of cadData?.layers || []) layerMap.set(l.id, l);

  const nearestDistToGrids = (
    px: number,
    py: number,
    list: typeof worldGrids
  ): { dist: number; label: string } => {
    let best = Infinity;
    let bestLabel = "";
    for (const wg of list) {
      const dSeg = pointToSegDistLocal(px, py, wg.x1, wg.y1, wg.x2, wg.y2);
      const dEnd = Math.min(
        Math.hypot(px - wg.x1, py - wg.y1),
        Math.hypot(px - wg.x2, py - wg.y2)
      );
      const d = Math.min(dSeg, dEnd);
      if (d < best) {
        best = d;
        bestLabel = wg.grid.label;
      }
    }
    return { dist: best, label: bestLabel };
  };

  for (const ent of cadData?.entities || []) {
    if (ent.type === "text") {
      if (excludedWorldGrids.length === 0) continue;
      const tx = ent.position.x;
      const ty = ent.position.y;
      if (tx < minX - 100 || tx > maxX + 100 || ty < minY - 100 || ty > maxY + 100) {
        continue;
      }
      const txt = (ent.text || "").trim();
      if (!txt || txt.length > 8) continue;
      const nearEx = nearestDistToGrids(tx, ty, excludedWorldGrids);
      const nearAct = nearestDistToGrids(tx, ty, activeWorldGrids);
      const matchesExcludedLabel = excludedWorldGrids.some(
        (wg) => wg.grid.label.trim().toLowerCase() === txt.toLowerCase()
      );
      if (
        (nearEx.dist <= 600 && nearEx.dist < nearAct.dist) ||
        (matchesExcludedLabel && nearEx.dist <= 1200 && nearEx.dist < nearAct.dist)
      ) {
        excludedGridTextIds.add(ent.id);
      }
      continue;
    }

    if (ent.type === "circle" || ent.type === "arc") {
      const cx = ent.center.x;
      const cy = ent.center.y;
      if (cx < minX - ent.radius || cx > maxX + ent.radius || cy < minY - ent.radius || cy > maxY + ent.radius) {
        continue;
      }
      if (excludeGridCircles) {
        activeGridEntityIds.delete(ent.id);
        excludedGridEntityIds.add(ent.id);
        excludedByRuleEntityIds.add(ent.id);
        continue;
      }
      if (activeGridEntityIds.has(ent.id) || excludedGridEntityIds.has(ent.id)) {
        continue;
      }
      const thresh = Math.max(ent.radius * 3, 500);
      const nearEx = nearestDistToGrids(cx, cy, excludedWorldGrids);
      const nearAct = nearestDistToGrids(cx, cy, activeWorldGrids);
      if (nearEx.dist <= thresh && nearEx.dist < nearAct.dist) {
        excludedGridEntityIds.add(ent.id);
      } else if (nearAct.dist <= thresh && nearAct.dist <= nearEx.dist) {
        const attrs = getEntityEffectiveAttributes(ent, layerMap);
        if (ent.radius <= 600 && isCyanLikeColor(attrs.color)) {
          activeGridEntityIds.add(ent.id);
        }
      }
      continue;
    }

    if (activeGridEntityIds.has(ent.id) || excludedGridEntityIds.has(ent.id)) {
      continue;
    }

    if (excludeGridObliques && isObliqueEntityInGridTab(ent)) {
      let inBounds = false;
      if (ent.type === "line" || ent.type === "gridAxis" || ent.type === "dimension") {
        inBounds = clipSegmentToRect(ent.p1.x, ent.p1.y, ent.p2.x, ent.p2.y, bounds) !== null;
      } else if (ent.type === "polyline" && ent.points.length >= 2) {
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
            inBounds = true;
            break;
          }
        }
      }
      if (inBounds) {
        excludedGridEntityIds.add(ent.id);
        excludedByRuleEntityIds.add(ent.id);
        continue;
      }
    }

    if (ent.type === "line" || ent.type === "gridAxis" || ent.type === "dimension") {
      const attrs = getEntityEffectiveAttributes(ent, layerMap);
      const isCyanOrGrid =
        ent.type === "gridAxis" ||
        ent.type === "dimension" ||
        isCyanLikeColor(attrs.color);
      if (!isCyanOrGrid || excludedWorldGrids.length === 0) continue;
      if (!clipSegmentToRect(ent.p1.x, ent.p1.y, ent.p2.x, ent.p2.y, bounds)) continue;
      const mx = (ent.p1.x + ent.p2.x) / 2;
      const my = (ent.p1.y + ent.p2.y) / 2;
      const nearEx = nearestDistToGrids(mx, my, excludedWorldGrids);
      const nearAct = nearestDistToGrids(mx, my, activeWorldGrids);
      const tol = Math.max(80, Math.min(bounds.width, bounds.height) * 0.04);
      const isAlignedWithExcluded = excludedWorldGrids.some((wg) => {
        if (wg.grid.orientation === "vertical") {
          return Math.abs(ent.p1.x - wg.x1) <= tol && Math.abs(ent.p2.x - wg.x1) <= tol;
        }
        if (wg.grid.orientation === "horizontal") {
          return Math.abs(ent.p1.y - wg.y1) <= tol && Math.abs(ent.p2.y - wg.y1) <= tol;
        }
        return false;
      });
      if ((isAlignedWithExcluded && nearEx.dist < nearAct.dist) || (nearEx.dist <= tol && nearEx.dist < nearAct.dist)) {
        excludedGridEntityIds.add(ent.id);
      }
    }
  }

  return {
    activeGridEntityIds,
    excludedGridEntityIds,
    excludedGridTextIds,
    excludedByRuleEntityIds,
  };
}

interface GridLabelTextPoint {
  id: string;
  x: number;
  y: number;
  label: string;
}

function mergeOrthogonalFrags(
  viewId: string,
  frags: RawGridFrag[],
  opts: {
    width: number;
    height: number;
    minX: number;
    minY: number;
    gridLabelTexts: GridLabelTextPoint[];
    excludeObliques: boolean;
  }
): ViewGridLine[] {
  // Only join collinear segments on essentially the exact same coordinate axis (no proximity merge of distinct parallel lines!)
  const COINCIDENT_AXIS_TOL = 1.0;
  const { width, height, minX, minY, gridLabelTexts, excludeObliques } = opts;
  // Strict distance cap so a single Y1/X1 text never leaks onto parallel lines 1,900mm+ away
  const labelTol = Math.min(1200, Math.max(350, Math.min(width, height) * 0.08));
  const perpTol = Math.min(600, labelTol * 0.65);

  type Cluster = {
    posSum: number;
    count: number;
    minSpan: number;
    maxSpan: number;
    label?: string;
    entityIds: Set<string>;
    hasGridLayer: boolean;
    isGenericUnnamedLayer: boolean;
    hasEndpointLabel: boolean;
    spanRatio: number;
  };

  const verts: Cluster[] = [];
  const horizs: Cluster[] = [];
  const obliques: (RawGridFrag & {
    len: number;
    hasEndpointLabel: boolean;
    label?: string;
    spanRatio: number;
  })[] = [];

  for (const frag of frags) {
    const dx = Math.abs(frag.x2 - frag.x1);
    const dy = Math.abs(frag.y2 - frag.y1);
    if (isStrictVerticalDelta(dx, dy)) {
      const pos = (frag.x1 + frag.x2) / 2;
      const yMin = Math.min(frag.y1, frag.y2);
      const yMax = Math.max(frag.y1, frag.y2);
      const hit = verts.find((c) => Math.abs(c.posSum / c.count - pos) <= COINCIDENT_AXIS_TOL);
      if (hit) {
        hit.posSum += pos;
        hit.count += 1;
        hit.minSpan = Math.min(hit.minSpan, yMin);
        hit.maxSpan = Math.max(hit.maxSpan, yMax);
        hit.entityIds.add(frag.entityId);
        if (!hit.label && frag.explicitLabel) hit.label = frag.explicitLabel;
        if (frag.hasGridLayer) hit.hasGridLayer = true;
        if (!frag.isGenericUnnamedLayer) hit.isGenericUnnamedLayer = false;
      } else {
        verts.push({
          posSum: pos,
          count: 1,
          minSpan: yMin,
          maxSpan: yMax,
          label: frag.explicitLabel,
          entityIds: new Set([frag.entityId]),
          hasGridLayer: frag.hasGridLayer,
          isGenericUnnamedLayer: frag.isGenericUnnamedLayer,
          hasEndpointLabel: false,
          spanRatio: 0,
        });
      }
    } else if (isStrictHorizontalDelta(dx, dy)) {
      const pos = (frag.y1 + frag.y2) / 2;
      const xMin = Math.min(frag.x1, frag.x2);
      const xMax = Math.max(frag.x1, frag.x2);
      const hit = horizs.find((c) => Math.abs(c.posSum / c.count - pos) <= COINCIDENT_AXIS_TOL);
      if (hit) {
        hit.posSum += pos;
        hit.count += 1;
        hit.minSpan = Math.min(hit.minSpan, xMin);
        hit.maxSpan = Math.max(hit.maxSpan, xMax);
        hit.entityIds.add(frag.entityId);
        if (!hit.label && frag.explicitLabel) hit.label = frag.explicitLabel;
        if (frag.hasGridLayer) hit.hasGridLayer = true;
        if (!frag.isGenericUnnamedLayer) hit.isGenericUnnamedLayer = false;
      } else {
        horizs.push({
          posSum: pos,
          count: 1,
          minSpan: xMin,
          maxSpan: xMax,
          label: frag.explicitLabel,
          entityIds: new Set([frag.entityId]),
          hasGridLayer: frag.hasGridLayer,
          isGenericUnnamedLayer: frag.isGenericUnnamedLayer,
          hasEndpointLabel: false,
          spanRatio: 0,
        });
      }
    } else if (!excludeObliques) {
      const len = Math.hypot(frag.x2 - frag.x1, frag.y2 - frag.y1);
      const spanRatio = len / Math.max(1, Math.min(width, height));
      if (spanRatio >= 0.25) {
        obliques.push({
          ...frag,
          len,
          spanRatio,
          hasEndpointLabel: false,
          label: frag.explicitLabel?.trim() || undefined,
        });
      }
    }
  }

  // Condition 2: length ratio >= 25% of crop span
  const validVerts = verts.filter((c) => {
    c.spanRatio = (c.maxSpan - c.minSpan) / Math.max(1, height);
    return c.spanRatio >= 0.25;
  });

  const validHorizs = horizs.filter((c) => {
    c.spanRatio = (c.maxSpan - c.minSpan) / Math.max(1, width);
    return c.spanRatio >= 0.25;
  });

  // Condition 3: Global greedy nearest-pair 1-to-1 matching (1 text entity = at most 1 grid line)
  type MatchTarget = {
    label?: string;
    hasEndpointLabel: boolean;
  };
  type MatchPair = {
    candKey: string;
    target: MatchTarget;
    textIdx: number;
    label: string;
    dist: number;
  };

  const usedAssignedLabels = new Set<string>();
  const registerExplicitLabel = (target: MatchTarget) => {
    const raw = target.label?.trim();
    if (!raw) return;
    const norm = raw.toUpperCase();
    if (usedAssignedLabels.has(norm)) {
      target.label = undefined;
    } else {
      usedAssignedLabels.add(norm);
    }
  };
  for (const c of validVerts) registerExplicitLabel(c);
  for (const c of validHorizs) registerExplicitLabel(c);
  for (const f of obliques) registerExplicitLabel(f);

  const pairs: MatchPair[] = [];
  validVerts.forEach((c, idx) => {
    if (c.label?.trim()) return;
    const wx = minX + c.posSum / c.count;
    const wy1 = minY + c.minSpan;
    const wy2 = minY + c.maxSpan;
    gridLabelTexts.forEach((item, textIdx) => {
      if (Math.abs(item.x - wx) > perpTol) return;
      const dist = Math.min(
        Math.hypot(item.x - wx, item.y - wy1),
        Math.hypot(item.x - wx, item.y - wy2)
      );
      if (dist <= labelTol) {
        pairs.push({ candKey: `v-${idx}`, target: c, textIdx, label: item.label, dist });
      }
    });
  });

  validHorizs.forEach((c, idx) => {
    if (c.label?.trim()) return;
    const wy = minY + c.posSum / c.count;
    const wx1 = minX + c.minSpan;
    const wx2 = minX + c.maxSpan;
    gridLabelTexts.forEach((item, textIdx) => {
      if (Math.abs(item.y - wy) > perpTol) return;
      const dist = Math.min(
        Math.hypot(item.x - wx1, item.y - wy),
        Math.hypot(item.x - wx2, item.y - wy)
      );
      if (dist <= labelTol) {
        pairs.push({ candKey: `h-${idx}`, target: c, textIdx, label: item.label, dist });
      }
    });
  });

  obliques.forEach((f, idx) => {
    if (f.label?.trim()) return;
    const wx1 = minX + f.x1;
    const wy1 = minY + f.y1;
    const wx2 = minX + f.x2;
    const wy2 = minY + f.y2;
    gridLabelTexts.forEach((item, textIdx) => {
      const dist = Math.min(
        Math.hypot(item.x - wx1, item.y - wy1),
        Math.hypot(item.x - wx2, item.y - wy2)
      );
      if (dist <= labelTol) {
        pairs.push({ candKey: `o-${idx}`, target: f, textIdx, label: item.label, dist });
      }
    });
  });

  pairs.sort((a, b) => a.dist - b.dist);
  const usedTextIndices = new Set<number>();
  const assignedCandKeys = new Set<string>();
  for (const pair of pairs) {
    if (usedTextIndices.has(pair.textIdx)) continue;
    if (assignedCandKeys.has(pair.candKey)) continue;
    const norm = pair.label.trim().toUpperCase();
    if (!norm || usedAssignedLabels.has(norm)) continue;
    pair.target.label = pair.label.trim();
    pair.target.hasEndpointLabel = true;
    usedTextIndices.add(pair.textIdx);
    assignedCandKeys.add(pair.candKey);
    usedAssignedLabels.add(norm);
  }

  const hasPriorityMatch =
    validVerts.some((c) => c.hasGridLayer || c.hasEndpointLabel) ||
    validHorizs.some((c) => c.hasGridLayer || c.hasEndpointLabel) ||
    obliques.some((f) => f.hasGridLayer || f.hasEndpointLabel);

  const filteredVerts = validVerts
    .filter((c) =>
      hasPriorityMatch
        ? c.hasGridLayer || c.hasEndpointLabel
        : c.isGenericUnnamedLayer && c.spanRatio >= 0.55
    )
    .sort((a, b) => a.posSum / a.count - b.posSum / b.count)
    .slice(0, 120);

  const filteredHorizs = validHorizs
    .filter((c) =>
      hasPriorityMatch
        ? c.hasGridLayer || c.hasEndpointLabel
        : c.isGenericUnnamedLayer && c.spanRatio >= 0.55
    )
    .sort((a, b) => a.posSum / a.count - b.posSum / b.count)
    .slice(0, 120);

  const filteredObliques = excludeObliques
    ? []
    : obliques
        .filter((f) =>
          hasPriorityMatch
            ? f.hasGridLayer || f.hasEndpointLabel
            : f.isGenericUnnamedLayer && f.spanRatio >= 0.55
        )
        .slice(0, 32);

  // Reserve all valid matched/explicit labels first, then assign unique provisional G1, G2, ... to unmatched lines
  const finalUsedLabels = new Set<string>();
  const resolveUniqueLabel = (raw?: string): string => {
    const trimmed = raw?.trim() || "";
    if (trimmed && !finalUsedLabels.has(trimmed.toUpperCase())) {
      finalUsedLabels.add(trimmed.toUpperCase());
      return trimmed;
    }
    return allocateProvisionalGridLabel(finalUsedLabels, "G");
  };
  for (const c of filteredVerts) {
    const trimmed = c.label?.trim();
    if (trimmed && !finalUsedLabels.has(trimmed.toUpperCase())) {
      finalUsedLabels.add(trimmed.toUpperCase());
    } else if (trimmed) {
      c.label = undefined;
    }
  }
  for (const c of filteredHorizs) {
    const trimmed = c.label?.trim();
    if (trimmed && !finalUsedLabels.has(trimmed.toUpperCase())) {
      finalUsedLabels.add(trimmed.toUpperCase());
    } else if (trimmed) {
      c.label = undefined;
    }
  }
  for (const f of filteredObliques) {
    const trimmed = f.label?.trim();
    if (trimmed && !finalUsedLabels.has(trimmed.toUpperCase())) {
      finalUsedLabels.add(trimmed.toUpperCase());
    } else if (trimmed) {
      f.label = undefined;
    }
  }

  const out: ViewGridLine[] = [];

  filteredVerts.forEach((c, idx) => {
    const x = c.posSum / c.count;
    out.push({
      id: `grid-v-${idx}`,
      viewId,
      orientation: "vertical",
      posOnAxis: x,
      x1: x,
      y1: c.minSpan,
      x2: x,
      y2: c.maxSpan,
      midX: x,
      midY: (c.minSpan + c.maxSpan) / 2,
      label: c.label?.trim() || resolveUniqueLabel(undefined),
      sourceEntityIds: Array.from(c.entityIds),
    });
  });

  filteredHorizs.forEach((c, idx) => {
    const y = c.posSum / c.count;
    out.push({
      id: `grid-h-${idx}`,
      viewId,
      orientation: "horizontal",
      posOnAxis: y,
      x1: c.minSpan,
      y1: y,
      x2: c.maxSpan,
      y2: y,
      midX: (c.minSpan + c.maxSpan) / 2,
      midY: y,
      label: c.label?.trim() || resolveUniqueLabel(undefined),
      sourceEntityIds: Array.from(c.entityIds),
    });
  });

  filteredObliques.forEach((f, idx) => {
    out.push({
      id: `grid-o-${idx}`,
      viewId,
      orientation: "oblique",
      posOnAxis: Math.hypot((f.x1 + f.x2) / 2, (f.y1 + f.y2) / 2),
      x1: f.x1,
      y1: f.y1,
      x2: f.x2,
      y2: f.y2,
      midX: (f.x1 + f.x2) / 2,
      midY: (f.y1 + f.y2) / 2,
      label: f.label?.trim() || resolveUniqueLabel(undefined),
      sourceEntityIds: [f.entityId],
    });
  });

  return out;
}

/**
 * モデル前配置用に、寸法線・テキストを除外し「設計実線」と「通り芯」を分離抽出する。
 * 座標はビュー切り出し領域の左下 (0, 0)〜(width, height) のローカル座標へ変換する。
 * - view.savedGridLines が存在する場合（保存済みパーツ）は自動抽出を再実行せずスナップショットをそのまま使用する。
 * - view.savedGridLines が未定義の場合（初回作成・未移行パーツ）のみ、厳格な初回抽出条件を適用する。
 */
export function extractPreModelViewGeometry(
  cadData: CadDocument,
  view: DrawingViewDefinition,
  opts?: {
    excludeObliqueGrids?: boolean;
  }
): PreModelViewGeometry {
  const excludeObliqueGrids = opts?.excludeObliqueGrids ?? true;
  const bounds = view.cropBounds;
  const minX = Math.min(bounds.x, bounds.x + bounds.width);
  const minY = Math.min(bounds.y, bounds.y + bounds.height);
  const width = Math.max(1, Math.abs(bounds.width));
  const height = Math.max(1, Math.abs(bounds.height));
  const maxX = minX + width;
  const maxY = minY + height;

  const layerMap = new Map<string, CadLayer>();
  for (const l of cadData?.layers || []) {
    layerMap.set(l.id, l);
  }

  const f = normalizeEntityFilter(view.entityFilter);
  const manualExcludedSet = new Set(view.excludedEntityIds || []);
  const gridExcludedSet = new Set(view.gridExcludedIds || []);
  const promotedGridSet = new Set(view.promotedGridEntityIds || []);
  const excludedLayerSet = new Set(f.excludedLayerIds);
  const excludedColorSet = new Set(f.excludedColors.map((c) => normalizeColorKey(c)));
  const excludedStyleSet = new Set(f.excludedLineStyles.map((s) => s.toLowerCase()));
  const nonStructAnalysis = analyzeNonStructuralEntities(cadData);

  const hasSavedSnapshot = Array.isArray(view.savedGridLines);
  const savedActiveEntityIds = new Set<string>();
  const savedCoveredGridIds = new Set<string>();
  const savedCoveredEntityIds = new Set<string>();
  if (hasSavedSnapshot && view.savedGridLines) {
    for (const sg of view.savedGridLines) {
      savedCoveredGridIds.add(sg.id);
      const isSgExcluded = Boolean(sg.excluded) || isGridLineExcluded({ ...sg, viewId: view.id }, gridExcludedSet);
      for (const eid of sg.sourceEntityIds || []) {
        savedCoveredEntityIds.add(eid);
        if (!isSgExcluded) savedActiveEntityIds.add(eid);
      }
    }
  }

  const designSegments: PreModelSegment[] = [];
  const designCircles: PreModelCircle[] = [];
  const gridFrags: RawGridFrag[] = [];
  const promotedGridLines: ViewGridLine[] = [];
  const gridLabelTexts: GridLabelTextPoint[] = [];

  if (!hasSavedSnapshot) {
    const margin = Math.max(800, Math.max(width, height) * 0.15);
    for (const ent of cadData?.entities || []) {
      if (ent.type !== "text") continue;
      const tx = ent.position.x;
      const ty = ent.position.y;
      if (tx < minX - margin || tx > maxX + margin || ty < minY - margin || ty > maxY + margin) {
        continue;
      }
      const norm = normalizeGridLabelText(ent.text || "");
      if (norm) {
        gridLabelTexts.push({ id: ent.id, x: tx, y: ty, label: norm });
      }
    }
  }

  let activeDesignSegCount = 0;
  let excludedDesignSegCount = 0;
  let activeDesignCircleCount = 0;
  let excludedDesignCircleCount = 0;
  const MAX_ACTIVE_DESIGN_SEGS = 2400;
  const MAX_EXCLUDED_DESIGN_SEGS = 240;
  const MAX_ACTIVE_DESIGN_CIRCLES = 300;
  const MAX_EXCLUDED_DESIGN_CIRCLES = 80;

  const pushDesign = (
    ax: number,
    ay: number,
    bx: number,
    by: number,
    dashed: boolean,
    meta: {
      entityId: string;
      color: string;
      lineStyle: string;
      layerId: string;
      layerName: string;
      category: ExtractedEntityCategory;
      excluded: boolean;
    }
  ) => {
    const clipped = clipSegmentToRect(ax, ay, bx, by, bounds);
    if (!clipped) return;
    if (Math.hypot(clipped.x2 - clipped.x1, clipped.y2 - clipped.y1) < 0.5) return;
    if (meta.excluded) {
      if (excludedDesignSegCount >= MAX_EXCLUDED_DESIGN_SEGS) return;
      excludedDesignSegCount += 1;
    } else {
      if (activeDesignSegCount >= MAX_ACTIVE_DESIGN_SEGS) return;
      activeDesignSegCount += 1;
    }
    designSegments.push({
      x1: clipped.x1 - minX,
      y1: clipped.y1 - minY,
      x2: clipped.x2 - minX,
      y2: clipped.y2 - minY,
      ...(dashed ? { dashed: true } : {}),
      entityId: meta.entityId,
      color: meta.color,
      lineStyle: meta.lineStyle,
      layerId: meta.layerId,
      layerName: meta.layerName,
      category: meta.category,
      ...(meta.excluded ? { excluded: true } : {}),
    });
  };

  for (const ent of cadData?.entities || []) {
    const isPromotedGrid = promotedGridSet.has(ent.id);
    if (isPromotedGrid) {
      // Requirement 2: Manually promoted grid entity ALWAYS overrides layer/color/lineStyle exclusion and hatching!
      if (ent.type === "circle" || ent.type === "arc") continue;
      if (!hasSavedSnapshot || (!savedCoveredGridIds.has(`grid-p-${ent.id}`) && !savedCoveredEntityIds.has(ent.id))) {
        const built = buildPromotedGridLineFromEntity(cadData, view, ent.id);
        if (built) promotedGridLines.push(built);
      }
      continue;
    }

    if (manualExcludedSet.has(ent.id)) continue;
    const cat = classifyEntityWithContext(ent, layerMap, nonStructAnalysis);
    if (cat === "annotation") continue;

    // When a saved snapshot exists, skip entities belonging to active saved grids from designSegments
    if (hasSavedSnapshot && savedActiveEntityIds.has(ent.id)) {
      continue;
    }

    const attrs = getEntityEffectiveAttributes(ent, layerMap);

    // Branch B only: strict initial auto-extraction (Requirement 3)
    if (!hasSavedSnapshot && cat === "gridAxis") {
      const isChainStyle = ent.type === "gridAxis" || CHAIN_LINE_STYLES.has(attrs.lineStyle);
      const isLinearGrid =
        ent.type === "gridAxis" || ent.type === "line" || ent.type === "polyline";
      if (!excludedLayerSet.has(ent.layerId) && isLinearGrid && isChainStyle) {
        const hasGridLayer =
          ent.type === "gridAxis" || GRID_LAYER_NAME_RE.test(attrs.layerName);
        const isGenericUnnamedLayer = GENERIC_UNNAMED_LAYER_RE.test(
          attrs.layerName.trim()
        );
        if (ent.type === "line" || ent.type === "gridAxis") {
          const clipped = clipSegmentToRect(ent.p1.x, ent.p1.y, ent.p2.x, ent.p2.y, bounds);
          if (clipped && Math.hypot(clipped.x2 - clipped.x1, clipped.y2 - clipped.y1) >= 2) {
            gridFrags.push({
              entityId: ent.id,
              x1: clipped.x1 - minX,
              y1: clipped.y1 - minY,
              x2: clipped.x2 - minX,
              y2: clipped.y2 - minY,
              explicitLabel: ent.type === "gridAxis" ? ent.label : undefined,
              hasGridLayer,
              isGenericUnnamedLayer,
            });
          }
        } else if (ent.type === "polyline" && ent.points.length >= 2) {
          for (let i = 1; i < ent.points.length; i++) {
            const clipped = clipSegmentToRect(
              ent.points[i - 1].x,
              ent.points[i - 1].y,
              ent.points[i].x,
              ent.points[i].y,
              bounds
            );
            if (clipped && Math.hypot(clipped.x2 - clipped.x1, clipped.y2 - clipped.y1) >= 2) {
              gridFrags.push({
                entityId: ent.id,
                x1: clipped.x1 - minX,
                y1: clipped.y1 - minY,
                x2: clipped.x2 - minX,
                y2: clipped.y2 - minY,
                hasGridLayer,
                isGenericUnnamedLayer,
              });
            }
          }
        }
      }
      continue;
    }

    const isExcluded =
      excludedLayerSet.has(ent.layerId) ||
      excludedColorSet.has(attrs.color) ||
      excludedStyleSet.has(attrs.lineStyle);

    const meta = {
      entityId: ent.id,
      color: attrs.color,
      lineStyle: attrs.lineStyle,
      layerId: attrs.layerId,
      layerName: attrs.layerName,
      category: cat,
      excluded: isExcluded,
    };

    const isDashed = cat === "dashed";
    if (ent.type === "line" || ent.type === "dimension") {
      pushDesign(ent.p1.x, ent.p1.y, ent.p2.x, ent.p2.y, isDashed, meta);
    } else if (ent.type === "rect") {
      const x0 = ent.x;
      const y0 = ent.y;
      const x1 = x0 + ent.width;
      const y1 = y0 + ent.height;
      pushDesign(x0, y0, x1, y0, isDashed, meta);
      pushDesign(x1, y0, x1, y1, isDashed, meta);
      pushDesign(x1, y1, x0, y1, isDashed, meta);
      pushDesign(x0, y1, x0, y0, isDashed, meta);
    } else if (ent.type === "polyline" && ent.points.length >= 2) {
      for (let i = 1; i < ent.points.length; i++) {
        pushDesign(
          ent.points[i - 1].x,
          ent.points[i - 1].y,
          ent.points[i].x,
          ent.points[i].y,
          isDashed,
          meta
        );
      }
      if (ent.closed) {
        const first = ent.points[0];
        const last = ent.points[ent.points.length - 1];
        pushDesign(last.x, last.y, first.x, first.y, isDashed, meta);
      }
    } else if (ent.type === "circle") {
      const canPushCircle = isExcluded
        ? excludedDesignCircleCount < MAX_EXCLUDED_DESIGN_CIRCLES
        : activeDesignCircleCount < MAX_ACTIVE_DESIGN_CIRCLES;
      if (
        canPushCircle &&
        ent.center.x >= minX - ent.radius &&
        ent.center.x <= maxX + ent.radius &&
        ent.center.y >= minY - ent.radius &&
        ent.center.y <= maxY + ent.radius
      ) {
        if (isExcluded) excludedDesignCircleCount += 1;
        else activeDesignCircleCount += 1;
        designCircles.push({
          cx: ent.center.x - minX,
          cy: ent.center.y - minY,
          radius: ent.radius,
          entityId: ent.id,
          color: attrs.color,
          lineStyle: attrs.lineStyle,
          layerId: attrs.layerId,
          layerName: attrs.layerName,
          category: cat,
          ...(isExcluded ? { excluded: true } : {}),
        });
      }
    } else if (ent.type === "arc") {
      const steps = 10;
      const sweep =
        ent.endAngle >= ent.startAngle
          ? ent.endAngle - ent.startAngle
          : Math.PI * 2 - (ent.startAngle - ent.endAngle);
      for (let i = 0; i < steps; i++) {
        const a0 = ent.startAngle + (sweep * i) / steps;
        const a1 = ent.startAngle + (sweep * (i + 1)) / steps;
        pushDesign(
          ent.center.x + Math.cos(a0) * ent.radius,
          ent.center.y + Math.sin(a0) * ent.radius,
          ent.center.x + Math.cos(a1) * ent.radius,
          ent.center.y + Math.sin(a1) * ent.radius,
          isDashed,
          meta
        );
      }
    }
  }

  const baseGridLines: ViewGridLine[] = hasSavedSnapshot
    ? (view.savedGridLines || []).map((s) => ({
        id: s.id,
        viewId: view.id,
        orientation: s.orientation,
        posOnAxis: s.posOnAxis,
        x1: s.x1,
        y1: s.y1,
        x2: s.x2,
        y2: s.y2,
        midX: s.midX,
        midY: s.midY,
        label: s.label,
        ...(s.sourceEntityIds && s.sourceEntityIds.length > 0
          ? { sourceEntityIds: [...s.sourceEntityIds] }
          : {}),
        ...(s.excluded ? { excluded: true } : {}),
        ...(s.starred ? { starred: true } : {}),
        ...(s.isManual ? { isManual: true } : {}),
      }))
    : mergeOrthogonalFrags(view.id, gridFrags, {
        width,
        height,
        minX,
        minY,
        gridLabelTexts,
        excludeObliques: excludeObliqueGrids,
      });

  const labelOverrides = view.gridLabels || {};
  const usedLabels = new Set<string>();
  for (const g of baseGridLines) {
    const eff = (labelOverrides[g.id]?.trim() || g.label.trim()).toUpperCase();
    if (eff) usedLabels.add(eff);
  }
  const finalizedPromoted = promotedGridLines.map((pg) => {
    const raw = pg.label.trim();
    if (raw && !usedLabels.has(raw.toUpperCase())) {
      usedLabels.add(raw.toUpperCase());
      return { ...pg, label: raw };
    }
    const label = allocateProvisionalGridLabel(usedLabels, "G");
    return { ...pg, label };
  });

  const starredSet = new Set(view.starredGridIds || []);
  const allGridLines = [...baseGridLines, ...finalizedPromoted].map((g) => {
    const override = labelOverrides[g.id]?.trim();
    const isPromotedActive =
      Boolean(g.isManual || g.id.startsWith("grid-p-")) &&
      Boolean(g.sourceEntityIds?.some((eid) => promotedGridSet.has(eid))) &&
      !gridExcludedSet.has(g.id);
    const excluded = isPromotedActive
      ? false
      : Boolean(g.excluded) || isGridLineExcluded(g, gridExcludedSet);
    const starred = Boolean(g.starred) || starredSet.has(g.id);
    return {
      ...g,
      ...(override ? { label: override } : {}),
      excluded,
      starred,
    };
  });
  const gridLines = allGridLines.filter((g) => !g.excluded);

  return {
    viewId: view.id,
    width,
    height,
    designSegments,
    designCircles,
    gridLines,
    allGridLines,
  };
}

export function collectGridConnections(
  views: DrawingViewDefinition[]
): PreModelGridConnection[] {
  const validViewIds = new Set(views.map((v) => v.id));
  const seen = new Set<string>();
  const out: PreModelGridConnection[] = [];
  for (const v of views) {
    for (const c of v.gridConnections || []) {
      if (!validViewIds.has(c.fromViewId) || !validViewIds.has(c.toViewId)) continue;
      if (c.fromViewId === c.toViewId) continue;
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      out.push(c);
    }
  }
  return out;
}

export function attachGridConnectionsToViews(
  views: DrawingViewDefinition[],
  connections: PreModelGridConnection[]
): DrawingViewDefinition[] {
  const byTarget = new Map<string, PreModelGridConnection[]>();
  for (const c of connections) {
    const arr = byTarget.get(c.toViewId) || [];
    arr.push(c);
    byTarget.set(c.toViewId, arr);
  }
  return views.map((v) => {
    const list = byTarget.get(v.id);
    if (!list || list.length === 0) {
      const rest = { ...v };
      delete rest.gridConnections;
      return rest;
    }
    return { ...v, gridConnections: list };
  });
}

export function autoAssignPreModelSlots(
  views: DrawingViewDefinition[]
): DrawingViewDefinition[] {
  const used = new Set<PreModelSlotId>();
  for (const v of views) {
    if (v.layoutSlot) used.add(v.layoutSlot);
  }
  const next = views.map((v) => ({ ...v }));

  const assignFirst = (
    slot: PreModelSlotId,
    predicate: (v: DrawingViewDefinition) => boolean
  ) => {
    if (used.has(slot)) return;
    const target = next.find((v) => !v.layoutSlot && predicate(v));
    if (target) {
      target.layoutSlot = slot;
      used.add(slot);
    }
  };

  assignFirst("center", (v) => v.kind === "plan");
  assignFirst("top_right", (v) => v.kind === "plan");
  assignFirst("top", (v) => v.kind !== "plan");
  assignFirst("bottom", (v) => v.kind !== "plan");
  assignFirst("left", (v) => v.kind !== "plan");
  assignFirst("right", (v) => v.kind !== "plan");

  // Fill any remaining empty slots regardless of kind
  for (const slot of ["center", "top", "right", "bottom", "left", "top_right"] as const) {
    assignFirst(slot, () => true);
  }

  return next;
}

function computeGridPairSpan(a: ViewGridLine, b: ViewGridLine): number {
  if (a.orientation === b.orientation && a.orientation !== "oblique") {
    return Math.abs(b.posOnAxis - a.posOnAxis);
  }
  return Math.hypot(b.midX - a.midX, b.midY - a.midY);
}

/**
 * 接続された通り芯ペア群から、ビュー間の自動表示縮尺比とスパン整合性を評価する。
 */
export function evaluatePreModelAlignment(
  views: DrawingViewDefinition[],
  geometryByViewId: Map<string, PreModelViewGeometry>,
  connections: PreModelGridConnection[]
): {
  connectionResults: Map<string, ConnectionCheckResult>;
  viewAlignments: Map<string, ViewPairAlignment>;
} {
  const viewMap = new Map(views.map((v) => [v.id, v] as const));
  // Pick primary base view: explicit legacy center slot -> placed plan closest to canvas center -> any plan
  const pickBaseView = (): DrawingViewDefinition | null => {
    const legacyCenter = views.find((v) => v.layoutSlot === "center");
    if (legacyCenter) return legacyCenter;
    const placedPlans = views
      .map((v) => ({ v, pos: resolvePartCanvasPosition(v) }))
      .filter((x): x is { v: DrawingViewDefinition; pos: CanvasPosition } =>
        Boolean(x.pos) && x.v.kind === "plan"
      );
    if (placedPlans.length > 0) {
      placedPlans.sort((a, b) => {
        const da = Math.hypot(
          a.pos.x + PART_PLAN_W / 2 - PREMODEL_VB_W / 2,
          a.pos.y + PART_PLAN_H / 2 - PREMODEL_VB_H / 2
        );
        const db = Math.hypot(
          b.pos.x + PART_PLAN_W / 2 - PREMODEL_VB_W / 2,
          b.pos.y + PART_PLAN_H / 2 - PREMODEL_VB_H / 2
        );
        return da - db;
      });
      return placedPlans[0].v;
    }
    return views.find((v) => v.kind === "plan") || null;
  };
  const centerView = pickBaseView();

  const connectionResults = new Map<string, ConnectionCheckResult>();
  const viewAlignments = new Map<string, ViewPairAlignment>();

  // Group connections by unordered pair, picking center view as base whenever present
  type GroupItem = {
    conn: PreModelGridConnection;
    baseView: DrawingViewDefinition;
    targetView: DrawingViewDefinition;
    baseGrid: ViewGridLine;
    targetGrid: ViewGridLine;
  };
  const groups = new Map<string, GroupItem[]>();

  for (const conn of connections) {
    const vA = viewMap.get(conn.fromViewId);
    const vB = viewMap.get(conn.toViewId);
    if (!vA || !vB) continue;
    const gA = geometryByViewId.get(vA.id)?.gridLines.find((g) => g.id === conn.fromGridId);
    const gB = geometryByViewId.get(vB.id)?.gridLines.find((g) => g.id === conn.toGridId);
    if (!gA || !gB) continue;

    let baseView = vA;
    let targetView = vB;
    let baseGrid = gA;
    let targetGrid = gB;
    if (centerView && vB.id === centerView.id && vA.id !== centerView.id) {
      baseView = vB;
      targetView = vA;
      baseGrid = gB;
      targetGrid = gA;
    }

    const key = `${baseView.id}::${targetView.id}`;
    const arr = groups.get(key) || [];
    arr.push({ conn, baseView, targetView, baseGrid, targetGrid });
    groups.set(key, arr);
  }

  for (const items of groups.values()) {
    const { baseView, targetView } = items[0];
    if (items.length < 2) {
      const only = items[0];
      connectionResults.set(only.conn.id, {
        connectionId: only.conn.id,
        status: "single",
        diffMm: null,
        ratioDiffPct: null,
        message: "もう1本接続すると縮尺と整合性を自動判定します",
      });
      viewAlignments.set(targetView.id, {
        targetViewId: targetView.id,
        baseViewId: baseView.id,
        connectionCount: 1,
        autoDisplayScaleRatio: 1,
        recommendedCalibrationFactor: null,
        recommendedScaleDenominator: null,
        status: "single",
        inconsistentDrawing: false,
        maxDiffMm: 0,
        summary: "1本接続済み（もう1本接続で自動判定）",
        anchorOffsetLocal: null,
      });
      continue;
    }

    const baseFactor =
      Number.isFinite(baseView.scale?.calibrationFactor) &&
      baseView.scale.calibrationFactor > 0
        ? baseView.scale.calibrationFactor
        : 1;
    const targetFactor =
      Number.isFinite(targetView.scale?.calibrationFactor) &&
      targetView.scale.calibrationFactor > 0
        ? targetView.scale.calibrationFactor
        : 1;

    type PairSpan = {
      i: number;
      j: number;
      rawBase: number;
      rawTarget: number;
      realBaseMm: number;
      realTargetMm: number;
      diffMm: number;
      relErr: number;
      ratio: number;
    };

    const pairs: PairSpan[] = [];
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const rawBase = computeGridPairSpan(items[i].baseGrid, items[j].baseGrid);
        const rawTarget = computeGridPairSpan(items[i].targetGrid, items[j].targetGrid);
        if (rawBase < 1 || rawTarget < 1) continue;
        const realBaseMm = rawBase * baseFactor;
        const realTargetMm = rawTarget * targetFactor;
        const diffMm = Math.round(realTargetMm - realBaseMm);
        const relErr = Math.abs(diffMm) / Math.max(100, realBaseMm);
        pairs.push({
          i,
          j,
          rawBase,
          rawTarget,
          realBaseMm,
          realTargetMm,
          diffMm,
          relErr,
          ratio: rawTarget / rawBase,
        });
      }
    }

    if (pairs.length === 0) {
      for (const it of items) {
        connectionResults.set(it.conn.id, {
          connectionId: it.conn.id,
          status: "single",
          diffMm: null,
          ratioDiffPct: null,
          message: "間隔のある別の通り芯ペアを接続してください",
        });
      }
      continue;
    }

    pairs.sort((a, b) => b.rawBase - a.rawBase);
    const primary = pairs[0];
    const autoDisplayScaleRatio = clamp(primary.rawBase / primary.rawTarget, 0.25, 4.0);
    const recommendedCalibrationFactor = clamp(
      (primary.rawBase * baseFactor) / primary.rawTarget,
      0.01,
      100
    );
    const recommendedScaleDenominator = Math.max(
      1,
      Math.round(
        recommendedCalibrationFactor *
          targetView.scale.sourceSheetScaleDenominator *
          10
      ) / 10
    );

    let maxAbsDiffMm = 0;
    let worstDiffMm = 0;
    let anyScaleMismatch = false;
    let anyRatioMismatch = false;

    const perItemStatus = items.map(() => ({
      mismatch: false,
      reason: "",
      diffMm: 0,
      ratioDiffPct: 0,
    }));

    for (const p of pairs) {
      const absDiff = Math.abs(p.diffMm);
      if (absDiff > maxAbsDiffMm) {
        maxAbsDiffMm = absDiff;
        worstDiffMm = p.diffMm;
      }
      const scaleMismatch = absDiff > 20 && p.relErr > 0.015;
      const internalDiffMm = Math.round(
        p.rawTarget * recommendedCalibrationFactor - p.realBaseMm
      );
      const internalRelErr =
        Math.abs(p.ratio - primary.ratio) / Math.max(0.0001, primary.ratio);
      const ratioMismatch =
        pairs.length >= 2 && Math.abs(internalDiffMm) > 20 && internalRelErr > 0.02;

      if (scaleMismatch) anyScaleMismatch = true;
      if (ratioMismatch) anyRatioMismatch = true;

      if (scaleMismatch || ratioMismatch) {
        const pct = Math.round((p.realTargetMm / p.realBaseMm - 1) * 1000) / 10;
        const msg = ratioMismatch
          ? `図面不整合（通り芯スパン不一致 ${formatSignedMm(internalDiffMm)}）`
          : `縮尺差 ${formatSignedMm(p.diffMm)}（自動算出 1/${recommendedScaleDenominator}）`;
        for (const idx of [p.i, p.j]) {
          if (!perItemStatus[idx].mismatch || absDiff >= Math.abs(perItemStatus[idx].diffMm)) {
            perItemStatus[idx] = {
              mismatch: true,
              reason: msg,
              diffMm: ratioMismatch ? internalDiffMm : p.diffMm,
              ratioDiffPct: pct,
            };
          }
        }
      }
    }

    const overallStatus: "ok" | "mismatch" =
      anyScaleMismatch || anyRatioMismatch ? "mismatch" : "ok";

    items.forEach((it, idx) => {
      const st = perItemStatus[idx];
      if (st.mismatch) {
        connectionResults.set(it.conn.id, {
          connectionId: it.conn.id,
          status: "mismatch",
          diffMm: st.diffMm,
          ratioDiffPct: st.ratioDiffPct,
          message: st.reason,
        });
      } else {
        connectionResults.set(it.conn.id, {
          connectionId: it.conn.id,
          status: "ok",
          diffMm: 0,
          ratioDiffPct: 0,
          message: "整合OK",
        });
      }
    });

    const anchorFirst = items[0];
    const anchorOffsetLocal = {
      dx: anchorFirst.baseGrid.midX - anchorFirst.targetGrid.midX,
      dy: anchorFirst.baseGrid.midY - anchorFirst.targetGrid.midY,
    };

    viewAlignments.set(targetView.id, {
      targetViewId: targetView.id,
      baseViewId: baseView.id,
      connectionCount: items.length,
      autoDisplayScaleRatio,
      recommendedCalibrationFactor,
      recommendedScaleDenominator,
      status: overallStatus,
      inconsistentDrawing: anyRatioMismatch,
      maxDiffMm: worstDiffMm,
      summary:
        overallStatus === "ok"
          ? `整合OK（${items.length}本接続）`
          : anyRatioMismatch
            ? `図面不整合（通り芯スパン不一致 最大 ${formatSignedMm(worstDiffMm)}）`
            : `縮尺差 ${formatSignedMm(worstDiffMm)}（自動算出 1/${recommendedScaleDenominator}）`,
      anchorOffsetLocal,
    });
  }

  return { connectionResults, viewAlignments };
}

export interface GridBadgeAnchor {
  viewId: string;
  gridId: string;
  label: string;
  side: GridAnchorSide;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  badgeX: number;
  badgeY: number;
}

export interface RectObstacle {
  x: number;
  y: number;
  w: number;
  h: number;
}

type GridEntryInput = {
  viewId: string;
  grid: ViewGridLine;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  isPlan?: boolean;
};

/**
 * SVG座標系（Y下向き）で通り芯の両端を top/bottom または left/right に分類し、
 * 平面図・伏図カード（isPlanView=true）では両端2個のバッジアンカーを返す。
 */
export function resolveGridBadgeAnchorsForEntry(
  entry: GridEntryInput,
  isPlanView: boolean
): GridBadgeAnchor[] {
  const isVertical =
    entry.grid.orientation === "vertical" ||
    (entry.grid.orientation === "oblique" &&
      Math.abs(entry.y2 - entry.y1) > Math.abs(entry.x2 - entry.x1));

  const end1Side: GridAnchorSide = isVertical
    ? entry.y1 <= entry.y2
      ? "top"
      : "bottom"
    : entry.x1 <= entry.x2
      ? "left"
      : "right";
  const end2Side: GridAnchorSide = isVertical
    ? end1Side === "top"
      ? "bottom"
      : "top"
    : end1Side === "left"
      ? "right"
      : "left";

  const makeAnchor = (bx: number, by: number, side: GridAnchorSide): GridBadgeAnchor => ({
    viewId: entry.viewId,
    gridId: entry.grid.id,
    label: entry.grid.label,
    side,
    x1: entry.x1,
    y1: entry.y1,
    x2: entry.x2,
    y2: entry.y2,
    badgeX: bx,
    badgeY: by,
  });

  const a1 = makeAnchor(entry.x1, entry.y1, end1Side);
  if (!isPlanView) {
    return [a1];
  }
  const a2 = makeAnchor(entry.x2, entry.y2, end2Side);
  // Keep consistent reading order: top -> bottom, left -> right
  if (isVertical) {
    return a1.side === "top" ? [a1, a2] : [a2, a1];
  }
  return a1.side === "left" ? [a1, a2] : [a2, a1];
}

export function resolveGridBadgeAnchor(
  entry: GridEntryInput,
  preferredSide?: GridAnchorSide
): GridBadgeAnchor {
  if (preferredSide) {
    const both = resolveGridBadgeAnchorsForEntry(entry, true);
    const matched = both.find((b) => b.side === preferredSide);
    if (matched) return matched;
  }
  return resolveGridBadgeAnchorsForEntry(entry, false)[0];
}

export function selectBestGridConnectionAnchors(
  a: GridEntryInput,
  b: GridEntryInput,
  opts?: {
    fromAnchorSide?: GridAnchorSide;
    toAnchorSide?: GridAnchorSide;
    badgeOffsetPx?: number;
  }
): {
  fromAnchor: GridBadgeAnchor;
  toAnchor: GridBadgeAnchor;
  sx: number;
  sy: number;
  ex: number;
  ey: number;
} {
  const aCands = opts?.fromAnchorSide
    ? [resolveGridBadgeAnchor(a, opts.fromAnchorSide)]
    : resolveGridBadgeAnchorsForEntry(a, Boolean(a.isPlan));
  const bCands = opts?.toAnchorSide
    ? [resolveGridBadgeAnchor(b, opts.toAnchorSide)]
    : resolveGridBadgeAnchorsForEntry(b, Boolean(b.isPlan));

  let bestA = aCands[0];
  let bestB = bCands[0];
  let bestDist = Infinity;

  for (const ca of aCands) {
    for (const cb of bCands) {
      const d = Math.hypot(cb.badgeX - ca.badgeX, cb.badgeY - ca.badgeY);
      if (d < bestDist) {
        bestDist = d;
        bestA = ca;
        bestB = cb;
      }
    }
  }

  const pts = computeGridConnectionAnchorPoints(
    bestA,
    bestB,
    opts?.badgeOffsetPx ?? 10
  );
  return {
    fromAnchor: bestA,
    toAnchor: bestB,
    ...pts,
  };
}

export function computeGridConnectionAnchorPoints(
  a: GridBadgeAnchor,
  b: GridBadgeAnchor,
  badgeOffsetPx = 10
): { sx: number; sy: number; ex: number; ey: number } {
  const dx = b.badgeX - a.badgeX;
  const dy = b.badgeY - a.badgeY;
  const dist = Math.hypot(dx, dy);
  if (dist > badgeOffsetPx * 2.5) {
    const ux = dx / dist;
    const uy = dy / dist;
    return {
      sx: a.badgeX + ux * badgeOffsetPx,
      sy: a.badgeY + uy * badgeOffsetPx,
      ex: b.badgeX - ux * badgeOffsetPx,
      ey: b.badgeY - uy * badgeOffsetPx,
    };
  }
  return {
    sx: a.badgeX,
    sy: a.badgeY,
    ex: b.badgeX,
    ey: b.badgeY,
  };
}

function rectsOverlap(a: RectObstacle, b: RectObstacle, pad = 2): boolean {
  return (
    a.x - pad < b.x + b.w &&
    a.x + a.w + pad > b.x &&
    a.y - pad < b.y + b.h &&
    a.y + a.h + pad > b.y
  );
}

export function computeNonOverlappingPillPosition(
  sx: number,
  sy: number,
  ex: number,
  ey: number,
  pillWidth: number,
  pillHeight: number,
  connIndex: number,
  totalPairConns: number,
  obstacles: RectObstacle[]
): { mx: number; my: number } {
  const dx = ex - sx;
  const dy = ey - sy;
  const len = Math.max(1, Math.hypot(dx, dy));
  // Perpendicular unit vector
  const nx = -dy / len;
  const ny = dx / len;
  const tx = dx / len;
  const ty = dy / len;

  const baseMx = (sx + ex) / 2;
  const baseMy = (sy + ey) / 2;
  const staggerOffset =
    totalPairConns > 1 ? (connIndex - (totalPairConns - 1) / 2) * 26 : 0;

  const testPos = (cx: number, cy: number): boolean => {
    const box: RectObstacle = {
      x: cx - pillWidth / 2,
      y: cy - pillHeight / 2,
      w: pillWidth,
      h: pillHeight,
    };
    return !obstacles.some((ob) => rectsOverlap(box, ob, 3));
  };

  // Try initial staggered midpoint along the connector normal
  const startMx = baseMx + nx * staggerOffset;
  const startMy = baseMy + ny * staggerOffset;
  if (testPos(startMx, startMy)) {
    return { mx: startMx, my: startMy };
  }

  // Nudge perpendicularly, then tangentially until clear of all badges and pills
  const perpSteps = [18, -18, 36, -36, 54, -54, 72, -72];
  const tangSteps = [0, 22, -22, 44, -44];
  for (const ts of tangSteps) {
    for (const ps of perpSteps) {
      const cx = startMx + nx * ps + tx * ts;
      const cy = startMy + ny * ps + ty * ts;
      if (testPos(cx, cy)) {
        return { mx: cx, my: cy };
      }
    }
  }
  return { mx: startMx, my: startMy };
}

export interface ConnectedSectionAxisResult {
  orientationAxis: SectionOrientationAxis;
  gridLabel: string;
  anchorSide?: GridAnchorSide;
  pairs: {
    baseGrid: ViewGridLine;
    sectionGrid: ViewGridLine;
    label: string;
    baseAnchorSide?: GridAnchorSide;
  }[];
}

export function resolveConnectedSectionAxisAndLabel(
  sectionView: DrawingViewDefinition,
  baseView: DrawingViewDefinition,
  sectionGeo: PreModelViewGeometry | undefined,
  baseGeo: PreModelViewGeometry | undefined,
  connections: PreModelGridConnection[]
): ConnectedSectionAxisResult | null {
  if (!sectionGeo || !baseGeo) return null;
  const pairs: {
    baseGrid: ViewGridLine;
    sectionGrid: ViewGridLine;
    label: string;
    baseAnchorSide?: GridAnchorSide;
  }[] = [];

  for (const c of connections) {
    let baseGridId: string | null = null;
    let secGridId: string | null = null;
    let baseAnchorSide: GridAnchorSide | undefined;
    if (c.fromViewId === baseView.id && c.toViewId === sectionView.id) {
      baseGridId = c.fromGridId;
      secGridId = c.toGridId;
      baseAnchorSide = c.fromAnchorSide;
    } else if (c.fromViewId === sectionView.id && c.toViewId === baseView.id) {
      baseGridId = c.toGridId;
      secGridId = c.fromGridId;
      baseAnchorSide = c.toAnchorSide;
    }
    if (!baseGridId || !secGridId) continue;
    const baseGrid = baseGeo.gridLines.find((g) => g.id === baseGridId);
    const sectionGrid = sectionGeo.gridLines.find((g) => g.id === secGridId);
    if (!baseGrid || !sectionGrid) continue;
    pairs.push({
      baseGrid,
      sectionGrid,
      label: (baseGrid.label || sectionGrid.label || "").trim(),
      ...(baseAnchorSide ? { baseAnchorSide } : {}),
    });
  }

  if (pairs.length === 0) return null;

  const yLabelCount = pairs.filter((p) => /^Y\d/i.test(p.label)).length;
  const xLabelCount = pairs.filter((p) => /^X\d/i.test(p.label)).length;
  const horizBaseCount = pairs.filter((p) => p.baseGrid.orientation === "horizontal").length;
  const vertBaseCount = pairs.filter((p) => p.baseGrid.orientation === "vertical").length;

  let orientationAxis: SectionOrientationAxis = "X";
  if (yLabelCount > 0 && xLabelCount === 0) {
    orientationAxis = "Y";
  } else if (xLabelCount > 0 && yLabelCount === 0) {
    orientationAxis = "X";
  } else if (horizBaseCount > vertBaseCount) {
    orientationAxis = "Y";
  } else if (vertBaseCount > horizBaseCount) {
    orientationAxis = "X";
  } else if (pairs.length >= 2) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of pairs) {
      minX = Math.min(minX, p.baseGrid.midX);
      maxX = Math.max(maxX, p.baseGrid.midX);
      minY = Math.min(minY, p.baseGrid.midY);
      maxY = Math.max(maxY, p.baseGrid.midY);
    }
    orientationAxis = maxY - minY > maxX - minX ? "Y" : "X";
  } else {
    orientationAxis = pairs[0].baseGrid.orientation === "horizontal" ? "Y" : "X";
  }

  const uniqueLabels = Array.from(
    new Set(pairs.map((p) => p.label).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, "ja", { numeric: true, sensitivity: "base" }));
  const gridLabel =
    uniqueLabels.length >= 2
      ? `${uniqueLabels[0]}-${uniqueLabels[uniqueLabels.length - 1]}`
      : uniqueLabels[0] || sectionView.sectionAnchor?.gridLabel || "X1";

  const sideCounts = new Map<GridAnchorSide, number>();
  for (const p of pairs) {
    if (!p.baseAnchorSide) continue;
    sideCounts.set(p.baseAnchorSide, (sideCounts.get(p.baseAnchorSide) || 0) + 1);
  }
  const pickWinningSide = (candidates: GridAnchorSide[]): GridAnchorSide | undefined => {
    let bestSide: GridAnchorSide | undefined;
    let bestCnt = 0;
    for (const side of candidates) {
      const cnt = sideCounts.get(side) || 0;
      if (cnt > bestCnt) {
        bestCnt = cnt;
        bestSide = side;
      }
    }
    return bestSide;
  };

  // Prioritize the anchor icon side on the base view along the perpendicular axis (NEVER inspect drawing names)
  let anchorSide: GridAnchorSide | undefined =
    orientationAxis === "Y"
      ? pickWinningSide(["left", "right"])
      : pickWinningSide(["top", "bottom"]);
  if (!anchorSide) {
    anchorSide = pickWinningSide(["left", "right", "top", "bottom"]);
  }

  // Fallback for legacy connections saved without explicit fromAnchorSide/toAnchorSide:
  // infer from relative 2D PreModel card placement around the base plan view
  if (!anchorSide) {
    const basePos = resolvePartCanvasPosition(baseView);
    const secPos = resolvePartCanvasPosition(sectionView);
    if (basePos && secPos) {
      const baseDim = getPartCardDimensions(baseView);
      const secDim = getPartCardDimensions(sectionView);
      const baseCx = basePos.x + baseDim.w / 2;
      const baseCy = basePos.y + baseDim.h / 2;
      const secCx = secPos.x + secDim.w / 2;
      const secCy = secPos.y + secDim.h / 2;
      if (orientationAxis === "Y") {
        anchorSide = secCx >= baseCx ? "right" : "left";
      } else {
        anchorSide = secCy <= baseCy ? "top" : "bottom";
      }
    }
  }

  return {
    orientationAxis,
    gridLabel,
    ...(anchorSide ? { anchorSide } : {}),
    pairs,
  };
}

export interface PlanToPlanAlignmentResult {
  basePlanId: string;
  mapX: (rawX: number) => number;
  mapY: (rawY: number) => number;
  scaleX: number;
  scaleY: number;
  matchedXCount: number;
  matchedYCount: number;
}

/**
 * 平面図(上階) を基準平面図(基礎伏図)へ X / Y 通り芯接続ペアから水平位置合わせする写像関数を算出する。
 * - 縦通り芯（X）が2本以上接続されている場合はスパン比から scaleX と線形写像を算出
 * - 1本のみの場合は平行移動
 * - 横通り芯（Y）も同様。片軸が0本の場合はもう片軸のスケールまたは view.scale.calibrationFactor を使用
 */
export function resolvePlanToPlanAlignment(
  upperView: DrawingViewDefinition,
  basePlanView: DrawingViewDefinition,
  upperGeo: PreModelViewGeometry | undefined,
  baseGeo: PreModelViewGeometry | undefined,
  connections: PreModelGridConnection[]
): PlanToPlanAlignmentResult | null {
  if (!upperGeo || !baseGeo) return null;

  const baseAx = basePlanView.planAnchor?.x ?? basePlanView.cropBounds.x;
  const baseAy = basePlanView.planAnchor?.y ?? basePlanView.cropBounds.y;
  const baseFactor =
    Number.isFinite(basePlanView.scale?.calibrationFactor) &&
    basePlanView.scale.calibrationFactor > 0
      ? basePlanView.scale.calibrationFactor
      : 1;
  const baseMinX = Math.min(
    basePlanView.cropBounds.x,
    basePlanView.cropBounds.x + basePlanView.cropBounds.width
  );
  const baseMinY = Math.min(
    basePlanView.cropBounds.y,
    basePlanView.cropBounds.y + basePlanView.cropBounds.height
  );

  const upperAx = upperView.planAnchor?.x ?? upperView.cropBounds.x;
  const upperAy = upperView.planAnchor?.y ?? upperView.cropBounds.y;
  const upperFactor =
    Number.isFinite(upperView.scale?.calibrationFactor) &&
    upperView.scale.calibrationFactor > 0
      ? upperView.scale.calibrationFactor
      : 1;
  const upperMinX = Math.min(
    upperView.cropBounds.x,
    upperView.cropBounds.x + upperView.cropBounds.width
  );
  const upperMinY = Math.min(
    upperView.cropBounds.y,
    upperView.cropBounds.y + upperView.cropBounds.height
  );

  const xPairs: { basePos: number; upperRaw: number }[] = [];
  const yPairs: { basePos: number; upperRaw: number }[] = [];

  for (const c of connections) {
    let baseGridId: string | null = null;
    let upperGridId: string | null = null;
    if (c.fromViewId === basePlanView.id && c.toViewId === upperView.id) {
      baseGridId = c.fromGridId;
      upperGridId = c.toGridId;
    } else if (c.fromViewId === upperView.id && c.toViewId === basePlanView.id) {
      baseGridId = c.toGridId;
      upperGridId = c.fromGridId;
    }
    if (!baseGridId || !upperGridId) continue;
    const bg = baseGeo.gridLines.find((g) => g.id === baseGridId);
    const ug = upperGeo.gridLines.find((g) => g.id === upperGridId);
    if (!bg || !ug) continue;

    if (bg.orientation === "vertical" && ug.orientation === "vertical") {
      xPairs.push({
        basePos: (baseMinX + bg.posOnAxis - baseAx) * baseFactor,
        upperRaw: upperMinX + ug.posOnAxis,
      });
    } else if (bg.orientation === "horizontal" && ug.orientation === "horizontal") {
      yPairs.push({
        basePos: (baseMinY + bg.posOnAxis - baseAy) * baseFactor,
        upperRaw: upperMinY + ug.posOnAxis,
      });
    }
  }

  if (xPairs.length === 0 && yPairs.length === 0) return null;

  const fitAxis = (pairs: { basePos: number; upperRaw: number }[]) => {
    if (pairs.length < 2) return null;
    let best: [{ basePos: number; upperRaw: number }, { basePos: number; upperRaw: number }] | null = null;
    let bestSpan = 0;
    for (let i = 0; i < pairs.length; i++) {
      for (let j = i + 1; j < pairs.length; j++) {
        const dU = Math.abs(pairs[j].upperRaw - pairs[i].upperRaw);
        const dB = Math.abs(pairs[j].basePos - pairs[i].basePos);
        if (dU >= 1 && dB >= 1 && dB > bestSpan) {
          bestSpan = dB;
          best = [pairs[i], pairs[j]];
        }
      }
    }
    if (!best) return null;
    const [p0, p1] = best;
    const slope = (p1.basePos - p0.basePos) / (p1.upperRaw - p0.upperRaw);
    if (!Number.isFinite(slope) || Math.abs(slope) < 0.01) return null;
    return {
      slope,
      scale: Math.abs(slope),
      anchorBase: p0.basePos,
      anchorUpper: p0.upperRaw,
    };
  };

  const fitX = fitAxis(xPairs);
  const fitY = fitAxis(yPairs);
  const fallbackScale = fitX?.scale ?? fitY?.scale ?? upperFactor;

  const scaleX = fitX?.scale ?? fallbackScale;
  const scaleY = fitY?.scale ?? fallbackScale;

  const mapX = fitX
    ? (rawX: number) => fitX.anchorBase + (rawX - fitX.anchorUpper) * fitX.slope
    : xPairs.length > 0
      ? (rawX: number) => xPairs[0].basePos + (rawX - xPairs[0].upperRaw) * scaleX
      : (rawX: number) => (rawX - upperAx) * scaleX;

  const mapY = fitY
    ? (rawY: number) => fitY.anchorBase + (rawY - fitY.anchorUpper) * fitY.slope
    : yPairs.length > 0
      ? (rawY: number) => yPairs[0].basePos + (rawY - yPairs[0].upperRaw) * scaleY
      : (rawY: number) => (rawY - upperAy) * scaleY;

  return {
    basePlanId: basePlanView.id,
    mapX,
    mapY,
    scaleX,
    scaleY,
    matchedXCount: xPairs.length,
    matchedYCount: yPairs.length,
  };
}

/**
 * 通り芯ペアから算出された推奨縮尺係数と基準点を対象ビューへ適用し、3Dモデル合成へ反映する。
 */
export function applyRecommendedAlignmentToViews(
  views: DrawingViewDefinition[],
  targetViewId: string,
  alignment: ViewPairAlignment,
  geometryByViewId: Map<string, PreModelViewGeometry>,
  connections: PreModelGridConnection[]
): DrawingViewDefinition[] {
  if (!alignment.recommendedCalibrationFactor || !alignment.recommendedScaleDenominator) {
    return views;
  }
  const baseView = views.find((v) => v.id === alignment.baseViewId);
  const baseGeo = geometryByViewId.get(alignment.baseViewId);
  const conn = connections.find(
    (c) =>
      (c.toViewId === targetViewId && c.fromViewId === alignment.baseViewId) ||
      (c.fromViewId === targetViewId && c.toViewId === alignment.baseViewId)
  );
  const targetGeo = geometryByViewId.get(targetViewId);
  const targetGrid =
    conn && targetGeo
      ? targetGeo.gridLines.find(
          (g) => g.id === (conn.toViewId === targetViewId ? conn.toGridId : conn.fromGridId)
        )
      : undefined;

  return views.map((v) => {
    if (v.id !== targetViewId) return v;
    const minX = Math.min(v.cropBounds.x, v.cropBounds.x + v.cropBounds.width);
    const minY = Math.min(v.cropBounds.y, v.cropBounds.y + v.cropBounds.height);
    const anchorX = targetGrid ? Math.round((minX + targetGrid.midX) * 10) / 10 : undefined;
    const anchorY = targetGrid ? Math.round((minY + targetGrid.midY) * 10) / 10 : undefined;
    const resolvedAxis =
      !isPlanLikeViewKind(v.kind) && baseView
        ? resolveConnectedSectionAxisAndLabel(v, baseView, targetGeo, baseGeo, connections)
        : null;
    const preservedSectionGlY =
      typeof v.sectionAnchor?.y === "number" && Number.isFinite(v.sectionAnchor.y)
        ? v.sectionAnchor.y
        : computeDefaultSectionGlY(v.cropBounds);
    return {
      ...v,
      scale: {
        ...v.scale,
        calibrationMode: "scale",
        calibrationFactor:
          Math.round(alignment.recommendedCalibrationFactor! * 10000) / 10000,
        scaleDenominator: alignment.recommendedScaleDenominator!,
      },
      ...(anchorX !== undefined && anchorY !== undefined
        ? isPlanLikeViewKind(v.kind)
          ? {
              planAnchor: {
                ...(v.planAnchor || {
                  gridLabelX: "X1",
                  gridLabelY: "Y1",
                  elevationMm: -500,
                  extrusionHeightMm: 500,
                }),
                x: anchorX,
                y: anchorY,
              },
            }
          : {
              sectionAnchor: {
                ...(v.sectionAnchor || {
                  gridLabel: "X1",
                  levelLabel: "GL",
                  elevationMm: 0,
                  orientationAxis: "X",
                  planeOffsetMm: 0,
                }),
                x: anchorX,
                y: preservedSectionGlY,
                ...(resolvedAxis
                  ? {
                      orientationAxis: resolvedAxis.orientationAxis,
                      gridLabel: resolvedAxis.gridLabel,
                      ...(resolvedAxis.anchorSide
                        ? { anchorSide: resolvedAxis.anchorSide }
                        : {}),
                    }
                  : {}),
              },
            }
        : {}),
    };
  });
}

export function getLegacySlotCanvasPosition(slot: PreModelSlotId): CanvasPosition {
  switch (slot) {
    case "center":
      return { x: 420, y: 260, order: 0 };
    case "top":
      return { x: 460, y: 46, order: 1 };
    case "bottom":
      return { x: 460, y: 528, order: 2 };
    case "left":
      return { x: 96, y: 288, order: 3 };
    case "right":
      return { x: 824, y: 288, order: 4 };
    case "top_right":
      return { x: 860, y: 46, order: 5 };
  }
}

export function resolvePartCanvasPosition(
  view: DrawingViewDefinition
): CanvasPosition | null {
  if (view.canvasPosition === null) return null;
  if (view.canvasPosition && Number.isFinite(view.canvasPosition.x) && Number.isFinite(view.canvasPosition.y)) {
    return view.canvasPosition;
  }
  if (view.layoutSlot) {
    return getLegacySlotCanvasPosition(view.layoutSlot);
  }
  return null;
}

export function autoArrangePartsOnCanvas(
  views: DrawingViewDefinition[]
): DrawingViewDefinition[] {
  const placed = new Set<string>();
  let nextOrder = 0;
  for (const v of views) {
    const pos = resolvePartCanvasPosition(v);
    if (pos) {
      placed.add(v.id);
      nextOrder = Math.max(nextOrder, (pos.order ?? 0) + 1);
    }
  }

  const gap = 24;
  const centerX = Math.round((PREMODEL_VB_W - PART_PLAN_W) / 2);
  const centerY = Math.round((PREMODEL_VB_H - PART_PLAN_H) / 2);

  // Preset non-overlapping anchor slots around center, expandable below/sides
  const extraSlots: { x: number; y: number }[] = [
    { x: centerX + (PART_PLAN_W - PART_OTHER_W) / 2, y: centerY + PART_PLAN_H + gap }, // below center
    { x: centerX + PART_PLAN_W + gap, y: centerY + (PART_PLAN_H - PART_OTHER_H) / 2 }, // right
    { x: centerX - PART_OTHER_W - gap, y: centerY + (PART_PLAN_H - PART_OTHER_H) / 2 }, // left
    { x: centerX + (PART_PLAN_W - PART_OTHER_W) / 2, y: Math.max(36, centerY - PART_OTHER_H - gap) }, // top
    { x: centerX + PART_PLAN_W + gap, y: Math.max(36, centerY - PART_OTHER_H - gap) }, // top right
    { x: Math.max(24, centerX - PART_OTHER_W - gap), y: centerY + PART_PLAN_H + gap }, // bottom left
    { x: centerX + PART_PLAN_W + gap, y: centerY + PART_PLAN_H + gap }, // bottom right
    { x: Math.max(24, centerX - PART_OTHER_W - gap), y: Math.max(36, centerY - PART_OTHER_H - gap) }, // top left
  ];

  const occupied: { x: number; y: number; w: number; h: number }[] = [];
  for (const v of views) {
    const pos = resolvePartCanvasPosition(v);
    if (pos) {
      const dim = getPartCardDimensions(v);
      occupied.push({ x: pos.x, y: pos.y, w: dim.w, h: dim.h });
    }
  }

  const overlapsAny = (x: number, y: number, w: number, h: number) =>
    occupied.some(
      (r) => x < r.x + r.w + 8 && x + w + 8 > r.x && y < r.y + r.h + 8 && y + h + 8 > r.y
    );

  const assignMap = new Map<string, CanvasPosition>();

  // First ensure a plan view gets center if nothing occupies center
  const unplacedPlans = views.filter((v) => !placed.has(v.id) && v.kind === "plan");
  if (unplacedPlans.length > 0 && !overlapsAny(centerX, centerY, PART_PLAN_W, PART_PLAN_H)) {
    const first = unplacedPlans[0];
    assignMap.set(first.id, { x: centerX, y: centerY, order: nextOrder++ });
    occupied.push({ x: centerX, y: centerY, w: PART_PLAN_W, h: PART_PLAN_H });
    placed.add(first.id);
  }

  let fallbackIdx = 0;
  for (const v of views) {
    if (placed.has(v.id)) continue;
    const dim = getPartCardDimensions(v);
    let chosen: { x: number; y: number } | null = null;
    for (const cand of extraSlots) {
      const cx = Math.max(20, Math.min(PREMODEL_VB_W - dim.w - 20, Math.round(cand.x)));
      const cy = Math.max(32, Math.min(PREMODEL_VB_H - dim.h - 20, Math.round(cand.y)));
      if (!overlapsAny(cx, cy, dim.w, dim.h)) {
        chosen = { x: cx, y: cy };
        break;
      }
    }
    if (!chosen) {
      const col = fallbackIdx % 3;
      const row = Math.floor(fallbackIdx / 3);
      chosen = {
        x: Math.max(24, Math.min(PREMODEL_VB_W - dim.w - 24, 48 + col * (PART_OTHER_W + 24))),
        y: Math.max(40, Math.min(PREMODEL_VB_H - dim.h - 24, 56 + row * (PART_OTHER_H + 24))),
      };
      fallbackIdx += 1;
    }
    assignMap.set(v.id, { x: chosen.x, y: chosen.y, order: nextOrder++ });
    occupied.push({ x: chosen.x, y: chosen.y, w: dim.w, h: dim.h });
  }

  return views.map((v) => {
    const assigned = assignMap.get(v.id);
    if (!assigned) return v;
    return { ...v, canvasPosition: assigned };
  });
}

export interface SnapGuide {
  orientation: "vertical" | "horizontal";
  pos: number;
  kind: "center" | "edge" | "canvas";
}

export function computeSnapGuides(
  rawX: number,
  rawY: number,
  w: number,
  h: number,
  others: { id: string; x: number; y: number; w: number; h: number }[],
  threshold = 14
): { x: number; y: number; guides: SnapGuide[] } {
  const clampedX = Math.max(8, Math.min(PREMODEL_VB_W - w - 8, rawX));
  const clampedY = Math.max(8, Math.min(PREMODEL_VB_H - h - 8, rawY));
  const gap = 16;

  const vTargets: { target: number; selfOff: number; guidePos: number; kind: SnapGuide["kind"] }[] = [
    { target: PREMODEL_VB_W / 2, selfOff: w / 2, guidePos: PREMODEL_VB_W / 2, kind: "canvas" },
  ];
  const hTargets: { target: number; selfOff: number; guidePos: number; kind: SnapGuide["kind"] }[] = [
    { target: PREMODEL_VB_H / 2, selfOff: h / 2, guidePos: PREMODEL_VB_H / 2, kind: "canvas" },
  ];

  for (const o of others) {
    vTargets.push(
      { target: o.x, selfOff: 0, guidePos: o.x, kind: "edge" },
      { target: o.x + o.w, selfOff: w, guidePos: o.x + o.w, kind: "edge" },
      { target: o.x + o.w / 2, selfOff: w / 2, guidePos: o.x + o.w / 2, kind: "center" },
      { target: o.x + o.w + gap, selfOff: 0, guidePos: o.x + o.w + gap, kind: "edge" },
      { target: o.x - gap, selfOff: w, guidePos: o.x - gap, kind: "edge" }
    );
    hTargets.push(
      { target: o.y, selfOff: 0, guidePos: o.y, kind: "edge" },
      { target: o.y + o.h, selfOff: h, guidePos: o.y + o.h, kind: "edge" },
      { target: o.y + o.h / 2, selfOff: h / 2, guidePos: o.y + o.h / 2, kind: "center" },
      { target: o.y + o.h + gap, selfOff: 0, guidePos: o.y + o.h + gap, kind: "edge" },
      { target: o.y - gap, selfOff: h, guidePos: o.y - gap, kind: "edge" }
    );
  }

  let bestX = clampedX;
  let bestDx = threshold + 1;
  let guideX: SnapGuide | null = null;
  for (const t of vTargets) {
    const snapX = t.target - t.selfOff;
    const dx = Math.abs(snapX - clampedX);
    if (dx <= threshold && dx < bestDx) {
      bestDx = dx;
      bestX = snapX;
      guideX = { orientation: "vertical", pos: t.guidePos, kind: t.kind };
    }
  }

  let bestY = clampedY;
  let bestDy = threshold + 1;
  let guideY: SnapGuide | null = null;
  for (const t of hTargets) {
    const snapY = t.target - t.selfOff;
    const dy = Math.abs(snapY - clampedY);
    if (dy <= threshold && dy < bestDy) {
      bestDy = dy;
      bestY = snapY;
      guideY = { orientation: "horizontal", pos: t.guidePos, kind: t.kind };
    }
  }

  const guides: SnapGuide[] = [];
  if (guideX) guides.push(guideX);
  if (guideY) guides.push(guideY);

  return {
    x: Math.round(Math.max(8, Math.min(PREMODEL_VB_W - w - 8, bestX)) * 10) / 10,
    y: Math.round(Math.max(8, Math.min(PREMODEL_VB_H - h - 8, bestY)) * 10) / 10,
    guides,
  };
}
