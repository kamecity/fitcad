"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  Crop,
  Crosshair,
  Eraser,
  Eye,
  EyeOff,
  Hand,
  LayoutGrid,
  MousePointer2,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Tag,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  build25DScene,
  DISCIPLINE_OPTIONS,
  getDisciplineMeta,
  type DrawingDiscipline,
  type ModelDrawingInput,
} from "@/lib/cad/model-25d";
import {
  buildExtractorDisplayDocument,
  classifyEntityForExtraction,
  computeDefaultSectionGlY,
  computeScaleCalibrationFactor,
  computeSectionGlRatioFromBottom,
  DEFAULT_UPPER_PLAN_BASE_HEIGHT_MM,
  DEFAULT_UPPER_PLAN_WALL_HEIGHT_MM,
  DEFAULT_VIEW_ENTITY_FILTER,
  DRAWING_VIEW_KIND_OPTIONS,
  extractCroppedSegmentsAndCircles,
  extractHorizontalEntityY,
  findEntitiesInWorldRect,
  findNearestEntityAtPoint,
  getDrawingViewKindMeta,
  getEntityEffectiveAttributes,
  isPlanLikeViewKind,
  LINE_STYLE_LABELS,
  normalizeColorKey,
  normalizeEntityFilter,
  parseScaleDenominator,
  resolveDesignPopoverActions,
  resolveSectionGlY,
  setSectionGlDatumY,
  type DrawingViewCropBounds,
  type DrawingViewDefinition,
  type DrawingViewEntityFilter,
  type DrawingViewKind,
  type ExtractedEntityCategory,
  type ModelPartStatus,
  type PickedEntityInfo,
  type SavedGridLineSnapshot,
  type SectionViewAnchor,
} from "@/lib/cad/drawing-views";
import {
  buildSavedGridLinesSnapshot,
  dedupeGridLinesInView,
  ensureSavedGridSnapshot,
  excludeGridLinesFromView,
  excludeNonStarredGridLinesFromView,
  extractPreModelViewGeometry,
  findDuplicateActiveGridLabels,
  findGridLineForEntity,
  isObliqueEntityInGridTab,
  promoteEntityAsNewGridInView,
  reopenPartForReediting,
  resolveGridTabEntitySets,
  resolvePartCanvasPosition,
  restoreAllGridLinesInView,
  restoreGridLineInView,
  shiftSavedGridLinesForCropChange,
  sortGridLinesWithStarredFirst,
  toggleGridEntityInView,
  toggleStarredGridInView,
} from "@/lib/cad/premodel-layout";
import {
  buildNextUniquePartLabel,
  groupPartsByDrawing,
} from "@/lib/cad/model-parts-isolation";
import { PreModelLayoutCanvas } from "@/components/PreModelLayoutCanvas";
import {
  renderCadBaseScene,
  screenToWorld,
  worldToScreen,
  type ViewportTransform,
} from "@/lib/cad/renderer";
import { computeFitCamera3D, type Camera3D } from "@/lib/cad/model-viewer-3d";
import { ModelViewer3DCanvas } from "@/components/ModelViewer3DCanvas";
import type { CadLayer } from "@/lib/cad/types";

type RightTab = "grid" | "design";
type CanvasToolMode = "pan" | "crop_new" | "crop_edit" | "cleanup_select" | "set_gl";
type TextDisplayMode = "clear" | "dim" | "hide";
type ExcludedDisplayMode = "show" | "dim" | "hide";
type CropHandleKind = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "move";

const TEXT_MODE_LABELS: Record<TextDisplayMode, string> = {
  clear: "はっきり",
  dim: "薄く",
  hide: "消す",
};

const TEXT_MODE_ORDER: TextDisplayMode[] = ["dim", "hide", "clear"];

const EXCLUDED_MODE_LABELS: Record<ExcludedDisplayMode, string> = {
  show: "表示",
  dim: "薄く表示",
  hide: "消す",
};

const EXCLUDED_MODE_ORDER: ExcludedDisplayMode[] = ["dim", "hide", "show"];

const CATEGORY_LABELS: Record<ExtractedEntityCategory, string> = {
  design: "設計実線",
  dashed: "破線 / 点線",
  dimension: "寸法線",
  gridAxis: "通り芯",
  hatching: "ハッチング",
  sheetFrame: "図面枠 / 欄外",
  symbolBox: "符号枠 / 記号",
  crossDiag: "対角線（×）",
  annotation: "注記",
};

const PART_STATUS_META: Record<
  ModelPartStatus,
  { label: string; className: string }
> = {
  cropping: {
    label: "範囲指定中",
    className: "bg-sky-950 text-sky-300 border border-sky-700/70",
  },
  selecting: {
    label: "選別中",
    className: "bg-amber-950 text-amber-300 border border-amber-700/70",
  },
  done: {
    label: "完了",
    className: "bg-emerald-950 text-emerald-300 border border-emerald-700/70",
  },
};

const ALL_DISCIPLINES = new Set<DrawingDiscipline>(
  DISCIPLINE_OPTIONS.map((d) => d.value)
);

function computeDocBounds(drawing: ModelDrawingInput) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const expand = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  for (const ent of drawing.cadData?.entities || []) {
    if (ent.type === "line" || ent.type === "dimension" || ent.type === "gridAxis") {
      expand(ent.p1.x, ent.p1.y);
      expand(ent.p2.x, ent.p2.y);
    } else if (ent.type === "rect" || ent.type === "cloud" || ent.type === "hatch") {
      expand(ent.x, ent.y);
      expand(ent.x + ent.width, ent.y + ent.height);
    } else if (ent.type === "circle" || ent.type === "arc" || ent.type === "polygon") {
      expand(ent.center.x - ent.radius, ent.center.y - ent.radius);
      expand(ent.center.x + ent.radius, ent.center.y + ent.radius);
    } else if (ent.type === "polyline") {
      for (const p of ent.points) expand(p.x, p.y);
    }
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, maxX: 10000, minY: 0, maxY: 7000 };
  }
  return { minX, maxX, minY, maxY };
}

