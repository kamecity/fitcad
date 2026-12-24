"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Check,
  Crop,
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
  analyzeNonStructuralEntities,
  classifyEntityWithContext,
  computeScaleCalibrationFactor,
  DEFAULT_VIEW_ENTITY_FILTER,
  DRAWING_VIEW_KIND_OPTIONS,
  extractCroppedSegmentsAndCircles,
  findEntitiesInWorldRect,
  findNearestEntityAtPoint,
  getDrawingViewKindMeta,
  getEntityEffectiveAttributes,
  LINE_STYLE_LABELS,
  normalizeColorKey,
  normalizeEntityFilter,
  parseScaleDenominator,
  type DrawingViewCropBounds,
  type DrawingViewDefinition,
  type DrawingViewEntityFilter,
  type DrawingViewKind,
  type ExtractedEntityCategory,
  type ModelPartStatus,
  type PickedEntityInfo,
} from "@/lib/cad/drawing-views";
import {
  extractPreModelViewGeometry,
  resolvePartCanvasPosition,
} from "@/lib/cad/premodel-layout";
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
type CanvasToolMode = "pan" | "crop_new" | "crop_edit" | "cleanup_select";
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

const EXCLUDED_MODE_ORDER: ExcludedDisplayMode[] = ["show", "dim", "hide"];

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
  promotedGridEntityIds: string[];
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
  onClose,
}: {
  drawing: ModelDrawingInput;
  allDrawings?: ModelDrawingInput[];
  onSelectDrawing?: (drawingId: string) => void;
  initialSelectedViewId?: string | null;
  initialCleanupMode?: boolean;
  readOnly?: boolean;
  onSaved: (drawingId: string, views: DrawingViewDefinition[]) => void;
  onClose: () => void;
}) {
  const defaultSheetDenom = useMemo(
    () => parseScaleDenominator(drawing.sheetScale || drawing.cadData?.titleBlock?.scale),
    [drawing.sheetScale, drawing.cadData?.titleBlock?.scale]
  );

  const [workspaceMode, setWorkspaceMode] = useState<"crop" | "premodel" | "3d">("crop");
  const [rightTab, setRightTab] = useState<RightTab>("grid");
  const [views, setViews] = useState<DrawingViewDefinition[]>(
    () => drawing.drawingViews || []
  );
  const [selectedViewId, setSelectedViewId] = useState<string | null>(() => {
    if (
      initialSelectedViewId &&
      (drawing.drawingViews || []).some((v) => v.id === initialSelectedViewId)
    ) {
      return initialSelectedViewId;
    }
    return null;
  });
  const [cleanupMode, setCleanupMode] = useState<boolean>(() =>
    Boolean(
      initialCleanupMode &&
        initialSelectedViewId &&
        (drawing.drawingViews || []).some((v) => v.id === initialSelectedViewId)
    )
  );
  const [toolMode, setToolMode] = useState<CanvasToolMode>(() => {
    if (
      initialCleanupMode &&
      initialSelectedViewId &&
      (drawing.drawingViews || []).some((v) => v.id === initialSelectedViewId)
    ) {
      return "cleanup_select";
    }
    return "pan";
  });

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
  const [pickedEntity, setPickedEntity] = useState<{
    info: PickedEntityInfo;
    sx: number;
    sy: number;
  } | null>(null);
  const [excludedDisplayMode, setExcludedDisplayMode] = useState<ExcludedDisplayMode>("show");
  const [textDisplayMode, setTextDisplayMode] = useState<TextDisplayMode>("dim");
  const [hoverPreviewTarget, setHoverPreviewTarget] = useState<{
    kind: "color" | "layer" | "style" | "single";
    value: string;
  } | null>(null);

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const autoFittedRef = useRef(false);

  const layerMap = useMemo(() => {
    const map = new Map<string, CadLayer>();
    for (const l of drawing.cadData?.layers || []) map.set(l.id, l);
    return map;
  }, [drawing.cadData]);

  const nonStructAnalysis = useMemo(
    () => analyzeNonStructuralEntities(drawing.cadData),
    [drawing.cadData]
  );

  const selectedView = useMemo(
    () => views.find((v) => v.id === selectedViewId) || null,
    [views, selectedViewId]
  );

  const selectedViewFilter = useMemo<DrawingViewEntityFilter>(
    () => normalizeEntityFilter(selectedView?.entityFilter),
    [selectedView]
  );

  const manualExcludedSet = useMemo(
    () => new Set(selectedView?.excludedEntityIds || []),
    [selectedView]
  );

  const gridExcludedSet = useMemo(
    () => new Set(selectedView?.gridExcludedIds || []),
    [selectedView]
  );

  const promotedGridSet = useMemo(
    () => new Set(selectedView?.promotedGridEntityIds || []),
    [selectedView]
  );

  // Per-part summary stats for rich left-pane cards
  const partSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        designCount: number;
        gridCount: number;
        gridLabels: string[];
        gridLines: ReturnType<typeof extractPreModelViewGeometry>["gridLines"];
      }
    >();
    for (const v of views) {
      const geo = extractPreModelViewGeometry(drawing.cadData, v);
      const activeDesign = geo.designSegments.filter((s) => !s.excluded).length;
      map.set(v.id, {
        designCount: activeDesign,
        gridCount: geo.gridLines.length,
        gridLabels: geo.gridLines.map((g) => g.label),
        gridLines: geo.gridLines,
      });
    }
    return map;
  }, [drawing.cadData, views]);

  // All raw grid candidates (ignoring gridExcludedIds) so user can restore excluded grids
  const allGridCandidatesForSelected = useMemo(() => {
    if (!selectedView) return [];
    const viewWithoutExclusions: DrawingViewDefinition = {
      ...selectedView,
      gridExcludedIds: [],
    };
    return extractPreModelViewGeometry(drawing.cadData, viewWithoutExclusions).gridLines;
  }, [drawing.cadData, selectedView]);

  const selectedViewStats = useMemo(() => {
    if (!selectedView) return null;
    return extractCroppedSegmentsAndCircles(drawing.cadData, selectedView.cropBounds, {
      filter: selectedView.entityFilter,
      excludedEntityIds: selectedView.excludedEntityIds,
      promotedGridEntityIds: selectedView.promotedGridEntityIds,
    });
  }, [drawing.cadData, selectedView]);

  // Unified exclusion reason map for every non-annotation entity (empty when no part is selected so initial view shows 100% of drawing)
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
      let cat = classifyEntityWithContext(ent, layerMap, nonStructAnalysis);
      if (promotedGridSet.has(ent.id) && cat !== "hatching") {
        cat = "gridAxis";
      }
      if (cat === "hatching" && !f.includeHatching) {
        map.set(ent.id, "ハッチングが自動除外");
      } else if (cat === "dimension" && !f.includeDimensions) {
        map.set(ent.id, "寸法線が自動除外");
      } else if (cat === "sheetFrame" && !f.includeSheetFrame) {
        map.set(ent.id, "図面枠 / 欄外が除外設定");
      } else if (cat === "symbolBox" && !f.includeSymbolBoxes) {
        map.set(ent.id, "符号枠 / 記号が除外設定");
      } else if (cat === "crossDiag" && !f.includeCrossDiags) {
        map.set(ent.id, "対角線（×）が除外設定");
      } else if (cat === "dashed" && !f.includeDashedLines) {
        map.set(ent.id, "破線 / 点線が除外設定");
      } else if (cat === "design" && !f.includeDesignLines) {
        map.set(ent.id, "設計実線が除外設定");
      } else if (rightTab === "design" && cat === "gridAxis" && !f.includeGridAxes) {
        map.set(ent.id, "通り芯（通り芯タブ管理）");
      } else if (rightTab === "grid" && cat === "gridAxis" && gridExcludedSet.has(ent.id)) {
        map.set(ent.id, "通り芯から除外");
      }
    }
    return map;
  }, [
    drawing.cadData,
    selectedView,
    selectedViewFilter,
    manualExcludedSet,
    gridExcludedSet,
    promotedGridSet,
    rightTab,
    layerMap,
    nonStructAnalysis,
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

  // Unified display CAD document (IMPORTANT: use rgba(...) so darkCanvas never inverts dimmed colors to white!)
  const sourceCadData = drawing.cadData;
  const displayCadData = useMemo(() => {
    if (!sourceCadData) return sourceCadData;
    const cropBounds = cleanupMode && selectedView ? selectedView.cropBounds : null;
    const cMinX = cropBounds ? Math.min(cropBounds.x, cropBounds.x + cropBounds.width) : -Infinity;
    const cMaxX = cropBounds ? Math.max(cropBounds.x, cropBounds.x + cropBounds.width) : Infinity;
    const cMinY = cropBounds ? Math.min(cropBounds.y, cropBounds.y + cropBounds.height) : -Infinity;
    const cMaxY = cropBounds ? Math.max(cropBounds.y, cropBounds.y + cropBounds.height) : Infinity;

    const entities: typeof sourceCadData.entities = [];
    for (const ent of sourceCadData.entities) {
      if (ent.type === "text" || ent.type === "leader") {
        if (textDisplayMode === "hide") continue;
        if (cropBounds && ent.type === "text") {
          if (
            ent.position.x < cMinX ||
            ent.position.x > cMaxX ||
            ent.position.y < cMinY ||
            ent.position.y > cMaxY
          ) {
            continue;
          }
        }
        if (textDisplayMode === "dim") {
          entities.push({ ...ent, color: "rgba(148, 163, 184, 0.34)" });
        } else {
          entities.push(ent);
        }
        continue;
      }
      if (ent.type === "cloud" || ent.type === "hatch") {
        continue;
      }
      if (cropEntityIdSet && !cropEntityIdSet.has(ent.id)) {
        continue;
      }

      const isExcluded = exclusionReasonMap.has(ent.id);

      if (selectedView && rightTab === "grid") {
        let cat = classifyEntityWithContext(ent, layerMap, nonStructAnalysis);
        if (promotedGridSet.has(ent.id) && cat !== "hatching") cat = "gridAxis";
        const isActiveGrid =
          cat === "gridAxis" && !gridExcludedSet.has(ent.id) && !manualExcludedSet.has(ent.id);

        if (isActiveGrid) {
          entities.push({ ...ent, color: "#22d3ee", lineWidth: 2.2 });
        } else if (isExcluded) {
          if (excludedDisplayMode === "show") {
            entities.push({ ...ent, lineWidth: Math.max(1.2, ent.lineWidth || 1.2) });
          } else if (excludedDisplayMode === "dim") {
            entities.push({ ...ent, color: "rgba(148, 163, 184, 0.22)", lineWidth: 0.6 });
          }
        } else {
          // Non-grid active design lines stay subtly visible as reference in Grid tab
          entities.push({ ...ent, color: "rgba(148, 163, 184, 0.34)", lineWidth: 0.8 });
        }
        continue;
      }

      // Design tab (or full sheet overview)
      if (isExcluded) {
        if (excludedDisplayMode === "show") {
          entities.push({ ...ent, lineWidth: Math.max(1.4, ent.lineWidth || 1.4) });
        } else if (excludedDisplayMode === "dim") {
          entities.push({ ...ent, color: "rgba(148, 163, 184, 0.22)", lineWidth: 0.6 });
        }
        continue;
      }
      entities.push({ ...ent, lineWidth: Math.max(1.8, ent.lineWidth || 1.8) });
    }

    return { ...sourceCadData, entities };
  }, [
    sourceCadData,
    cleanupMode,
    selectedView,
    cropEntityIdSet,
    exclusionReasonMap,
    rightTab,
    layerMap,
    nonStructAnalysis,
    promotedGridSet,
    gridExcludedSet,
    manualExcludedSet,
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

  // Live 3D preview scene (includes cropped parts in this modal for previewing)
  const previewScene = useMemo(() => {
    const synthDrawing: ModelDrawingInput = {
      ...drawing,
      drawingViews: views,
    };
    return build25DScene([synthDrawing], ALL_DISCIPLINES, new Set(), {
      includeUnplacedParts: true,
    });
  }, [drawing, views]);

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

    // Grid axis labels overlay when rightTab === "grid"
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
        ctx.save();
        ctx.strokeStyle = "#22d3ee";
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 3, 2, 3]);
        for (const g of summary.gridLines) {
          const sp1 = worldToScreen({ x: minX + g.x1, y: minY + g.y1 }, vp);
          const sp2 = worldToScreen({ x: minX + g.x2, y: minY + g.y2 }, vp);
          ctx.beginPath();
          ctx.moveTo(sp1.x, sp1.y);
          ctx.lineTo(sp2.x, sp2.y);
          ctx.stroke();

          ctx.save();
          ctx.setLineDash([]);
          ctx.font = "bold 11px sans-serif";
          const tw = Math.max(24, ctx.measureText(g.label).width + 10);
          ctx.fillStyle = "#083344";
          ctx.strokeStyle = "#22d3ee";
          ctx.lineWidth = 1.4;
          ctx.fillRect(sp1.x - tw / 2, sp1.y - 9, tw, 18);
          ctx.strokeRect(sp1.x - tw / 2, sp1.y - 9, tw, 18);
          ctx.fillStyle = "#a5f3fc";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(g.label, sp1.x, sp1.y);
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
  }, [
    displayCadData,
    drawing.cadData,
    hoverPreviewIds,
    pickedEntity,
    cleanupSelectedIds,
    cleanupMode,
    rightTab,
    partSummaries,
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
    [selectedViewId]
  );

  const pushUndoSnapshot = useCallback((view: DrawingViewDefinition) => {
    const snap: UndoSnapshot = {
      excludedEntityIds: [...(view.excludedEntityIds || [])],
      gridExcludedIds: [...(view.gridExcludedIds || [])],
      promotedGridEntityIds: [...(view.promotedGridEntityIds || [])],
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
        const nextSet = new Set(selectedView.gridExcludedIds || []);
        const nextPromoted = (selectedView.promotedGridEntityIds || []).filter(
          (id) => !toAdd.includes(id)
        );
        let added = 0;
        for (const id of toAdd) {
          if (!nextSet.has(id)) {
            nextSet.add(id);
            added += 1;
          }
        }
        updateSelectedView((v) => ({
          ...v,
          gridExcludedIds: Array.from(nextSet),
          ...(nextPromoted.length > 0
            ? { promotedGridEntityIds: nextPromoted }
            : { promotedGridEntityIds: undefined }),
        }));
        setCleanupSelectedIds(new Set());
        setPickedEntity(null);
        setNotice(`${added}件を通り芯候補から除外しました。`);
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
    [selectedView, readOnly, rightTab, pushUndoSnapshot, updateSelectedView, setNotice]
  );

  const togglePromoteGridEntity = useCallback(
    (entityId: string) => {
      if (!selectedView || readOnly) return;
      pushUndoSnapshot(selectedView);
      const promoted = new Set(selectedView.promotedGridEntityIds || []);
      const excluded = new Set(selectedView.gridExcludedIds || []);
      const ent = drawing.cadData?.entities.find((e) => e.id === entityId);
      const baseCat = ent ? classifyEntityWithContext(ent, layerMap, nonStructAnalysis) : "design";
      const currentlyGrid =
        (baseCat === "gridAxis" || promoted.has(entityId)) && !excluded.has(entityId);

      if (currentlyGrid) {
        promoted.delete(entityId);
        excluded.add(entityId);
        setNotice("選択した線を通り芯から除外しました。");
      } else {
        excluded.delete(entityId);
        if (baseCat !== "gridAxis") promoted.add(entityId);
        setNotice("選択した線を通り芯として採用しました。");
      }
      updateSelectedView((v) => ({
        ...v,
        promotedGridEntityIds: promoted.size > 0 ? Array.from(promoted) : undefined,
        gridExcludedIds: excluded.size > 0 ? Array.from(excluded) : undefined,
      }));
    },
    [
      selectedView,
      readOnly,
      pushUndoSnapshot,
      drawing.cadData,
      layerMap,
      nonStructAnalysis,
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
      promotedGridEntityIds:
        last.promotedGridEntityIds.length > 0 ? last.promotedGridEntityIds : undefined,
    }));
    setCleanupSelectedIds(new Set());
    setPickedEntity(null);
    setNotice("直前の選別操作を元に戻しました。");
  }, [selectedView, readOnly, undoStack, updateSelectedView, setNotice]);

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
      updateSelectedView((v) => ({
        ...v,
        cropBounds: bounds,
        partStatus: v.partStatus === "done" ? "done" : "selecting",
      }));
      setPendingCropBounds(null);
      setHoverCropHandle(null);
      setCleanupMode(true);
      setRightTab("grid");
      setToolMode("cleanup_select");
      setVp(computeFitCropVp(canvasSize.w, canvasSize.h, bounds));
      setNotice(`「${selectedView.label}」の範囲を更新し、通り芯選別画面へ切り替えました。`);
      return;
    }

    const nextIdx = views.length + 1;
    const isFirstPlan = !views.some((v) => v.kind === "plan");
    const kind: DrawingViewKind = isFirstPlan ? "plan" : "section";
    const label = isFirstPlan ? `基礎伏図` : `断面図 ${nextIdx}`;
    const created: DrawingViewDefinition = {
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
              y: Math.round(bounds.y + bounds.height * 0.65),
              gridLabel: "X1",
              levelLabel: "GL",
              elevationMm: 0,
              orientationAxis: "X",
              planeOffsetMm: 0,
            },
          }),
    };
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
    drawing.id,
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

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ds = dragStateRef.current;
    dragStateRef.current = null;
    setIsPanning(false);
    if (!ds) return;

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
          Math.max(4, 10 / Math.max(0.0005, vp.zoom))
        );
        if (hit) {
          setPickedEntity({ info: hit, sx, sy });
        } else {
          setPickedEntity(null);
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
          Math.max(4, 12 / Math.max(0.0005, vp.zoom))
        );
        if (hit && (excludedDisplayMode !== "hide" || !manualExcludedSet.has(hit.entityId))) {
          setCleanupSelectedIds((prev) => {
            const next = e.shiftKey ? new Set(prev) : new Set<string>();
            if (e.shiftKey && next.has(hit.entityId)) next.delete(hit.entityId);
            else next.add(hit.entityId);
            return next;
          });
          setHoverPreviewTarget(null);
          setPickedEntity({ info: hit, sx, sy });
        } else {
          if (!e.shiftKey) setCleanupSelectedIds(new Set());
          setHoverPreviewTarget(null);
          setPickedEntity(null);
        }
      } else {
        const rawHits = findEntitiesInWorldRect(
          drawing.cadData,
          bounds,
          selectedView.cropBounds
        ).filter((id) => !manualExcludedSet.has(id));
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

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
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

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/drawings/${drawing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ drawingViews: views }),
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
      const saved = json.drawingViews || views;
      setViews(saved);
      onSaved(drawing.id, saved);
      setNotice(`元図面を変更せず、${saved.length}件のモデルパーツを保存しました。`);
    } finally {
      setSaving(false);
    }
  };

  const openMetaEditModal = (v: DrawingViewDefinition) => {
    setEditingMetaId(v.id);
    setMetaDraft({
      label: v.label,
      kind: v.kind,
      discipline: v.discipline,
      partStatus: v.partStatus || "selecting",
    });
  };

  const commitMetaEditModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMetaId || !metaDraft) return;
    setViews((prev) =>
      prev.map((item) =>
        item.id === editingMetaId
          ? {
              ...item,
              label: metaDraft.label.trim() || item.label,
              kind: metaDraft.kind,
              discipline: metaDraft.discipline,
              partStatus: metaDraft.partStatus,
            }
          : item
      )
    );
    setEditingMetaId(null);
    setMetaDraft(null);
    setNotice("パーツ情報を更新しました。");
  };

  const startAddPart = () => {
    setSelectedViewId(null);
    setCleanupMode(false);
    setCleanupSelectedIds(new Set());
    setPickedEntity(null);
    setPendingCropBounds(null);
    setHoverCropHandle(null);
    setToolMode("crop_new");
    setVp(computeFitBoundsVp(canvasSize.w, canvasSize.h, computeDocBounds(drawing)));
    setNotice("モデルパーツ切り出しモード：元図面をドラッグして範囲を指定し、ハンドルで微調整して確定してください。");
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
    : toolMode === "pan" || spacePressed
      ? "cursor-grab"
      : handleCursorForCrop(hoverCropHandle) || "cursor-cell";

  const guideText =
    toolMode === "crop_new"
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
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex flex-col p-2 sm:p-3"
    >
      <div className="flex-1 min-h-0 flex flex-col rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl overflow-hidden">
        {/* Top Bar */}
        <div className="shrink-0 border-b border-slate-800 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 font-bold text-sm text-white">
              <Crop className="h-4 w-4 text-sky-400" />
              <span>モデルパーツ管理</span>
            </span>
            {allDrawings && allDrawings.length > 1 && onSelectDrawing ? (
              <select
                value={drawing.id}
                onChange={(e) => onSelectDrawing(e.target.value)}
                className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs font-semibold"
              >
                {allDrawings.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title} ({d.drawingViews?.length || 0}パーツ)
                  </option>
                ))}
              </select>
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
            sources={[
              {
                drawingId: drawing.id,
                drawingTitle: drawing.title,
                cadData: drawing.cadData,
                views,
              },
            ]}
            onChangeSources={(updates) => {
              const mine = updates.find((u) => u.drawingId === drawing.id);
              if (mine) setViews(mine.views);
            }}
            onEditPart={(_dId, vId) => {
              const target = views.find((item) => item.id === vId);
              setSelectedViewId(vId);
              setPendingCropBounds(null);
              setWorkspaceMode("crop");
              setCleanupMode(true);
              setRightTab("grid");
              setToolMode("cleanup_select");
              if (target) setVp(computeFitCropVp(canvasSize.w, canvasSize.h, target.cropBounds));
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
              className="w-[268px] shrink-0 border-r border-slate-800 bg-slate-900 flex flex-col min-h-0"
            >
              <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-800 px-3 py-2">
                <span className="font-bold text-xs text-slate-100">
                  モデルパーツ ({views.length})
                </span>
                {!readOnly && (
                  <button
                    type="button"
                    data-testid="extractor-add-part-btn"
                    onClick={startAddPart}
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

              <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-2">
                {views.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-700 p-3 text-[11px] text-slate-400 space-y-2">
                    <p>まだモデルパーツがありません。</p>
                    <p className="text-[10px] text-slate-500">
                      右上の「+ パーツを追加」を押して、必要な範囲を切り出してください。
                    </p>
                  </div>
                ) : (
                  views.map((v) => {
                    const kindMeta = getDrawingViewKindMeta(v.kind);
                    const discMeta = getDisciplineMeta(v.discipline);
                    const isSel = v.id === selectedViewId;
                    const summary = partSummaries.get(v.id);
                    const statusKey: ModelPartStatus =
                      toolMode === "crop_edit" && isSel
                        ? "cropping"
                        : v.partStatus || "selecting";
                    const stMeta = PART_STATUS_META[statusKey];
                    const isPlaced = resolvePartCanvasPosition(v) !== null;
                    const labelPreview = summary?.gridLabels.slice(0, 6).join(" / ") || "未設定";

                    return (
                      <div
                        key={v.id}
                        data-testid={`extractor-part-card-${v.id}`}
                        onClick={() => {
                          setSelectedViewId(v.id);
                          setPendingCropBounds(null);
                          setHoverCropHandle(null);
                          setCleanupSelectedIds(new Set());
                          setPickedEntity(null);
                          setCleanupMode(true);
                          setRightTab("grid");
                          setToolMode("cleanup_select");
                          setVp(computeFitCropVp(canvasSize.w, canvasSize.h, v.cropBounds));
                        }}
                        className={`rounded-xl border p-2.5 cursor-pointer transition space-y-1.5 ${
                          isSel
                            ? "border-sky-500 bg-sky-950/35 shadow-md"
                            : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <div className="min-w-0">
                            <div className="font-bold text-xs text-slate-100 truncate">
                              {v.label}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">
                              {drawing.title}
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
                                  openMetaEditModal(v);
                                }}
                                className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-200"
                              >
                                <Pencil className="h-2.5 w-2.5" />
                                <span>編集</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setViews((prev) => prev.filter((item) => item.id !== v.id));
                                  if (selectedViewId === v.id) {
                                    setSelectedViewId(null);
                                    setCleanupMode(false);
                                  }
                                }}
                                className="rounded p-1 text-slate-400 hover:text-rose-400 hover:bg-rose-950/50"
                                title="削除"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </>
                          )}
                        </div>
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
                    <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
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
                  onWheel={handleWheel}
                  className={`block w-full h-full touch-none ${cursorClass}`}
                />

                {pickedEntity && (() => {
                  const pickedReason = exclusionReasonMap.get(pickedEntity.info.entityId);
                  const pickedColorKey = normalizeColorKey(pickedEntity.info.color);
                  const pickedStyleKey = pickedEntity.info.lineStyle.toLowerCase();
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
                    if (ea.layerId === pickedEntity.info.layerId) matchLayerCount += 1;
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
                        <div className="font-bold text-pink-300">
                          {CATEGORY_LABELS[pickedEntity.info.category]}
                        </div>
                        <div
                          data-testid="popover-entity-status"
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold leading-snug ${
                            pickedReason
                              ? "bg-amber-950/80 border border-amber-700/80 text-amber-200"
                              : "bg-emerald-950/80 border border-emerald-700/80 text-emerald-300"
                          }`}
                        >
                          {pickedReason
                            ? `状態：除外中（理由：${pickedReason}）`
                            : "状態：有効"}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-300">
                          <span className="inline-flex items-center gap-1 font-mono">
                            <span
                              className="inline-block h-2.5 w-2.5 rounded-sm border border-slate-500"
                              style={{ backgroundColor: pickedEntity.info.color }}
                            />
                            {pickedEntity.info.color}
                          </span>
                          <span className="text-slate-500">|</span>
                          <span className="truncate max-w-[100px]">
                            {pickedEntity.info.layerName}
                          </span>
                          <span className="text-slate-500">|</span>
                          <span>
                            {LINE_STYLE_LABELS[pickedEntity.info.lineStyle] ||
                              pickedEntity.info.lineStyle}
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
                      const colorExcluded = selectedViewFilter.excludedColors.includes(pickedColorKey);
                      const layerExcluded = selectedViewFilter.excludedLayerIds.includes(
                        pickedEntity.info.layerId
                      );
                      const styleExcluded = selectedViewFilter.excludedLineStyles.includes(pickedStyleKey);
                      const isCurrentlyGrid =
                        (pickedEntity.info.category === "gridAxis" ||
                          promotedGridSet.has(pickedEntity.info.entityId)) &&
                        !gridExcludedSet.has(pickedEntity.info.entityId);
                      const isManuallyExcluded = manualExcludedSet.has(pickedEntity.info.entityId);

                      return (
                        <div className="flex flex-col gap-1">
                          {rightTab === "grid" ? (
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
                                togglePromoteGridEntity(pickedEntity.info.entityId);
                              }}
                              className={`w-full rounded-md px-2 py-1 text-left font-bold text-white transition ${
                                isCurrentlyGrid
                                  ? "bg-rose-600 hover:bg-rose-500"
                                  : "bg-emerald-700 hover:bg-emerald-600"
                              }`}
                            >
                              {isCurrentlyGrid ? "通り芯から除外" : "通り芯として採用"}
                            </button>
                          ) : isManuallyExcluded ? (
                            <button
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
                              className="w-full rounded-md bg-emerald-700 hover:bg-emerald-600 px-2 py-1 text-left font-bold text-white transition"
                            >
                              個別除外を復元
                            </button>
                          ) : (
                            <button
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
                          )}
                          <button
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
                                pickedEntity.info.color,
                                `色 ${pickedEntity.info.color}`
                              );
                            }}
                            className={`w-full rounded-md px-2 py-1 text-left font-bold transition ${
                              colorExcluded
                                ? "bg-emerald-700 hover:bg-emerald-600 text-white"
                                : "bg-slate-800 hover:bg-rose-900 border border-slate-700 text-slate-100"
                            }`}
                          >
                            {colorExcluded
                              ? `色を有効に戻す (${matchColorCount})`
                              : `同じ色を除外 (${matchColorCount})`}
                          </button>
                          <button
                            type="button"
                            data-testid="attr-toggle-layer"
                            onMouseEnter={() =>
                              setHoverPreviewTarget({
                                kind: "layer",
                                value: pickedEntity.info.layerId,
                              })
                            }
                            onMouseLeave={() => setHoverPreviewTarget(null)}
                            onClick={() => {
                              setHoverPreviewTarget(null);
                              toggleSelectedAttrFilter(
                                "excludedLayerIds",
                                pickedEntity.info.layerId,
                                `レイヤー「${pickedEntity.info.layerName}」`
                              );
                            }}
                            className={`w-full rounded-md px-2 py-1 text-left font-bold transition ${
                              layerExcluded
                                ? "bg-emerald-700 hover:bg-emerald-600 text-white"
                                : "bg-slate-800 hover:bg-rose-900 border border-slate-700 text-slate-100"
                            }`}
                          >
                            {layerExcluded
                              ? `レイヤーを有効に戻す (${matchLayerCount})`
                              : `同じレイヤーを除外 (${matchLayerCount})`}
                          </button>
                          <button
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
                                pickedEntity.info.lineStyle,
                                `線種「${LINE_STYLE_LABELS[pickedEntity.info.lineStyle] || pickedEntity.info.lineStyle}」`
                              );
                            }}
                            className={`w-full rounded-md px-2 py-1 text-left font-bold transition ${
                              styleExcluded
                                ? "bg-emerald-700 hover:bg-emerald-600 text-white"
                                : "bg-slate-800 hover:bg-rose-900 border border-slate-700 text-slate-100"
                            }`}
                          >
                            {styleExcluded
                              ? `線種を有効に戻す (${matchStyleCount})`
                              : `同じ線種を除外 (${matchStyleCount})`}
                          </button>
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
              className="w-[264px] shrink-0 border-l border-slate-800 bg-slate-900 flex flex-col min-h-0 text-xs"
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

              <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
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

                    {/* Category Filters (NO 寸法線 filter UI!) */}
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-bold text-slate-400">
                        種別フィルタ（寸法と注記は常時自動除外）
                      </div>
                      <div className="space-y-1 text-[11px]">
                        {([
                          {
                            key: "includeDesignLines",
                            testId: "filter-toggle-design",
                            label: "設計実線",
                            count: selectedViewStats?.counts.design ?? 0,
                            badge: null,
                          },
                          {
                            key: "includeDashedLines",
                            testId: "filter-toggle-dashed",
                            label: "破線 / 点線",
                            count: selectedViewStats?.counts.dashed ?? 0,
                            badge: null,
                          },
                          {
                            key: "includeHatching",
                            testId: "filter-toggle-hatching",
                            label: "ハッチング",
                            count: selectedViewStats?.counts.hatching ?? 0,
                            badge: "既定除外",
                          },
                          {
                            key: "includeSheetFrame",
                            testId: "filter-toggle-sheetFrame",
                            label: "図面枠 / 欄外",
                            count: selectedViewStats?.counts.sheetFrame ?? 0,
                            badge: "既定除外",
                          },
                          {
                            key: "includeSymbolBoxes",
                            testId: "filter-toggle-symbolBox",
                            label: "符号枠 / 記号",
                            count: selectedViewStats?.counts.symbolBox ?? 0,
                            badge: "既定除外",
                          },
                          {
                            key: "includeCrossDiags",
                            testId: "filter-toggle-crossDiag",
                            label: "対角線（×）",
                            count: selectedViewStats?.counts.crossDiag ?? 0,
                            badge: "既定除外",
                          },
                        ] as const).map((item) => {
                          const checked = selectedViewFilter[item.key];
                          return (
                            <label
                              key={item.key}
                              className={`flex items-center justify-between gap-1.5 rounded border px-2 py-1 cursor-pointer transition ${
                                checked
                                  ? "border-sky-700/80 bg-sky-950/30 text-slate-100"
                                  : "border-slate-800 bg-slate-950/40 text-slate-400"
                              }`}
                            >
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                <input
                                  type="checkbox"
                                  data-testid={item.testId}
                                  checked={checked}
                                  disabled={readOnly}
                                  onChange={(e) => {
                                    pushUndoSnapshot(selectedView);
                                    updateSelectedView((v) => ({
                                      ...v,
                                      entityFilter: {
                                        ...normalizeEntityFilter(v.entityFilter),
                                        [item.key]: e.target.checked,
                                      },
                                    }));
                                  }}
                                />
                                <span className="truncate">{item.label}</span>
                                {item.badge && !checked && (
                                  <span className="rounded bg-slate-800 px-1 text-[9px] text-slate-400 shrink-0">
                                    {item.badge}
                                  </span>
                                )}
                              </span>
                              <span className="font-mono text-[10px] text-slate-400 shrink-0">
                                {item.count}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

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

                    {/* Layer quick toggle chips */}
                    {selectedViewStats && (() => {
                      const activeLayers = (drawing.cadData?.layers || []).filter(
                        (l) => (selectedViewStats.layerCounts[l.id] || 0) > 0
                      );
                      if (activeLayers.length < 2) return null;
                      const excludedSet = new Set(selectedViewFilter.excludedLayerIds);
                      return (
                        <div className="space-y-1.5 pt-2 border-t border-slate-800">
                          <div className="text-[10px] font-bold text-slate-400">
                            レイヤー切替
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {activeLayers.map((layer) => {
                              const included = !excludedSet.has(layer.id);
                              const cnt = selectedViewStats.layerCounts[layer.id] || 0;
                              return (
                                <button
                                  key={layer.id}
                                  type="button"
                                  disabled={readOnly}
                                  onClick={() =>
                                    toggleSelectedAttrFilter(
                                      "excludedLayerIds",
                                      layer.id,
                                      `レイヤー「${layer.name}」`
                                    )
                                  }
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                                    included
                                      ? "border-slate-600 bg-slate-800 text-slate-100"
                                      : "border-slate-800 bg-slate-950 text-slate-500 line-through"
                                  }`}
                                >
                                  <span
                                    className="inline-block h-2 w-2 rounded-full shrink-0"
                                    style={{ backgroundColor: layer.color || "#94a3b8" }}
                                  />
                                  <span className="max-w-[96px] truncate">{layer.name}</span>
                                  <span className="font-mono text-[9px] opacity-75">{cnt}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}

                    {!readOnly && (
                      <div className="pt-2 border-t border-slate-800">
                        <button
                          type="button"
                          onClick={() => {
                            updateSelectedView((v) => ({ ...v, partStatus: "done" }));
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
                      中央キャンバスで線分をクリックすると通り芯の採用と除外を切替できます。下の欄で通り芯ラベル（X1, Y1 等）を編集してください。
                    </div>

                    <div
                      data-testid="extractor-grid-list"
                      className="space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-[10px] font-bold text-slate-400">
                        <span>通り芯一覧</span>
                        <span className="font-mono text-cyan-300">
                          {partSummaries.get(selectedView.id)?.gridCount ?? 0}本
                        </span>
                      </div>

                      {allGridCandidatesForSelected.filter((g) => !gridExcludedSet.has(g.id))
                        .length === 0 ? (
                        <div className="rounded-lg border border-dashed border-slate-700 p-2.5 text-[10px] text-slate-400">
                          有効な通り芯がありません。キャンバス上の線分をクリックして採用してください。
                        </div>
                      ) : (
                        allGridCandidatesForSelected
                          .filter((g) => !gridExcludedSet.has(g.id))
                          .map((g) => {
                            const orientLabel =
                              g.orientation === "vertical"
                                ? "縦"
                                : g.orientation === "horizontal"
                                  ? "横"
                                  : "斜";
                            const currentLabel =
                              selectedView.gridLabels?.[g.id] ?? g.label;
                            return (
                              <div
                                key={g.id}
                                className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/70 px-2 py-1.5"
                              >
                                <span className="shrink-0 rounded bg-cyan-950 border border-cyan-700/70 px-1.5 py-0.5 text-[9px] font-bold text-cyan-300">
                                  {orientLabel}
                                </span>
                                <input
                                  type="text"
                                  data-testid={`grid-label-input-${g.id}`}
                                  disabled={readOnly}
                                  value={currentLabel}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    updateSelectedView((v) => ({
                                      ...v,
                                      gridLabels: {
                                        ...(v.gridLabels || {}),
                                        [g.id]: val,
                                      },
                                    }));
                                  }}
                                  className="flex-1 min-w-0 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] font-bold text-cyan-200 focus:outline-none focus:border-cyan-400"
                                />
                                {!readOnly && (
                                  <button
                                    type="button"
                                    onClick={() => excludeIdsFromSelected([g.id])}
                                    className="rounded p-0.5 text-slate-400 hover:text-rose-400 hover:bg-rose-950/50"
                                    title="通り芯から除外"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            );
                          })
                      )}
                    </div>

                    {/* Excluded grid lines restore section */}
                    {(selectedView.gridExcludedIds?.length || 0) > 0 && (
                      <div className="space-y-1 pt-2 border-t border-slate-800">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-slate-400 font-bold">
                            除外中の通り芯 ({selectedView.gridExcludedIds!.length})
                          </span>
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() => {
                                pushUndoSnapshot(selectedView);
                                updateSelectedView((v) => {
                                  const rest = { ...v };
                                  delete rest.gridExcludedIds;
                                  return rest;
                                });
                              }}
                              className="text-sky-300 hover:underline"
                            >
                              すべて復元
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {selectedView.gridExcludedIds!.map((gid) => (
                            <button
                              key={gid}
                              type="button"
                              disabled={readOnly}
                              onClick={() => {
                                pushUndoSnapshot(selectedView);
                                updateSelectedView((v) => {
                                  const next = (v.gridExcludedIds || []).filter((x) => x !== gid);
                                  const rest = { ...v };
                                  if (next.length > 0) rest.gridExcludedIds = next;
                                  else delete rest.gridExcludedIds;
                                  return rest;
                                });
                              }}
                              className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300 hover:border-cyan-500"
                            >
                              {gid} 復元
                            </button>
                          ))}
                        </div>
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
                            updateSelectedView((v) => ({ ...v, partStatus: "done" }));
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

      {/* Centered Modal: Part Metadata Edit */}
      {editingMetaId && metaDraft && (
        <div
          data-testid="part-meta-edit-modal"
          onClick={() => {
            setEditingMetaId(null);
            setMetaDraft(null);
          }}
          className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={commitMetaEditModal}
            className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-4 space-y-3 text-xs text-slate-100 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-white">モデルパーツ情報編集</h3>
              <button
                type="button"
                onClick={() => {
                  setEditingMetaId(null);
                  setMetaDraft(null);
                }}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] text-slate-400">パーツ名</span>
              <input
                autoFocus
                required
                value={metaDraft.label}
                onChange={(e) => setMetaDraft({ ...metaDraft, label: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">種別</span>
                <select
                  value={metaDraft.kind}
                  onChange={(e) =>
                    setMetaDraft({ ...metaDraft, kind: e.target.value as DrawingViewKind })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2 py-1.5 text-xs"
                >
                  {DRAWING_VIEW_KIND_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">区分</span>
                <select
                  value={metaDraft.discipline}
                  onChange={(e) =>
                    setMetaDraft({
                      ...metaDraft,
                      discipline: e.target.value as DrawingDiscipline,
                    })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2 py-1.5 text-xs"
                >
                  {DISCIPLINE_OPTIONS.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] text-slate-400">作業ステータス</span>
              <select
                value={metaDraft.partStatus}
                onChange={(e) =>
                  setMetaDraft({
                    ...metaDraft,
                    partStatus: e.target.value as ModelPartStatus,
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2 py-1.5 text-xs"
              >
                <option value="cropping">範囲指定中</option>
                <option value="selecting">選別中</option>
                <option value="done">完了</option>
              </select>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setEditingMetaId(null);
                  setMetaDraft(null);
                }}
                className="rounded-lg bg-slate-800 hover:bg-slate-700 px-3 py-1.5 font-semibold text-slate-200"
              >
                キャンセル
              </button>
              <button
                type="submit"
                className="rounded-lg bg-sky-600 hover:bg-sky-500 px-3 py-1.5 font-bold text-white"
              >
                更新する
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
