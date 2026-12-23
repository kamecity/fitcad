"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Crosshair,
  Crop,
  Eraser,
  Hand,
  LayoutGrid,
  MousePointer2,
  Plus,
  RotateCcw,
  Ruler,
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
  type DrawingDiscipline,
  type ModelDrawingInput,
} from "@/lib/cad/model-25d";
import {
  analyzeNonStructuralEntities,
  computeScaleCalibrationFactor,
  computeTwoPointCalibration,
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
  VIEW_SCALE_PRESETS,
  type DrawingViewCropBounds,
  type DrawingViewDefinition,
  type DrawingViewEntityFilter,
  type DrawingViewKind,
  type ExtractedEntityCategory,
  type PickedEntityInfo,
  type SectionOrientationAxis,
} from "@/lib/cad/drawing-views";
import { resolvePartCanvasPosition } from "@/lib/cad/premodel-layout";
import { PreModelLayoutCanvas } from "@/components/PreModelLayoutCanvas";
import {
  renderCadBaseScene,
  screenToWorld,
  worldToScreen,
  type ViewportTransform,
} from "@/lib/cad/renderer";
import { computeFitCamera3D, type Camera3D } from "@/lib/cad/model-viewer-3d";
import { ModelViewer3DCanvas } from "@/components/ModelViewer3DCanvas";

type StepNo = 1 | 2 | 3;
type CanvasToolMode =
  | "pan"
  | "crop_new"
  | "crop_edit"
  | "cleanup_select"
  | "calibrate_2pt"
  | "pick_anchor";