function makeViewId(): string {
  return `view-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function getCropHandleScreenPoints(
  bounds: DrawingViewCropBounds,
  vp: ViewportTransform
): {
  rx: number;
  ry: number;
  rw: number;
  rh: number;
  handles: { kind: Exclude<CropHandleKind, "move">; x: number; y: number }[];
} {
  const minX = Math.min(bounds.x, bounds.x + bounds.width);
  const maxX = Math.max(bounds.x, bounds.x + bounds.width);
  const minY = Math.min(bounds.y, bounds.y + bounds.height);
  const maxY = Math.max(bounds.y, bounds.y + bounds.height);
  const tl = worldToScreen({ x: minX, y: maxY }, vp);
  const br = worldToScreen({ x: maxX, y: minY }, vp);
  const rx = Math.min(tl.x, br.x);
  const ry = Math.min(tl.y, br.y);
  const rw = Math.abs(br.x - tl.x);
  const rh = Math.abs(br.y - tl.y);
  return {
    rx,
    ry,
    rw,
    rh,
    handles: [
      { kind: "nw", x: rx, y: ry },
      { kind: "n", x: rx + rw / 2, y: ry },
      { kind: "ne", x: rx + rw, y: ry },
      { kind: "e", x: rx + rw, y: ry + rh / 2 },
      { kind: "se", x: rx + rw, y: ry + rh },
      { kind: "s", x: rx + rw / 2, y: ry + rh },
      { kind: "sw", x: rx, y: ry + rh },
      { kind: "w", x: rx, y: ry + rh / 2 },
    ],
  };
}

function hitTestCropBoundsHandle(
  sx: number,
  sy: number,
  bounds: DrawingViewCropBounds,
  vp: ViewportTransform
): CropHandleKind | null {
  const { rx, ry, rw, rh, handles } = getCropHandleScreenPoints(bounds, vp);
  for (const h of handles) {
    if (Math.hypot(sx - h.x, sy - h.y) <= 10) {
      return h.kind;
    }
  }
  if (sx >= rx && sx <= rx + rw && sy >= ry && sy <= ry + rh) {
    return "move";
  }
  return null;
}

function applyCropHandleDrag(
  orig: DrawingViewCropBounds,
  handle: CropHandleKind,
  startWorld: { x: number; y: number },
  currWorld: { x: number; y: number }
): DrawingViewCropBounds {
  let minX = Math.min(orig.x, orig.x + orig.width);
  let maxX = Math.max(orig.x, orig.x + orig.width);
  let minY = Math.min(orig.y, orig.y + orig.height);
  let maxY = Math.max(orig.y, orig.y + orig.height);
  const dx = currWorld.x - startWorld.x;
  const dy = currWorld.y - startWorld.y;
  const minSize = 20;

  if (handle === "move") {
    return {
      x: Math.round(minX + dx),
      y: Math.round(minY + dy),
      width: Math.round(maxX - minX),
      height: Math.round(maxY - minY),
    };
  }
  if (handle === "nw" || handle === "w" || handle === "sw") {
    minX = Math.min(maxX - minSize, minX + dx);
  }
  if (handle === "ne" || handle === "e" || handle === "se") {
    maxX = Math.max(minX + minSize, maxX + dx);
  }
  if (handle === "nw" || handle === "n" || handle === "ne") {
    maxY = Math.max(minY + minSize, maxY + dy);
  }
  if (handle === "sw" || handle === "s" || handle === "se") {
    minY = Math.min(maxY - minSize, minY + dy);
  }
  return {
    x: Math.round(minX),
    y: Math.round(minY),
    width: Math.round(Math.max(minSize, maxX - minX)),
    height: Math.round(Math.max(minSize, maxY - minY)),
  };
}

interface UndoSnapshot {
  excludedEntityIds: string[];
  gridExcludedIds: string[];
  starredGridIds: string[];
  promotedGridEntityIds: string[];
  savedGridLines?: SavedGridLineSnapshot[];
  sectionAnchor?: SectionViewAnchor;
  entityFilter: DrawingViewEntityFilter;
}

export function DrawingViewExtractorModal({
  drawing,
  allDrawings,
  onSelectDrawing,
  initialSelectedViewId = null,
  initialCleanupMode = false,
  readOnly = false,
  onSaved,
  onSavedAll,
  onPersistModelParts,
  onClose,
}: {
  drawing: ModelDrawingInput;
  allDrawings?: ModelDrawingInput[];
  onSelectDrawing?: (drawingId: string) => void;
  initialSelectedViewId?: string | null;
  initialCleanupMode?: boolean;
  readOnly?: boolean;
  onSaved: (drawingId: string, views: DrawingViewDefinition[]) => void;
  onSavedAll?: (updates: { drawingId: string; views: DrawingViewDefinition[] }[]) => void;
  onPersistModelParts?: (
    allByDrawing: Record<string, DrawingViewDefinition[]>,
    newPartsByDrawing: Record<string, DrawingViewDefinition[]>
  ) => Promise<{
    ok: boolean;
    error?: string;
    savedByDrawing?: Record<string, DrawingViewDefinition[]>;
  }>;
  onClose: () => void;
}) {
  const defaultSheetDenom = useMemo(
    () => parseScaleDenominator(drawing.sheetScale || drawing.cadData?.titleBlock?.scale),
    [drawing.sheetScale, drawing.cadData?.titleBlock?.scale]
  );

  const modelDrawings = useMemo(
    () => (allDrawings && allDrawings.length > 0 ? allDrawings : [drawing]),
    [allDrawings, drawing]
  );

  const [workspaceMode, setWorkspaceMode] = useState<"crop" | "premodel" | "3d">("crop");
  const [rightTab, setRightTab] = useState<RightTab>("grid");
  const [viewsByDrawing, setViewsByDrawing] = useState<Record<string, DrawingViewDefinition[]>>(
    () => {
      const map: Record<string, DrawingViewDefinition[]> = {};
      const list = allDrawings && allDrawings.length > 0 ? allDrawings : [drawing];
      for (const d of list) {
        map[d.id] = d.drawingViews || [];
      }
      return map;
    }
  );
  const [dirtyDrawingIds, setDirtyDrawingIds] = useState<string[]>([]);
  const [collapsedDrawingIds, setCollapsedDrawingIds] = useState<Set<string>>(() => new Set());
  const createdPartIdsRef = useRef<Set<string>>(new Set());
  const pendingStartCropForDrawingRef = useRef<string | null>(null);

  // Grouped model parts list by source drawing
  const groupedModelParts = useMemo(
    () => groupPartsByDrawing(modelDrawings, viewsByDrawing),
    [modelDrawings, viewsByDrawing]
  );

  // Unified model-wide parts list across all linked drawings
  const allModelParts = useMemo(() => {
    const list: { drawing: ModelDrawingInput; view: DrawingViewDefinition }[] = [];
    for (const d of modelDrawings) {
      const dViews = viewsByDrawing[d.id] ?? d.drawingViews ?? [];
      for (const v of dViews) {
        list.push({ drawing: d, view: v });
      }
    }
    return list;
  }, [modelDrawings, viewsByDrawing]);

  const views = useMemo(
    () => viewsByDrawing[drawing.id] ?? drawing.drawingViews ?? [],
    [viewsByDrawing, drawing.id, drawing.drawingViews]
  );

  const setViews = useCallback(
    (updater: (prev: DrawingViewDefinition[]) => DrawingViewDefinition[]) => {
      const targetDrawingId = drawing.id;
      setViewsByDrawing((prev) => {
        const cur = prev[targetDrawingId] ?? drawing.drawingViews ?? [];
        return { ...prev, [targetDrawingId]: updater(cur) };
      });
      setDirtyDrawingIds((prev) =>
        prev.includes(targetDrawingId) ? prev : [...prev, targetDrawingId]
      );
    },
    [drawing.id, drawing.drawingViews]
  );

  const setViewsForDrawing = useCallback(
    (targetDrawingId: string, nextViews: DrawingViewDefinition[]) => {
      setViewsByDrawing((prev) => ({ ...prev, [targetDrawingId]: nextViews }));
      setDirtyDrawingIds((prev) =>
        prev.includes(targetDrawingId) ? prev : [...prev, targetDrawingId]
      );
    },
    []
  );

  const [selectedViewId, setSelectedViewId] = useState<string | null>(() => {
    if (!initialSelectedViewId) return null;
    const list = allDrawings && allDrawings.length > 0 ? allDrawings : [drawing];
    for (const d of list) {
      if ((d.drawingViews || []).some((v) => v.id === initialSelectedViewId)) {
        return initialSelectedViewId;
      }
    }
    return null;
  });
  const [cleanupMode, setCleanupMode] = useState<boolean>(() =>
    Boolean(initialCleanupMode && initialSelectedViewId)
  );
  const [toolMode, setToolMode] = useState<CanvasToolMode>(() =>
    initialCleanupMode && initialSelectedViewId ? "cleanup_select" : "pan"
  );
  const [pendingFitTarget, setPendingFitTarget] = useState<{
    drawingId: string;
    bounds: DrawingViewCropBounds | null;
  } | null>(null);

  const [cleanupSelectedIds, setCleanupSelectedIds] = useState<Set<string>>(new Set());
  const [showRestorePanel, setShowRestorePanel] = useState(false);
  const [undoStack, setUndoStack] = useState<Record<string, UndoSnapshot[]>>({});
  const [isPanning, setIsPanning] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);
  const spacePanRef = useRef(false);
  const [show3DLabels, setShow3DLabels] = useState(true);

  // Part metadata edit modal (no inline accordion)
  const [editingMetaId, setEditingMetaId] = useState<string | null>(null);
  const [metaDraft, setMetaDraft] = useState<{
    label: string;
    kind: DrawingViewKind;
    discipline: DrawingDiscipline;
    partStatus: ModelPartStatus;
    baseHeightMm: number;
    wallHeightMm: number;
  } | null>(null);

  // 2D canvas state
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [vp, setVp] = useState<ViewportTransform>({ panX: 40, panY: 420, zoom: 0.05 });
  const [canvasSize, setCanvasSize] = useState({ w: 720, h: 520 });
  const dragStateRef = useRef<
    | {
        kind: "pan";
        startX: number;
        startY: number;
        origPanX: number;
        origPanY: number;
        moved: boolean;
      }
    | { kind: "rect"; startWorld: { x: number; y: number }; currWorld: { x: number; y: number } }
    | {
        kind: "crop_handle";
        handle: CropHandleKind;
        startWorld: { x: number; y: number };
        origBounds: DrawingViewCropBounds;
      }
    | { kind: "gl_line"; origGlY: number; pushedUndo: boolean }
    | null
  >(null);
  const [dragRectWorld, setDragRectWorld] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [pendingCropBounds, setPendingCropBounds] = useState<DrawingViewCropBounds | null>(null);
  const [hoverCropHandle, setHoverCropHandle] = useState<CropHandleKind | null>(null);
  const [hoverGlLine, setHoverGlLine] = useState(false);
  const [pickedEntity, setPickedEntity] = useState<{
    info: PickedEntityInfo;
    sx: number;
    sy: number;
    worldPt: { x: number; y: number };
  } | null>(null);
  const [excludedDisplayMode, setExcludedDisplayMode] = useState<ExcludedDisplayMode>("dim");
  const [textDisplayMode, setTextDisplayMode] = useState<TextDisplayMode>("dim");
  const [hoverPreviewTarget, setHoverPreviewTarget] = useState<{
    kind: "color" | "layer" | "style" | "single";
    value: string;
  } | null>(null);

  const [hoveredGridId, setHoveredGridId] = useState<string | null>(null);
  const [focusedGridId, setFocusedGridId] = useState<string | null>(null);
  const [excludeGridCircles, setExcludeGridCircles] = useState<boolean>(true);
  const [excludeGridObliques, setExcludeGridObliques] = useState<boolean>(true);
  const [gridLabelDrafts, setGridLabelDrafts] = useState<
    Record<string, { value: string; error: string }>
  >({});
  const gridRowRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const autoFittedRef = useRef(false);

  const layerMap = useMemo(() => {
    const map = new Map<string, CadLayer>();
    for (const l of drawing.cadData?.layers || []) map.set(l.id, l);
    return map;
  }, [drawing.cadData]);

  const selectedPartEntry = useMemo(
    () => allModelParts.find((p) => p.view.id === selectedViewId) || null,
    [allModelParts, selectedViewId]
  );

  const selectedView = useMemo(
    () => (selectedPartEntry?.drawing.id === drawing.id ? selectedPartEntry.view : null),
    [selectedPartEntry, drawing.id]
  );

  const selectedViewFilter = useMemo<DrawingViewEntityFilter>(
    () => normalizeEntityFilter(selectedView?.entityFilter),
    [selectedView]
  );

  const manualExcludedSet = useMemo(
    () => new Set(selectedView?.excludedEntityIds || []),
    [selectedView]
  );

  // Single source of truth for per-part stats & grid lines across ALL model drawings
  const partSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        designCount: number;
        gridCount: number;
        gridLabels: string[];
        gridLines: ReturnType<typeof extractPreModelViewGeometry>["gridLines"];
        allGridLines: ReturnType<typeof extractPreModelViewGeometry>["allGridLines"];
      }
    >();
    for (const part of allModelParts) {
      const geo = extractPreModelViewGeometry(part.drawing.cadData, part.view, {
        excludeObliqueGrids: excludeGridObliques,
      });
      const activeDesign = geo.designSegments.filter((s) => !s.excluded).length;
      map.set(part.view.id, {
        designCount: activeDesign,
        gridCount: geo.gridLines.length,
        gridLabels: geo.gridLines.map((g) => g.label),
        gridLines: geo.gridLines,
        allGridLines: geo.allGridLines,
      });
    }
    return map;
  }, [allModelParts, excludeGridObliques]);

  const selectedSummary = useMemo(
    () => (selectedView ? partSummaries.get(selectedView.id) || null : null),
    [selectedView, partSummaries]
  );

  const activeGridLinesForSelected = useMemo(
    () => selectedSummary?.gridLines || [],
    [selectedSummary]
  );

  const sortedActiveGridLines = useMemo(
    () => sortGridLinesWithStarredFirst(activeGridLinesForSelected),
    [activeGridLinesForSelected]
  );

  const starredGridCount = useMemo(
    () => sortedActiveGridLines.filter((g) => g.starred).length,
    [sortedActiveGridLines]
  );

  const nonStarredGridCount = sortedActiveGridLines.length - starredGridCount;

  const allGridLinesForSelected = useMemo(
    () => selectedSummary?.allGridLines || [],
    [selectedSummary]
  );

  const excludedGridLinesForSelected = useMemo(
    () => allGridLinesForSelected.filter((g) => g.excluded),
    [allGridLinesForSelected]
  );

  const duplicateActiveGridMap = useMemo(
    () => findDuplicateActiveGridLabels(activeGridLinesForSelected),
    [activeGridLinesForSelected]
  );

  const duplicateActiveLabels = useMemo(
    () => Array.from(duplicateActiveGridMap.values()).map((list) => list[0].label),
    [duplicateActiveGridMap]
  );

  const clearDraftsForView = useCallback((viewId: string) => {
    const prefix = `${viewId}::`;
    setGridLabelDrafts((prev) => {
      let changed = false;
      const next: Record<string, { value: string; error: string }> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (k.startsWith(prefix)) changed = true;
        else next[k] = v;
      }
      return changed ? next : prev;
    });
  }, []);

  const gridTabEntitySets = useMemo(() => {
    if (!selectedView || !drawing.cadData || rightTab !== "grid") {
      return {
        activeGridEntityIds: new Set<string>(),
        excludedGridEntityIds: new Set<string>(),
        excludedGridTextIds: new Set<string>(),
        excludedByRuleEntityIds: new Set<string>(),
      };
    }
    return resolveGridTabEntitySets(drawing.cadData, selectedView, allGridLinesForSelected, {
      excludeGridCircles,
      excludeGridObliques,
    });
  }, [
    drawing.cadData,
    selectedView,
    rightTab,
    allGridLinesForSelected,
    excludeGridCircles,
    excludeGridObliques,
  ]);

  const selectedViewStats = useMemo(() => {
    if (!selectedView) return null;
    return extractCroppedSegmentsAndCircles(drawing.cadData, selectedView.cropBounds, {
      filter: selectedView.entityFilter,
      excludedEntityIds: selectedView.excludedEntityIds,
      promotedGridEntityIds: selectedView.promotedGridEntityIds,
    });
  }, [drawing.cadData, selectedView]);

  // Unified exclusion reason map (manual exclusions only; auto-exclusion rules retired)
  const exclusionReasonMap = useMemo(() => {
    const map = new Map<string, string>();
    if (!drawing.cadData || !selectedView) return map;

    const f = selectedViewFilter;
    const exLayerSet = new Set(f.excludedLayerIds);
    const exColorSet = new Set(f.excludedColors.map((c) => normalizeColorKey(c)));
    const exStyleSet = new Set(f.excludedLineStyles.map((s) => s.toLowerCase()));

    for (const ent of drawing.cadData.entities) {
      if (ent.type === "text" || ent.type === "leader" || ent.type === "cloud" || ent.type === "hatch") {
        continue;
      }
      // Requirement 2: Active grids (including manually promoted grids on excluded layers) override exclusion in Grid tab
      if (rightTab === "grid" && gridTabEntitySets.activeGridEntityIds.has(ent.id)) {
        continue;
      }
      if (manualExcludedSet.has(ent.id)) {
        map.set(ent.id, "個別除外");
        continue;
      }
      const attrs = getEntityEffectiveAttributes(ent, layerMap);
      if (exLayerSet.has(ent.layerId)) {
        map.set(ent.id, `レイヤー「${attrs.layerName}」が除外設定`);
        continue;
      }
      if (exColorSet.has(attrs.color)) {
        map.set(ent.id, `色 ${attrs.color} が除外設定`);
        continue;
      }
      if (exStyleSet.has(attrs.lineStyle)) {
        map.set(ent.id, `線種「${LINE_STYLE_LABELS[attrs.lineStyle] || attrs.lineStyle}」が除外設定`);
        continue;
      }
      if (rightTab === "grid") {
        if (excludeGridCircles && (ent.type === "circle" || ent.type === "arc")) {
          map.set(ent.id, "円と円弧を除外中");
          continue;
        }
        if (
          excludeGridObliques &&
          !gridTabEntitySets.activeGridEntityIds.has(ent.id) &&
          isObliqueEntityInGridTab(ent)
        ) {
          map.set(ent.id, "斜め線を除外中");
          continue;
        }
        if (gridTabEntitySets.excludedGridEntityIds.has(ent.id)) {
          map.set(ent.id, "通り芯から除外");
        }
      }
    }
    return map;
  }, [
    drawing.cadData,
    selectedView,
    selectedViewFilter,
    manualExcludedSet,
    gridTabEntitySets,
    excludeGridCircles,
    excludeGridObliques,
    rightTab,
    layerMap,
  ]);

  const cropEntityIdSet = useMemo(() => {
    if (!cleanupMode || !selectedView || !drawing.cadData) return null;
    return new Set(findEntitiesInWorldRect(drawing.cadData, selectedView.cropBounds));
  }, [cleanupMode, selectedView, drawing.cadData]);

  // Entities matching the currently hovered popover action (including hidden ones!)
  const hoverPreviewIds = useMemo(() => {
    const out = new Set<string>();
    if (!hoverPreviewTarget || !drawing.cadData) return out;
    if (hoverPreviewTarget.kind === "single") {
      out.add(hoverPreviewTarget.value);
      return out;
    }
    for (const ent of drawing.cadData.entities) {
      if (ent.type === "text" || ent.type === "leader" || ent.type === "cloud" || ent.type === "hatch") {
        continue;
      }
      if (cropEntityIdSet && !cropEntityIdSet.has(ent.id)) continue;
      const attrs = getEntityEffectiveAttributes(ent, layerMap);
      if (hoverPreviewTarget.kind === "color" && attrs.color === hoverPreviewTarget.value) {
        out.add(ent.id);
      } else if (hoverPreviewTarget.kind === "layer" && attrs.layerId === hoverPreviewTarget.value) {
        out.add(ent.id);
      } else if (hoverPreviewTarget.kind === "style" && attrs.lineStyle === hoverPreviewTarget.value) {
        out.add(ent.id);
      }
    }
    return out;
  }, [hoverPreviewTarget, drawing.cadData, cropEntityIdSet, layerMap]);

  // Unified excluded entity ID set for hit-test priority
  const excludedEntityIdSet = useMemo(
    () => new Set(exclusionReasonMap.keys()),
    [exclusionReasonMap]
  );

  // Unified display CAD document (normalizes layer visibility, stacks excluded underneath active, uses rgba to prevent darkCanvas white inversion)
  const sourceCadData = drawing.cadData;
  const displayCadData = useMemo(() => {
    if (!sourceCadData) return sourceCadData;
    return buildExtractorDisplayDocument(sourceCadData, {
      cropBounds: cleanupMode && selectedView ? selectedView.cropBounds : null,
      cropEntityIdSet,
      exclusionReasonMap,
      hasSelectedView: Boolean(selectedView),
      rightTab,
      excludedDisplayMode,
      textDisplayMode,
      gridTabEntitySets,
    });
  }, [
    sourceCadData,
    cleanupMode,
    selectedView,
    cropEntityIdSet,
    exclusionReasonMap,
    rightTab,
    gridTabEntitySets,
    excludedDisplayMode,
    textDisplayMode,
  ]);

  const computeFitBoundsVp = useCallback(
    (
      w: number,
      h: number,
      b: { minX: number; maxX: number; minY: number; maxY: number }
    ): ViewportTransform => {
      const spanX = Math.max(100, b.maxX - b.minX);
      const spanY = Math.max(100, b.maxY - b.minY);
      const pad = 34;
      const availW = Math.max(120, w - pad * 2);
      const availH = Math.max(120, h - pad * 2);
      const zoom = Math.max(0.0005, Math.min(availW / spanX, availH / spanY));
      const cx = (b.minX + b.maxX) / 2;
      const cy = (b.minY + b.maxY) / 2;
      return { zoom, panX: w / 2 - cx * zoom, panY: h / 2 + cy * zoom };
    },
    []
  );

  const computeFitCropVp = useCallback(
    (w: number, h: number, bounds: DrawingViewCropBounds): ViewportTransform => {
      const x0 = Math.min(bounds.x, bounds.x + bounds.width);
      const x1 = Math.max(bounds.x, bounds.x + bounds.width);
      const y0 = Math.min(bounds.y, bounds.y + bounds.height);
      const y1 = Math.max(bounds.y, bounds.y + bounds.height);
      const mx = Math.max(10, (x1 - x0) * 0.08);
      const my = Math.max(10, (y1 - y0) * 0.08);
      return computeFitBoundsVp(w, h, {
        minX: x0 - mx,
        maxX: x1 + mx,
        minY: y0 - my,
        maxY: y1 + my,
      });
    },
    [computeFitBoundsVp]
  );

  const computeFitVp = useCallback(
    (w: number, h: number): ViewportTransform => {
      if (cleanupMode && selectedView) {
        return computeFitCropVp(w, h, selectedView.cropBounds);
      }
      return computeFitBoundsVp(w, h, computeDocBounds(drawing));
    },
    [cleanupMode, selectedView, computeFitCropVp, computeFitBoundsVp, drawing]
  );

  const fit2D = useCallback(() => {
    setVp(computeFitVp(canvasSize.w, canvasSize.h));
  }, [computeFitVp, canvasSize.w, canvasSize.h]);

  useEffect(() => {
    const el = canvasWrapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        const w = Math.round(rect.width);
        const h = Math.round(rect.height);
        setCanvasSize({ w, h });
        if (!autoFittedRef.current && w > 100 && h > 100) {
          autoFittedRef.current = true;
          setVp(computeFitVp(w, h));
        }
      }
    };
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [computeFitVp]);

  // Fit viewport automatically when a part selection triggers a source drawing switch
  useEffect(() => {
    const startCropTarget = pendingStartCropForDrawingRef.current;
    if (startCropTarget && startCropTarget === drawing.id) {
      if (canvasSize.w <= 40 || canvasSize.h <= 40) return;
      const nextVp = computeFitBoundsVp(canvasSize.w, canvasSize.h, computeDocBounds(drawing));
      pendingStartCropForDrawingRef.current = null;
      queueMicrotask(() => {
        setVp(nextVp);
        setToolMode("crop_new");
        setPendingFitTarget(null);
        setNotice(
          `「${drawing.title}」から新しいモデルパーツを切り出す範囲をドラッグで指定してください。`
        );
      });
      return;
    }
    if (!pendingFitTarget || pendingFitTarget.drawingId !== drawing.id) return;
    if (canvasSize.w <= 40 || canvasSize.h <= 40) return;
    const nextVp = pendingFitTarget.bounds
      ? computeFitCropVp(canvasSize.w, canvasSize.h, pendingFitTarget.bounds)
      : computeFitBoundsVp(canvasSize.w, canvasSize.h, computeDocBounds(drawing));
    queueMicrotask(() => {
      setVp(nextVp);
      setPendingFitTarget(null);
    });
  }, [pendingFitTarget, drawing, canvasSize.w, canvasSize.h, computeFitCropVp, computeFitBoundsVp]);

  // Space+drag panning
  useEffect(() => {
    const isEditable = (el: Element | null) => {
      if (!el) return false;
      const tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isEditable(document.activeElement)) {
        e.preventDefault();
        spacePanRef.current = true;
        setSpacePressed(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        spacePanRef.current = false;
        setSpacePressed(false);
      }
    };
    const onBlur = () => {
      spacePanRef.current = false;
      setSpacePressed(false);
      setIsPanning(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  // Live 3D preview scene (includes all model parts across linked drawings)
  const previewScene = useMemo(() => {
    const synthDrawings: ModelDrawingInput[] = modelDrawings.map((d) => ({
      ...d,
      drawingViews: viewsByDrawing[d.id] ?? d.drawingViews ?? [],
    }));
    return build25DScene(synthDrawings, ALL_DISCIPLINES, new Set(), {
      includeUnplacedParts: true,
    });
  }, [modelDrawings, viewsByDrawing]);

  const [previewCamOverride, setPreviewCamOverride] = useState<Camera3D | null>(null);
  const previewCam = useMemo(
    () => previewCamOverride ?? computeFitCamera3D(previewScene.bounds),
    [previewCamOverride, previewScene.bounds]
  );

  // Draw 2D canvas + crop boxes + grid label badges + selection highlight
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(canvasSize.w * dpr);
    canvas.height = Math.round(canvasSize.h * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    renderCadBaseScene(ctx, canvasSize.w, canvasSize.h, displayCadData, vp, {
      darkCanvas: true,
      selectedIds: new Set(),
      hideBackgroundGrid: false,
      hideClashMarkers: true,
    });

    const drawHighlightEntity = (targetId: string, strokeCol: string, lw: number) => {
      const target = drawing.cadData?.entities.find((ent) => ent.id === targetId);
      if (!target) return;
      ctx.save();
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = lw;
      if (target.type === "line" || target.type === "gridAxis" || target.type === "dimension") {
        const p1 = worldToScreen(target.p1, vp);
        const p2 = worldToScreen(target.p2, vp);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      } else if (target.type === "rect") {
        const p1 = worldToScreen({ x: target.x, y: target.y + target.height }, vp);
        const p2 = worldToScreen({ x: target.x + target.width, y: target.y }, vp);
        ctx.strokeRect(
          Math.min(p1.x, p2.x),
          Math.min(p1.y, p2.y),
          Math.abs(p2.x - p1.x),
          Math.abs(p2.y - p1.y)
        );
      } else if (target.type === "polyline" && target.points.length >= 2) {
        ctx.beginPath();
        const f = worldToScreen(target.points[0], vp);
        ctx.moveTo(f.x, f.y);
        for (let i = 1; i < target.points.length; i++) {
          const p = worldToScreen(target.points[i], vp);
          ctx.lineTo(p.x, p.y);
        }
        if (target.closed) ctx.closePath();
        ctx.stroke();
      } else if (target.type === "circle") {
        const c = worldToScreen(target.center, vp);
        ctx.beginPath();
        ctx.arc(c.x, c.y, Math.max(2, target.radius * vp.zoom), 0, Math.PI * 2);
        ctx.stroke();
      } else if (target.type === "arc") {
        const c = worldToScreen(target.center, vp);
        ctx.beginPath();
        ctx.arc(c.x, c.y, Math.max(2, target.radius * vp.zoom), -target.endAngle, -target.startAngle);
        ctx.stroke();
      }
      ctx.restore();
    };

    if (hoverPreviewIds.size > 0) {
      hoverPreviewIds.forEach((id) => {
        drawHighlightEntity(id, "#ec4899", 3.4);
      });
    }
    if (cleanupSelectedIds.size > 0) {
      cleanupSelectedIds.forEach((id) => {
        drawHighlightEntity(id, rightTab === "grid" ? "#22d3ee" : "#f472b6", 3.2);
      });
    }
    if (pickedEntity) {
      drawHighlightEntity(pickedEntity.info.entityId, "#ec4899", 3.2);
    }

    // Crop boxes (shown in sheet mode)
    if (!cleanupMode) {
      for (const v of views) {
        const meta = getDrawingViewKindMeta(v.kind);
        const isSelected = v.id === selectedViewId;
        const p1 = worldToScreen({ x: v.cropBounds.x, y: v.cropBounds.y + v.cropBounds.height }, vp);
        const p2 = worldToScreen({ x: v.cropBounds.x + v.cropBounds.width, y: v.cropBounds.y }, vp);
        const rx = Math.min(p1.x, p2.x);
        const ry = Math.min(p1.y, p2.y);
        const rw = Math.abs(p2.x - p1.x);
        const rh = Math.abs(p2.y - p1.y);

        ctx.save();
        ctx.fillStyle = isSelected ? `${meta.color}24` : `${meta.color}12`;
        ctx.strokeStyle = meta.color;
        ctx.lineWidth = isSelected ? 2.4 : 1.4;
        if (!isSelected) ctx.setLineDash([6, 4]);
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.setLineDash([]);

        const tag = `${v.label} [${meta.label}]`;
        ctx.font = "bold 11px sans-serif";
        const tw = ctx.measureText(tag).width + 10;
        ctx.fillStyle = meta.color;
        ctx.fillRect(rx, Math.max(0, ry - 20), tw, 18);
        ctx.fillStyle = "#0f172a";
        ctx.fillText(tag, rx + 5, Math.max(13, ry - 7));
        ctx.restore();
      }
    }

    // Grid axis labels overlay when rightTab === "grid" (unified single source + starred & bidirectional highlight)
    if (rightTab === "grid" && selectedView) {
      const summary = partSummaries.get(selectedView.id);
      if (summary) {
        const minX = Math.min(
          selectedView.cropBounds.x,
          selectedView.cropBounds.x + selectedView.cropBounds.width
        );
        const minY = Math.min(
          selectedView.cropBounds.y,
          selectedView.cropBounds.y + selectedView.cropBounds.height
        );
        const activeHighlightId = hoveredGridId || focusedGridId;
        const orderedGrids = [...summary.allGridLines].sort((a, b) => {
          const rank = (g: (typeof summary.allGridLines)[number]) => {
            if (g.id === activeHighlightId) return 3;
            if (g.starred && !g.excluded) return 2;
            if (!g.excluded) return 1;
            return 0;
          };
          return rank(a) - rank(b);
        });

        ctx.save();
        for (const g of orderedGrids) {
          const isExcludedGrid = Boolean(g.excluded);
          if (isExcludedGrid && excludedDisplayMode === "hide") continue;

          const sp1 = worldToScreen({ x: minX + g.x1, y: minY + g.y1 }, vp);
          const sp2 = worldToScreen({ x: minX + g.x2, y: minY + g.y2 }, vp);
          const isHighlighted = g.id === activeHighlightId;
          const isStarred = Boolean(g.starred) && !isExcludedGrid;
          const dimmed = isExcludedGrid && excludedDisplayMode === "dim" && !isHighlighted;

          if (isHighlighted) {
            ctx.save();
            ctx.setLineDash([]);
            ctx.strokeStyle = isStarred
              ? "rgba(250, 204, 21, 0.34)"
              : "rgba(34, 211, 238, 0.36)";
            ctx.lineWidth = 8;
            ctx.beginPath();
            ctx.moveTo(sp1.x, sp1.y);
            ctx.lineTo(sp2.x, sp2.y);
            ctx.stroke();
            ctx.restore();
          }

          ctx.strokeStyle = isHighlighted
            ? isStarred
              ? "#fde047"
              : "#67e8f9"
            : dimmed
              ? "rgba(148, 163, 184, 0.22)"
              : isStarred
                ? "#facc15"
                : "#22d3ee";
          ctx.lineWidth = isHighlighted ? 3.4 : dimmed ? 1.1 : isStarred ? 2.6 : 2;
          ctx.setLineDash([8, 3, 2, 3]);
          ctx.beginPath();
          ctx.moveTo(sp1.x, sp1.y);
          ctx.lineTo(sp2.x, sp2.y);
          ctx.stroke();

          ctx.save();
          ctx.setLineDash([]);
          ctx.font = isHighlighted ? "bold 12px sans-serif" : "bold 11px sans-serif";
          const displayLabel = isStarred ? `★ ${g.label}` : g.label;
          const tw = Math.max(24, ctx.measureText(displayLabel).width + (isHighlighted ? 14 : 10));
          const th = isHighlighted ? 20 : 18;
          ctx.fillStyle = isHighlighted
            ? isStarred
              ? "#fef08a"
              : "#cffafe"
            : dimmed
              ? "rgba(15, 23, 42, 0.35)"
              : isStarred
                ? "#451a03"
                : "#083344";
          ctx.strokeStyle = isHighlighted
            ? isStarred
              ? "#f59e0b"
              : "#06b6d4"
            : dimmed
              ? "rgba(148, 163, 184, 0.28)"
              : isStarred
                ? "#facc15"
                : "#22d3ee";
          ctx.lineWidth = isHighlighted ? 2.4 : dimmed ? 1 : isStarred ? 2 : 1.4;
          ctx.fillRect(sp1.x - tw / 2, sp1.y - th / 2, tw, th);
          ctx.strokeRect(sp1.x - tw / 2, sp1.y - th / 2, tw, th);
          ctx.fillStyle = isHighlighted
            ? "#0f172a"
            : dimmed
              ? "rgba(148, 163, 184, 0.45)"
              : isStarred
                ? "#fde047"
                : "#a5f3fc";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(displayLabel, sp1.x, sp1.y);
          ctx.restore();
        }
        ctx.restore();
      }
    }

    // Pending adjustable crop rectangle with 8 handles (4 corners + 4 sides)
    if (pendingCropBounds && !cleanupMode) {
      const { rx, ry, rw, rh, handles } = getCropHandleScreenPoints(pendingCropBounds, vp);
      ctx.save();
      ctx.fillStyle = "rgba(56, 189, 248, 0.16)";
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2.4;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);

      const tag = `切り出し範囲 ${Math.round(pendingCropBounds.width)} × ${Math.round(pendingCropBounds.height)} mm（ハンドルで微調整）`;
      ctx.font = "bold 11px sans-serif";
      const tw = ctx.measureText(tag).width + 12;
      ctx.fillStyle = "#0284c7";
      ctx.fillRect(rx, Math.max(0, ry - 22), tw, 19);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(tag, rx + 6, Math.max(13, ry - 8));

      for (const h of handles) {
        const sz = 9;
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#0284c7";
        ctx.lineWidth = 2;
        ctx.fillRect(h.x - sz / 2, h.y - sz / 2, sz, sz);
        ctx.strokeRect(h.x - sz / 2, h.y - sz / 2, sz, sz);
      }
      ctx.restore();
    }

    // Drag rectangle preview
    if (dragRectWorld) {
      const p1 = worldToScreen({ x: dragRectWorld.x, y: dragRectWorld.y + dragRectWorld.height }, vp);
      const p2 = worldToScreen({ x: dragRectWorld.x + dragRectWorld.width, y: dragRectWorld.y }, vp);
      const rx = Math.min(p1.x, p2.x);
      const ry = Math.min(p1.y, p2.y);
      const rw = Math.abs(p2.x - p1.x);
      const rh = Math.abs(p2.y - p1.y);
      ctx.save();
      if (toolMode === "cleanup_select") {
        ctx.fillStyle =
          rightTab === "grid" ? "rgba(34, 211, 238, 0.16)" : "rgba(251, 113, 133, 0.16)";
        ctx.strokeStyle = rightTab === "grid" ? "#22d3ee" : "#fb7185";
      } else {
        ctx.fillStyle = "rgba(56, 189, 248, 0.18)";
        ctx.strokeStyle = "#38bdf8";
      }
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.restore();
    }

    // Section GL=0 datum line overlay (sections & details only; never on plan / upper_plan)
    if (selectedView && !isPlanLikeViewKind(selectedView.kind)) {
      const cMinX = Math.min(
        selectedView.cropBounds.x,
        selectedView.cropBounds.x + selectedView.cropBounds.width
      );
      const cMaxX = Math.max(
        selectedView.cropBounds.x,
        selectedView.cropBounds.x + selectedView.cropBounds.width
      );
      const glY = resolveSectionGlY(selectedView);
      const spLeft = worldToScreen({ x: cMinX, y: glY }, vp);
      const spRight = worldToScreen({ x: cMaxX, y: glY }, vp);
      const lineY = spLeft.y;
      const lineX0 = Math.min(spLeft.x, spRight.x);
      const lineX1 = Math.max(spLeft.x, spRight.x);

      ctx.save();
      if (hoverGlLine) {
        ctx.strokeStyle = "rgba(249, 115, 22, 0.35)";
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(lineX0, lineY);
        ctx.lineTo(lineX1, lineY);
        ctx.stroke();
      }
      ctx.strokeStyle = "#f97316";
      ctx.lineWidth = hoverGlLine ? 3 : 2.2;
      ctx.setLineDash([10, 4, 2, 4]);
      ctx.beginPath();
      ctx.moveTo(lineX0, lineY);
      ctx.lineTo(lineX1, lineY);
      ctx.stroke();
      ctx.setLineDash([]);

      const leftText = cleanupMode && !readOnly ? "↕ GL=0" : "GL=0";
      ctx.font = "bold 11px sans-serif";
      const lTw = ctx.measureText(leftText).width + 12;
      const th = 19;
      ctx.fillStyle = hoverGlLine ? "#ea580c" : "#c2410c";
      ctx.strokeStyle = "#ffedd5";
      ctx.lineWidth = 1.2;
      ctx.fillRect(lineX0 - lTw / 2, lineY - th / 2, lTw, th);
      ctx.strokeRect(lineX0 - lTw / 2, lineY - th / 2, lTw, th);
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(leftText, lineX0, lineY + 0.5);

      // Tiny + above and - below the left badge to clarify 3D Z sign
      ctx.font = "bold 10px sans-serif";
      ctx.fillStyle = "#7dd3fc";
      ctx.fillText("+", lineX0, lineY - th / 2 - 7);
      ctx.fillStyle = "#fdba74";
      ctx.fillText("-", lineX0, lineY + th / 2 + 8);

      const rightText = "GL=0";
      ctx.font = "bold 10px sans-serif";
      const rTw = ctx.measureText(rightText).width + 10;
      const rTh = 17;
      ctx.fillStyle = "#c2410c";
      ctx.strokeStyle = "#fed7aa";
      ctx.lineWidth = 1;
      ctx.fillRect(lineX1 - rTw / 2, lineY - rTh / 2, rTw, rTh);
      ctx.strokeRect(lineX1 - rTw / 2, lineY - rTh / 2, rTw, rTh);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(rightText, lineX1, lineY + 0.5);
      ctx.restore();
    }
  }, [
    displayCadData,
    drawing.cadData,
    hoverPreviewIds,
    pickedEntity,
    cleanupSelectedIds,
    cleanupMode,
    readOnly,
    rightTab,
    partSummaries,
    excludedDisplayMode,
    hoveredGridId,
    focusedGridId,
    hoverGlLine,
    toolMode,
    vp,
    canvasSize,
    views,
    selectedView,
    selectedViewId,
    pendingCropBounds,
    dragRectWorld,
  ]);

  const updateSelectedView = useCallback(
    (updater: (v: DrawingViewDefinition) => DrawingViewDefinition) => {
      if (!selectedViewId) return;
      setViews((prev) =>
        prev.map((item) => (item.id === selectedViewId ? updater(item) : item))
      );
    },
    [selectedViewId, setViews]
  );

  const pushUndoSnapshot = useCallback((view: DrawingViewDefinition) => {
    const snap: UndoSnapshot = {
      excludedEntityIds: [...(view.excludedEntityIds || [])],
      gridExcludedIds: [...(view.gridExcludedIds || [])],
      starredGridIds: [...(view.starredGridIds || [])],
      promotedGridEntityIds: [...(view.promotedGridEntityIds || [])],
      ...(Array.isArray(view.savedGridLines)
        ? {
            savedGridLines: view.savedGridLines.map((s) => ({
              ...s,
              ...(s.sourceEntityIds ? { sourceEntityIds: [...s.sourceEntityIds] } : {}),
            })),
          }
        : {}),
      ...(view.sectionAnchor ? { sectionAnchor: { ...view.sectionAnchor } } : {}),
      entityFilter: normalizeEntityFilter(view.entityFilter),
    };
    setUndoStack((prev) => {
      const list = prev[view.id] || [];
      return { ...prev, [view.id]: [...list.slice(-24), snap] };
    });
  }, []);

  const excludeIdsFromSelected = useCallback(
    (ids: Iterable<string>) => {
      if (!selectedView || readOnly) return;
      const toAdd = Array.from(ids).filter(Boolean);
      if (toAdd.length === 0) return;
      pushUndoSnapshot(selectedView);

      if (rightTab === "grid") {
        const matchedGrids = allGridLinesForSelected.filter((g) =>
          toAdd.some((id) => g.id === id || (g.sourceEntityIds || []).includes(id))
        );
        updateSelectedView((v) =>
          excludeGridLinesFromView(
            ensureSavedGridSnapshot(v, allGridLinesForSelected),
            matchedGrids,
            toAdd
          )
        );
        setCleanupSelectedIds(new Set());
        setPickedEntity(null);
        setNotice(`${matchedGrids.length > 0 ? matchedGrids.length : toAdd.length}件を通り芯候補から除外しました。`);
        return;
      }

      const nextSet = new Set(selectedView.excludedEntityIds || []);
      let added = 0;
      for (const id of toAdd) {
        if (!nextSet.has(id)) {
          nextSet.add(id);
          added += 1;
        }
      }
      if (added === 0) return;
      updateSelectedView((v) => ({
        ...v,
        partStatus: v.partStatus === "done" ? "selecting" : v.partStatus || "selecting",
        excludedEntityIds: Array.from(nextSet),
      }));
      setCleanupSelectedIds(new Set());
      setPickedEntity(null);
      setNotice(`${added}件の要素をパーツから除外しました（元に戻すで復元できます）。`);
    },
    [
      selectedView,
      readOnly,
      rightTab,
      allGridLinesForSelected,
      pushUndoSnapshot,
      updateSelectedView,
      setNotice,
    ]
  );

  const togglePromoteGridEntity = useCallback(
    (entityId: string, preferredGridId?: string) => {
      if (!selectedView || readOnly) return;
      pushUndoSnapshot(selectedView);
      const ent = drawing.cadData?.entities.find((e) => e.id === entityId);
      const baseCat = ent ? classifyEntityForExtraction(ent, layerMap) : "design";
      const snappedView = ensureSavedGridSnapshot(selectedView, allGridLinesForSelected);
      const { nextView, action } = toggleGridEntityInView(
        snappedView,
        entityId,
        baseCat,
        allGridLinesForSelected,
        preferredGridId
      );
      updateSelectedView(() => nextView);
      if (action === "excluded") {
        setFocusedGridId(null);
        setHoveredGridId(null);
      } else if (preferredGridId) {
        setFocusedGridId(preferredGridId);
      }
      setNotice(
        action === "excluded"
          ? "選択した通り芯を除外しました。"
          : action === "restored"
            ? "選択した通り芯を復元しました。"
            : "選択した線を通り芯として採用しました。"
      );
    },
    [
      selectedView,
      readOnly,
      pushUndoSnapshot,
      drawing.cadData,
      layerMap,
      allGridLinesForSelected,
      updateSelectedView,
      setNotice,
    ]
  );

  const handleUndoCleanup = useCallback(() => {
    if (!selectedView || readOnly) return;
    const list = undoStack[selectedView.id] || [];
    if (list.length === 0) return;
    const last = list[list.length - 1];
    setUndoStack((prev) => ({
      ...prev,
      [selectedView.id]: list.slice(0, -1),
    }));
    updateSelectedView((v) => ({
      ...v,
      entityFilter: last.entityFilter,
      excludedEntityIds: last.excludedEntityIds.length > 0 ? last.excludedEntityIds : undefined,
      gridExcludedIds: last.gridExcludedIds.length > 0 ? last.gridExcludedIds : undefined,
      starredGridIds: last.starredGridIds.length > 0 ? last.starredGridIds : undefined,
      promotedGridEntityIds:
        last.promotedGridEntityIds.length > 0 ? last.promotedGridEntityIds : undefined,
      savedGridLines: last.savedGridLines,
      ...(last.sectionAnchor ? { sectionAnchor: { ...last.sectionAnchor } } : {}),
    }));
    setCleanupSelectedIds(new Set());
    setPickedEntity(null);
    clearDraftsForView(selectedView.id);
    setNotice("直前の選別操作を元に戻しました。");
  }, [selectedView, readOnly, undoStack, updateSelectedView, clearDraftsForView, setNotice]);

  const restoreManualEntity = useCallback(
    (entityId: string) => {
      if (!selectedView || readOnly) return;
      pushUndoSnapshot(selectedView);
      const nextList = (selectedView.excludedEntityIds || []).filter((id) => id !== entityId);
      updateSelectedView((v) => {
        const rest = { ...v };
        if (nextList.length > 0) rest.excludedEntityIds = nextList;
        else delete rest.excludedEntityIds;
        return rest;
      });
      setNotice("1件の要素をパーツへ復元しました。");
    },
    [selectedView, readOnly, pushUndoSnapshot, updateSelectedView, setNotice]
  );

  const restoreAllManualEntities = useCallback(() => {
    if (!selectedView || readOnly) return;
    if ((selectedView.excludedEntityIds || []).length === 0) return;
    pushUndoSnapshot(selectedView);
    updateSelectedView((v) => {
      const rest = { ...v };
      delete rest.excludedEntityIds;
      return rest;
    });
    setShowRestorePanel(false);
    setNotice("個別除外した要素をすべて復元しました。");
  }, [selectedView, readOnly, pushUndoSnapshot, updateSelectedView, setNotice]);

  const toggleSelectedAttrFilter = useCallback(
    (
      field: "excludedColors" | "excludedLayerIds" | "excludedLineStyles",
      rawValue: string,
      label: string
    ) => {
      if (!selectedView || readOnly) return;
      const value =
        field === "excludedColors"
          ? normalizeColorKey(rawValue)
          : field === "excludedLineStyles"
            ? rawValue.trim().toLowerCase()
            : rawValue.trim();
      if (!value) return;
      pushUndoSnapshot(selectedView);
      let restored = false;
      updateSelectedView((v) => {
        const cur = normalizeEntityFilter(v.entityFilter);
        const nextSet = new Set(cur[field]);
        if (nextSet.has(value)) {
          nextSet.delete(value);
          restored = true;
        } else {
          nextSet.add(value);
        }
        return {
          ...v,
          entityFilter: { ...cur, [field]: Array.from(nextSet) },
        };
      });
      setNotice(
        restored ? `${label} を抽出対象に復元しました。` : `${label} を一括除外しました。`
      );
    },
    [selectedView, readOnly, pushUndoSnapshot, updateSelectedView, setNotice]
  );

  const currentUndoCount = selectedView ? undoStack[selectedView.id]?.length || 0 : 0;

  const confirmPendingCrop = useCallback(() => {
    if (!pendingCropBounds || readOnly) return;
    const bounds = pendingCropBounds;
    if (bounds.width < 10 || bounds.height < 10) return;

    if (toolMode === "crop_edit" && selectedView) {
      updateSelectedView((v) => {
        let nextSectionAnchor = v.sectionAnchor;
        if (!isPlanLikeViewKind(v.kind)) {
          const bMinY = Math.min(bounds.y, bounds.y + bounds.height);
          const bH = Math.max(1, Math.abs(bounds.height));
          const bMaxY = bMinY + bH;
          const prevY = v.sectionAnchor?.y;
          const keepPrevY =
            typeof prevY === "number" &&
            Number.isFinite(prevY) &&
            prevY >= bMinY - bH * 0.25 &&
            prevY <= bMaxY + bH * 0.25;
          const glY = keepPrevY ? prevY : computeDefaultSectionGlY(bounds);
          nextSectionAnchor = {
            x: v.sectionAnchor?.x ?? bounds.x,
            y: glY,
            gridLabel: v.sectionAnchor?.gridLabel || "X1",
            levelLabel: v.sectionAnchor?.levelLabel || "GL",
            elevationMm: v.sectionAnchor?.elevationMm ?? 0,
            orientationAxis: v.sectionAnchor?.orientationAxis || "X",
            planeOffsetMm: v.sectionAnchor?.planeOffsetMm ?? 0,
            ...(v.sectionAnchor?.anchorSide ? { anchorSide: v.sectionAnchor.anchorSide } : {}),
          };
        }
        return {
          ...v,
          cropBounds: bounds,
          partStatus: v.partStatus === "done" ? "done" : "selecting",
          ...(nextSectionAnchor ? { sectionAnchor: nextSectionAnchor } : {}),
          ...(Array.isArray(v.savedGridLines)
            ? {
                savedGridLines: shiftSavedGridLinesForCropChange(
                  v.savedGridLines,
                  v.cropBounds,
                  bounds
                ),
              }
            : {}),
        };
      });
      setPendingCropBounds(null);
      setHoverCropHandle(null);
      setCleanupMode(true);
      setRightTab("grid");
      setToolMode("cleanup_select");
      setVp(computeFitCropVp(canvasSize.w, canvasSize.h, bounds));
      setNotice(`「${selectedView.label}」の範囲を更新し、通り芯選別画面へ切り替えました。`);
      return;
    }

    const isFirstPlan = !views.some((v) => v.kind === "plan");
    const kind: DrawingViewKind = isFirstPlan ? "plan" : "section";
    const baseLabel = isFirstPlan ? "基礎伏図" : "断面図";
    const label = buildNextUniquePartLabel(views, baseLabel);
    const draftCreated: DrawingViewDefinition = {
      id: makeViewId(),
      label,
      sourceDrawingId: drawing.id,
      kind,
      discipline: isFirstPlan ? "GROUND" : "STRUCTURAL",
      cropBounds: bounds,
      scale: {
        scaleDenominator: defaultSheetDenom,
        sourceSheetScaleDenominator: defaultSheetDenom,
        calibrationFactor: computeScaleCalibrationFactor(defaultSheetDenom, defaultSheetDenom),
        calibrationMode: "scale",
      },
      entityFilter: {
        ...DEFAULT_VIEW_ENTITY_FILTER,
        excludedLayerIds: [],
        excludedColors: [],
        excludedLineStyles: [],
      },
      partStatus: "selecting",
      ...(isFirstPlan
        ? {
            planAnchor: {
              x: bounds.x,
              y: bounds.y,
              gridLabelX: "X1",
              gridLabelY: "Y1",
              elevationMm: -500,
              extrusionHeightMm: 500,
            },
          }
        : {
            sectionAnchor: {
              x: bounds.x,
              y: computeDefaultSectionGlY(bounds),
              gridLabel: "X1",
              levelLabel: "GL",
              elevationMm: 0,
              orientationAxis: "X",
              planeOffsetMm: 0,
            },
          }),
    };
    const initialGeo = extractPreModelViewGeometry(drawing.cadData, draftCreated, {
      excludeObliqueGrids: excludeGridObliques,
    });
    const created: DrawingViewDefinition = {
      ...draftCreated,
      savedGridLines: buildSavedGridLinesSnapshot(initialGeo.allGridLines),
    };
    createdPartIdsRef.current.add(created.id);
    setCollapsedDrawingIds((prev) => {
      if (!prev.has(drawing.id)) return prev;
      const next = new Set(prev);
      next.delete(drawing.id);
      return next;
    });
    setViews((prev) => [...prev, created]);
    setSelectedViewId(created.id);
    setPendingCropBounds(null);
    setHoverCropHandle(null);
    setCleanupSelectedIds(new Set());
    setPickedEntity(null);
    setCleanupMode(true);
    setRightTab("grid");
    setToolMode("cleanup_select");
    setVp(computeFitCropVp(canvasSize.w, canvasSize.h, bounds));
    setNotice(
      `パーツ「${created.label}」を追加しました。右ペインの「通り芯」「設計実線」タブで選別してください。`
    );
  }, [
    pendingCropBounds,
    readOnly,
    toolMode,
    selectedView,
    updateSelectedView,
    computeFitCropVp,
    canvasSize.w,
    canvasSize.h,
    views,
    setViews,
    drawing.id,
    drawing.cadData,
    excludeGridObliques,
    defaultSheetDenom,
    setNotice,
  ]);

  const cancelPendingCrop = useCallback(() => {
    setPendingCropBounds(null);
    setHoverCropHandle(null);
    setDragRectWorld(null);
    if (selectedView) {
      setCleanupMode(true);
      setToolMode("cleanup_select");
      setVp(computeFitCropVp(canvasSize.w, canvasSize.h, selectedView.cropBounds));
    } else {
      setCleanupMode(false);
      setToolMode("pan");
    }
  }, [selectedView, computeFitCropVp, canvasSize.w, canvasSize.h]);

  // Keyboard shortcuts
  useEffect(() => {
    const isEditable = (el: Element | null) => {
      if (!el) return false;
      const tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (editingMetaId) {
          setEditingMetaId(null);
          setMetaDraft(null);
          return;
        }
        if (toolMode === "set_gl") {
          setToolMode("cleanup_select");
          setNotice("GL=0 基準線の指定をキャンセルしました。");
          return;
        }
        if (pendingCropBounds || toolMode === "crop_new" || toolMode === "crop_edit") {
          cancelPendingCrop();
          return;
        }
        setCleanupSelectedIds(new Set());
        setPickedEntity(null);
        return;
      }
      if (workspaceMode !== "crop" || isEditable(document.activeElement)) return;
      if (e.key === "Enter" && pendingCropBounds && !readOnly) {
        e.preventDefault();
        confirmPendingCrop();
        return;
      }
      if (
        (e.key === "Delete" || e.key === "Backspace") &&
        cleanupSelectedIds.size > 0 &&
        !readOnly
      ) {
        e.preventDefault();
        excludeIdsFromSelected(cleanupSelectedIds);
        return;
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "z" &&
        !e.shiftKey &&
        currentUndoCount > 0 &&
        !readOnly
      ) {
        e.preventDefault();
        handleUndoCleanup();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    workspaceMode,
    editingMetaId,
    pendingCropBounds,
    toolMode,
    cancelPendingCrop,
    confirmPendingCrop,
    cleanupSelectedIds,
    currentUndoCount,
    readOnly,
    excludeIdsFromSelected,
    handleUndoCleanup,
  ]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const worldPt = screenToWorld({ x: sx, y: sy }, vp);

    if (
      !readOnly &&
      cleanupMode &&
      selectedView &&
      !isPlanLikeViewKind(selectedView.kind) &&
      e.button === 0 &&
      !spacePanRef.current &&
      (toolMode === "cleanup_select" || toolMode === "pan")
    ) {
      const cMinX = Math.min(
        selectedView.cropBounds.x,
        selectedView.cropBounds.x + selectedView.cropBounds.width
      );
      const cMaxX = Math.max(
        selectedView.cropBounds.x,
        selectedView.cropBounds.x + selectedView.cropBounds.width
      );
      const glY = resolveSectionGlY(selectedView);
      const spLeft = worldToScreen({ x: cMinX, y: glY }, vp);
      const spRight = worldToScreen({ x: cMaxX, y: glY }, vp);
      const x0 = Math.min(spLeft.x, spRight.x) - 56;
      const x1 = Math.max(spLeft.x, spRight.x) + 56;
      if (Math.abs(sy - spLeft.y) <= 9 && sx >= x0 && sx <= x1) {
        setPickedEntity(null);
        e.currentTarget.setPointerCapture(e.pointerId);
        dragStateRef.current = {
          kind: "gl_line",
          origGlY: glY,
          pushedUndo: false,
        };
        return;
      }
    }

    if (e.button === 1 || e.button === 2 || toolMode === "pan" || spacePanRef.current) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsPanning(true);
      dragStateRef.current = {
        kind: "pan",
        startX: e.clientX,
        startY: e.clientY,
        origPanX: vp.panX,
        origPanY: vp.panY,
        moved: false,
      };
      return;
    }

    setPickedEntity(null);
    if (readOnly) return;

    if (toolMode === "set_gl" && selectedView && !isPlanLikeViewKind(selectedView.kind)) {
      const hit = findNearestEntityAtPoint(
        displayCadData,
        worldPt,
        Math.max(4, 14 / Math.max(0.0005, vp.zoom)),
        {
          sourceCadData: drawing.cadData,
          excludedEntityIds: excludedEntityIdSet,
        }
      );
      const snappedY = hit ? extractHorizontalEntityY(drawing.cadData, hit.entityId) : null;
      const targetY = snappedY !== null ? snappedY : Math.round(worldPt.y * 10) / 10;
      pushUndoSnapshot(selectedView);
      updateSelectedView((v) => setSectionGlDatumY(v, targetY));
      setToolMode("cleanup_select");
      setNotice(
        snappedY !== null
          ? `水平線に合わせて GL=0 基準線を Y=${targetY} に設定しました。`
          : `GL=0 基準線を Y=${targetY} に設定しました。`
      );
      return;
    }

    if (
      (toolMode === "crop_new" || (toolMode === "crop_edit" && selectedView)) &&
      pendingCropBounds
    ) {
      const hitHandle = hitTestCropBoundsHandle(sx, sy, pendingCropBounds, vp);
      if (hitHandle) {
        e.currentTarget.setPointerCapture(e.pointerId);
        dragStateRef.current = {
          kind: "crop_handle",
          handle: hitHandle,
          startWorld: worldPt,
          origBounds: { ...pendingCropBounds },
        };
        return;
      }
    }

    if (
      toolMode === "crop_new" ||
      (toolMode === "crop_edit" && selectedView) ||
      (toolMode === "cleanup_select" && selectedView)
    ) {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStateRef.current = {
        kind: "rect",
        startWorld: worldPt,
        currWorld: worldPt,
      };
      setDragRectWorld({ x: worldPt.x, y: worldPt.y, width: 1, height: 1 });
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const ds = dragStateRef.current;

    if (!ds) {
      if (
        cleanupMode &&
        selectedView &&
        !isPlanLikeViewKind(selectedView.kind) &&
        !readOnly &&
        !spacePanRef.current &&
        (toolMode === "cleanup_select" || toolMode === "pan")
      ) {
        const cMinX = Math.min(
          selectedView.cropBounds.x,
          selectedView.cropBounds.x + selectedView.cropBounds.width
        );
        const cMaxX = Math.max(
          selectedView.cropBounds.x,
          selectedView.cropBounds.x + selectedView.cropBounds.width
        );
        const spLeft = worldToScreen({ x: cMinX, y: resolveSectionGlY(selectedView) }, vp);
        const spRight = worldToScreen({ x: cMaxX, y: resolveSectionGlY(selectedView) }, vp);
        const x0 = Math.min(spLeft.x, spRight.x) - 56;
        const x1 = Math.max(spLeft.x, spRight.x) + 56;
        const isHit = Math.abs(sy - spLeft.y) <= 9 && sx >= x0 && sx <= x1;
        setHoverGlLine((prev) => (prev === isHit ? prev : isHit));
      } else if (hoverGlLine) {
        setHoverGlLine(false);
      }
      if (
        (toolMode === "crop_new" || toolMode === "crop_edit") &&
        pendingCropBounds &&
        !spacePanRef.current
      ) {
        const hitH = hitTestCropBoundsHandle(sx, sy, pendingCropBounds, vp);
        setHoverCropHandle((prev) => (prev === hitH ? prev : hitH));
      } else if (hoverCropHandle !== null) {
        setHoverCropHandle(null);
      }
      return;
    }

    if (ds.kind === "pan") {
      const dx = e.clientX - ds.startX;
      const dy = e.clientY - ds.startY;
      if (!ds.moved && Math.hypot(dx, dy) > 4) ds.moved = true;
      if (ds.moved) {
        setVp((prev) => ({ ...prev, panX: ds.origPanX + dx, panY: ds.origPanY + dy }));
      }
      return;
    }

    const worldPt = screenToWorld({ x: sx, y: sy }, vp);
    if (ds.kind === "gl_line") {
      if (selectedView && !isPlanLikeViewKind(selectedView.kind)) {
        if (!ds.pushedUndo) {
          pushUndoSnapshot(selectedView);
          ds.pushedUndo = true;
        }
        const cMinY = Math.min(
          selectedView.cropBounds.y,
          selectedView.cropBounds.y + selectedView.cropBounds.height
        );
        const cH = Math.max(1, Math.abs(selectedView.cropBounds.height));
        const clampedY = Math.max(cMinY - cH * 0.25, Math.min(cMinY + cH * 1.25, worldPt.y));
        updateSelectedView((v) => setSectionGlDatumY(v, clampedY));
      }
      return;
    }
    if (ds.kind === "crop_handle") {
      setPendingCropBounds(
        applyCropHandleDrag(ds.origBounds, ds.handle, ds.startWorld, worldPt)
      );
      return;
    }

    ds.currWorld = worldPt;
    setDragRectWorld({
      x: Math.min(ds.startWorld.x, worldPt.x),
      y: Math.min(ds.startWorld.y, worldPt.y),
      width: Math.abs(worldPt.x - ds.startWorld.x),
      height: Math.abs(worldPt.y - ds.startWorld.y),
    });
  };

  const findNearestGridOnCanvas = useCallback(
    (sx: number, sy: number) => {
      if (!selectedView) return null;
      const minX = Math.min(
        selectedView.cropBounds.x,
        selectedView.cropBounds.x + selectedView.cropBounds.width
      );
      const minY = Math.min(
        selectedView.cropBounds.y,
        selectedView.cropBounds.y + selectedView.cropBounds.height
      );
      let best: (typeof allGridLinesForSelected)[number] | null = null;
      let bestDist = 14;
      for (const g of allGridLinesForSelected) {
        if (g.excluded && excludedDisplayMode === "hide") continue;
        const sp1 = worldToScreen({ x: minX + g.x1, y: minY + g.y1 }, vp);
        const sp2 = worldToScreen({ x: minX + g.x2, y: minY + g.y2 }, vp);
        const dx = sp2.x - sp1.x;
        const dy = sp2.y - sp1.y;
        const lenSq = dx * dx + dy * dy;
        const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((sx - sp1.x) * dx + (sy - sp1.y) * dy) / lenSq)) : 0;
        const dLine = Math.hypot(sx - (sp1.x + dx * t), sy - (sp1.y + dy * t));
        const dBadge = Math.hypot(sx - sp1.x, sy - sp1.y) <= 22 ? 0 : dLine;
        const d = Math.min(dLine, dBadge);
        if (d < bestDist) {
          bestDist = d;
          best = g;
        }
      }
      return best;
    },
    [selectedView, allGridLinesForSelected, excludedDisplayMode, vp]
  );

  const focusGridRowInRightPane = useCallback((gridId: string) => {
    setFocusedGridId(gridId);
    const el = gridRowRefs.current.get(gridId);
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, []);

  useEffect(() => {
    if (!focusedGridId || rightTab !== "grid") return;
    const el = gridRowRefs.current.get(focusedGridId);
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [focusedGridId, rightTab, sortedActiveGridLines]);

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ds = dragStateRef.current;
    dragStateRef.current = null;
    setIsPanning(false);
    if (!ds) return;

    if (ds.kind === "gl_line") {
      if (ds.pushedUndo) {
        setNotice("GL=0 基準線を更新しました。");
      }
      return;
    }

    if (ds.kind === "crop_handle") {
      return;
    }

    if (ds.kind === "pan") {
      // Only allow clicking individual entities when a part is selected (initial unselected view is strictly pan/zoom only)
      if (!ds.moved && e.button === 0 && selectedView) {
        const rect = e.currentTarget.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const worldPt = screenToWorld({ x: sx, y: sy }, vp);
        const hit = findNearestEntityAtPoint(
          displayCadData,
          worldPt,
          Math.max(4, 10 / Math.max(0.0005, vp.zoom)),
          {
            sourceCadData: drawing.cadData,
            excludedEntityIds: excludedEntityIdSet,
          }
        );
        if (hit) {
          setPickedEntity({ info: hit, sx, sy, worldPt });
          if (rightTab === "grid") {
            const minX = Math.min(
              selectedView.cropBounds.x,
              selectedView.cropBounds.x + selectedView.cropBounds.width
            );
            const minY = Math.min(
              selectedView.cropBounds.y,
              selectedView.cropBounds.y + selectedView.cropBounds.height
            );
            const matched = findGridLineForEntity(
              allGridLinesForSelected,
              hit.entityId,
              { x: worldPt.x - minX, y: worldPt.y - minY }
            );
            if (matched) focusGridRowInRightPane(matched.id);
            else setFocusedGridId(null);
          }
        } else {
          setPickedEntity(null);
          if (rightTab === "grid") {
            const matched = findNearestGridOnCanvas(sx, sy);
            if (matched) focusGridRowInRightPane(matched.id);
            else setFocusedGridId(null);
          }
        }
      }
      return;
    }

    const rectStartScreen = worldToScreen(ds.startWorld, vp);
    const rectEndScreen = worldToScreen(ds.currWorld, vp);
    const screenDragDist = Math.hypot(
      rectEndScreen.x - rectStartScreen.x,
      rectEndScreen.y - rectStartScreen.y
    );

    const bounds = {
      x: Math.round(Math.min(ds.startWorld.x, ds.currWorld.x)),
      y: Math.round(Math.min(ds.startWorld.y, ds.currWorld.y)),
      width: Math.round(Math.abs(ds.currWorld.x - ds.startWorld.x)),
      height: Math.round(Math.abs(ds.currWorld.y - ds.startWorld.y)),
    };
    setDragRectWorld(null);

    if (toolMode === "cleanup_select" && selectedView) {
      if (screenDragDist < 6) {
        const rect = e.currentTarget.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const worldPt = screenToWorld({ x: sx, y: sy }, vp);
        const hit = findNearestEntityAtPoint(
          displayCadData,
          worldPt,
          Math.max(4, 12 / Math.max(0.0005, vp.zoom)),
          {
            sourceCadData: drawing.cadData,
            excludedEntityIds: excludedEntityIdSet,
          }
        );
        if (hit && (excludedDisplayMode !== "hide" || !exclusionReasonMap.has(hit.entityId))) {
          setCleanupSelectedIds((prev) => {
            const next = e.shiftKey ? new Set(prev) : new Set<string>();
            if (e.shiftKey && next.has(hit.entityId)) next.delete(hit.entityId);
            else next.add(hit.entityId);
            return next;
          });
          setHoverPreviewTarget(null);
          setPickedEntity({ info: hit, sx, sy, worldPt });
          if (rightTab === "grid") {
            const minX = Math.min(
              selectedView.cropBounds.x,
              selectedView.cropBounds.x + selectedView.cropBounds.width
            );
            const minY = Math.min(
              selectedView.cropBounds.y,
              selectedView.cropBounds.y + selectedView.cropBounds.height
            );
            const matched = findGridLineForEntity(
              allGridLinesForSelected,
              hit.entityId,
              { x: worldPt.x - minX, y: worldPt.y - minY }
            );
            if (matched) focusGridRowInRightPane(matched.id);
            else setFocusedGridId(null);
          }
        } else {
          if (!e.shiftKey) setCleanupSelectedIds(new Set());
          setHoverPreviewTarget(null);
          setPickedEntity(null);
          if (rightTab === "grid") {
            const matched = findNearestGridOnCanvas(sx, sy);
            if (matched) focusGridRowInRightPane(matched.id);
            else setFocusedGridId(null);
          }
        }
      } else {
        const rawHits = findEntitiesInWorldRect(
          drawing.cadData,
          bounds,
          selectedView.cropBounds
        ).filter((id) => !exclusionReasonMap.has(id));
        if (rawHits.length === 0) {
          if (!e.shiftKey) setCleanupSelectedIds(new Set());
          setNotice("指定範囲内に選択可能な要素はありませんでした。");
        } else {
          setCleanupSelectedIds((prev) => {
            const next = e.shiftKey ? new Set(prev) : new Set<string>();
            for (const id of rawHits) next.add(id);
            return next;
          });
          setPickedEntity(null);
          setNotice(
            rightTab === "grid"
              ? `${rawHits.length}件を選択中。「除外」または Delete キーで通り芯から除外できます。`
              : `${rawHits.length}件を選択中。「除外」または Delete キーで消去できます。`
          );
        }
      }
      return;
    }

    if (bounds.width < 10 || bounds.height < 10) return;

    // Stage crop rectangle with 8 handles so user can fine-tune before confirming
    setPendingCropBounds(bounds);
    setNotice(
      "四辺または四隅のハンドルをドラッグして範囲を微調整し、「切り出しを確定」（Enter）で追加してください。"
    );
  };

  // Register non-passive native wheel listener so preventDefault() never triggers passive event warnings
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.15 : 0.87;
      setVp((prev) => {
        const nextZoom = Math.max(0.0005, Math.min(20, prev.zoom * factor));
        const worldPt = screenToWorld({ x: sx, y: sy }, prev);
        return {
          zoom: nextZoom,
          panX: sx - worldPt.x * nextZoom,
          panY: sy + worldPt.y * nextZoom,
        };
      });
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      canvas.removeEventListener("wheel", onWheel);
    };
  }, []);

  const handleSave = async () => {
    const draftErrors = Object.values(gridLabelDrafts).filter((d) => Boolean(d.error));
    if (draftErrors.length > 0) {
      setNotice(
        `通り芯ラベルに未解決のエラー（${draftErrors[0].error}）があるため保存できません。重複や空欄を解消してから再実行してください。`
      );
      return;
    }

    const targetIds =
      dirtyDrawingIds.length > 0
        ? Array.from(new Set(dirtyDrawingIds))
        : [drawing.id];

    const preparedByDrawing = new Map<string, DrawingViewDefinition[]>();
    const dupFound: string[] = [];
    for (const dId of targetIds) {
      const owner = modelDrawings.find((d) => d.id === dId);
      const rawViews = viewsByDrawing[dId] ?? [];
      if (!owner) {
        preparedByDrawing.set(dId, rawViews);
        continue;
      }
      const snappedViews = rawViews.map((v) => {
        const geo = extractPreModelViewGeometry(owner.cadData, v, {
          excludeObliqueGrids: excludeGridObliques,
        });
        const dups = findDuplicateActiveGridLabels(geo.gridLines);
        if (dups.size > 0) {
          for (const list of dups.values()) {
            dupFound.push(`${v.label}: ${list[0].label}`);
          }
        }
        return {
          ...v,
          savedGridLines: buildSavedGridLinesSnapshot(geo.allGridLines),
        };
      });
      preparedByDrawing.set(dId, snappedViews);
    }

    if (dupFound.length > 0) {
      setNotice(
        `重複している通り芯ラベル（${dupFound.join("、")}）があるため保存できません。重複を解消してから再実行してください。`
      );
      return;
    }

    setSaving(true);
    setNotice(null);
    try {
      if (onPersistModelParts) {
        const allByDrawing: Record<string, DrawingViewDefinition[]> = {};
        const newPartsByDrawing: Record<string, DrawingViewDefinition[]> = {};
        for (const d of modelDrawings) {
          const dViews =
            preparedByDrawing.get(d.id) ??
            viewsByDrawing[d.id] ??
            d.drawingViews ??
            [];
          allByDrawing[d.id] = dViews;
          const newlyCreated = dViews.filter((v) =>
            createdPartIdsRef.current.has(v.id)
          );
          if (newlyCreated.length > 0) {
            newPartsByDrawing[d.id] = newlyCreated;
          }
        }
        const persistRes = await onPersistModelParts(
          allByDrawing,
          newPartsByDrawing
        );
        if (!persistRes.ok) {
          setNotice(persistRes.error || "モデルパーツの保存に失敗しました。");
          return;
        }
        const resolvedMap = persistRes.savedByDrawing || allByDrawing;
        setViewsByDrawing((prev) => ({ ...prev, ...resolvedMap }));
        createdPartIdsRef.current.clear();
        setDirtyDrawingIds([]);
        const totalSaved = Object.values(resolvedMap).reduce(
          (acc, list) => acc + list.length,
          0
        );
        setNotice(
          `他モデルへ影響させず、このモデル専用のパーツ計${totalSaved}件を保存しました。`
        );
        return;
      }

      const savedUpdates: { drawingId: string; views: DrawingViewDefinition[] }[] = [];

      for (const dId of targetIds) {
        const dViews = preparedByDrawing.get(dId) ?? [];
        const res = await fetch(`/api/drawings/${dId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ drawingViews: dViews }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          drawingViews?: DrawingViewDefinition[];
          error?: string;
        };
        if (!res.ok || !json.ok) {
          setNotice(json.error || "モデルパーツの保存に失敗しました。");
          return;
        }
        savedUpdates.push({ drawingId: dId, views: json.drawingViews || dViews });
      }

      setViewsByDrawing((prev) => {
        const next = { ...prev };
        for (const u of savedUpdates) {
          next[u.drawingId] = u.views;
        }
        return next;
      });
      setDirtyDrawingIds([]);
      if (onSavedAll) {
        onSavedAll(savedUpdates);
      } else {
        for (const u of savedUpdates) onSaved(u.drawingId, u.views);
      }
      const totalSaved = modelDrawings.reduce((acc, d) => {
        const updated = savedUpdates.find((u) => u.drawingId === d.id);
        return acc + (updated ? updated.views.length : (viewsByDrawing[d.id] ?? d.drawingViews ?? []).length);
      }, 0);
      setNotice(`元図面を変更せず、計${totalSaved}件のモデルパーツを保存しました。`);
    } finally {
      setSaving(false);
    }
  };

  const openInlineMetaEdit = (v: DrawingViewDefinition) => {
    setEditingMetaId(v.id);
    setMetaDraft({
      label: v.label,
      kind: v.kind,
      discipline: v.discipline,
      partStatus: v.partStatus || "selecting",
      baseHeightMm: v.baseHeightMm ?? DEFAULT_UPPER_PLAN_BASE_HEIGHT_MM,
      wallHeightMm: v.wallHeightMm ?? DEFAULT_UPPER_PLAN_WALL_HEIGHT_MM,
    });
  };

  const commitInlineMetaEdit = (e: React.FormEvent, targetDrawingId: string) => {
    e.preventDefault();
    if (!editingMetaId || !metaDraft) return;
    const currentViews = viewsByDrawing[targetDrawingId] ?? [];
    const nextViews = currentViews.map((item) => {
      if (item.id !== editingMetaId) return item;
      const nextBaseH = Number.isFinite(metaDraft.baseHeightMm)
        ? Math.max(-20000, Math.min(50000, Math.round(metaDraft.baseHeightMm)))
        : DEFAULT_UPPER_PLAN_BASE_HEIGHT_MM;
      const nextWallH = Number.isFinite(metaDraft.wallHeightMm)
        ? Math.max(50, Math.min(30000, Math.round(metaDraft.wallHeightMm)))
        : DEFAULT_UPPER_PLAN_WALL_HEIGHT_MM;
      const updated: DrawingViewDefinition = {
        ...item,
        label: metaDraft.label.trim() || item.label,
        kind: metaDraft.kind,
        discipline: metaDraft.discipline,
        partStatus: metaDraft.partStatus,
      };
      if (metaDraft.kind === "upper_plan") {
        updated.baseHeightMm = nextBaseH;
        updated.wallHeightMm = nextWallH;
      } else {
        delete updated.baseHeightMm;
        delete updated.wallHeightMm;
      }
      if (isPlanLikeViewKind(metaDraft.kind)) {
        delete updated.sectionAnchor;
        if (!updated.planAnchor) {
          updated.planAnchor = {
            x: item.cropBounds.x,
            y: item.cropBounds.y,
            gridLabelX: "X1",
            gridLabelY: "Y1",
            elevationMm: metaDraft.kind === "upper_plan" ? nextBaseH : -500,
            extrusionHeightMm: metaDraft.kind === "upper_plan" ? nextWallH : 500,
          };
        }
      } else {
        delete updated.planAnchor;
        if (!updated.sectionAnchor) {
          updated.sectionAnchor = {
            x: item.cropBounds.x,
            y: computeDefaultSectionGlY(item.cropBounds),
            gridLabel: "X1",
            levelLabel: "GL",
            elevationMm: 0,
            orientationAxis: "X",
            planeOffsetMm: 0,
          };
        }
      }
      return updated;
    });
    setViewsForDrawing(targetDrawingId, nextViews);
    setEditingMetaId(null);
    setMetaDraft(null);
    setNotice("パーツ属性を確定しました。");
  };

  const reeditPartCard = (ownerDrawing: ModelDrawingInput, v: DrawingViewDefinition) => {
    setEditingMetaId(null);
    setMetaDraft(null);
    if (v.partStatus === "done" || v.partStatus === "cropping") {
      const currentViews = viewsByDrawing[ownerDrawing.id] ?? ownerDrawing.drawingViews ?? [];
      setViewsForDrawing(
        ownerDrawing.id,
        currentViews.map((item) => (item.id === v.id ? reopenPartForReediting(item) : item))
      );
    }
    setSelectedViewId(v.id);
    setPendingCropBounds(null);
    setHoverCropHandle(null);
    setCleanupSelectedIds(new Set());
    setPickedEntity(null);
    setHoveredGridId(null);
    setFocusedGridId(null);
    setCleanupMode(true);
    setRightTab("grid");
    setToolMode("cleanup_select");
    if (ownerDrawing.id !== drawing.id && onSelectDrawing) {
      setPendingFitTarget({
        drawingId: ownerDrawing.id,
        bounds: v.cropBounds,
      });
      onSelectDrawing(ownerDrawing.id);
    } else {
      setVp(computeFitCropVp(canvasSize.w, canvasSize.h, v.cropBounds));
    }
    setNotice(`パーツ「${v.label}」の通り芯と設計実線の再編集を開始しました。`);
  };

  const deletePartFromDrawing = (targetDrawingId: string, viewId: string) => {
    const currentViews = viewsByDrawing[targetDrawingId] ?? [];
    setViewsForDrawing(
      targetDrawingId,
      currentViews.filter((item) => item.id !== viewId)
    );
    clearDraftsForView(viewId);
    if (editingMetaId === viewId) {
      setEditingMetaId(null);
      setMetaDraft(null);
    }
    if (selectedViewId === viewId) {
      setSelectedViewId(null);
      setCleanupMode(false);
      setToolMode("pan");
    }
  };

  const startAddPart = (targetDrawingId?: string) => {
    setSelectedViewId(null);
    setCleanupMode(false);
    setCleanupSelectedIds(new Set());
    setPickedEntity(null);
    setPendingCropBounds(null);
    setHoverCropHandle(null);
    if (targetDrawingId && targetDrawingId !== drawing.id && onSelectDrawing) {
      pendingStartCropForDrawingRef.current = targetDrawingId;
      setPendingFitTarget({ drawingId: targetDrawingId, bounds: null });
      onSelectDrawing(targetDrawingId);
      return;
    }
    setToolMode("crop_new");
    setVp(computeFitBoundsVp(canvasSize.w, canvasSize.h, computeDocBounds(drawing)));
    setNotice(`「${drawing.title}」から切り出す範囲をドラッグで指定し、ハンドルで微調整して確定してください。`);
  };

  const toggleDrawingGroupCollapse = (drawingId: string) => {
    setCollapsedDrawingIds((prev) => {
      const next = new Set(prev);
      if (next.has(drawingId)) next.delete(drawingId);
      else next.add(drawingId);
      return next;
    });
  };

  const handleCursorForCrop = (h: CropHandleKind | null): string | null => {
    if (!h) return null;
    if (h === "nw" || h === "se") return "cursor-nwse-resize";
    if (h === "ne" || h === "sw") return "cursor-nesw-resize";
    if (h === "n" || h === "s") return "cursor-ns-resize";
    if (h === "e" || h === "w") return "cursor-ew-resize";
    return "cursor-move";
  };

  const cursorClass = isPanning
    ? "cursor-grabbing"
    : toolMode === "set_gl"
      ? "cursor-crosshair"
      : hoverGlLine
        ? "cursor-ns-resize"
        : toolMode === "pan" || spacePressed
          ? "cursor-grab"
          : handleCursorForCrop(hoverCropHandle) || "cursor-cell";

  const guideText =
    toolMode === "set_gl"
      ? "GL=0 基準線指定: 断面図上の水平線または任意の位置を左クリックして GL=0 を設定します（Esc で戻る）"
      : toolMode === "crop_new"
      ? pendingCropBounds
        ? "モデルパーツ切り出し: 四辺と四隅のハンドルで範囲を微調整し、「切り出しを確定」(Enter) を押してください"
        : "モデルパーツ切り出し: 元図面を左ドラッグして新しいパーツの矩形範囲を指定します"
      : toolMode === "crop_edit"
        ? "範囲微調整: ハンドルをドラッグして範囲を調整し、「範囲を更新」(Enter) で確定します"
        : toolMode === "cleanup_select"
          ? rightTab === "grid"
            ? `通り芯選別: 1クリックで通り芯の採用/除外、範囲選択で一括除外 | 選択中 ${cleanupSelectedIds.size}件`
            : `設計実線選別: 1クリックまたは範囲囲みで不要線を選択し Delete/除外 | 選択中 ${cleanupSelectedIds.size}件`
          : selectedView
            ? "移動モード: 左ドラッグで移動 | ホイール拡大縮小 | 1クリックで同属性切替"
            : "閲覧と移動モード: 左ドラッグで移動 | ホイール拡大縮小 | 左ペインの「+ パーツを追加」から切り出し開始";

  return (
    <div
      data-testid="drawing-view-extractor-modal"
      className="fixed inset-0 z-50 h-[100dvh] overflow-hidden bg-black/70 backdrop-blur-sm flex flex-col p-2 sm:p-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex-1 min-h-0 flex flex-col rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl overflow-hidden">
        {/* Top Bar */}
        <div className="shrink-0 border-b border-slate-800 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 font-bold text-sm text-white">
              <Crop className="h-4 w-4 text-sky-400" />
              <span>モデルパーツ管理</span>
            </span>
            {modelDrawings.length > 1 && onSelectDrawing ? (
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                <span className="shrink-0">切り出し元</span>
                <select
                  data-testid="extractor-source-drawing-select"
                  title="中央で切り出し元として開く図面"
                  value={drawing.id}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    if (nextId === drawing.id) return;
                    setPendingCropBounds(null);
                    setHoverCropHandle(null);
                    setCleanupSelectedIds(new Set());
                    setPickedEntity(null);
                    setEditingMetaId(null);
                    setMetaDraft(null);
                    setSelectedViewId(null);
                    setCleanupMode(false);
                    setToolMode("pan");
                    setPendingFitTarget({ drawingId: nextId, bounds: null });
                    onSelectDrawing(nextId);
                  }}
                  className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs font-semibold text-slate-100"
                >
                  {modelDrawings.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <span className="rounded bg-slate-800 px-2 py-1 font-mono text-[11px]">
                {drawing.title}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-950 p-0.5 mr-1">
              <button
                type="button"
                data-testid="extractor-mode-crop"
                aria-pressed={workspaceMode === "crop"}
                onClick={() => setWorkspaceMode("crop")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-bold transition ${
                  workspaceMode === "crop"
                    ? "bg-sky-600 text-white"
                    : "text-slate-300 hover:bg-slate-800"
                }`}
              >
                <Crop className="h-3.5 w-3.5" />
                <span>パーツ編集</span>
              </button>
              <button
                type="button"
                data-testid="extractor-mode-premodel"
                aria-pressed={workspaceMode === "premodel"}
                onClick={() => setWorkspaceMode("premodel")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-bold transition ${
                  workspaceMode === "premodel"
                    ? "bg-cyan-600 text-white"
                    : "text-slate-300 hover:bg-slate-800"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>モデル前配置</span>
              </button>
              <button
                type="button"
                data-testid="extractor-mode-3d"
                aria-pressed={workspaceMode === "3d"}
                onClick={() => setWorkspaceMode("3d")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-bold transition ${
                  workspaceMode === "3d"
                    ? "bg-amber-600 text-white"
                    : "text-slate-300 hover:bg-slate-800"
                }`}
              >
                <Box className="h-3.5 w-3.5" />
                <span>3Dモデル</span>
              </button>
            </div>

            {!readOnly && (
              <button
                type="button"
                disabled={saving}
                data-testid="extractor-save-btn"
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-3 py-1 font-bold text-white"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? "保存中..." : "パーツを保存"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 p-1 text-slate-300 hover:bg-slate-800"
              title="閉じる"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {notice && (
          <div className="shrink-0 bg-sky-950/80 border-b border-sky-800 px-4 py-1 text-[11px] text-sky-200 flex items-center justify-between">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Body */}
        {workspaceMode === "premodel" ? (
          <PreModelLayoutCanvas
            sources={modelDrawings.map((d) => ({
              drawingId: d.id,
              drawingTitle: d.title,
              cadData: d.cadData,
              views: viewsByDrawing[d.id] ?? d.drawingViews ?? [],
            }))}
            onChangeSources={(updates) => {
              for (const u of updates) {
                setViewsForDrawing(u.drawingId, u.views);
              }
            }}
            onEditPart={(dId, vId) => {
              const owner = modelDrawings.find((d) => d.id === dId);
              const ownerViews = viewsByDrawing[dId] ?? owner?.drawingViews ?? [];
              const target = ownerViews.find((item) => item.id === vId);
              setSelectedViewId(vId);
              setPendingCropBounds(null);
              setWorkspaceMode("crop");
              setCleanupMode(true);
              setRightTab("grid");
              setToolMode("cleanup_select");
              if (dId !== drawing.id && onSelectDrawing) {
                setPendingFitTarget({
                  drawingId: dId,
                  bounds: target?.cropBounds || null,
                });
                onSelectDrawing(dId);
              } else if (target) {
                setVp(computeFitCropVp(canvasSize.w, canvasSize.h, target.cropBounds));
              }
            }}
            onCreatePart={() => {
              setWorkspaceMode("crop");
              startAddPart();
            }}
            readOnly={readOnly}
            onSwitchTo3D={() => setWorkspaceMode("3d")}
          />
        ) : workspaceMode === "3d" ? (
          <div className="flex-1 min-h-0 flex flex-col bg-slate-950">
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-3 py-1.5 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-bold text-amber-300">
                <Box className="h-3.5 w-3.5" />
                <span>
                  3Dモデル合成ビュー（伏図要素 {previewScene.boxes.length} / 断面 {previewScene.verticalPlanes.length}）
                </span>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShow3DLabels((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold transition ${
                    show3DLabels
                      ? "bg-amber-600/80 text-white"
                      : "bg-slate-800 text-slate-400 hover:bg-slate-700"
                  }`}
                >
                  <Tag className="h-3 w-3" />
                  <span>{show3DLabels ? "ラベル: ON" : "ラベル: OFF"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewCamOverride(null)}
                  className="rounded bg-slate-800 hover:bg-slate-700 px-2 py-0.5 text-[10px]"
                >
                  全体表示
                </button>
                <button
                  type="button"
                  onClick={() => setWorkspaceMode("premodel")}
                  className="inline-flex items-center gap-1 rounded bg-cyan-700 hover:bg-cyan-600 px-2.5 py-0.5 text-[10px] font-bold text-white"
                >
                  <LayoutGrid className="h-3 w-3" />
                  <span>モデル前配置へ戻る</span>
                </button>
              </div>
            </div>
            <div className="flex-1 min-h-0 relative">
              <ModelViewer3DCanvas
                scene={previewScene}
                clashes={[]}
                comments={[]}
                camera={previewCam}
                onChangeCamera={setPreviewCamOverride}
                darkCanvas={true}
                showClashes={false}
                showViewLabels={show3DLabels}
                commentDisplayMode="none"
              />
            </div>
          </div>
        ) : (
          /* 3-Pane Model Parts Editor Layout */
          <div className="flex-1 min-h-0 flex overflow-hidden">
            {/* LEFT PANE: Rich Model Part Cards */}
            <aside
              data-testid="extractor-left-parts-pane"
              className="w-[17rem] min-w-[240px] max-w-[320px] shrink-0 border-r border-slate-800 bg-slate-900 flex flex-col min-h-0"
            >
              <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-800 px-3 py-2">
                <span className="font-bold text-xs text-slate-100">
                  モデルパーツ ({allModelParts.length})
                </span>
                {!readOnly && (
                  <button
                    type="button"
                    data-testid="extractor-add-part-btn"
                    onClick={() => startAddPart()}
                    className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-bold transition ${
                      toolMode === "crop_new"
                        ? "bg-sky-500 text-white ring-1 ring-white/70"
                        : "bg-sky-600 hover:bg-sky-500 text-white"
                    }`}
                  >
                    <Plus className="h-3 w-3" />
                    <span>パーツを追加</span>
                  </button>
                )}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto fitcad-table-scroll p-2 space-y-2.5">
                {groupedModelParts.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-700 p-3 text-[11px] text-slate-400 space-y-2">
                    <p>紐づけ図面がありません。</p>
                  </div>
                ) : (
                  groupedModelParts.map(({ drawing: ownerDrawing, parts: dParts }) => {
                    const isCollapsed = collapsedDrawingIds.has(ownerDrawing.id);
                    const isCurrentSource = ownerDrawing.id === drawing.id;
                    return (
                      <div
                        key={ownerDrawing.id}
                        data-testid={`extractor-drawing-group-${ownerDrawing.id}`}
                        className={`rounded-xl border overflow-hidden ${
                          isCurrentSource
                            ? "border-sky-700/70 bg-slate-950/70"
                            : "border-slate-800 bg-slate-950/40"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 bg-slate-800/80 px-2 py-1.5">
                          <button
                            type="button"
                            onClick={() => toggleDrawingGroupCollapse(ownerDrawing.id)}
                            className="flex items-center gap-1 min-w-0 flex-1 text-left"
                          >
                            {isCollapsed ? (
                              <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            )}
                            <span className="text-[11px] font-bold text-slate-100 truncate">
                              {ownerDrawing.title}
                            </span>
                            <span className="shrink-0 rounded bg-slate-700/90 px-1.5 py-0.5 text-[9px] font-bold text-slate-200">
                              {dParts.length}件
                            </span>
                          </button>
                          {!readOnly && (
                            <button
                              type="button"
                              data-testid={`extractor-group-add-part-${ownerDrawing.id}`}
                              onClick={() => startAddPart(ownerDrawing.id)}
                              className="shrink-0 inline-flex items-center gap-0.5 rounded bg-sky-700/90 hover:bg-sky-600 px-1.5 py-0.5 text-[9px] font-bold text-white"
                              title="この図面から別範囲や別パターンのパーツを追加切り出し"
                            >
                              <Plus className="h-2.5 w-2.5" />
                              <span>切り出す</span>
                            </button>
                          )}
                        </div>

                        {!isCollapsed && (
                          <div className="p-1.5 space-y-1.5">
                            {dParts.length === 0 ? (
                              <div className="rounded-lg border border-dashed border-slate-800 px-2 py-2 text-[10px] text-slate-500 text-center">
                                切り出し済みパーツなし
                              </div>
                            ) : (
                              dParts.map((v) => {
                    const kindMeta = getDrawingViewKindMeta(v.kind);
                    const discMeta = getDisciplineMeta(v.discipline);
                    const isSel = v.id === selectedViewId;
                    const isInlineEditing = !readOnly && editingMetaId === v.id && metaDraft !== null;
                    const summary = partSummaries.get(v.id);
                    const statusKey: ModelPartStatus =
                      toolMode === "crop_edit" && isSel
                        ? "cropping"
                        : v.partStatus || "selecting";
                    const stMeta = PART_STATUS_META[statusKey];
                    const isPlaced = resolvePartCanvasPosition(v) !== null;
                    const labelPreview = summary?.gridLabels.slice(0, 6).join(" / ") || "未設定";

                    const handleSelectPartCard = () => {
                      setSelectedViewId(v.id);
                      setPendingCropBounds(null);
                      setHoverCropHandle(null);
                      setCleanupSelectedIds(new Set());
                      setPickedEntity(null);
                      setHoveredGridId(null);
                      setFocusedGridId(null);
                      setCleanupMode(true);
                      setRightTab("grid");
                      setToolMode("cleanup_select");
                      if (ownerDrawing.id !== drawing.id && onSelectDrawing) {
                        setPendingFitTarget({
                          drawingId: ownerDrawing.id,
                          bounds: v.cropBounds,
                        });
                        onSelectDrawing(ownerDrawing.id);
                      } else {
                        setVp(computeFitCropVp(canvasSize.w, canvasSize.h, v.cropBounds));
                      }
                    };

                    return (
                      <div
                        key={`${ownerDrawing.id}::${v.id}`}
                        data-testid={`extractor-part-card-${v.id}`}
                        onClick={handleSelectPartCard}
                        className={`rounded-xl border p-2.5 cursor-pointer transition space-y-1.5 ${
                          isSel
                            ? "border-sky-500 bg-sky-950/35 shadow-md"
                            : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                        }`}
                      >
                        {isInlineEditing && metaDraft ? (
                          <form
                            data-testid={`part-inline-edit-form-${v.id}`}
                            onClick={(e) => e.stopPropagation()}
                            onSubmit={(e) => commitInlineMetaEdit(e, ownerDrawing.id)}
                            className="space-y-2 text-[11px]"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[10px] font-bold text-sky-300 truncate">
                                {ownerDrawing.title}
                              </span>
                              <span
                                className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold ${stMeta.className}`}
                              >
                                {stMeta.label}
                              </span>
                            </div>

                            <label className="block space-y-0.5">
                              <span className="text-[10px] text-slate-400">パーツ名</span>
                              <input
                                type="text"
                                data-testid="part-inline-label-input"
                                autoFocus
                                required
                                value={metaDraft.label}
                                onChange={(e) =>
                                  setMetaDraft({ ...metaDraft, label: e.target.value })
                                }
                                className="w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1 text-xs text-white focus:outline-none focus:border-sky-400"
                              />
                            </label>

                            <div className="grid grid-cols-2 gap-1.5">
                              <label className="block space-y-0.5">
                                <span className="text-[10px] text-slate-400">図面種別</span>
                                <select
                                  data-testid="part-inline-kind-select"
                                  value={metaDraft.kind}
                                  onChange={(e) =>
                                    setMetaDraft({
                                      ...metaDraft,
                                      kind: e.target.value as DrawingViewKind,
                                    })
                                  }
                                  className="w-full rounded-md border border-slate-600 bg-slate-900 px-1.5 py-1 text-[11px] text-white focus:outline-none focus:border-sky-400"
                                >
                                  {DRAWING_VIEW_KIND_OPTIONS.map((o) => (
                                    <option key={o.value} value={o.value}>
                                      {o.label}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label className="block space-y-0.5">
                                <span className="text-[10px] text-slate-400">区分</span>
                                <select
                                  data-testid="part-inline-discipline-select"
                                  value={metaDraft.discipline}
                                  onChange={(e) =>
                                    setMetaDraft({
                                      ...metaDraft,
                                      discipline: e.target.value as DrawingDiscipline,
                                    })
                                  }
                                  className="w-full rounded-md border border-slate-600 bg-slate-900 px-1.5 py-1 text-[11px] text-white focus:outline-none focus:border-sky-400"
                                >
                                  {DISCIPLINE_OPTIONS.map((d) => (
                                    <option key={d.value} value={d.value}>
                                      {d.label}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </div>

                            {metaDraft.kind === "upper_plan" && (
                              <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-teal-800/70 bg-teal-950/30 p-1.5">
                                <label className="block space-y-0.5">
                                  <span className="text-[9px] text-teal-200">下端高さ GL基準 (mm)</span>
                                  <input
                                    type="number"
                                    step={50}
                                    data-testid="part-inline-base-height-input"
                                    value={metaDraft.baseHeightMm}
                                    onChange={(e) =>
                                      setMetaDraft({
                                        ...metaDraft,
                                        baseHeightMm: Number(e.target.value),
                                      })
                                    }
                                    className="w-full rounded border border-teal-700/80 bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] text-white focus:outline-none focus:border-teal-400"
                                  />
                                </label>
                                <label className="block space-y-0.5">
                                  <span className="text-[9px] text-teal-200">壁高さ (mm)</span>
                                  <input
                                    type="number"
                                    min={50}
                                    step={50}
                                    data-testid="part-inline-wall-height-input"
                                    value={metaDraft.wallHeightMm}
                                    onChange={(e) =>
                                      setMetaDraft({
                                        ...metaDraft,
                                        wallHeightMm: Number(e.target.value),
                                      })
                                    }
                                    className="w-full rounded border border-teal-700/80 bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] text-white focus:outline-none focus:border-teal-400"
                                  />
                                </label>
                              </div>
                            )}

                            <div className="rounded-lg bg-slate-900/90 border border-slate-800/80 px-2 py-1 flex items-center justify-between text-[10px]">
                              <span className="text-slate-300">
                                設計実線 <b className="font-mono text-slate-100">{summary?.designCount ?? 0}</b>
                              </span>
                              <span className="text-slate-300">
                                通り芯 <b className="font-mono text-cyan-300">{summary?.gridCount ?? 0}</b>
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-1 pt-0.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  deletePartFromDrawing(ownerDrawing.id, v.id);
                                }}
                                className="rounded p-1 text-slate-400 hover:text-rose-400 hover:bg-rose-950/50"
                                title="削除"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditingMetaId(null);
                                    setMetaDraft(null);
                                  }}
                                  className="rounded bg-slate-800 hover:bg-slate-700 px-2 py-1 text-[10px] font-semibold text-slate-200"
                                >
                                  キャンセル
                                </button>
                                <button
                                  type="submit"
                                  data-testid="part-inline-confirm-btn"
                                  className="inline-flex items-center gap-0.5 rounded bg-sky-600 hover:bg-sky-500 px-2.5 py-1 text-[10px] font-bold text-white"
                                >
                                  <Check className="h-3 w-3" />
                                  <span>確定</span>
                                </button>
                              </div>
                            </div>
                          </form>
                        ) : (
                          <>
                            <div className="flex items-start justify-between gap-1.5">
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  disabled={readOnly}
                                  title={readOnly ? undefined : "クリックして属性を編集"}
                                  onClick={(e) => {
                                    if (readOnly) return;
                                    e.stopPropagation();
                                    openInlineMetaEdit(v);
                                  }}
                                  className={`block max-w-full text-left font-bold text-xs text-slate-100 truncate ${
                                    readOnly ? "" : "hover:text-sky-300"
                                  }`}
                                >
                                  {v.label}
                                </button>
                                <div className="text-[10px] text-slate-500 truncate">
                                  {ownerDrawing.title}
                                </div>
                              </div>
                              <span
                                className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold ${stMeta.className}`}
                              >
                                {stMeta.label}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1 text-[9px]">
                              <span
                                className="rounded px-1.5 py-0.5 font-bold text-slate-950"
                                style={{ backgroundColor: kindMeta.color }}
                              >
                                {kindMeta.label}
                              </span>
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
                                {discMeta.label}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 font-semibold ${
                                  isPlaced
                                    ? "bg-emerald-950/80 text-emerald-300"
                                    : "bg-slate-800/80 text-slate-400"
                                }`}
                              >
                                {isPlaced ? "配置済み" : "未配置"}
                              </span>
                              {v.kind === "upper_plan" && (
                                <span
                                  data-testid={`part-upper-height-badge-${v.id}`}
                                  className="rounded bg-teal-950/90 border border-teal-700/70 px-1.5 py-0.5 font-mono text-teal-200"
                                >
                                  GL+{v.baseHeightMm ?? DEFAULT_UPPER_PLAN_BASE_HEIGHT_MM}〜
                                  {(v.baseHeightMm ?? DEFAULT_UPPER_PLAN_BASE_HEIGHT_MM) +
                                    (v.wallHeightMm ?? DEFAULT_UPPER_PLAN_WALL_HEIGHT_MM)}
                                  mm
                                </span>
                              )}
                              {!isPlanLikeViewKind(v.kind) && (() => {
                                const ratio = computeSectionGlRatioFromBottom(v);
                                const pctFromTop = Math.round((1 - ratio) * 100);
                                const labelText =
                                  ratio >= 0.98
                                    ? "GL=0 上端"
                                    : ratio <= 0.02
                                      ? "GL=0 下端"
                                      : pctFromTop < 0
                                        ? "GL=0 上端外"
                                        : pctFromTop > 100
                                          ? "GL=0 下端外"
                                          : `GL=0 上端から ${pctFromTop}%`;
                                return (
                                  <span
                                    data-testid={`part-section-gl-badge-${v.id}`}
                                    className="rounded bg-orange-950/90 border border-orange-700/70 px-1.5 py-0.5 font-mono text-orange-200"
                                  >
                                    {labelText}
                                  </span>
                                );
                              })()}
                            </div>

                            <div className="rounded-lg bg-slate-900/90 border border-slate-800/80 px-2 py-1.5 space-y-0.5 text-[10px]">
                              <div className="flex items-center justify-between text-slate-300">
                                <span>設計実線</span>
                                <span className="font-mono font-bold text-slate-100">
                                  {summary?.designCount ?? 0}本
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-slate-300">
                                <span>通り芯</span>
                                <span className="font-mono font-bold text-cyan-300">
                                  {summary?.gridCount ?? 0}本
                                </span>
                              </div>
                              <div className="text-[9px] text-cyan-200/80 truncate">
                                {labelPreview}
                              </div>
                            </div>

                            <div className="flex items-center justify-end gap-1 pt-0.5">
                              {!readOnly && (
                                <>
                                  <button
                                    type="button"
                                    data-testid={`extractor-edit-part-meta-${v.id}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openInlineMetaEdit(v);
                                    }}
                                    className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-300"
                                    title="パーツ名や種別や区分を編集"
                                  >
                                    <Tag className="h-2.5 w-2.5" />
                                    <span>属性編集</span>
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`extractor-reedit-part-${v.id}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      reeditPartCard(ownerDrawing, v);
                                    }}
                                    className="inline-flex items-center gap-1 rounded bg-sky-700/80 hover:bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white"
                                    title="通り芯と設計実線を再編集"
                                  >
                                    <Pencil className="h-2.5 w-2.5" />
                                    <span>編集</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      deletePartFromDrawing(ownerDrawing.id, v.id);
                                    }}
                                    className="rounded p-1 text-slate-400 hover:text-rose-400 hover:bg-rose-950/50"
                                    title="削除"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </aside>

            {/* CENTER PANE: Work Canvas */}
            <div
              data-testid="extractor-center-canvas-pane"
              className="flex-1 min-w-0 min-h-0 flex flex-col bg-slate-950"
            >
              {/* Clean Toolbar (NO 2点計測, NO 基準点指定) */}
              <div
                data-testid="cleanup-toolbar"
                className="shrink-0 flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-800 bg-slate-900/90 px-3 py-1.5 text-[11px]"
              >
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    data-testid="cleanup-tool-select"
                    aria-pressed={toolMode === "cleanup_select"}
                    disabled={!selectedView}
                    onClick={() => {
                      if (!selectedView) return;
                      setPendingCropBounds(null);
                      setHoverCropHandle(null);
                      setCleanupMode(true);
                      setToolMode("cleanup_select");
                      setVp(computeFitCropVp(canvasSize.w, canvasSize.h, selectedView.cropBounds));
                    }}
                    className={`inline-flex items-center gap-1 rounded px-2 py-1 font-bold disabled:opacity-40 transition ${
                      toolMode === "cleanup_select"
                        ? rightTab === "grid"
                          ? "bg-cyan-600 text-white ring-1 ring-white/70"
                          : "bg-rose-600 text-white ring-1 ring-white/70"
                        : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                    }`}
                  >
                    <MousePointer2 className="h-3 w-3" />
                    <span>選択 / 範囲除外</span>
                  </button>
                  <button
                    type="button"
                    data-testid="extractor-tool-pan"
                    aria-pressed={toolMode === "pan"}
                    onClick={() => {
                      setPendingCropBounds(null);
                      setHoverCropHandle(null);
                      setToolMode("pan");
                    }}
                    className={`inline-flex items-center gap-1 rounded px-2 py-1 font-bold transition ${
                      toolMode === "pan"
                        ? "bg-blue-600 text-white ring-1 ring-white/70"
                        : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                    }`}
                  >
                    <Hand className="h-3 w-3" />
                    <span>移動</span>
                  </button>
                  <button
                    type="button"
                    data-testid="extractor-tool-crop-edit"
                    aria-pressed={toolMode === "crop_edit"}
                    disabled={!selectedView}
                    onClick={() => {
                      if (!selectedView) return;
                      setCleanupMode(false);
                      setCleanupSelectedIds(new Set());
                      setPickedEntity(null);
                      setPendingCropBounds({ ...selectedView.cropBounds });
                      setToolMode("crop_edit");
                      setVp(computeFitBoundsVp(canvasSize.w, canvasSize.h, computeDocBounds(drawing)));
                    }}
                    className={`inline-flex items-center gap-1 rounded px-2 py-1 font-bold disabled:opacity-40 transition ${
                      toolMode === "crop_edit"
                        ? "bg-sky-600 text-white ring-1 ring-white/70"
                        : "bg-slate-800 text-sky-300 hover:bg-slate-700"
                    }`}
                  >
                    <Crop className="h-3 w-3" />
                    <span>範囲指定</span>
                  </button>

                  {selectedView && !isPlanLikeViewKind(selectedView.kind) && !readOnly && (
                    <button
                      type="button"
                      data-testid="extractor-tool-set-gl"
                      aria-pressed={toolMode === "set_gl"}
                      onClick={() => {
                        setPendingCropBounds(null);
                        setHoverCropHandle(null);
                        setPickedEntity(null);
                        setCleanupMode(true);
                        setToolMode((prev) => (prev === "set_gl" ? "cleanup_select" : "set_gl"));
                      }}
                      className={`inline-flex items-center gap-1 rounded px-2 py-1 font-bold transition ${
                        toolMode === "set_gl"
                          ? "bg-orange-600 text-white ring-1 ring-white/70"
                          : "bg-slate-800 text-orange-300 hover:bg-orange-950/70"
                      }`}
                      title="断面図上の水平線または任意位置をクリックして GL=0 基準線を設定します"
                    >
                      <Crosshair className="h-3 w-3" />
                      <span>GL=0 指定</span>
                    </button>
                  )}

                  {(toolMode === "crop_new" || toolMode === "crop_edit") && !readOnly && (
                    <div
                      data-testid="crop-confirm-bar"
                      className="inline-flex items-center gap-1 ml-1 rounded-md border border-sky-600/80 bg-sky-950/70 px-2 py-0.5"
                    >
                      <span className="font-bold text-sky-300 text-[10px]">
                        {toolMode === "crop_new" ? "モデルパーツ切り出し" : "範囲微調整"}
                      </span>
                      {pendingCropBounds && (
                        <button
                          type="button"
                          data-testid="confirm-crop-part-btn"
                          onClick={confirmPendingCrop}
                          className="inline-flex items-center gap-0.5 rounded bg-emerald-600 hover:bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-white"
                        >
                          <Check className="h-3 w-3" />
                          <span>{toolMode === "crop_new" ? "切り出しを確定" : "範囲を更新"}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid="cancel-crop-part-btn"
                        onClick={cancelPendingCrop}
                        className="rounded bg-slate-800 hover:bg-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300"
                      >
                        キャンセル
                      </button>
                    </div>
                  )}

                  {selectedView && !readOnly && (
                    <>
                      <span className="mx-1 h-4 w-px bg-slate-700" />
                      <button
                        type="button"
                        data-testid="cleanup-exclude-selected-btn"
                        disabled={cleanupSelectedIds.size === 0}
                        onClick={() => excludeIdsFromSelected(cleanupSelectedIds)}
                        className="inline-flex items-center gap-1 rounded bg-rose-600 hover:bg-rose-500 disabled:opacity-40 px-2 py-1 font-bold text-white"
                      >
                        <Eraser className="h-3 w-3" />
                        <span>除外 ({cleanupSelectedIds.size})</span>
                      </button>
                      <button
                        type="button"
                        data-testid="cleanup-undo-btn"
                        disabled={currentUndoCount === 0}
                        onClick={handleUndoCleanup}
                        className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 px-2 py-1 font-semibold text-slate-200"
                        title="直前の選別操作を元に戻す (Ctrl+Z)"
                      >
                        <Undo2 className="h-3 w-3" />
                        <span>元に戻す</span>
                      </button>
                      <button
                        type="button"
                        data-testid="cleanup-restore-panel-btn"
                        onClick={() => setShowRestorePanel((v) => !v)}
                        className={`inline-flex items-center gap-1 rounded px-2 py-1 font-bold transition ${
                          showRestorePanel
                            ? "bg-amber-600 text-white"
                            : "bg-slate-800 text-amber-300 hover:bg-slate-700"
                        }`}
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>除外一覧から復元 ({selectedView.excludedEntityIds?.length || 0})</span>
                      </button>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    data-testid="toggle-show-excluded"
                    onClick={() =>
                      setExcludedDisplayMode((prev) => {
                        const idx = EXCLUDED_MODE_ORDER.indexOf(prev);
                        return EXCLUDED_MODE_ORDER[(idx + 1) % EXCLUDED_MODE_ORDER.length];
                      })
                    }
                    className={`inline-flex items-center gap-1 rounded px-2 py-1 font-bold transition ${
                      excludedDisplayMode === "show"
                        ? "bg-sky-700 text-white"
                        : excludedDisplayMode === "dim"
                          ? "bg-amber-600/90 text-white"
                          : "bg-slate-900 border border-slate-700 text-slate-400"
                    }`}
                    title="除外済み要素の表示切替（表示 / 薄く表示 / 消す）"
                  >
                    {excludedDisplayMode === "hide" ? (
                      <EyeOff className="h-3 w-3" />
                    ) : (
                      <Eye className="h-3 w-3" />
                    )}
                    <span>除外済み：{EXCLUDED_MODE_LABELS[excludedDisplayMode]}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="toggle-text-display-mode"
                    onClick={() =>
                      setTextDisplayMode((prev) => {
                        const idx = TEXT_MODE_ORDER.indexOf(prev);
                        return TEXT_MODE_ORDER[(idx + 1) % TEXT_MODE_ORDER.length];
                      })
                    }
                    className={`inline-flex items-center gap-1 rounded px-2 py-1 font-bold transition ${
                      textDisplayMode === "clear"
                        ? "bg-sky-600 text-white"
                        : textDisplayMode === "hide"
                          ? "bg-slate-900 border border-slate-700 text-slate-400"
                          : "bg-slate-800 text-sky-200 hover:bg-slate-700"
                    }`}
                    title="文字と数字の表示切替（薄く / 消す / はっきり）"
                  >
                    <Type className="h-3 w-3" />
                    <span>文字と数字：{TEXT_MODE_LABELS[textDisplayMode]}</span>
                  </button>
                  <span className="mx-0.5 h-4 w-px bg-slate-700" />
                  <button
                    type="button"
                    onClick={() =>
                      setVp((prev) => ({ ...prev, zoom: Math.min(20, prev.zoom * 1.25) }))
                    }
                    className="rounded bg-slate-800 p-1 hover:bg-slate-700"
                    title="拡大"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setVp((prev) => ({ ...prev, zoom: Math.max(0.0005, prev.zoom * 0.8) }))
                    }
                    className="rounded bg-slate-800 p-1 hover:bg-slate-700"
                    title="縮小"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={fit2D}
                    className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-1 hover:bg-slate-700"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>全体表示</span>
                  </button>
                </div>
              </div>

              <div ref={canvasWrapRef} className="flex-1 min-h-0 relative overflow-hidden">
                {showRestorePanel && selectedView && (
                  <div
                    data-testid="cleanup-restore-panel"
                    className="absolute right-2 top-2 z-30 w-[264px] max-h-[65%] flex flex-col rounded-xl border border-amber-600/70 bg-slate-900/95 shadow-2xl text-[11px] backdrop-blur-sm overflow-hidden"
                  >
                    <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-800 px-2.5 py-1.5">
                      <span className="font-bold text-amber-300">
                        個別除外リスト ({selectedView.excludedEntityIds?.length || 0}件)
                      </span>
                      <div className="flex items-center gap-1.5">
                        {!readOnly && (selectedView.excludedEntityIds?.length || 0) > 0 && (
                          <button
                            type="button"
                            onClick={restoreAllManualEntities}
                            className="rounded bg-amber-700 hover:bg-amber-600 px-1.5 py-0.5 text-[9px] font-bold text-white"
                          >
                            すべて復元
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowRestorePanel(false)}
                          className="text-slate-400 hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="flex-1 min-h-0 overflow-y-auto fitcad-table-scroll p-2 space-y-1">
                      {(selectedView.excludedEntityIds || []).length === 0 ? (
                        <div className="text-[10px] text-slate-400 py-2 text-center">
                          個別除外された要素はありません。
                        </div>
                      ) : (
                        (selectedView.excludedEntityIds || []).map((eid) => {
                          const ent = drawing.cadData?.entities.find((item) => item.id === eid);
                          const lName = ent
                            ? layerMap.get(ent.layerId)?.name || ent.layerId
                            : "-";
                          const col = ent
                            ? ent.color === "BYLAYER"
                              ? layerMap.get(ent.layerId)?.color || "#94a3b8"
                              : ent.color
                            : "#94a3b8";
                          return (
                            <div
                              key={eid}
                              className="flex items-center justify-between gap-1.5 rounded border border-slate-800 bg-slate-950/70 px-2 py-1 text-[10px]"
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className="inline-block h-2.5 w-2.5 rounded-sm border border-slate-500 shrink-0"
                                  style={{ backgroundColor: col }}
                                />
                                <span className="truncate text-slate-200">
                                  {ent ? ent.type : "要素"} ({lName})
                                </span>
                              </div>
                              {!readOnly && (
                                <button
                                  type="button"
                                  onClick={() => restoreManualEntity(eid)}
                                  className="shrink-0 rounded bg-emerald-800 hover:bg-emerald-700 px-1.5 py-0.5 text-[9px] font-bold text-white"
                                >
                                  復元
                                </button>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                <canvas
                  ref={canvasRef}
                  data-testid="extractor-2d-canvas"
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  onPointerCancel={() => {
                    dragStateRef.current = null;
                    setIsPanning(false);
                  }}
                  className={`block w-full h-full touch-none ${cursorClass}`}
                />

                {pickedEntity && (() => {
                  const sourcePickedEnt = drawing.cadData?.entities.find(
                    (e) => e.id === pickedEntity.info.entityId
                  );
                  const resolvedAttrs = sourcePickedEnt
                    ? getEntityEffectiveAttributes(sourcePickedEnt, layerMap)
                    : {
                        color: pickedEntity.info.color,
                        lineStyle: pickedEntity.info.lineStyle,
                        layerId: pickedEntity.info.layerId,
                        layerName: pickedEntity.info.layerName,
                      };
                  const pickedReason = exclusionReasonMap.get(pickedEntity.info.entityId);
                  const pickedColorKey = normalizeColorKey(resolvedAttrs.color);
                  const pickedStyleKey = resolvedAttrs.lineStyle.toLowerCase();
                  const pickedGridLine =
                    rightTab === "grid" && selectedView
                      ? findGridLineForEntity(
                          allGridLinesForSelected,
                          pickedEntity.info.entityId,
                          {
                            x:
                              pickedEntity.worldPt.x -
                              Math.min(
                                selectedView.cropBounds.x,
                                selectedView.cropBounds.x + selectedView.cropBounds.width
                              ),
                            y:
                              pickedEntity.worldPt.y -
                              Math.min(
                                selectedView.cropBounds.y,
                                selectedView.cropBounds.y + selectedView.cropBounds.height
                              ),
                          }
                        )
                      : null;
                  let matchColorCount = 0;
                  let matchLayerCount = 0;
                  let matchStyleCount = 0;
                  for (const ent of drawing.cadData?.entities || []) {
                    if (
                      ent.type === "text" ||
                      ent.type === "leader" ||
                      ent.type === "cloud" ||
                      ent.type === "hatch"
                    ) {
                      continue;
                    }
                    if (cropEntityIdSet && !cropEntityIdSet.has(ent.id)) continue;
                    const ea = getEntityEffectiveAttributes(ent, layerMap);
                    if (ea.color === pickedColorKey) matchColorCount += 1;
                    if (ea.layerId === resolvedAttrs.layerId) matchLayerCount += 1;
                    if (ea.lineStyle === pickedStyleKey) matchStyleCount += 1;
                  }
                  return (
                  <div
                    data-testid="extractor-attr-popover"
                    onMouseLeave={() => setHoverPreviewTarget(null)}
                    style={{
                      left: `${Math.max(8, Math.min(canvasSize.w - 266, pickedEntity.sx + 12))}px`,
                      top: `${Math.max(8, Math.min(canvasSize.h - 246, pickedEntity.sy + 12))}px`,
                    }}
                    className="absolute z-20 w-[254px] rounded-xl border border-pink-500/80 bg-slate-900/95 p-2.5 shadow-2xl text-[11px] space-y-2 backdrop-blur-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="font-bold text-pink-300 flex items-center gap-1.5 flex-wrap">
                          <span>{CATEGORY_LABELS[pickedEntity.info.category]}</span>
                          {pickedGridLine && (
                            <span
                              data-testid="popover-grid-label-badge"
                              className={`rounded px-1.5 py-0.5 text-[10px] font-mono font-bold border ${
                                pickedGridLine.starred && !pickedGridLine.excluded
                                  ? "bg-amber-950 border-amber-500/80 text-amber-300"
                                  : "bg-cyan-950 border-cyan-600/80 text-cyan-200"
                              }`}
                            >
                              {pickedGridLine.starred && !pickedGridLine.excluded ? "★ " : ""}
                              {pickedGridLine.label}
                            </span>
                          )}
                        </div>
                        <div
                          data-testid="popover-entity-status"
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold leading-snug ${
                            rightTab === "grid"
                              ? pickedGridLine && !pickedGridLine.excluded
                                ? "bg-emerald-950/80 border border-emerald-700/80 text-emerald-300"
                                : pickedReason || pickedGridLine?.excluded
                                  ? "bg-amber-950/80 border border-amber-700/80 text-amber-200"
                                  : "bg-slate-800 border border-slate-600 text-slate-200"
                              : pickedReason
                                ? "bg-amber-950/80 border border-amber-700/80 text-amber-200"
                                : "bg-emerald-950/80 border border-emerald-700/80 text-emerald-300"
                          }`}
                        >
                          {rightTab === "grid"
                            ? pickedGridLine && !pickedGridLine.excluded
                              ? "状態：有効"
                              : pickedReason || pickedGridLine?.excluded
                                ? `状態：除外中（理由：${pickedReason || "通り芯から除外"}）`
                                : "状態：候補外（未登録）"
                            : pickedReason
                              ? `状態：除外中（理由：${pickedReason}）`
                              : "状態：有効"}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-300">
                          <span className="inline-flex items-center gap-1 font-mono" data-testid="popover-entity-color">
                            <span
                              className="inline-block h-2.5 w-2.5 rounded-sm border border-slate-500"
                              style={{ backgroundColor: resolvedAttrs.color }}
                            />
                            {resolvedAttrs.color}
                          </span>
                          <span className="text-slate-500">|</span>
                          <span className="truncate max-w-[100px]">
                            {resolvedAttrs.layerName}
                          </span>
                          <span className="text-slate-500">|</span>
                          <span>
                            {LINE_STYLE_LABELS[resolvedAttrs.lineStyle] ||
                              resolvedAttrs.lineStyle}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setHoverPreviewTarget(null);
                          setPickedEntity(null);
                        }}
                        className="rounded p-0.5 text-slate-400 hover:text-white shrink-0"
                        title="閉じる"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {selectedView && !readOnly ? (() => {
                      const colorExcluded = selectedViewFilter.excludedColors.some(
                        (c) => normalizeColorKey(c) === pickedColorKey
                      );
                      const layerExcluded = selectedViewFilter.excludedLayerIds.includes(
                        resolvedAttrs.layerId
                      );
                      const styleExcluded = selectedViewFilter.excludedLineStyles.some(
                        (s) => s.toLowerCase() === pickedStyleKey
                      );
                      const isCurrentlyGrid = pickedGridLine
                        ? !pickedGridLine.excluded
                        : gridTabEntitySets.activeGridEntityIds.has(pickedEntity.info.entityId) &&
                          !gridTabEntitySets.excludedGridEntityIds.has(pickedEntity.info.entityId);
                      const isManuallyExcluded = manualExcludedSet.has(pickedEntity.info.entityId);

                      const renderAttrButton = (
                        kind: "toggle_color" | "toggle_layer" | "toggle_style",
                        isPrimaryRestore: boolean
                      ) => {
                        if (kind === "toggle_color") {
                          return (
                            <button
                              key="toggle_color"
                              type="button"
                              data-testid="attr-toggle-color"
                              onMouseEnter={() =>
                                setHoverPreviewTarget({ kind: "color", value: pickedColorKey })
                              }
                              onMouseLeave={() => setHoverPreviewTarget(null)}
                              onClick={() => {
                                setHoverPreviewTarget(null);
                                toggleSelectedAttrFilter(
                                  "excludedColors",
                                  resolvedAttrs.color,
                                  `色 ${resolvedAttrs.color}`
                                );
                              }}
                              className={`w-full rounded-md px-2 py-1 text-left font-bold transition ${
                                colorExcluded
                                  ? isPrimaryRestore
                                    ? "bg-emerald-600 hover:bg-emerald-500 text-white ring-1 ring-emerald-300/60"
                                    : "bg-emerald-700 hover:bg-emerald-600 text-white"
                                  : "bg-slate-800 hover:bg-rose-900 border border-slate-700 text-slate-100"
                              }`}
                            >
                              {colorExcluded
                                ? `色を有効に戻す (${matchColorCount})`
                                : `同じ色を除外 (${matchColorCount})`}
                            </button>
                          );
                        }
                        if (kind === "toggle_layer") {
                          return (
                            <button
                              key="toggle_layer"
                              type="button"
                              data-testid="attr-toggle-layer"
                              onMouseEnter={() =>
                                setHoverPreviewTarget({
                                  kind: "layer",
                                  value: resolvedAttrs.layerId,
                                })
                              }
                              onMouseLeave={() => setHoverPreviewTarget(null)}
                              onClick={() => {
                                setHoverPreviewTarget(null);
                                toggleSelectedAttrFilter(
                                  "excludedLayerIds",
                                  resolvedAttrs.layerId,
                                  `レイヤー「${resolvedAttrs.layerName}」`
                                );
                              }}
                              className={`w-full rounded-md px-2 py-1 text-left font-bold transition ${
                                layerExcluded
                                  ? isPrimaryRestore
                                    ? "bg-emerald-600 hover:bg-emerald-500 text-white ring-1 ring-emerald-300/60"
                                    : "bg-emerald-700 hover:bg-emerald-600 text-white"
                                  : "bg-slate-800 hover:bg-rose-900 border border-slate-700 text-slate-100"
                              }`}
                            >
                              {layerExcluded
                                ? `レイヤーを有効に戻す (${matchLayerCount})`
                                : `同じレイヤーを除外 (${matchLayerCount})`}
                            </button>
                          );
                        }
                        return (
                          <button
                            key="toggle_style"
                            type="button"
                            data-testid="attr-toggle-style"
                            onMouseEnter={() =>
                              setHoverPreviewTarget({ kind: "style", value: pickedStyleKey })
                            }
                            onMouseLeave={() => setHoverPreviewTarget(null)}
                            onClick={() => {
                              setHoverPreviewTarget(null);
                              toggleSelectedAttrFilter(
                                "excludedLineStyles",
                                resolvedAttrs.lineStyle,
                                `線種「${LINE_STYLE_LABELS[resolvedAttrs.lineStyle] || resolvedAttrs.lineStyle}」`
                              );
                            }}
                            className={`w-full rounded-md px-2 py-1 text-left font-bold transition ${
                              styleExcluded
                                ? isPrimaryRestore
                                  ? "bg-emerald-600 hover:bg-emerald-500 text-white ring-1 ring-emerald-300/60"
                                  : "bg-emerald-700 hover:bg-emerald-600 text-white"
                                : "bg-slate-800 hover:bg-rose-900 border border-slate-700 text-slate-100"
                            }`}
                          >
                            {styleExcluded
                              ? `線種を有効に戻す (${matchStyleCount})`
                              : `同じ線種を除外 (${matchStyleCount})`}
                          </button>
                        );
                      };

                      const designActions =
                        rightTab === "design"
                          ? resolveDesignPopoverActions({
                              isManuallyExcluded,
                              layerExcluded,
                              colorExcluded,
                              styleExcluded,
                              hasOtherExclusionReason: Boolean(pickedReason),
                            })
                          : [];

                      const pickedHorizontalY =
                        !isPlanLikeViewKind(selectedView.kind)
                          ? extractHorizontalEntityY(drawing.cadData, pickedEntity.info.entityId)
                          : null;

                      return (
                        <div className="flex flex-col gap-1">
                          {pickedHorizontalY !== null && (
                            <button
                              type="button"
                              data-testid="popover-set-gl-datum-btn"
                              onClick={() => {
                                setHoverPreviewTarget(null);
                                pushUndoSnapshot(selectedView);
                                updateSelectedView((v) =>
                                  setSectionGlDatumY(v, pickedHorizontalY)
                                );
                                setPickedEntity(null);
                                setNotice(
                                  `GL=0 基準線を Y=${pickedHorizontalY} に設定しました。`
                                );
                              }}
                              className="w-full rounded-md bg-orange-600 hover:bg-orange-500 px-2 py-1 text-left font-bold text-white ring-1 ring-orange-300/60 transition"
                            >
                              この線を GL=0 基準線に設定
                            </button>
                          )}
                          {rightTab === "grid" ? (
                            <>
                              {pickedGridLine ? (
                                <>
                                  {!pickedGridLine.excluded && (
                                    <button
                                      type="button"
                                      data-testid="popover-grid-star-toggle"
                                      aria-pressed={Boolean(pickedGridLine.starred)}
                                      onMouseEnter={() => setHoveredGridId(pickedGridLine.id)}
                                      onMouseLeave={() =>
                                        setHoveredGridId((prev) =>
                                          prev === pickedGridLine.id ? null : prev
                                        )
                                      }
                                      onClick={() => {
                                        pushUndoSnapshot(selectedView);
                                        const wasStarred = Boolean(pickedGridLine.starred);
                                        updateSelectedView((v) =>
                                          toggleStarredGridInView(
                                            ensureSavedGridSnapshot(v, allGridLinesForSelected),
                                            pickedGridLine.id
                                          )
                                        );
                                        setFocusedGridId(pickedGridLine.id);
                                        setNotice(
                                          wasStarred
                                            ? `通り芯「${pickedGridLine.label}」の ★ を解除しました。`
                                            : `通り芯「${pickedGridLine.label}」を ★ 有効（確認済み）にしました。`
                                        );
                                      }}
                                      className={`w-full rounded-md px-2 py-1 text-left font-bold transition ${
                                        pickedGridLine.starred
                                          ? "bg-amber-950/80 hover:bg-amber-900 border border-amber-500/80 text-amber-200"
                                          : "bg-amber-500 hover:bg-amber-400 text-slate-950"
                                      }`}
                                    >
                                      {pickedGridLine.starred
                                        ? "★ を解除"
                                        : "★ 有効（確認済み）にする"}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    data-testid="grid-toggle-promote"
                                    onMouseEnter={() =>
                                      setHoverPreviewTarget({
                                        kind: "single",
                                        value: pickedEntity.info.entityId,
                                      })
                                    }
                                    onMouseLeave={() => setHoverPreviewTarget(null)}
                                    onClick={() => {
                                      setHoverPreviewTarget(null);
                                      togglePromoteGridEntity(
                                        pickedEntity.info.entityId,
                                        pickedGridLine.id
                                      );
                                    }}
                                    className={`w-full rounded-md px-2 py-1 text-left font-bold text-white transition ${
                                      isCurrentlyGrid
                                        ? "bg-rose-600 hover:bg-rose-500"
                                        : "bg-emerald-700 hover:bg-emerald-600"
                                    }`}
                                  >
                                    {isCurrentlyGrid ? "通り芯から除外" : "通り芯として採用"}
                                  </button>
                                </>
                              ) : pickedEntity.info.entityType === "circle" ||
                                pickedEntity.info.entityType === "arc" ? (
                                <div className="rounded-md border border-slate-700 bg-slate-800/70 px-2 py-1 text-[10px] text-slate-300">
                                  円と円弧は通り芯として登録できません
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  data-testid="grid-create-from-entity-btn"
                                  onMouseEnter={() =>
                                    setHoverPreviewTarget({
                                      kind: "single",
                                      value: pickedEntity.info.entityId,
                                    })
                                  }
                                  onMouseLeave={() => setHoverPreviewTarget(null)}
                                  onClick={() => {
                                    setHoverPreviewTarget(null);
                                    pushUndoSnapshot(selectedView);
                                    const snapped = ensureSavedGridSnapshot(
                                      selectedView,
                                      allGridLinesForSelected
                                    );
                                    const { nextView, createdGridId } =
                                      promoteEntityAsNewGridInView(
                                        snapped,
                                        pickedEntity.info.entityId,
                                        drawing.cadData
                                      );
                                    updateSelectedView(() => nextView);
                                    setFocusedGridId(createdGridId);
                                    setNotice(
                                      "新しい通り芯を作成（採用）しました。右ペインで ★ 設定やラベル編集ができます。"
                                    );
                                  }}
                                  className="w-full rounded-md bg-cyan-600 hover:bg-cyan-500 px-2 py-1 text-left font-bold text-white transition"
                                >
                                  通り芯として作成（採用）
                                </button>
                              )}
                              {renderAttrButton("toggle_color", false)}
                              {renderAttrButton("toggle_layer", false)}
                              {renderAttrButton("toggle_style", false)}
                            </>
                          ) : (
                            designActions.map((act) => {
                              if (act.kind === "restore_one") {
                                return (
                                  <button
                                    key="restore_one"
                                    type="button"
                                    data-testid="cleanup-popover-restore-one"
                                    onMouseEnter={() =>
                                      setHoverPreviewTarget({
                                        kind: "single",
                                        value: pickedEntity.info.entityId,
                                      })
                                    }
                                    onMouseLeave={() => setHoverPreviewTarget(null)}
                                    onClick={() => {
                                      setHoverPreviewTarget(null);
                                      restoreManualEntity(pickedEntity.info.entityId);
                                    }}
                                    className="w-full rounded-md bg-emerald-600 hover:bg-emerald-500 px-2 py-1 text-left font-bold text-white ring-1 ring-emerald-300/60 transition"
                                  >
                                    個別除外を復元
                                  </button>
                                );
                              }
                              if (act.kind === "exclude_one") {
                                return (
                                  <button
                                    key="exclude_one"
                                    type="button"
                                    data-testid="cleanup-popover-exclude-one"
                                    onMouseEnter={() =>
                                      setHoverPreviewTarget({
                                        kind: "single",
                                        value: pickedEntity.info.entityId,
                                      })
                                    }
                                    onMouseLeave={() => setHoverPreviewTarget(null)}
                                    onClick={() => {
                                      setHoverPreviewTarget(null);
                                      excludeIdsFromSelected([pickedEntity.info.entityId]);
                                    }}
                                    className="w-full rounded-md bg-rose-600 hover:bg-rose-500 px-2 py-1 text-left font-bold text-white transition"
                                  >
                                    この要素を個別除外 (Delete)
                                  </button>
                                );
                              }
                              return renderAttrButton(act.kind, act.isPrimaryRestore);
                            })
                          )}
                        </div>
                      );
                    })() : (
                      <div className="text-[10px] text-amber-300">
                        左ペインからモデルパーツを選択してください。
                      </div>
                    )}
                  </div>
                  );
                })()}

                <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-slate-900/85 border border-slate-700 px-2.5 py-1 text-[10px] text-slate-300">
                  {guideText}
                </div>
              </div>
            </div>

            {/* RIGHT PANE: Slim 2-Tab Operations Panel (通り芯 [左] / 設計実線 [右]) */}
            <aside
              data-testid="extractor-right-ops-pane"
              className="w-[17rem] min-w-[240px] max-w-[320px] shrink-0 border-l border-slate-800 bg-slate-900 flex flex-col min-h-0 text-xs"
            >
              <div className="shrink-0 grid grid-cols-2 border-b border-slate-800 font-bold text-[11px]">
                <button
                  type="button"
                  data-testid="extractor-tab-grid"
                  aria-pressed={rightTab === "grid"}
                  onClick={() => {
                    setRightTab("grid");
                    setCleanupSelectedIds(new Set());
                    setPickedEntity(null);
                  }}
                  className={`py-2.5 border-b-2 transition ${
                    rightTab === "grid"
                      ? "border-cyan-400 text-cyan-300 bg-cyan-950/25"
                      : "border-transparent text-slate-400 hover:text-slate-200"
                  }`}
                >
                  通り芯
                </button>
                <button
                  type="button"
                  data-testid="extractor-tab-design"
                  aria-pressed={rightTab === "design"}
                  onClick={() => {
                    setRightTab("design");
                    setCleanupSelectedIds(new Set());
                    setPickedEntity(null);
                  }}
                  className={`py-2.5 border-b-2 transition ${
                    rightTab === "design"
                      ? "border-sky-500 text-sky-300 bg-sky-950/25"
                      : "border-transparent text-slate-400 hover:text-slate-200"
                  }`}
                >
                  設計実線
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto fitcad-table-scroll p-3 space-y-3">
                {selectedView && !isPlanLikeViewKind(selectedView.kind) && (() => {
                  const cbMinY = Math.min(
                    selectedView.cropBounds.y,
                    selectedView.cropBounds.y + selectedView.cropBounds.height
                  );
                  const cbH = Math.max(1, Math.abs(selectedView.cropBounds.height));
                  const glY = resolveSectionGlY(selectedView);
                  const ratio = (glY - cbMinY) / cbH;
                  const pctFromTop = Math.round((1 - ratio) * 100);
                  const posLabel =
                    pctFromTop < 0
                      ? "上端超過"
                      : pctFromTop > 100
                        ? "下端基準"
                        : `上端から ${pctFromTop}%`;
                  const presets: { label: string; ratio: number }[] = [
                    { label: "上端 (100%)", ratio: 1 },
                    { label: "上寄り (75%)", ratio: 0.75 },
                    { label: "中央 (50%)", ratio: 0.5 },
                    { label: "下端 (0%)", ratio: 0 },
                  ];
                  return (
                    <div
                      data-testid="section-gl-datum-panel"
                      className="rounded-lg border border-orange-700/70 bg-orange-950/25 p-2.5 space-y-2 text-[10px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-orange-300">GL=0 基準線</span>
                        <span className="rounded bg-orange-950 border border-orange-700/70 px-1.5 py-0.5 font-mono text-orange-200">
                          {posLabel}
                        </span>
                      </div>
                      <p className="text-orange-100/80 leading-relaxed">
                        この線を 3D 高さ 0 (GL) とし、下側をマイナスZ (基礎) として配置します。
                      </p>
                      {!readOnly && (
                        <>
                          <button
                            type="button"
                            data-testid="section-gl-pick-btn"
                            aria-pressed={toolMode === "set_gl"}
                            onClick={() => {
                              setPendingCropBounds(null);
                              setHoverCropHandle(null);
                              setPickedEntity(null);
                              setCleanupMode(true);
                              setToolMode((prev) =>
                                prev === "set_gl" ? "cleanup_select" : "set_gl"
                              );
                            }}
                            className={`w-full inline-flex items-center justify-center gap-1 rounded px-2 py-1 font-bold transition ${
                              toolMode === "set_gl"
                                ? "bg-orange-500 text-white ring-1 ring-white/70"
                                : "bg-orange-700/90 hover:bg-orange-600 text-white"
                            }`}
                          >
                            <Crosshair className="h-3 w-3" />
                            <span>
                              {toolMode === "set_gl"
                                ? "指定中 (図面をクリック)"
                                : "図面上で GL=0 を指定"}
                            </span>
                          </button>
                          <div className="grid grid-cols-2 gap-1">
                            {presets.map((p) => (
                              <button
                                key={p.label}
                                type="button"
                                data-testid={`section-gl-preset-${Math.round(p.ratio * 100)}`}
                                onClick={() => {
                                  const targetY =
                                    Math.round((cbMinY + cbH * p.ratio) * 10) / 10;
                                  pushUndoSnapshot(selectedView);
                                  updateSelectedView((v) =>
                                    setSectionGlDatumY(v, targetY)
                                  );
                                  setNotice(
                                    `GL=0 基準線を ${p.label} (Y=${targetY}) に設定しました。`
                                  );
                                }}
                                className="rounded border border-orange-800/80 bg-slate-900/90 hover:bg-orange-950/70 px-1.5 py-1 font-semibold text-orange-100 transition"
                              >
                                {p.label}
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                      <label className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-orange-200 shrink-0">GL基準 Y</span>
                        <input
                          type="number"
                          step={10}
                          disabled={readOnly}
                          data-testid="section-gl-y-input"
                          value={Math.round(glY * 10) / 10}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (!Number.isFinite(val)) return;
                            updateSelectedView((v) => setSectionGlDatumY(v, val));
                          }}
                          className="w-28 rounded border border-orange-700/80 bg-slate-900 px-1.5 py-0.5 text-right font-mono text-[11px] text-white focus:outline-none focus:border-orange-400 disabled:opacity-60"
                        />
                      </label>
                    </div>
                  );
                })()}
                {!selectedView ? (
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    左ペインでモデルパーツを選択するか、「+ パーツを追加」から必要な範囲を切り出してください。
                  </p>
                ) : rightTab === "design" ? (
                  /* TAB 1: 設計実線 */
                  <div className="space-y-3">
                    <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-2 flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">有効な要素</span>
                      <span className="font-mono font-bold text-sky-300">
                        線分 {selectedViewStats?.segments.length ?? 0} / 円 {selectedViewStats?.circles.length ?? 0}
                      </span>
                    </div>

                    {/* Layer Toggle List (primary manual selection workflow; auto-exclusion retired) */}
                    {selectedViewStats && (() => {
                      const activeLayers = (drawing.cadData?.layers || []).filter(
                        (l) => (selectedViewStats.layerCounts[l.id] || 0) > 0
                      );
                      const excludedSet = new Set(selectedViewFilter.excludedLayerIds);
                      const hasExcludedLayer = activeLayers.some((l) => excludedSet.has(l.id));
                      return (
                        <div
                          data-testid="extractor-layer-toggle-list"
                          className="space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold text-slate-300">
                              レイヤー切替 ({activeLayers.length})
                            </span>
                            {!readOnly && hasExcludedLayer && (
                              <button
                                type="button"
                                data-testid="extractor-enable-all-layers-btn"
                                onClick={() => {
                                  pushUndoSnapshot(selectedView);
                                  updateSelectedView((v) => ({
                                    ...v,
                                    entityFilter: {
                                      ...normalizeEntityFilter(v.entityFilter),
                                      excludedLayerIds: [],
                                    },
                                  }));
                                }}
                                className="text-[10px] font-semibold text-sky-300 hover:text-sky-200 underline whitespace-nowrap"
                              >
                                すべて有効
                              </button>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-400 leading-relaxed">
                            レイヤー切替やキャンバス上のクリック（個別除外 / 同レイヤー除外）で不要な要素を除外してください。
                          </p>
                          {activeLayers.length === 0 ? (
                            <div className="rounded-lg border border-dashed border-slate-700 px-2.5 py-2 text-[10px] text-slate-400">
                              切り出し範囲内にレイヤー要素がありません。
                            </div>
                          ) : (
                            <div className="space-y-1 text-[11px]">
                              {activeLayers.map((layer) => {
                                const included = !excludedSet.has(layer.id);
                                const cnt = selectedViewStats.layerCounts[layer.id] || 0;
                                return (
                                  <button
                                    key={layer.id}
                                    type="button"
                                    data-testid={`extractor-layer-toggle-${layer.id}`}
                                    aria-pressed={included}
                                    disabled={readOnly}
                                    onClick={() =>
                                      toggleSelectedAttrFilter(
                                        "excludedLayerIds",
                                        layer.id,
                                        `レイヤー「${layer.name}」`
                                      )
                                    }
                                    className={`w-full flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-left transition ${
                                      included
                                        ? "border-sky-700/80 bg-sky-950/30 text-slate-100 hover:bg-sky-950/50"
                                        : "border-slate-800 bg-slate-950/50 text-slate-500 hover:border-slate-700"
                                    }`}
                                  >
                                    <span className="inline-flex items-center gap-1.5 min-w-0">
                                      <span
                                        className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border text-[9px] ${
                                          included
                                            ? "border-sky-400 bg-sky-600 text-white"
                                            : "border-slate-600 bg-slate-900 text-transparent"
                                        }`}
                                      >
                                        <Check className="h-2.5 w-2.5" />
                                      </span>
                                      <span
                                        className="inline-block h-2.5 w-2.5 rounded-full shrink-0 border border-slate-500/60"
                                        style={{ backgroundColor: layer.color || "#94a3b8" }}
                                      />
                                      <span
                                        className={`truncate ${
                                          included ? "font-semibold" : "line-through"
                                        }`}
                                      >
                                        {layer.name}
                                      </span>
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 shrink-0">
                                      <span className="font-mono text-[10px] opacity-80">
                                        {cnt}
                                      </span>
                                      <span
                                        className={`rounded px-1 py-0.5 text-[9px] font-bold ${
                                          included
                                            ? "bg-emerald-950 text-emerald-300 border border-emerald-800/70"
                                            : "bg-slate-900 text-slate-500 border border-slate-800"
                                        }`}
                                      >
                                        {included ? "有効" : "除外中"}
                                      </span>
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Active Attribute Exclusions */}
                    {(selectedViewFilter.excludedColors.length > 0 ||
                      selectedViewFilter.excludedLineStyles.length > 0 ||
                      selectedViewFilter.excludedLayerIds.length > 0) && (
                      <div className="space-y-1.5 pt-2 border-t border-slate-800">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-rose-300">
                            一括除外中の属性
                          </span>
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() => {
                                pushUndoSnapshot(selectedView);
                                updateSelectedView((v) => ({
                                  ...v,
                                  entityFilter: {
                                    ...normalizeEntityFilter(v.entityFilter),
                                    excludedColors: [],
                                    excludedLineStyles: [],
                                    excludedLayerIds: [],
                                  },
                                }));
                              }}
                              className="text-[10px] text-slate-400 hover:text-sky-300 underline"
                            >
                              属性除外をクリア
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {selectedViewFilter.excludedColors.map((col) => (
                            <button
                              key={`exc-c-${col}`}
                              type="button"
                              onClick={() =>
                                toggleSelectedAttrFilter("excludedColors", col, `色 ${col}`)
                              }
                              className="inline-flex items-center gap-1 rounded-full border border-rose-800/70 bg-rose-950/40 px-2 py-0.5 text-[10px] text-rose-200"
                            >
                              <span
                                className="inline-block h-2 w-2 rounded-full border border-slate-400"
                                style={{ backgroundColor: col }}
                              />
                              <span className="font-mono">{col}</span>
                              <span>×</span>
                            </button>
                          ))}
                          {selectedViewFilter.excludedLineStyles.map((st) => (
                            <button
                              key={`exc-s-${st}`}
                              type="button"
                              onClick={() =>
                                toggleSelectedAttrFilter(
                                  "excludedLineStyles",
                                  st,
                                  `線種「${LINE_STYLE_LABELS[st] || st}」`
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-full border border-rose-800/70 bg-rose-950/40 px-2 py-0.5 text-[10px] text-rose-200"
                            >
                              <span>線種:{LINE_STYLE_LABELS[st] || st}</span>
                              <span>×</span>
                            </button>
                          ))}
                          {selectedViewFilter.excludedLayerIds.map((lid) => {
                            const lName = layerMap.get(lid)?.name || lid;
                            return (
                              <button
                                key={`exc-l-${lid}`}
                                type="button"
                                onClick={() =>
                                  toggleSelectedAttrFilter(
                                    "excludedLayerIds",
                                    lid,
                                    `レイヤー「${lName}」`
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-full border border-rose-800/70 bg-rose-950/40 px-2 py-0.5 text-[10px] text-rose-200"
                              >
                                <span className="max-w-[90px] truncate">{lName}</span>
                                <span>×</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {!readOnly && (
                      <div className="pt-2 border-t border-slate-800">
                        <button
                          type="button"
                          onClick={() => {
                            const viewPrefix = `${selectedView.id}::`;
                            const hasDraftErr = Object.entries(gridLabelDrafts).some(
                              ([k, d]) => k.startsWith(viewPrefix) && Boolean(d.error)
                            );
                            if (hasDraftErr || duplicateActiveLabels.length > 0) {
                              setNotice(
                                `重複または未入力の通り芯ラベル${duplicateActiveLabels.length > 0 ? `（${duplicateActiveLabels.join("、")}）` : ""}があるため完了にできません。重複を解消してから再実行してください。`
                              );
                              return;
                            }
                            updateSelectedView((v) => ({
                              ...ensureSavedGridSnapshot(v, allGridLinesForSelected),
                              partStatus: "done",
                            }));
                            setNotice(`パーツ「${selectedView.label}」を完了にしました。`);
                          }}
                          className="w-full inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-white"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>選別を完了（パーツ完了）</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  /* TAB 2: 通り芯 */
                  <div className="space-y-3">
                    <div className="rounded-lg border border-cyan-900/70 bg-cyan-950/25 px-2.5 py-2 text-[10px] text-cyan-200 leading-relaxed">
                      中央キャンバスで線分をクリックすると通り芯の作成や除外、★ 切替ができます。下の欄で通り芯ラベル（X1, Y1 等）を編集してください。
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                      <button
                        type="button"
                        data-testid="grid-toggle-exclude-circles"
                        aria-pressed={excludeGridCircles}
                        onClick={() => setExcludeGridCircles((v) => !v)}
                        className={`inline-flex items-center justify-center gap-1 rounded-md border px-1.5 py-1.5 font-bold transition whitespace-nowrap ${
                          excludeGridCircles
                            ? "border-cyan-500/80 bg-cyan-950/60 text-cyan-200"
                            : "border-slate-700 bg-slate-950/60 text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {excludeGridCircles && <Check className="h-3 w-3 shrink-0" />}
                        <span>円と円弧を除外</span>
                      </button>
                      <button
                        type="button"
                        data-testid="grid-toggle-exclude-obliques"
                        aria-pressed={excludeGridObliques}
                        onClick={() => setExcludeGridObliques((v) => !v)}
                        className={`inline-flex items-center justify-center gap-1 rounded-md border px-1.5 py-1.5 font-bold transition whitespace-nowrap ${
                          excludeGridObliques
                            ? "border-cyan-500/80 bg-cyan-950/60 text-cyan-200"
                            : "border-slate-700 bg-slate-950/60 text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {excludeGridObliques && <Check className="h-3 w-3 shrink-0" />}
                        <span>斜め線を除外</span>
                      </button>
                    </div>

                    <div
                      data-testid="extractor-grid-list"
                      className="space-y-1.5"
                    >
                      {duplicateActiveLabels.length > 0 && (
                        <div
                          data-testid="grid-duplicate-warning"
                          className="rounded-lg border border-rose-500/70 bg-rose-950/50 px-2.5 py-2 space-y-1.5 text-[10px] text-rose-200"
                        >
                          <div className="font-bold text-rose-300">
                            重複ラベルあり: {duplicateActiveLabels.join("、")}
                          </div>
                          <p className="leading-relaxed text-rose-200/90">
                            同じ通り芯名が複数存在すると3D統合時に衝突します。重複分を仮番号へ変更するか手動で修正してください。
                          </p>
                          {!readOnly && (
                            <button
                              type="button"
                              data-testid="grid-dedupe-btn"
                              onClick={() => {
                                pushUndoSnapshot(selectedView);
                                const { nextView, renamedCount, renames } =
                                  dedupeGridLinesInView(
                                    ensureSavedGridSnapshot(
                                      selectedView,
                                      allGridLinesForSelected
                                    ),
                                    allGridLinesForSelected
                                  );
                                if (renamedCount === 0) return;
                                updateSelectedView(() => nextView);
                                clearDraftsForView(selectedView.id);
                                const preview = renames
                                  .slice(0, 6)
                                  .map((r) => `${r.from}→${r.to}`)
                                  .join("、");
                                setNotice(
                                  `${renamedCount}件の重複通り芯を仮番号（${preview}${renames.length > 6 ? " ほか" : ""}）へリネームしました（元に戻すで復元できます）。`
                                );
                              }}
                              className="w-full rounded-md bg-rose-600 hover:bg-rose-500 px-2 py-1 font-bold text-white transition"
                            >
                              重複を仮番号へ自動リネーム
                            </button>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-bold text-slate-400">
                        <span className="inline-flex items-center gap-1.5">
                          <span>通り芯一覧</span>
                          <span className="font-mono text-cyan-300">
                            {sortedActiveGridLines.length}本
                          </span>
                        </span>
                        {!readOnly && (
                          <button
                            type="button"
                            data-testid="grid-exclude-non-starred-btn"
                            disabled={starredGridCount === 0 || nonStarredGridCount === 0}
                            onClick={() => {
                              pushUndoSnapshot(selectedView);
                              const snapped = ensureSavedGridSnapshot(
                                selectedView,
                                allGridLinesForSelected
                              );
                              const { nextView, excludedCount } =
                                excludeNonStarredGridLinesFromView(
                                  snapped,
                                  activeGridLinesForSelected
                                );
                              if (excludedCount === 0) return;
                              updateSelectedView(() => nextView);
                              setHoveredGridId(null);
                              setFocusedGridId(null);
                              setNotice(
                                `★ 以外の通り芯 ${excludedCount}本 を一括除外しました（元に戻すで復元できます）。`
                              );
                            }}
                            className="rounded border border-amber-600/70 bg-amber-950/40 hover:bg-amber-900/60 disabled:opacity-35 disabled:cursor-not-allowed px-1.5 py-0.5 text-[10px] font-bold text-amber-300 whitespace-nowrap transition"
                            title="★ を付けた通り芯を残し、それ以外を一括で除外します"
                          >
                            ★ 以外を一括除外
                          </button>
                        )}
                      </div>

                      {sortedActiveGridLines.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-slate-700 p-2.5 text-[10px] text-slate-400">
                          有効な通り芯がありません。キャンバス上の線分をクリックして採用してください。
                        </div>
                      ) : (
                        sortedActiveGridLines.map((g) => {
                            const orientLabel =
                              g.orientation === "vertical"
                                ? "縦"
                                : g.orientation === "horizontal"
                                  ? "横"
                                  : "斜";
                            const currentLabel =
                              selectedView.gridLabels?.[g.id] ?? g.label;
                            const draftKey = `${selectedView.id}::${g.id}`;
                            const draft = gridLabelDrafts[draftKey];
                            const inputValue = draft ? draft.value : currentLabel;
                            const isSavedDuplicate = duplicateActiveGridMap.has(
                              currentLabel.trim().toUpperCase()
                            );
                            const hasRowError = Boolean(draft?.error) || isSavedDuplicate;
                            const isStarred = Boolean(g.starred);
                            const isHighlighted =
                              hoveredGridId === g.id || focusedGridId === g.id;
                            return (
                              <div
                                key={g.id}
                                ref={(el) => {
                                  if (el) gridRowRefs.current.set(g.id, el);
                                  else gridRowRefs.current.delete(g.id);
                                }}
                                data-testid={`grid-row-${g.id}`}
                                onMouseEnter={() => setHoveredGridId(g.id)}
                                onMouseLeave={() =>
                                  setHoveredGridId((prev) => (prev === g.id ? null : prev))
                                }
                                onClick={() => {
                                  setPickedEntity(null);
                                  setCleanupSelectedIds(new Set());
                                  setFocusedGridId(g.id);
                                }}
                                className={`rounded-lg border px-1.5 py-1.5 transition cursor-pointer space-y-1 ${
                                  hasRowError
                                    ? "border-rose-500/80 bg-rose-950/35"
                                    : isHighlighted
                                      ? "border-cyan-400 bg-cyan-950/55 ring-1 ring-cyan-400/70"
                                      : isStarred
                                        ? "border-amber-500/70 bg-amber-950/30"
                                        : "border-slate-800 bg-slate-950/70 hover:border-slate-700"
                                }`}
                              >
                                <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  data-testid={`grid-star-btn-${g.id}`}
                                  aria-pressed={isStarred}
                                  disabled={readOnly}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    pushUndoSnapshot(selectedView);
                                    updateSelectedView((v) =>
                                      toggleStarredGridInView(
                                        ensureSavedGridSnapshot(v, allGridLinesForSelected),
                                        g.id
                                      )
                                    );
                                    setPickedEntity(null);
                                    setCleanupSelectedIds(new Set());
                                    setFocusedGridId(g.id);
                                  }}
                                  className={`shrink-0 rounded px-1 py-0.5 text-sm leading-none transition disabled:opacity-50 ${
                                    isStarred
                                      ? "text-amber-400 hover:text-amber-300"
                                      : "text-slate-500 hover:text-amber-300"
                                  }`}
                                  title={
                                    isStarred
                                      ? "確認済み（★）を解除"
                                      : "確認済み（★）として上部へ固定"
                                  }
                                >
                                  {isStarred ? "★" : "☆"}
                                </button>
                                <span
                                  className={`shrink-0 rounded border px-1 py-0.5 text-[9px] font-bold ${
                                    isStarred
                                      ? "bg-amber-950 border-amber-500/70 text-amber-300"
                                      : "bg-cyan-950 border-cyan-700/70 text-cyan-300"
                                  }`}
                                >
                                  {orientLabel}
                                </span>
                                <input
                                  type="text"
                                  data-testid={`grid-label-input-${g.id}`}
                                  aria-invalid={hasRowError}
                                  disabled={readOnly}
                                  value={inputValue}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setFocusedGridId(g.id);
                                  }}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    const trimmed = val.trim();
                                    const norm = trimmed.toUpperCase();
                                    if (!trimmed) {
                                      setGridLabelDrafts((prev) => ({
                                        ...prev,
                                        [draftKey]: {
                                          value: val,
                                          error: "通り芯名を入力してください",
                                        },
                                      }));
                                      return;
                                    }
                                    const isDup = activeGridLinesForSelected.some((other) => {
                                      if (other.id === g.id) return false;
                                      const otherLabel = (
                                        selectedView.gridLabels?.[other.id] ?? other.label
                                      )
                                        .trim()
                                        .toUpperCase();
                                      return otherLabel === norm;
                                    });
                                    if (isDup) {
                                      setGridLabelDrafts((prev) => ({
                                        ...prev,
                                        [draftKey]: {
                                          value: val,
                                          error: `「${trimmed}」は他の通り芯と重複しています`,
                                        },
                                      }));
                                      return;
                                    }
                                    setGridLabelDrafts((prev) => {
                                      if (!(draftKey in prev)) return prev;
                                      const next = { ...prev };
                                      delete next[draftKey];
                                      return next;
                                    });
                                    updateSelectedView((v) => {
                                      const snapped = ensureSavedGridSnapshot(
                                        v,
                                        allGridLinesForSelected
                                      );
                                      return {
                                        ...snapped,
                                        gridLabels: {
                                          ...(snapped.gridLabels || {}),
                                          [g.id]: trimmed,
                                        },
                                        ...(Array.isArray(snapped.savedGridLines)
                                          ? {
                                              savedGridLines: snapped.savedGridLines.map((s) =>
                                                s.id === g.id ? { ...s, label: trimmed } : s
                                              ),
                                            }
                                          : {}),
                                      };
                                    });
                                  }}
                                  className={`flex-1 min-w-0 rounded border bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] font-bold focus:outline-none ${
                                    hasRowError
                                      ? "border-rose-500 text-rose-200 focus:border-rose-400"
                                      : "border-slate-700 text-cyan-200 focus:border-cyan-400"
                                  }`}
                                />
                                {isSavedDuplicate && !draft?.error && (
                                  <span className="shrink-0 rounded bg-rose-900/80 border border-rose-500/70 px-1 py-0.5 text-[9px] font-bold text-rose-200">
                                    重複
                                  </span>
                                )}
                                {!readOnly && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      pushUndoSnapshot(selectedView);
                                      updateSelectedView((v) =>
                                        excludeGridLinesFromView(
                                          ensureSavedGridSnapshot(v, allGridLinesForSelected),
                                          [g]
                                        )
                                      );
                                      setGridLabelDrafts((prev) => {
                                        if (!(draftKey in prev)) return prev;
                                        const next = { ...prev };
                                        delete next[draftKey];
                                        return next;
                                      });
                                      if (focusedGridId === g.id) setFocusedGridId(null);
                                      if (hoveredGridId === g.id) setHoveredGridId(null);
                                      setNotice(`通り芯「${currentLabel}」を除外しました。`);
                                    }}
                                    className="rounded p-0.5 text-slate-400 hover:text-rose-400 hover:bg-rose-950/50"
                                    title="通り芯から除外"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                </div>
                                {draft?.error && (
                                  <div
                                    data-testid={`grid-label-error-${g.id}`}
                                    className="text-[10px] font-semibold text-rose-300 px-1"
                                  >
                                    {draft.error}
                                  </div>
                                )}
                              </div>
                            );
                          })
                      )}
                    </div>

                    {/* Excluded grid lines restore section (single source from allGridLines) */}
                    {(excludedGridLinesForSelected.length > 0 || (selectedView.gridExcludedIds?.length || 0) > 0) && (
                      <div className="space-y-1 pt-2 border-t border-slate-800">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-slate-400 font-bold">
                            除外中の通り芯 ({excludedGridLinesForSelected.length})
                          </span>
                          {!readOnly && (
                            <button
                              type="button"
                              data-testid="grid-restore-all-btn"
                              onClick={() => {
                                pushUndoSnapshot(selectedView);
                                updateSelectedView((v) =>
                                  restoreAllGridLinesInView(
                                    ensureSavedGridSnapshot(v, allGridLinesForSelected),
                                    allGridLinesForSelected
                                  )
                                );
                                setNotice("除外中の通り芯をすべて復元しました。");
                              }}
                              className="text-sky-300 hover:underline"
                            >
                              すべて復元
                            </button>
                          )}
                        </div>
                        {excludedGridLinesForSelected.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {excludedGridLinesForSelected.map((g) => (
                              <button
                                key={g.id}
                                type="button"
                                data-testid={`grid-restore-btn-${g.id}`}
                                disabled={readOnly}
                                onClick={() => {
                                  pushUndoSnapshot(selectedView);
                                  updateSelectedView((v) =>
                                    restoreGridLineInView(
                                      ensureSavedGridSnapshot(v, allGridLinesForSelected),
                                      g
                                    )
                                  );
                                  setNotice(`通り芯「${g.label}」を復元しました。`);
                                }}
                                className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300 hover:border-cyan-500"
                              >
                                {g.label} 復元
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {!readOnly && (
                      <div className="pt-2 border-t border-slate-800 space-y-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setRightTab("design");
                            setCleanupSelectedIds(new Set());
                            setPickedEntity(null);
                          }}
                          className="w-full inline-flex items-center justify-center gap-1 rounded-lg bg-sky-600 hover:bg-sky-500 px-3 py-1.5 text-[11px] font-bold text-white"
                        >
                          <span>通り芯を確定して設計実線へ</span>
                        </button>
                        <button
                          type="button"
                          data-testid="extractor-confirm-part-btn"
                          onClick={() => {
                            const viewPrefix = `${selectedView.id}::`;
                            const hasDraftErr = Object.entries(gridLabelDrafts).some(
                              ([k, d]) => k.startsWith(viewPrefix) && Boolean(d.error)
                            );
                            if (hasDraftErr || duplicateActiveLabels.length > 0) {
                              setNotice(
                                `重複または未入力の通り芯ラベル${duplicateActiveLabels.length > 0 ? `（${duplicateActiveLabels.join("、")}）` : ""}があるため確定できません。重複を解消してから再実行してください。`
                              );
                              return;
                            }
                            updateSelectedView((v) => ({
                              ...ensureSavedGridSnapshot(v, allGridLinesForSelected),
                              partStatus: "done",
                            }));
                            setNotice(`パーツ「${selectedView.label}」を完了にしました。`);
                          }}
                          className="w-full inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-white"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>通り芯を確定（パーツ完了）</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
