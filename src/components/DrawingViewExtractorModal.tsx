"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Check,
  Crop,
  Eraser,
  Hand,
  LayoutGrid,
  MousePointer2,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Tag,
  Trash2,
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

type RightTab = "design" | "grid";
type CanvasToolMode = "pan" | "crop_new" | "crop_edit" | "cleanup_select";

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
  const [rightTab, setRightTab] = useState<RightTab>("design");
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
    return (drawing.drawingViews && drawing.drawingViews[0]?.id) || null;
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
    return drawing.drawingViews && drawing.drawingViews.length > 0 ? "pan" : "crop_new";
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
    | null
  >(null);
  const [dragRectWorld, setDragRectWorld] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [pickedEntity, setPickedEntity] = useState<{
    info: PickedEntityInfo;
    sx: number;
    sy: number;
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

  // Dimmed entities depend on active right-pane tab!
  const dimEntityIds = useMemo(() => {
    const out = new Set<string>();
    if (!drawing.cadData) return out;

    if (selectedView && rightTab === "grid") {
      // Grid tab: ONLY active grid axes / promoted grid entities stay bright; everything else dimmed
      for (const ent of drawing.cadData.entities) {
        if (ent.type === "text" || ent.type === "leader" || ent.type === "cloud" || ent.type === "hatch") {
          continue;
        }
        const cat = classifyEntityWithContext(ent, layerMap, nonStructAnalysis);
        const isGridCandidate =
          (cat === "gridAxis" || promotedGridSet.has(ent.id)) &&
          cat !== "hatching" &&
          !gridExcludedSet.has(ent.id) &&
          !manualExcludedSet.has(ent.id);
        if (!isGridCandidate) {
          out.add(ent.id);
        }
      }
      return out;
    }

    if (selectedViewStats) {
      return selectedViewStats.excludedEntityIds;
    }
    nonStructAnalysis.sheetFrameIds.forEach((id) => out.add(id));
    nonStructAnalysis.symbolBoxIds.forEach((id) => out.add(id));
    nonStructAnalysis.crossDiagIds.forEach((id) => out.add(id));
    nonStructAnalysis.hatchingIds.forEach((id) => out.add(id));
    return out;
  }, [
    drawing.cadData,
    selectedView,
    selectedViewStats,
    rightTab,
    layerMap,
    nonStructAnalysis,
    promotedGridSet,
    gridExcludedSet,
    manualExcludedSet,
  ]);

  const displayCadData = useMemo(() => {
    if (!drawing.cadData) return drawing.cadData;
    const cropIds =
      cleanupMode && selectedView
        ? new Set(findEntitiesInWorldRect(drawing.cadData, selectedView.cropBounds))
        : null;

    if (!cropIds && manualExcludedSet.size === 0 && dimEntityIds.size === 0) {
      return drawing.cadData;
    }
    return {
      ...drawing.cadData,
      entities: drawing.cadData.entities
        .filter((ent) => {
          if (cleanupMode && selectedView) {
            if (manualExcludedSet.has(ent.id)) return false;
            if (cropIds && ent.type !== "text" && !cropIds.has(ent.id)) return false;
            if (ent.type === "text") {
              const b = selectedView.cropBounds;
              const minX = Math.min(b.x, b.x + b.width);
              const maxX = Math.max(b.x, b.x + b.width);
              const minY = Math.min(b.y, b.y + b.height);
              const maxY = Math.max(b.y, b.y + b.height);
              if (
                ent.position.x < minX ||
                ent.position.x > maxX ||
                ent.position.y < minY ||
                ent.position.y > maxY
              ) {
                return false;
              }
            }
          }
          return true;
        })
        .map((ent) => {
          if (rightTab === "grid" && selectedView && !dimEntityIds.has(ent.id) && ent.type !== "text") {
            return { ...ent, color: "#22d3ee" };
          }
          if (dimEntityIds.has(ent.id)) {
            return { ...ent, color: "#334155" };
          }
          return ent;
        }),
    };
  }, [drawing.cadData, cleanupMode, selectedView, manualExcludedSet, dimEntityIds, rightTab]);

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

  // Live 3D preview scene
  const previewScene = useMemo(() => {
    const synthDrawing: ModelDrawingInput = {
      ...drawing,
      drawingViews: views,
    };
    return build25DScene([synthDrawing], ALL_DISCIPLINES, new Set());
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

    if (cleanupSelectedIds.size > 0) {
      cleanupSelectedIds.forEach((id) => {
        drawHighlightEntity(id, rightTab === "grid" ? "#22d3ee" : "#fb7185", 3.2);
      });
    }
    if (pickedEntity) {
      drawHighlightEntity(pickedEntity.info.entityId, "#f472b6", 3);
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
        setCleanupSelectedIds(new Set());
        setPickedEntity(null);
        return;
      }
      if (workspaceMode !== "crop" || isEditable(document.activeElement)) return;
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
    const ds = dragStateRef.current;
    if (!ds) return;
    if (ds.kind === "pan") {
      const dx = e.clientX - ds.startX;
      const dy = e.clientY - ds.startY;
      if (!ds.moved && Math.hypot(dx, dy) > 4) ds.moved = true;
      if (ds.moved) {
        setVp((prev) => ({ ...prev, panX: ds.origPanX + dx, panY: ds.origPanY + dy }));
      }
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const worldPt = screenToWorld({ x: e.clientX - rect.left, y: e.clientY - rect.top }, vp);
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

    if (ds.kind === "pan") {
      if (!ds.moved && e.button === 0) {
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
        if (hit && !manualExcludedSet.has(hit.entityId)) {
          setCleanupSelectedIds((prev) => {
            const next = e.shiftKey ? new Set(prev) : new Set<string>();
            if (e.shiftKey && next.has(hit.entityId)) next.delete(hit.entityId);
            else next.add(hit.entityId);
            return next;
          });
          setPickedEntity({ info: hit, sx, sy });
        } else {
          if (!e.shiftKey) setCleanupSelectedIds(new Set());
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

    if (toolMode === "crop_edit" && selectedView) {
      updateSelectedView((v) => ({
        ...v,
        cropBounds: bounds,
        partStatus: v.partStatus === "done" ? "done" : "selecting",
      }));
      setCleanupMode(true);
      setToolMode("cleanup_select");
      setVp(computeFitCropVp(canvasSize.w, canvasSize.h, bounds));
      setNotice(`「${selectedView.label}」の範囲を更新し、選別画面へ切り替えました。`);
      return;
    }

    // Create new model part & auto-enter zoomed selection mode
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
    setCleanupSelectedIds(new Set());
    setPickedEntity(null);
    setCleanupMode(true);
    setRightTab("design");
    setToolMode("cleanup_select");
    setVp(computeFitCropVp(canvasSize.w, canvasSize.h, bounds));
    setNotice(
      `パーツ「${created.label}」を切り出しました。右ペインの「設計実線」「通り芯」タブで選別してください。`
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
    setCleanupMode(false);
    setCleanupSelectedIds(new Set());
    setPickedEntity(null);
    setToolMode("crop_new");
    setVp(computeFitBoundsVp(canvasSize.w, canvasSize.h, computeDocBounds(drawing)));
    setNotice("元図面上でドラッグして新しいモデルパーツの範囲を切り出してください。");
  };

  const cursorClass = isPanning
    ? "cursor-grabbing"
    : toolMode === "pan" || spacePressed
      ? "cursor-grab"
      : "cursor-cell";

  const guideText =
    toolMode === "crop_new"
      ? "範囲指定中: 元図面を左ドラッグして新しいモデルパーツを切り出します"
      : toolMode === "crop_edit"
        ? "範囲再指定: 左ドラッグで選択中パーツの範囲を更新します"
        : toolMode === "cleanup_select"
          ? rightTab === "grid"
            ? `通り芯選別: 1クリックで通り芯の採用/除外、範囲選択で一括除外 | 選択中 ${cleanupSelectedIds.size}件`
            : `設計実線選別: 1クリックまたは範囲囲みで不要線を選択し Delete/除外 | 選択中 ${cleanupSelectedIds.size}件`
          : "移動モード: 左ドラッグで移動 | ホイール拡大縮小 | 1クリックで同属性切替";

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
              <span>モデルパーツ編集</span>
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
              setWorkspaceMode("crop");
              setCleanupMode(true);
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
                      中央の元図面をドラッグして必要な範囲を切り出してください。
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
                          setCleanupSelectedIds(new Set());
                          setPickedEntity(null);
                          setCleanupMode(true);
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
                    onClick={() => setToolMode("pan")}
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

                {pickedEntity && (
                  <div
                    data-testid="extractor-attr-popover"
                    style={{
                      left: `${Math.max(8, Math.min(canvasSize.w - 252, pickedEntity.sx + 12))}px`,
                      top: `${Math.max(8, Math.min(canvasSize.h - 210, pickedEntity.sy + 12))}px`,
                    }}
                    className="absolute z-20 w-[240px] rounded-xl border border-fuchsia-500/80 bg-slate-900/95 p-2.5 shadow-2xl text-[11px] space-y-2 backdrop-blur-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-bold text-fuchsia-300">
                          {CATEGORY_LABELS[pickedEntity.info.category]}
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
                        onClick={() => setPickedEntity(null)}
                        className="rounded p-0.5 text-slate-400 hover:text-white shrink-0"
                        title="閉じる"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {selectedView && !readOnly ? (() => {
                      const colorExcluded = selectedViewFilter.excludedColors.includes(
                        normalizeColorKey(pickedEntity.info.color)
                      );
                      const layerExcluded = selectedViewFilter.excludedLayerIds.includes(
                        pickedEntity.info.layerId
                      );
                      const styleExcluded = selectedViewFilter.excludedLineStyles.includes(
                        pickedEntity.info.lineStyle.toLowerCase()
                      );
                      const isCurrentlyGrid =
                        (pickedEntity.info.category === "gridAxis" ||
                          promotedGridSet.has(pickedEntity.info.entityId)) &&
                        !gridExcludedSet.has(pickedEntity.info.entityId);

                      return (
                        <div className="flex flex-col gap-1">
                          {rightTab === "grid" ? (
                            <button
                              type="button"
                              data-testid="grid-toggle-promote"
                              onClick={() => togglePromoteGridEntity(pickedEntity.info.entityId)}
                              className={`w-full rounded-md px-2 py-1 text-left font-bold text-white transition ${
                                isCurrentlyGrid
                                  ? "bg-rose-600 hover:bg-rose-500"
                                  : "bg-cyan-600 hover:bg-cyan-500"
                              }`}
                            >
                              {isCurrentlyGrid ? "通り芯から除外" : "通り芯として採用"}
                            </button>
                          ) : (
                            !manualExcludedSet.has(pickedEntity.info.entityId) && (
                              <button
                                type="button"
                                data-testid="cleanup-popover-exclude-one"
                                onClick={() => excludeIdsFromSelected([pickedEntity.info.entityId])}
                                className="w-full rounded-md bg-rose-600 hover:bg-rose-500 px-2 py-1 text-left font-bold text-white transition"
                              >
                                この要素を個別除外 (Delete)
                              </button>
                            )
                          )}
                          <button
                            type="button"
                            data-testid="attr-toggle-color"
                            onClick={() =>
                              toggleSelectedAttrFilter(
                                "excludedColors",
                                pickedEntity.info.color,
                                `色 ${pickedEntity.info.color}`
                              )
                            }
                            className={`w-full rounded-md px-2 py-1 text-left font-bold transition ${
                              colorExcluded
                                ? "bg-emerald-700 hover:bg-emerald-600 text-white"
                                : "bg-slate-800 hover:bg-rose-900 border border-slate-700 text-slate-100"
                            }`}
                          >
                            {colorExcluded ? "同じ色を採用" : "同じ色を一括除外"}
                          </button>
                          <button
                            type="button"
                            data-testid="attr-toggle-layer"
                            onClick={() =>
                              toggleSelectedAttrFilter(
                                "excludedLayerIds",
                                pickedEntity.info.layerId,
                                `レイヤー「${pickedEntity.info.layerName}」`
                              )
                            }
                            className={`w-full rounded-md px-2 py-1 text-left font-bold transition ${
                              layerExcluded
                                ? "bg-emerald-700 hover:bg-emerald-600 text-white"
                                : "bg-slate-800 hover:bg-rose-900 border border-slate-700 text-slate-100"
                            }`}
                          >
                            {layerExcluded ? "同じレイヤーを採用" : "同じレイヤーを一括除外"}
                          </button>
                          <button
                            type="button"
                            data-testid="attr-toggle-style"
                            onClick={() =>
                              toggleSelectedAttrFilter(
                                "excludedLineStyles",
                                pickedEntity.info.lineStyle,
                                `線種「${LINE_STYLE_LABELS[pickedEntity.info.lineStyle] || pickedEntity.info.lineStyle}」`
                              )
                            }
                            className={`w-full rounded-md px-2 py-1 text-left font-bold transition ${
                              styleExcluded
                                ? "bg-emerald-700 hover:bg-emerald-600 text-white"
                                : "bg-slate-800 hover:bg-rose-900 border border-slate-700 text-slate-100"
                            }`}
                          >
                            {styleExcluded ? "同じ線種を採用" : "同じ線種を一括除外"}
                          </button>
                        </div>
                      );
                    })() : (
                      <div className="text-[10px] text-amber-300">
                        左ペインからモデルパーツを選択してください。
                      </div>
                    )}
                  </div>
                )}

                <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-slate-900/85 border border-slate-700 px-2.5 py-1 text-[10px] text-slate-300">
                  {guideText}
                </div>
              </div>
            </div>

            {/* RIGHT PANE: Slim 2-Tab Operations Panel (設計実線 / 通り芯) */}
            <aside
              data-testid="extractor-right-ops-pane"
              className="w-[264px] shrink-0 border-l border-slate-800 bg-slate-900 flex flex-col min-h-0 text-xs"
            >
              <div className="shrink-0 grid grid-cols-2 border-b border-slate-800 font-bold text-[11px]">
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
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
                {!selectedView ? (
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    左ペインでモデルパーツを選択するか、中央の元図面をドラッグしてパーツを切り出してください。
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

                    <div className="pt-2 border-t border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setRightTab("grid");
                          setCleanupSelectedIds(new Set());
                          setPickedEntity(null);
                        }}
                        className="w-full inline-flex items-center justify-center gap-1 rounded-lg bg-cyan-700 hover:bg-cyan-600 px-3 py-1.5 text-[11px] font-bold text-white"
                      >
                        <span>設計実線を確定して通り芯へ</span>
                      </button>
                    </div>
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
                      <div className="pt-2 border-t border-slate-800">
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