const CATEGORY_LABELS: Record<ExtractedEntityCategory, string> = {
  design: "設計実線",
  dashed: "破線 / 点線",
  dimension: "寸法線",
  gridAxis: "通り芯",
  sheetFrame: "図面枠 / 欄外",
  symbolBox: "符号枠 / 記号",
  crossDiag: "対角線（×）",
  annotation: "注記",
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

  const [step, setStep] = useState<StepNo>(1);
  const [workspaceMode, setWorkspaceMode] = useState<"crop" | "premodel" | "3d">("crop");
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
  const [cleanupSelectedIds, setCleanupSelectedIds] = useState<Set<string>>(new Set());
  const [showRestorePanel, setShowRestorePanel] = useState(false);
  const [undoStack, setUndoStack] = useState<
    Record<
      string,
      { excludedEntityIds: string[]; entityFilter: DrawingViewEntityFilter }[]
    >
  >({});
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
  const [isPanning, setIsPanning] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);
  const spacePanRef = useRef(false);
  const [show3DLabels, setShow3DLabels] = useState(true);
  const [newViewKind, setNewViewKind] = useState<DrawingViewKind>("plan");
  const [newViewLabel, setNewViewLabel] = useState("基礎伏図");
  const [newViewDiscipline, setNewViewDiscipline] =
    useState<DrawingDiscipline>("GROUND");

  // Two-point calibration state
  const [calPt1, setCalPt1] = useState<{ x: number; y: number } | null>(null);
  const [calPt2, setCalPt2] = useState<{ x: number; y: number } | null>(null);
  const [calActualMm, setCalActualMm] = useState("2000");

  // 2D canvas transform & interaction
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
  const [show3DPreview, setShow3DPreview] = useState(true);

  const selectedView = useMemo(
    () => views.find((v) => v.id === selectedViewId) || null,
    [views, selectedViewId]
  );

  const selectedViewFilter = useMemo<DrawingViewEntityFilter>(
    () => normalizeEntityFilter(selectedView?.entityFilter),
    [selectedView]
  );

  const selectedViewStats = useMemo(() => {
    if (!selectedView) return null;
    return extractCroppedSegmentsAndCircles(
      drawing.cadData,
      selectedView.cropBounds,
      {
        filter: selectedView.entityFilter,
        excludedEntityIds: selectedView.excludedEntityIds,
      }
    );
  }, [drawing.cadData, selectedView]);

  const manualExcludedSet = useMemo(
    () => new Set(selectedView?.excludedEntityIds || []),
    [selectedView]
  );

  const dimEntityIds = useMemo(() => {
    if (selectedViewStats) return selectedViewStats.excludedEntityIds;
    const ns = analyzeNonStructuralEntities(drawing.cadData);
    const out = new Set<string>();
    ns.sheetFrameIds.forEach((id) => out.add(id));
    ns.symbolBoxIds.forEach((id) => out.add(id));
    ns.crossDiagIds.forEach((id) => out.add(id));
    return out;
  }, [drawing.cadData, selectedViewStats]);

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
        .map((ent) =>
          dimEntityIds.has(ent.id) ? { ...ent, color: "#334155" } : ent
        ),
    };
  }, [drawing.cadData, cleanupMode, selectedView, manualExcludedSet, dimEntityIds]);

  const computeFitBoundsVp = useCallback(
    (w: number, h: number, b: { minX: number; maxX: number; minY: number; maxY: number }): ViewportTransform => {
      const spanX = Math.max(100, b.maxX - b.minX);
      const spanY = Math.max(100, b.maxY - b.minY);
      const pad = 34;
      const availW = Math.max(120, w - pad * 2);
      const availH = Math.max(120, h - pad * 2);
      const zoom = Math.max(0.0005, Math.min(availW / spanX, availH / spanY));
      const cx = (b.minX + b.maxX) / 2;
      const cy = (b.minY + b.maxY) / 2;
      return {
        zoom,
        panX: w / 2 - cx * zoom,
        panY: h / 2 + cy * zoom,
      };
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

  const autoFittedRef = useRef(false);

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

  // Build live 3D synthesis preview from current views draft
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

  // Draw 2D canvas + crop boxes + calibration line + anchor markers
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

    // Highlight selected entities (picked or box-selected for cleanup)
    const drawHighlightEntity = (
      targetId: string,
      strokeCol: string,
      lw: number
    ) => {
      const target = drawing.cadData?.entities.find((ent) => ent.id === targetId);
      if (!target) return;
      ctx.save();
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = lw;
      if (
        target.type === "line" ||
        target.type === "gridAxis" ||
        target.type === "dimension"
      ) {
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
        ctx.arc(
          c.x,
          c.y,
          Math.max(2, target.radius * vp.zoom),
          -target.endAngle,
          -target.startAngle
        );
        ctx.stroke();
      }
      ctx.restore();
    };

    if (cleanupSelectedIds.size > 0) {
      cleanupSelectedIds.forEach((id) => {
        drawHighlightEntity(id, "#fb7185", 3.2);
      });
    }
    if (pickedEntity) {
      drawHighlightEntity(pickedEntity.info.entityId, "#f472b6", 3);
    }

    // Draw saved/draft view crop rectangles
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
      ctx.fillStyle = isSelected ? `${meta.color}28` : `${meta.color}14`;
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = isSelected ? 2.4 : 1.4;
      if (!isSelected) ctx.setLineDash([6, 4]);
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.setLineDash([]);

      // Header badge
      const tag = `${v.label} [${meta.label} 1/${v.scale.scaleDenominator}]`;
      ctx.font = "bold 11px sans-serif";
      const tw = ctx.measureText(tag).width + 10;
      ctx.fillStyle = meta.color;
      ctx.fillRect(rx, Math.max(0, ry - 20), tw, 18);
      ctx.fillStyle = "#0f172a";
      ctx.fillText(tag, rx + 5, Math.max(13, ry - 7));

      // Anchor crosshair marker
      const anchorWorld =
        v.kind === "plan"
          ? v.planAnchor
            ? { x: v.planAnchor.x, y: v.planAnchor.y }
            : null
          : v.sectionAnchor
            ? { x: v.sectionAnchor.x, y: v.sectionAnchor.y }
            : null;
      if (anchorWorld) {
        const sp = worldToScreen(anchorWorld, vp);
        ctx.strokeStyle = "#f97316";
        ctx.fillStyle = "#f97316";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sp.x - 10, sp.y);
        ctx.lineTo(sp.x + 10, sp.y);
        ctx.moveTo(sp.x, sp.y - 10);
        ctx.lineTo(sp.x, sp.y + 10);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 4, 0, Math.PI * 2);
        ctx.fill();
        const aLabel =
          v.kind === "plan"
            ? `${v.planAnchor?.gridLabelX || "X1"}-${v.planAnchor?.gridLabelY || "Y1"}`
            : `${v.sectionAnchor?.gridLabel || "X1"} ${v.sectionAnchor?.levelLabel || "GL"}=${v.sectionAnchor?.elevationMm ?? 0}`;
        ctx.font = "bold 10px sans-serif";
        ctx.fillStyle = "#fb923c";
        ctx.fillText(aLabel, sp.x + 10, sp.y - 6);
      }
      ctx.restore();
    }

    // Active drag rectangle preview
    if (dragRectWorld) {
      const p1 = worldToScreen({ x: dragRectWorld.x, y: dragRectWorld.y + dragRectWorld.height }, vp);
      const p2 = worldToScreen({ x: dragRectWorld.x + dragRectWorld.width, y: dragRectWorld.y }, vp);
      const rx = Math.min(p1.x, p2.x);
      const ry = Math.min(p1.y, p2.y);
      const rw = Math.abs(p2.x - p1.x);
      const rh = Math.abs(p2.y - p1.y);
      ctx.save();
      if (toolMode === "cleanup_select") {
        ctx.fillStyle = "rgba(251, 113, 133, 0.16)";
        ctx.strokeStyle = "#fb7185";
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

    // Two-point calibration markers
    const drawCalPts = calPt1 ? [calPt1, ...(calPt2 ? [calPt2] : [])] : [];
    if (drawCalPts.length > 0) {
      ctx.save();
      ctx.strokeStyle = "#22c55e";
      ctx.fillStyle = "#22c55e";
      ctx.lineWidth = 2;
      if (calPt1 && calPt2) {
        const s1 = worldToScreen(calPt1, vp);
        const s2 = worldToScreen(calPt2, vp);
        ctx.beginPath();
        ctx.moveTo(s1.x, s1.y);
        ctx.lineTo(s2.x, s2.y);
        ctx.stroke();
      }
      drawCalPts.forEach((pt, idx) => {
        const sp = worldToScreen(pt, vp);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = "bold 11px sans-serif";
        ctx.fillStyle = "#86efac";
        ctx.fillText(`P${idx + 1}`, sp.x + 8, sp.y - 6);
      });
      ctx.restore();
    }
  }, [displayCadData, drawing.cadData, pickedEntity, cleanupSelectedIds, toolMode, vp, canvasSize, views, selectedViewId, dragRectWorld, calPt1, calPt2]);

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
    const snap = {
      excludedEntityIds: [...(view.excludedEntityIds || [])],
      entityFilter: normalizeEntityFilter(view.entityFilter),
    };
    setUndoStack((prev) => {
      const list = prev[view.id] || [];
      return {
        ...prev,
        [view.id]: [...list.slice(-24), snap],
      };
    });
  }, []);

  const excludeIdsFromSelected = useCallback(
    (ids: Iterable<string>) => {
      if (!selectedView || readOnly) return;
      const toAdd = Array.from(ids).filter(Boolean);
      if (toAdd.length === 0) return;
      pushUndoSnapshot(selectedView);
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
        excludedEntityIds: Array.from(nextSet),
      }));
      setCleanupSelectedIds(new Set());
      setPickedEntity(null);
      setNotice(`${added}件の要素をパーツから除外しました（元に戻すで復元できます）。`);
    },
    [selectedView, readOnly, pushUndoSnapshot, updateSelectedView]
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
      ...(last.excludedEntityIds.length > 0
        ? { excludedEntityIds: last.excludedEntityIds }
        : { excludedEntityIds: undefined }),
    }));
    setCleanupSelectedIds(new Set());
    setPickedEntity(null);
    setNotice("直前の除外操作を元に戻しました。");
  }, [selectedView, readOnly, undoStack, updateSelectedView]);

  const restoreManualEntity = useCallback(
    (entityId: string) => {
      if (!selectedView || readOnly) return;
      pushUndoSnapshot(selectedView);
      const nextList = (selectedView.excludedEntityIds || []).filter(
        (id) => id !== entityId
      );
      updateSelectedView((v) => {
        const rest = { ...v };
        if (nextList.length > 0) rest.excludedEntityIds = nextList;
        else delete rest.excludedEntityIds;
        return rest;
      });
      setNotice("1件の要素をパーツへ復元しました。");
    },
    [selectedView, readOnly, pushUndoSnapshot, updateSelectedView]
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
  }, [selectedView, readOnly, pushUndoSnapshot, updateSelectedView]);

  const currentUndoCount = selectedView ? (undoStack[selectedView.id]?.length || 0) : 0;

  // Cleanup keyboard shortcuts: Delete/Backspace to exclude, Ctrl+Z to undo, Escape to clear selection
  useEffect(() => {
    const isEditable = (el: Element | null) => {
      if (!el) return false;
      const tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (workspaceMode !== "crop" || isEditable(document.activeElement)) return;
      if (e.key === "Escape") {
        setCleanupSelectedIds(new Set());
        setPickedEntity(null);
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && cleanupSelectedIds.size > 0 && !readOnly) {
        e.preventDefault();
        excludeIdsFromSelected(cleanupSelectedIds);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey && currentUndoCount > 0 && !readOnly) {
        e.preventDefault();
        handleUndoCleanup();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [workspaceMode, cleanupSelectedIds, currentUndoCount, readOnly, excludeIdsFromSelected, handleUndoCleanup]);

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
          entityFilter: {
            ...cur,
            [field]: Array.from(nextSet),
          },
        };
      });
      setNotice(
        restored
          ? `${label} を抽出対象に復元しました。`
          : `${label} を一括除外しました。`
      );
    },
    [selectedView, readOnly, pushUndoSnapshot, updateSelectedView]
  );

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const worldPt = screenToWorld({ x: sx, y: sy }, vp);

    // Right, middle button, pan mode, or Space+drag always pans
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
      return;
    }

    if (toolMode === "calibrate_2pt") {
      if (!calPt1 || (calPt1 && calPt2)) {
        setCalPt1(worldPt);
        setCalPt2(null);
        setNotice("2点目をクリックして計測区間を確定してください。");
      } else {
        setCalPt2(worldPt);
        const dist = Math.hypot(worldPt.x - calPt1.x, worldPt.y - calPt1.y);
        setNotice(
          `2点間距離を計測しました（${dist.toFixed(1)} 図面単位）。実寸(mm)を入力して「係数を適用」を押してください。`
        );
      }
      return;
    }

    if (toolMode === "pick_anchor" && selectedView) {
      updateSelectedView((v) =>
        v.kind === "plan"
          ? {
              ...v,
              planAnchor: {
                ...(v.planAnchor || {
                  gridLabelX: "X1",
                  gridLabelY: "Y1",
                  elevationMm: -500,
                  extrusionHeightMm: 500,
                }),
                x: Math.round(worldPt.x * 10) / 10,
                y: Math.round(worldPt.y * 10) / 10,
              },
            }
          : {
              ...v,
              sectionAnchor: {
                ...(v.sectionAnchor || {
                  gridLabel: "X1",
                  levelLabel: "GL",
                  elevationMm: 0,
                  orientationAxis: "X" as SectionOrientationAxis,
                  planeOffsetMm: 0,
                }),
                x: Math.round(worldPt.x * 10) / 10,
                y: Math.round(worldPt.y * 10) / 10,
              },
            }
      );
      setNotice(
        `基準点を指定しました（X=${Math.round(worldPt.x)}, Y=${Math.round(worldPt.y)}）。`
      );
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ds = dragStateRef.current;
    if (!ds) return;
    if (ds.kind === "pan") {
      const dx = e.clientX - ds.startX;
      const dy = e.clientY - ds.startY;
      if (!ds.moved && Math.hypot(dx, dy) > 4) {
        ds.moved = true;
      }
      if (ds.moved) {
        setVp((prev) => ({
          ...prev,
          panX: ds.origPanX + dx,
          panY: ds.origPanY + dy,
        }));
      }
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const worldPt = screenToWorld(
      { x: e.clientX - rect.left, y: e.clientY - rect.top },
      vp
    );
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
      if (!ds.moved && e.button === 0 && toolMode === "pan") {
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
          if (!selectedView) {
            setNotice("線分を選択しました。先にモデルパーツを選択すると同属性の一括除外が使えます。");
          }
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
        // Short left-click: pick single nearest entity + open attribute popover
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
        // Drag box selection inside crop bounds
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
            `${rawHits.length}件を選択中。「除外」ボタンまたは Delete キーで消去できます。`
          );
        }
      }
      return;
    }

    if (bounds.width < 10 || bounds.height < 10) return;

    if (toolMode === "crop_edit" && selectedView) {
      updateSelectedView((v) => ({ ...v, cropBounds: bounds }));
      setNotice(`「${selectedView.label}」の切り出し範囲を更新しました。`);
      return;
    }

    const nextIdx = views.length + 1;
    const label =
      newViewLabel.trim() ||
      (newViewKind === "plan"
        ? `伏図 ${nextIdx}`
        : newViewKind === "section"
          ? `断面図 ${nextIdx}`
          : `詳細図 ${nextIdx}`);
    const defaultDenom = newViewKind === "plan" ? defaultSheetDenom : Math.max(20, Math.round(defaultSheetDenom / 2));
    const created: DrawingViewDefinition = {
      id: makeViewId(),
      label,
      sourceDrawingId: drawing.id,
      kind: newViewKind,
      discipline: newViewDiscipline,
      cropBounds: bounds,
      scale: {
        scaleDenominator: defaultDenom,
        sourceSheetScaleDenominator: defaultSheetDenom,
        calibrationFactor: computeScaleCalibrationFactor(defaultDenom, defaultSheetDenom),
        calibrationMode: "scale",
      },
      entityFilter: {
        ...DEFAULT_VIEW_ENTITY_FILTER,
        excludedLayerIds: [],
        excludedColors: [],
        excludedLineStyles: [],
      },
      ...(newViewKind === "plan"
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
    setToolMode("cleanup_select");
    setVp(computeFitCropVp(canvasSize.w, canvasSize.h, bounds));
    setNewViewLabel(
      newViewKind === "plan" ? `A-A断面` : `基礎伏図 ${nextIdx + 1}`
    );
    setNotice(
      `モデルパーツ「${created.label}」を切り出しました。拡大画面で不要な線分をクリックまたはドラッグ囲みで選択し、除外してください。`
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

  const handleApplyTwoPointCalibration = () => {
    if (!selectedView || !calPt1 || !calPt2) return;
    const actual = Number(calActualMm);
    if (!Number.isFinite(actual) || actual <= 0) {
      setNotice("実寸(mm)は正の数値を入力してください。");
      return;
    }
    const res = computeTwoPointCalibration(
      calPt1,
      calPt2,
      actual,
      selectedView.scale.sourceSheetScaleDenominator
    );
    updateSelectedView((v) => ({
      ...v,
      scale: {
        ...v.scale,
        calibrationMode: "two_point",
        calibrationFactor: Math.round(res.calibrationFactor * 10000) / 10000,
        scaleDenominator: res.inferredScaleDenominator,
        twoPoint: {
          p1: calPt1,
          p2: calPt2,
          measuredDist: Math.round(res.measuredDist * 10) / 10,
          actualMm: actual,
        },
      },
    }));
    setNotice(
      `2点校正を適用しました（係数=${res.calibrationFactor.toFixed(4)} / 推定縮尺 1/${res.inferredScaleDenominator}）。`
    );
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
        setNotice(json.error || "ビュー定義の保存に失敗しました。");
        return;
      }
      const saved = json.drawingViews || views;
      setViews(saved);
      onSaved(drawing.id, saved);
      setNotice(
        `元図面データを変更せず、${saved.length}件の切り出しビュー定義を保存し3Dモデルへ反映しました。`
      );
    } finally {
      setSaving(false);
    }
  };

  const cursorClass = isPanning
    ? "cursor-grabbing"
    : toolMode === "pan" || spacePressed
      ? "cursor-grab"
      : toolMode === "pick_anchor" || toolMode === "calibrate_2pt"
        ? "cursor-crosshair"
        : "cursor-cell";

  const guideText =
    toolMode === "cleanup_select"
      ? `拡大クリーンアップ: 1クリック選択またはドラッグ囲みで不要要素を選択 | 「除外」/ Deleteキーで消去 | Ctrl+Zで戻す | 選択中 ${cleanupSelectedIds.size}件`
      : toolMode === "pan"
        ? `移動モード: 左ドラッグで図面移動 | 線分1クリックで同属性を一括切替 | ホイール拡大縮小 | パーツ ${views.length}件`
        : toolMode === "crop_new"
          ? `パーツ切り出し: 左ドラッグで範囲指定すると拡大クリーンアップへ移行します | 移動ボタン / Space+ドラッグ / 右ドラッグで移動`
          : toolMode === "crop_edit"
            ? "範囲再指定: 左ドラッグで選択中パーツの範囲を更新 | 移動ボタン / Space+ドラッグ / 右ドラッグで移動"
            : toolMode === "calibrate_2pt"
              ? "2点計測: 2点をクリックして距離を計測 | 移動ボタン / Space+ドラッグ / 右ドラッグで移動"
              : "基準点指定: 通り芯交点または基準レベル位置をクリック | 移動ボタン / Space+ドラッグ / 右ドラッグで移動";

  return (
    <div
      data-testid="drawing-view-extractor-modal"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex flex-col p-2 sm:p-4"
    >
      <div className="flex-1 min-h-0 flex flex-col rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl overflow-hidden">
        {/* Top Bar */}
        <div className="shrink-0 border-b border-slate-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 font-bold text-sm text-white">
              <Crop className="h-4 w-4 text-sky-400" />
              <span>モデルパーツ作成</span>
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
            <span className="text-[11px] text-slate-400 hidden xl:inline">
              元図面を変更せず、切り出しと不要データ除外でモデルパーツを作成します
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Primary Workspace Mode Toggle */}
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
                <span>切り出し</span>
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

            {workspaceMode === "crop" &&
              ([
                [1, "ステップ1 領域切り出し"],
                [2, "ステップ2 縮尺設定"],
                [3, "ステップ3 結合基準と3D合成"],
              ] as const).map(([no, label]) => (
                <button
                  key={no}
                  type="button"
                  data-testid={`extractor-step-${no}`}
                  onClick={() => {
                    setStep(no);
                    if (no === 1) setToolMode("crop_new");
                    if (no === 2) setToolMode("calibrate_2pt");
                    if (no === 3) setToolMode("pick_anchor");
                  }}
                  className={`rounded-lg px-2.5 py-1 font-bold transition ${
                    step === no
                      ? "bg-sky-600 text-white"
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  {label}
                </button>
              ))}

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
              if (target) {
                setVp(computeFitCropVp(canvasSize.w, canvasSize.h, target.cropBounds));
              }
            }}
            onCreatePart={() => {
              setWorkspaceMode("crop");
              setCleanupMode(false);
              setToolMode("crop_new");
              setVp(computeFitBoundsVp(canvasSize.w, canvasSize.h, computeDocBounds(drawing)));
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
        <div className="flex-1 min-h-0 grid lg:grid-cols-12">
          {/* Left: 2D Canvas */}
          <div className="lg:col-span-7 flex flex-col min-h-[320px] border-r border-slate-800 bg-slate-950">
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-800 px-3 py-1.5 text-[11px]">
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  data-testid="extractor-tool-pan"
                  aria-pressed={toolMode === "pan"}
                  onClick={() => setToolMode("pan")}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 font-bold transition ${
                    toolMode === "pan"
                      ? "bg-blue-600 text-white ring-1 ring-white/80 shadow-sm"
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  <Hand className="h-3 w-3" />
                  <span>移動</span>
                </button>
                <button
                  type="button"
                  data-testid="extractor-tool-crop-new"
                  aria-pressed={toolMode === "crop_new"}
                  onClick={() => setToolMode("crop_new")}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 font-bold transition ${
                    toolMode === "crop_new"
                      ? "bg-sky-600 text-white ring-1 ring-white/80 shadow-sm"
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  <Plus className="h-3 w-3" />
                  <span>パーツを切り出す</span>
                </button>
                <button
                  type="button"
                  data-testid="extractor-toggle-cleanup"
                  disabled={!selectedView}
                  onClick={() => {
                    if (!selectedView) return;
                    if (cleanupMode) {
                      setCleanupMode(false);
                      setCleanupSelectedIds(new Set());
                      setToolMode("pan");
                      setVp(computeFitBoundsVp(canvasSize.w, canvasSize.h, computeDocBounds(drawing)));
                    } else {
                      setCleanupMode(true);
                      setCleanupSelectedIds(new Set());
                      setToolMode("cleanup_select");
                      setVp(computeFitCropVp(canvasSize.w, canvasSize.h, selectedView.cropBounds));
                    }
                  }}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 font-bold disabled:opacity-40 transition ${
                    cleanupMode
                      ? "bg-rose-600 text-white ring-1 ring-white/80 shadow-sm"
                      : "bg-slate-800 text-rose-300 hover:bg-slate-700"
                  }`}
                >
                  <Eraser className="h-3 w-3" />
                  <span>{cleanupMode ? "全体図面へ戻る" : "拡大クリーンアップ"}</span>
                </button>
                <button
                  type="button"
                  data-testid="extractor-tool-crop-edit"
                  aria-pressed={toolMode === "crop_edit"}
                  disabled={!selectedView}
                  onClick={() => setToolMode("crop_edit")}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 font-bold disabled:opacity-40 transition ${
                    toolMode === "crop_edit"
                      ? "bg-sky-600 text-white ring-1 ring-white/80 shadow-sm"
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  <Crop className="h-3 w-3" />
                  <span>範囲再指定</span>
                </button>
                <button
                  type="button"
                  data-testid="extractor-tool-calibrate"
                  aria-pressed={toolMode === "calibrate_2pt"}
                  disabled={!selectedView}
                  onClick={() => {
                    setToolMode("calibrate_2pt");
                    setCalPt1(null);
                    setCalPt2(null);
                  }}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 font-bold disabled:opacity-40 transition ${
                    toolMode === "calibrate_2pt"
                      ? "bg-emerald-600 text-white ring-1 ring-white/80 shadow-sm"
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  <Ruler className="h-3 w-3" />
                  <span>2点計測</span>
                </button>
                <button
                  type="button"
                  data-testid="extractor-tool-anchor"
                  aria-pressed={toolMode === "pick_anchor"}
                  disabled={!selectedView}
                  onClick={() => setToolMode("pick_anchor")}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 font-bold disabled:opacity-40 transition ${
                    toolMode === "pick_anchor"
                      ? "bg-amber-600 text-white ring-1 ring-white/80 shadow-sm"
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  <Crosshair className="h-3 w-3" />
                  <span>基準点指定</span>
                </button>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setVp((prev) => ({
                      ...prev,
                      zoom: Math.min(20, prev.zoom * 1.25),
                    }))
                  }
                  className="rounded bg-slate-800 p-1 hover:bg-slate-700"
                  title="拡大"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setVp((prev) => ({
                      ...prev,
                      zoom: Math.max(0.0005, prev.zoom * 0.8),
                    }))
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

            {/* Dedicated Zoomed-In Cleanup Toolbar */}
            {cleanupMode && selectedView && (
              <div
                data-testid="cleanup-toolbar"
                className="shrink-0 flex flex-wrap items-center justify-between gap-1.5 border-b border-rose-900/70 bg-rose-950/25 px-3 py-1.5 text-[11px]"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-rose-300 text-[10px]">
                    クリーンアップ [{selectedView.label}]
                  </span>
                  <button
                    type="button"
                    data-testid="cleanup-tool-select"
                    aria-pressed={toolMode === "cleanup_select"}
                    onClick={() => setToolMode("cleanup_select")}
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-bold transition ${
                      toolMode === "cleanup_select"
                        ? "bg-rose-600 text-white ring-1 ring-white/70"
                        : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                    }`}
                  >
                    <MousePointer2 className="h-3 w-3" />
                    <span>選択 / 範囲除外</span>
                  </button>
                  {!readOnly && (
                    <>
                      <button
                        type="button"
                        data-testid="cleanup-exclude-selected-btn"
                        disabled={cleanupSelectedIds.size === 0}
                        onClick={() => excludeIdsFromSelected(cleanupSelectedIds)}
                        className="inline-flex items-center gap-1 rounded bg-rose-600 hover:bg-rose-500 disabled:opacity-40 px-2 py-0.5 font-bold text-white"
                      >
                        <Eraser className="h-3 w-3" />
                        <span>除外 ({cleanupSelectedIds.size})</span>
                      </button>
                      <button
                        type="button"
                        data-testid="cleanup-undo-btn"
                        disabled={currentUndoCount === 0}
                        onClick={handleUndoCleanup}
                        className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 px-2 py-0.5 font-semibold text-slate-200"
                        title="直前の除外操作を元に戻す (Ctrl+Z)"
                      >
                        <Undo2 className="h-3 w-3" />
                        <span>元に戻す</span>
                      </button>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  data-testid="cleanup-restore-panel-btn"
                  onClick={() => setShowRestorePanel((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold transition ${
                    showRestorePanel
                      ? "bg-amber-600 text-white"
                      : "bg-slate-800 text-amber-300 hover:bg-slate-700"
                  }`}
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>除外一覧から復元 ({selectedView.excludedEntityIds?.length || 0})</span>
                </button>
              </div>
            )}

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
                        const layerName = ent
                          ? drawing.cadData?.layers.find((l) => l.id === ent.layerId)?.name || ent.layerId
                          : "-";
                        const color = ent
                          ? ent.color === "BYLAYER"
                            ? drawing.cadData?.layers.find((l) => l.id === ent.layerId)?.color || "#94a3b8"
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
                                style={{ backgroundColor: color }}
                              />
                              <span className="truncate text-slate-200">
                                {ent ? ent.type : "要素"} ({layerName})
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
                    top: `${Math.max(8, Math.min(canvasSize.h - 196, pickedEntity.sy + 12))}px`,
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
                        <span className="truncate max-w-[110px]">
                          {pickedEntity.info.layerName}
                        </span>
                        <span className="text-slate-500">|</span>
                        <span>
                          {LINE_STYLE_LABELS[pickedEntity.info.lineStyle] || pickedEntity.info.lineStyle}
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
                    return (
                      <div className="flex flex-col gap-1">
                        {cleanupMode && !manualExcludedSet.has(pickedEntity.info.entityId) && (
                          <button
                            type="button"
                            data-testid="cleanup-popover-exclude-one"
                            onClick={() => excludeIdsFromSelected([pickedEntity.info.entityId])}
                            className="w-full rounded-md bg-rose-600 hover:bg-rose-500 px-2 py-1 text-left font-bold text-white transition"
                          >
                            この要素を個別除外 (Delete)
                          </button>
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
                      切り出しビューを選択すると一括除外を適用できます。
                    </div>
                  )}
                </div>
              )}
              <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-slate-900/80 border border-slate-700 px-2 py-1 text-[10px] text-slate-300">
                {guideText}
              </div>
            </div>
          </div>

          {/* Right: View List, Step Controls & Live 3D Preview */}
          <div className="lg:col-span-5 flex flex-col min-h-0 overflow-y-auto p-3 space-y-3 text-xs bg-slate-900">
            {/* Extracted Views List */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-[11px] text-slate-400">
                  モデルパーツ一覧 ({views.length}件)
                </div>
                {!readOnly && (
                  <button
                    type="button"
                    data-testid="extractor-list-new-btn"
                    onClick={() => {
                      setStep(1);
                      setCleanupMode(false);
                      setCleanupSelectedIds(new Set());
                      setToolMode("crop_new");
                      setVp(computeFitBoundsVp(canvasSize.w, canvasSize.h, computeDocBounds(drawing)));
                    }}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold transition ${
                      step === 1 && toolMode === "crop_new"
                        ? "bg-sky-600 text-white"
                        : "bg-slate-800 text-sky-300 hover:bg-slate-700"
                    }`}
                  >
                    <Plus className="h-3 w-3" />
                    <span>パーツを切り出す</span>
                  </button>
                )}
              </div>
              {views.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-700 p-3 text-[11px] text-slate-400">
                  左の2D図面上でドラッグして「基礎伏図」や「断面図」を矩形切り出しし、モデルパーツを作成してください。
                </div>
              ) : (
                <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                  {views.map((v) => {
                    const meta = getDrawingViewKindMeta(v.kind);
                    const isSel = v.id === selectedViewId;
                    const isPlaced = resolvePartCanvasPosition(v) !== null;
                    return (
                      <div
                        key={v.id}
                        data-testid={`extractor-view-item-${v.label}`}
                        onClick={() => {
                          setSelectedViewId(v.id);
                          setCleanupSelectedIds(new Set());
                          setPickedEntity(null);
                          if (toolMode === "crop_new") {
                            setToolMode(cleanupMode ? "cleanup_select" : "pan");
                          }
                          if (cleanupMode) {
                            setVp(computeFitCropVp(canvasSize.w, canvasSize.h, v.cropBounds));
                          }
                        }}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 cursor-pointer transition ${
                          isSel
                            ? "border-sky-500 bg-sky-950/40"
                            : "border-slate-800 bg-slate-950/50 hover:border-slate-700"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px] font-bold text-slate-950"
                              style={{ backgroundColor: meta.color }}
                            >
                              {meta.label}
                            </span>
                            <span className="font-bold truncate">{v.label}</span>
                            <span
                              className={`rounded px-1 py-0.2 text-[9px] font-bold shrink-0 ${
                                isPlaced
                                  ? "bg-emerald-950 text-emerald-300 border border-emerald-700/70"
                                  : "bg-slate-800 text-slate-400"
                              }`}
                            >
                              {isPlaced ? "配置済み" : "未配置"}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            縮尺 1/{v.scale.scaleDenominator} (係数 {v.scale.calibrationFactor.toFixed(3)}) |{" "}
                            {v.kind === "plan"
                              ? `${v.planAnchor?.gridLabelX || "X1"}-${v.planAnchor?.gridLabelY || "Y1"}`
                              : `${v.sectionAnchor?.gridLabel || "X1"} ${v.sectionAnchor?.levelLabel || "GL"}=${v.sectionAnchor?.elevationMm ?? 0}`}
                          </div>
                        </div>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setViews((prev) => prev.filter((item) => item.id !== v.id));
                              if (selectedViewId === v.id) {
                                setSelectedViewId(null);
                              }
                            }}
                            className="rounded p-1 text-slate-400 hover:text-rose-400"
                            title="削除"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Step 1 Panel: Separated Create vs Edit Selected View + Entity Filter */}
            {step === 1 && (
              toolMode === "crop_new" || !selectedView ? (
                <div
                  data-testid="extractor-new-view-panel"
                  className="rounded-xl border border-sky-800/80 bg-sky-950/20 p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-sky-300">
                      ステップ1 パーツ切り出しの作成設定
                    </div>
                    {selectedView && (
                      <button
                        type="button"
                        onClick={() => setToolMode("pan")}
                        className="rounded bg-slate-800 hover:bg-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-200"
                      >
                        編集に戻る
                      </button>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-300">
                    作成する種別と名称を指定し、左の2D図面を左ドラッグして矩形範囲を切り出してください。
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    <label className="space-y-0.5 col-span-1">
                      <span className="text-[10px] text-slate-400">種別</span>
                      <select
                        value={newViewKind}
                        onChange={(e) => {
                          const k = e.target.value as DrawingViewKind;
                          setNewViewKind(k);
                          setNewViewLabel(
                            k === "plan" ? "基礎伏図" : k === "section" ? "A-A断面" : "FG1断面"
                          );
                          setNewViewDiscipline(k === "plan" ? "GROUND" : "STRUCTURAL");
                        }}
                        className="w-full rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-[11px]"
                      >
                        {DRAWING_VIEW_KIND_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-0.5 col-span-1">
                      <span className="text-[10px] text-slate-400">パーツ名</span>
                      <input
                        value={newViewLabel}
                        onChange={(e) => setNewViewLabel(e.target.value)}
                        placeholder="例: 基礎伏図"
                        className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]"
                      />
                    </label>
                    <label className="space-y-0.5 col-span-1">
                      <span className="text-[10px] text-slate-400">区分</span>
                      <select
                        value={newViewDiscipline}
                        onChange={(e) => setNewViewDiscipline(e.target.value as DrawingDiscipline)}
                        className="w-full rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-[11px]"
                      >
                        {DISCIPLINE_OPTIONS.map((d) => (
                          <option key={d.value} value={d.value}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              ) : (
                <div
                  data-testid="extractor-edit-view-panel"
                  className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-slate-100 flex items-center gap-1.5">
                      <span>選択中パーツの編集</span>
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px] font-bold text-slate-950"
                        style={{ backgroundColor: getDrawingViewKindMeta(selectedView.kind).color }}
                      >
                        {getDrawingViewKindMeta(selectedView.kind).label}
                      </span>
                    </div>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => setToolMode("crop_edit")}
                        className={`rounded px-2 py-0.5 text-[10px] font-bold transition ${
                          toolMode === "crop_edit"
                            ? "bg-sky-600 text-white"
                            : "bg-slate-800 text-sky-300 hover:bg-slate-700"
                        }`}
                      >
                        範囲再指定
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-slate-400">パーツ名</span>
                      <input
                        value={selectedView.label}
                        onChange={(e) =>
                          updateSelectedView((v) => ({ ...v, label: e.target.value }))
                        }
                        className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-slate-400">種別</span>
                      <select
                        value={selectedView.kind}
                        onChange={(e) => {
                          const k = e.target.value as DrawingViewKind;
                          updateSelectedView((v) => ({
                            ...v,
                            kind: k,
                            ...(k === "plan"
                              ? {
                                  planAnchor: v.planAnchor || {
                                    x: v.cropBounds.x,
                                    y: v.cropBounds.y,
                                    gridLabelX: "X1",
                                    gridLabelY: "Y1",
                                    elevationMm: -500,
                                    extrusionHeightMm: 500,
                                  },
                                }
                              : {
                                  sectionAnchor: v.sectionAnchor || {
                                    x: v.cropBounds.x,
                                    y: v.cropBounds.y,
                                    gridLabel: "X1",
                                    levelLabel: "GL",
                                    elevationMm: 0,
                                    orientationAxis: "X",
                                    planeOffsetMm: 0,
                                  },
                                }),
                          }));
                        }}
                        className="w-full rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-[11px]"
                      >
                        {DRAWING_VIEW_KIND_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-slate-400">区分</span>
                      <select
                        value={selectedView.discipline}
                        onChange={(e) =>
                          updateSelectedView((v) => ({
                            ...v,
                            discipline: e.target.value as DrawingDiscipline,
                          }))
                        }
                        className="w-full rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-[11px]"
                      >
                        {DISCIPLINE_OPTIONS.map((d) => (
                          <option key={d.value} value={d.value}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-[10px] text-slate-400 shrink-0">自由配置キャンバス状態</span>
                    <div className="flex items-center gap-1.5">
                      {resolvePartCanvasPosition(selectedView) ? (
                        <>
                          <span className="rounded bg-emerald-950 border border-emerald-700/70 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                            配置済み
                          </span>
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() =>
                                updateSelectedView((v) => {
                                  const rest = { ...v, canvasPosition: null };
                                  delete rest.layoutSlot;
                                  return rest;
                                })
                              }
                              className="rounded bg-slate-800 hover:bg-rose-950 px-2 py-0.5 text-[10px] font-semibold text-slate-300 hover:text-rose-300"
                            >
                              配置解除
                            </button>
                          )}
                        </>
                      ) : (
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-400">
                          未配置
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Entity Category & Layer Filter */}
                  <div
                    data-testid="extractor-entity-filter"
                    className="border-t border-slate-800 pt-2.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-slate-300">
                        抽出要素フィルタ（寸法線と通り芯を分離）
                      </span>
                      {selectedViewStats && (
                        <span className="text-[10px] font-mono text-sky-300">
                          抽出線分 {selectedViewStats.segments.length} / 円 {selectedViewStats.circles.length}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 text-[11px]">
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
                          key: "includeDimensions",
                          testId: "filter-toggle-dimension",
                          label: "寸法線",
                          count: selectedViewStats?.counts.dimension ?? 0,
                          badge: "既定除外",
                        },
                        {
                          key: "includeGridAxes",
                          testId: "filter-toggle-gridAxis",
                          label: "通り芯",
                          count: selectedViewStats?.counts.gridAxis ?? 0,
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
                                : "border-slate-800 bg-slate-900 text-slate-400"
                            }`}
                          >
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              <input
                                type="checkbox"
                                data-testid={item.testId}
                                checked={checked}
                                onChange={(e) =>
                                  updateSelectedView((v) => ({
                                    ...v,
                                    entityFilter: {
                                      ...normalizeEntityFilter(v.entityFilter),
                                      [item.key]: e.target.checked,
                                    },
                                  }))
                                }
                              />
                              <span className="truncate">{item.label}</span>
                              {item.badge && !checked && (
                                <span className="rounded bg-slate-800 px-1 py-0.2 text-[9px] text-slate-400 shrink-0">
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

                    {(selectedViewFilter.excludedColors.length > 0 ||
                      selectedViewFilter.excludedLineStyles.length > 0 ||
                      selectedViewFilter.excludedLayerIds.length > 0) && (
                      <div className="space-y-1 pt-1 border-t border-slate-800/70">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] text-rose-300 font-semibold">
                            除外中の属性（クリックで復元）
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateSelectedView((v) => ({
                                ...v,
                                entityFilter: {
                                  ...normalizeEntityFilter(v.entityFilter),
                                  excludedColors: [],
                                  excludedLineStyles: [],
                                  excludedLayerIds: [],
                                },
                              }))
                            }
                            className="text-[10px] text-slate-400 hover:text-sky-300 underline"
                          >
                            属性除外をクリア
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {selectedViewFilter.excludedColors.map((col) => (
                            <button
                              key={`exc-c-${col}`}
                              type="button"
                              onClick={() =>
                                toggleSelectedAttrFilter("excludedColors", col, `色 ${col}`)
                              }
                              className="inline-flex items-center gap-1 rounded-full border border-rose-800/70 bg-rose-950/40 px-2 py-0.5 text-[10px] text-rose-200 hover:bg-rose-900/50"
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
                              className="inline-flex items-center gap-1 rounded-full border border-rose-800/70 bg-rose-950/40 px-2 py-0.5 text-[10px] text-rose-200 hover:bg-rose-900/50"
                            >
                              <span>線種:{LINE_STYLE_LABELS[st] || st}</span>
                              <span>×</span>
                            </button>
                          ))}
                          {selectedViewFilter.excludedLayerIds.map((lid) => {
                            const lName =
                              drawing.cadData?.layers.find((l) => l.id === lid)?.name || lid;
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
                                className="inline-flex items-center gap-1 rounded-full border border-rose-800/70 bg-rose-950/40 px-2 py-0.5 text-[10px] text-rose-200 hover:bg-rose-900/50"
                              >
                                <span className="max-w-[100px] truncate">{lName}</span>
                                <span>×</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {selectedViewStats && (() => {
                      const activeLayers = (drawing.cadData?.layers || []).filter(
                        (l) => (selectedViewStats.layerCounts[l.id] || 0) > 0
                      );
                      if (activeLayers.length < 2) return null;
                      const excludedSet = new Set(selectedViewFilter.excludedLayerIds);
                      return (
                        <div className="space-y-1 pt-1">
                          <div className="text-[10px] text-slate-400">
                            レイヤー別フィルタ（クリックで対象切替）
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {activeLayers.map((layer) => {
                              const included = !excludedSet.has(layer.id);
                              const cnt = selectedViewStats.layerCounts[layer.id] || 0;
                              return (
                                <button
                                  key={layer.id}
                                  type="button"
                                  onClick={() =>
                                    updateSelectedView((v) => {
                                      const cur = normalizeEntityFilter(v.entityFilter);
                                      const nextSet = new Set(cur.excludedLayerIds);
                                      if (nextSet.has(layer.id)) nextSet.delete(layer.id);
                                      else nextSet.add(layer.id);
                                      return {
                                        ...v,
                                        entityFilter: {
                                          ...cur,
                                          excludedLayerIds: Array.from(nextSet),
                                        },
                                      };
                                    })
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
                                  <span className="max-w-[110px] truncate">{layer.name}</span>
                                  <span className="font-mono text-[9px] opacity-75">{cnt}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )
            )}

            {/* Step 2 Panel: Scale Calibration */}
            {step === 2 && (
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2.5">
                <div className="font-bold text-emerald-300">
                  ステップ2 縮尺設定（キャリブレーション）
                </div>
                {!selectedView ? (
                  <p className="text-[11px] text-slate-400">
                    上の切り出しビュー一覧から対象を選択してください。
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-slate-400">
                          元図面基準縮尺（1 / N）
                        </span>
                        <input
                          type="number"
                          min={1}
                          value={selectedView.scale.sourceSheetScaleDenominator}
                          onChange={(e) => {
                            const srcDenom = Math.max(1, Number(e.target.value) || 100);
                            updateSelectedView((v) => ({
                              ...v,
                              scale: {
                                ...v.scale,
                                sourceSheetScaleDenominator: srcDenom,
                                calibrationFactor: computeScaleCalibrationFactor(
                                  v.scale.scaleDenominator,
                                  srcDenom
                                ),
                              },
                            }));
                          }}
                          className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-slate-400">
                          このビューの実縮尺（1 / N）
                        </span>
                        <input
                          type="number"
                          min={1}
                          data-testid="extractor-scale-input"
                          value={selectedView.scale.scaleDenominator}
                          onChange={(e) => {
                            const denom = Math.max(1, Number(e.target.value) || 100);
                            updateSelectedView((v) => ({
                              ...v,
                              scale: {
                                ...v.scale,
                                calibrationMode: "scale",
                                scaleDenominator: denom,
                                calibrationFactor: computeScaleCalibrationFactor(
                                  denom,
                                  v.scale.sourceSheetScaleDenominator
                                ),
                              },
                            }));
                          }}
                          className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]"
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {VIEW_SCALE_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() =>
                            updateSelectedView((v) => ({
                              ...v,
                              scale: {
                                ...v.scale,
                                calibrationMode: "scale",
                                scaleDenominator: preset,
                                calibrationFactor: computeScaleCalibrationFactor(
                                  preset,
                                  v.scale.sourceSheetScaleDenominator
                                ),
                              },
                            }))
                          }
                          className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                            selectedView.scale.scaleDenominator === preset
                              ? "bg-emerald-600 text-white"
                              : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                          }`}
                        >
                          1/{preset}
                        </button>
                      ))}
                    </div>

                    <div className="border-t border-slate-800 pt-2 space-y-2">
                      <div className="text-[10px] font-bold text-slate-300">
                        2点クリック実寸校正（寸法線などの2点間距離から自動算出）
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          value={calActualMm}
                          onChange={(e) => setCalActualMm(e.target.value)}
                          placeholder="実寸 mm"
                          className="w-28 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]"
                        />
                        <span className="text-[10px] text-slate-400">mm</span>
                        <button
                          type="button"
                          disabled={!calPt1 || !calPt2}
                          data-testid="extractor-apply-2pt-btn"
                          onClick={handleApplyTwoPointCalibration}
                          className="rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 px-2.5 py-1 font-bold text-white"
                        >
                          係数を適用
                        </button>
                      </div>
                      <div className="text-[10px] text-slate-400">
                        現在の換算係数: <b>{selectedView.scale.calibrationFactor.toFixed(4)}</b>
                        {calPt1 && calPt2
                          ? ` | 計測距離: ${Math.hypot(calPt2.x - calPt1.x, calPt2.y - calPt1.y).toFixed(1)}`
                          : " | 左のキャンバスで2点をクリックしてください"}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Step 3 Panel: Grid / Level Anchor */}
            {step === 3 && (
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2.5">
                <div className="font-bold text-amber-300">
                  ステップ3 結合基準（通り芯 レベル）の指定
                </div>
                {!selectedView ? (
                  <p className="text-[11px] text-slate-400">
                    上の切り出しビュー一覧から対象を選択してください。
                  </p>
                ) : selectedView.kind === "plan" ? (
                  <div className="space-y-2">
                    <div className="text-[10px] text-slate-300">
                      左の2D図面上で基準となる通り芯交点（例: X1-Y1）を1点クリックしてください。
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-slate-400">X通り名</span>
                        <input
                          value={selectedView.planAnchor?.gridLabelX || "X1"}
                          onChange={(e) =>
                            updateSelectedView((v) => ({
                              ...v,
                              planAnchor: {
                                ...(v.planAnchor || {
                                  x: v.cropBounds.x,
                                  y: v.cropBounds.y,
                                  gridLabelX: "X1",
                                  gridLabelY: "Y1",
                                  elevationMm: -500,
                                  extrusionHeightMm: 500,
                                }),
                                gridLabelX: e.target.value,
                              },
                            }))
                          }
                          className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-slate-400">Y通り名</span>
                        <input
                          value={selectedView.planAnchor?.gridLabelY || "Y1"}
                          onChange={(e) =>
                            updateSelectedView((v) => ({
                              ...v,
                              planAnchor: {
                                ...(v.planAnchor || {
                                  x: v.cropBounds.x,
                                  y: v.cropBounds.y,
                                  gridLabelX: "X1",
                                  gridLabelY: "Y1",
                                  elevationMm: -500,
                                  extrusionHeightMm: 500,
                                }),
                                gridLabelY: e.target.value,
                              },
                            }))
                          }
                          className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-slate-400">基準高さ Z(mm)</span>
                        <input
                          type="number"
                          value={selectedView.planAnchor?.elevationMm ?? -500}
                          onChange={(e) =>
                            updateSelectedView((v) => ({
                              ...v,
                              planAnchor: {
                                ...(v.planAnchor || {
                                  x: v.cropBounds.x,
                                  y: v.cropBounds.y,
                                  gridLabelX: "X1",
                                  gridLabelY: "Y1",
                                  elevationMm: -500,
                                  extrusionHeightMm: 500,
                                }),
                                elevationMm: Number(e.target.value) || 0,
                              },
                            }))
                          }
                          className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-slate-400">押出し高さ(mm)</span>
                        <input
                          type="number"
                          value={selectedView.planAnchor?.extrusionHeightMm ?? 500}
                          onChange={(e) =>
                            updateSelectedView((v) => ({
                              ...v,
                              planAnchor: {
                                ...(v.planAnchor || {
                                  x: v.cropBounds.x,
                                  y: v.cropBounds.y,
                                  gridLabelX: "X1",
                                  gridLabelY: "Y1",
                                  elevationMm: -500,
                                  extrusionHeightMm: 500,
                                }),
                                extrusionHeightMm: Number(e.target.value) || 500,
                              },
                            }))
                          }
                          className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]"
                        />
                      </label>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="text-[10px] text-slate-300">
                      左の2D図面上で対応する通り芯と基準レベル（例: X1 と GL=0）の交点を1点クリックしてください。
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-slate-400">対応通り芯</span>
                        <input
                          value={selectedView.sectionAnchor?.gridLabel || "X1"}
                          onChange={(e) =>
                            updateSelectedView((v) => ({
                              ...v,
                              sectionAnchor: {
                                ...(v.sectionAnchor || {
                                  x: v.cropBounds.x,
                                  y: v.cropBounds.y,
                                  gridLabel: "X1",
                                  levelLabel: "GL",
                                  elevationMm: 0,
                                  orientationAxis: "X",
                                  planeOffsetMm: 0,
                                }),
                                gridLabel: e.target.value,
                              },
                            }))
                          }
                          className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-slate-400">基準レベル名</span>
                        <input
                          value={selectedView.sectionAnchor?.levelLabel || "GL"}
                          onChange={(e) =>
                            updateSelectedView((v) => ({
                              ...v,
                              sectionAnchor: {
                                ...(v.sectionAnchor || {
                                  x: v.cropBounds.x,
                                  y: v.cropBounds.y,
                                  gridLabel: "X1",
                                  levelLabel: "GL",
                                  elevationMm: 0,
                                  orientationAxis: "X",
                                  planeOffsetMm: 0,
                                }),
                                levelLabel: e.target.value,
                              },
                            }))
                          }
                          className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-slate-400">基準高さ Z(mm)</span>
                        <input
                          type="number"
                          value={selectedView.sectionAnchor?.elevationMm ?? 0}
                          onChange={(e) =>
                            updateSelectedView((v) => ({
                              ...v,
                              sectionAnchor: {
                                ...(v.sectionAnchor || {
                                  x: v.cropBounds.x,
                                  y: v.cropBounds.y,
                                  gridLabel: "X1",
                                  levelLabel: "GL",
                                  elevationMm: 0,
                                  orientationAxis: "X",
                                  planeOffsetMm: 0,
                                }),
                                elevationMm: Number(e.target.value) || 0,
                              },
                            }))
                          }
                          className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-slate-400">断面配置方向</span>
                        <select
                          value={selectedView.sectionAnchor?.orientationAxis || "X"}
                          onChange={(e) =>
                            updateSelectedView((v) => ({
                              ...v,
                              sectionAnchor: {
                                ...(v.sectionAnchor || {
                                  x: v.cropBounds.x,
                                  y: v.cropBounds.y,
                                  gridLabel: "X1",
                                  levelLabel: "GL",
                                  elevationMm: 0,
                                  orientationAxis: "X",
                                  planeOffsetMm: 0,
                                }),
                                orientationAxis: e.target.value as SectionOrientationAxis,
                              },
                            }))
                          }
                          className="w-full rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-[11px]"
                        >
                          <option value="X">X通り沿い (XZ垂直面)</option>
                          <option value="Y">Y通り沿い (YZ垂直面)</option>
                        </select>
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-slate-400">直交オフセット(mm)</span>
                        <input
                          type="number"
                          value={selectedView.sectionAnchor?.planeOffsetMm ?? 0}
                          onChange={(e) =>
                            updateSelectedView((v) => ({
                              ...v,
                              sectionAnchor: {
                                ...(v.sectionAnchor || {
                                  x: v.cropBounds.x,
                                  y: v.cropBounds.y,
                                  gridLabel: "X1",
                                  levelLabel: "GL",
                                  elevationMm: 0,
                                  orientationAxis: "X",
                                  planeOffsetMm: 0,
                                }),
                                planeOffsetMm: Number(e.target.value) || 0,
                              },
                            }))
                          }
                          className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Embedded Live 3D Synthesis Preview */}
            <div className="flex-1 min-h-[220px] rounded-xl border border-slate-800 bg-slate-950 overflow-hidden flex flex-col">
              <div className="shrink-0 flex items-center justify-between px-2.5 py-1.5 border-b border-slate-800 text-[11px]">
                <span className="inline-flex items-center gap-1 font-bold text-slate-200">
                  <Box className="h-3.5 w-3.5 text-amber-400" />
                  <span>
                    3D合成プレビュー（伏図要素 {previewScene.boxes.length} / 断面 {previewScene.verticalPlanes.length}）
                  </span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setWorkspaceMode("premodel")}
                    className="inline-flex items-center gap-1 rounded bg-cyan-700 hover:bg-cyan-600 px-2 py-0.5 text-[10px] font-bold text-white"
                  >
                    <LayoutGrid className="h-3 w-3" />
                    <span>モデル前配置</span>
                  </button>
                  <button
                    type="button"
                    data-testid="extractor-toggle-3d-labels"
                    aria-pressed={show3DLabels}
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
                    onClick={() => setShow3DPreview((v) => !v)}
                    className="rounded bg-slate-800 hover:bg-slate-700 px-2 py-0.5 text-[10px]"
                  >
                    {show3DPreview ? "隠す" : "表示"}
                  </button>
                </div>
              </div>
              {show3DPreview && (
                <div className="flex-1 min-h-[200px] relative">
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
              )}
            </div>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
