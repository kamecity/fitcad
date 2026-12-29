"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  LayoutGrid,
  Link2,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Unlink,
  X,
} from "lucide-react";
import type { CadDocument } from "@/lib/cad/types";
import {
  DEFAULT_UPPER_PLAN_BASE_HEIGHT_MM,
  DEFAULT_UPPER_PLAN_WALL_HEIGHT_MM,
  getDrawingViewKindMeta,
  isPlanLikeViewKind,
  LINE_STYLE_LABELS,
  normalizeColorKey,
  normalizeEntityFilter,
  resolveSectionGlY,
  setSectionGlDatumY,
  type CanvasPosition,
  type DrawingViewDefinition,
  type GridAnchorSide,
  type PreModelGridConnection,
} from "@/lib/cad/drawing-views";
import {
  applyRecommendedAlignmentToViews,
  attachGridConnectionsToViews,
  autoArrangePartsOnCanvas,
  collectGridConnections,
  computeNonOverlappingPillPosition,
  computeSnapGuides,
  evaluatePreModelAlignment,
  extractPreModelViewGeometry,
  getPartCardDimensions,
  PART_HEADER_H,
  PREMODEL_VB_H,
  PREMODEL_VB_W,
  resolveConnectedSectionAxisAndLabel,
  resolveGridBadgeAnchor,
  resolveGridBadgeAnchorsForEntry,
  resolvePartCanvasPosition,
  selectBestGridConnectionAnchors,
  type PreModelViewGeometry,
  type RectObstacle,
  type SnapGuide,
  type ViewGridLine,
} from "@/lib/cad/premodel-layout";
import { cloneLibraryPartForModel } from "@/lib/cad/model-parts-isolation";

export interface PreModelPartSource {
  drawingId: string;
  drawingTitle: string;
  cadData: CadDocument;
  views: DrawingViewDefinition[];
  libraryViews?: DrawingViewDefinition[];
}

interface FlattenedPart {
  drawingId: string;
  drawingTitle: string;
  cadData: CadDocument;
  view: DrawingViewDefinition;
  pos: CanvasPosition | null;
  dim: { w: number; h: number };
}

interface ScreenGridEntry {
  viewId: string;
  grid: ViewGridLine;
  isPlan: boolean;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  midX: number;
  midY: number;
}

interface PartTransform {
  x: number;
  y: number;
  w: number;
  h: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

function pointToSegmentDist(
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
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function buildConnectorPath(sx: number, sy: number, ex: number, ey: number): string {
  const dx = ex - sx;
  const dy = ey - sy;
  if (Math.abs(dy) >= Math.abs(dx)) {
    const cy = (sy + ey) / 2;
    return `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${sx.toFixed(1)} ${cy.toFixed(1)}, ${ex.toFixed(1)} ${cy.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`;
  }
  const cx = (sx + ex) / 2;
  return `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${cx.toFixed(1)} ${sy.toFixed(1)}, ${cx.toFixed(1)} ${ey.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`;
}

function PartThumbnailSvg({
  geo,
  isPlan,
  isUpperPlan = false,
}: {
  geo: PreModelViewGeometry | undefined;
  isPlan: boolean;
  isUpperPlan?: boolean;
}) {
  const tw = 64;
  const th = 44;
  if (!geo) {
    return <div className="w-16 h-11 rounded bg-slate-950 border border-slate-800 shrink-0" />;
  }
  const pad = 4;
  const scale = Math.max(
    0.0005,
    Math.min(
      (tw - pad * 2) / Math.max(1, geo.width),
      (th - pad * 2) / Math.max(1, geo.height)
    )
  );
  const ox = (tw - geo.width * scale) / 2;
  const oy = (th - geo.height * scale) / 2;
  const activeSegs = geo.designSegments.filter((s) => !s.excluded).slice(0, 200);
  const activeCircles = geo.designCircles.filter((c) => !c.excluded).slice(0, 40);
  const strokeCol = isUpperPlan ? "#99f6e4" : isPlan ? "#f8fafc" : "#fde68a";

  return (
    <svg
      width={tw}
      height={th}
      viewBox={`0 0 ${tw} ${th}`}
      className="w-16 h-11 rounded bg-slate-950 border border-slate-800 shrink-0 block"
    >
      {activeSegs.map((s, idx) => (
        <line
          key={`ts-${idx}`}
          x1={ox + s.x1 * scale}
          y1={oy + (geo.height - s.y1) * scale}
          x2={ox + s.x2 * scale}
          y2={oy + (geo.height - s.y2) * scale}
          stroke={strokeCol}
          strokeWidth={0.95}
          strokeOpacity={0.95}
        />
      ))}
      {activeCircles.map((c, idx) => (
        <circle
          key={`tc-${idx}`}
          cx={ox + c.cx * scale}
          cy={oy + (geo.height - c.cy) * scale}
          r={Math.max(0.8, c.radius * scale)}
          fill="none"
          stroke={strokeCol}
          strokeWidth={0.95}
          strokeOpacity={0.95}
        />
      ))}
      {geo.gridLines.slice(0, 12).map((g) => (
        <line
          key={`tg-${g.id}`}
          x1={ox + g.x1 * scale}
          y1={oy + (geo.height - g.y1) * scale}
          x2={ox + g.x2 * scale}
          y2={oy + (geo.height - g.y2) * scale}
          stroke="#22d3ee"
          strokeWidth={0.7}
          strokeDasharray="2 1.5"
          strokeOpacity={0.85}
        />
      ))}
    </svg>
  );
}

export function PreModelLayoutCanvas({
  sources,
  onChangeSources,
  onEditPart,
  onCreatePart,
  onSaveAll,
  saving = false,
  readOnly = false,
  onSwitchTo3D,
}: {
  sources: PreModelPartSource[];
  onChangeSources: (
    updates: { drawingId: string; views: DrawingViewDefinition[] }[]
  ) => void;
  onEditPart?: (drawingId: string, viewId: string) => void;
  onCreatePart?: (drawingId?: string) => void;
  onSaveAll?: () => void;
  saving?: boolean;
  readOnly?: boolean;
  onSwitchTo3D?: () => void;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingSidebarViewIdRef = useRef<string | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [pendingGrid, setPendingGrid] = useState<{
    viewId: string;
    gridId: string;
    label: string;
    anchorSide: GridAnchorSide;
    sx: number;
    sy: number;
  } | null>(null);
  const [dragConn, setDragConn] = useState<{
    fromViewId: string;
    fromGridId: string;
    fromLabel: string;
    fromAnchorSide: GridAnchorSide;
    startX: number;
    startY: number;
    currX: number;
    currY: number;
    moved: boolean;
  } | null>(null);
  const [hoverTargetKey, setHoverTargetKey] = useState<string | null>(null);
  const [hoverSvgPt, setHoverSvgPt] = useState<{ x: number; y: number } | null>(null);
  const [pickedSeg, setPickedSeg] = useState<{
    viewId: string;
    viewLabel: string;
    entityId: string;
    color: string;
    lineStyle: string;
    layerId: string;
    layerName: string;
  } | null>(null);
  const [hoverPreview, setHoverPreview] = useState<{
    viewId: string;
    kind: "color" | "layer" | "style";
    value: string;
  } | null>(null);

  // Free-placement dragging state for already-placed parts
  const [dragPart, setDragPart] = useState<{
    viewId: string;
    startSvgX: number;
    startSvgY: number;
    origX: number;
    origY: number;
    currX: number;
    currY: number;
    w: number;
    h: number;
    order: number;
    moved: boolean;
  } | null>(null);

  // Section GL=0 horizontal datum drag state
  const [dragGl, setDragGl] = useState<{
    viewId: string;
    viewLabel: string;
    startSvgY: number;
    origGlY: number;
    currGlY: number;
    scale: number;
    minY: number;
    height: number;
    moved: boolean;
  } | null>(null);

  // HTML5 sidebar drag-over preview ghost
  const [dropGhost, setDropGhost] = useState<{
    viewId: string;
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);

  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [selectedCandidateKeys, setSelectedCandidateKeys] = useState<Set<string>>(
    () => new Set()
  );

  // Flatten all model parts across all drawings
  const { allParts, allViews, viewOwnerMap } = useMemo(() => {
    const parts: FlattenedPart[] = [];
    const views: DrawingViewDefinition[] = [];
    const owner = new Map<string, string>();
    for (const src of sources) {
      for (const v of src.views || []) {
        if (owner.has(v.id)) continue;
        owner.set(v.id, src.drawingId);
        views.push(v);
        parts.push({
          drawingId: src.drawingId,
          drawingTitle: src.drawingTitle,
          cadData: src.cadData,
          view: v,
          pos: resolvePartCanvasPosition(v),
          dim: getPartCardDimensions(v),
        });
      }
    }
    return { allParts: parts, allViews: views, viewOwnerMap: owner };
  }, [sources]);

  const placedParts = useMemo(
    () =>
      allParts
        .filter((p): p is FlattenedPart & { pos: CanvasPosition } => p.pos !== null)
        .sort((a, b) => (a.pos.order ?? 0) - (b.pos.order ?? 0)),
    [allParts]
  );

  const commitAllViews = useCallback(
    (nextAllViews: DrawingViewDefinition[]) => {
      const byDrawing = new Map<string, DrawingViewDefinition[]>();
      for (const src of sources) {
        byDrawing.set(src.drawingId, []);
      }
      for (const v of nextAllViews) {
        const dId = viewOwnerMap.get(v.id) || v.sourceDrawingId;
        const arr = byDrawing.get(dId);
        if (arr) arr.push(v);
      }
      const updates: { drawingId: string; views: DrawingViewDefinition[] }[] = [];
      for (const src of sources) {
        const nextList = byDrawing.get(src.drawingId) || [];
        updates.push({ drawingId: src.drawingId, views: nextList });
      }
      onChangeSources(updates);
    },
    [sources, viewOwnerMap, onChangeSources]
  );

  const updateSingleView = useCallback(
    (viewId: string, updater: (v: DrawingViewDefinition) => DrawingViewDefinition) => {
      commitAllViews(allViews.map((v) => (v.id === viewId ? updater(v) : v)));
    },
    [allViews, commitAllViews]
  );

  const geometryByViewId = useMemo(() => {
    const map = new Map<string, PreModelViewGeometry>();
    for (const p of allParts) {
      map.set(p.view.id, extractPreModelViewGeometry(p.cadData, p.view));
    }
    return map;
  }, [allParts]);

  const connections = useMemo(() => collectGridConnections(allViews), [allViews]);

  const { connectionResults, viewAlignments } = useMemo(
    () => evaluatePreModelAlignment(allViews, geometryByViewId, connections),
    [allViews, geometryByViewId, connections]
  );

  // Determine base view ID for visual scaling alignment
  const baseViewId = useMemo(() => {
    const legacy = allViews.find((v) => v.layoutSlot === "center");
    if (legacy) return legacy.id;
    const plans = placedParts.filter((p) => p.view.kind === "plan");
    if (plans.length > 0) {
      const sorted = [...plans].sort((a, b) => {
        const da = Math.hypot(
          a.pos.x + a.dim.w / 2 - PREMODEL_VB_W / 2,
          a.pos.y + a.dim.h / 2 - PREMODEL_VB_H / 2
        );
        const db = Math.hypot(
          b.pos.x + b.dim.w / 2 - PREMODEL_VB_W / 2,
          b.pos.y + b.dim.h / 2 - PREMODEL_VB_H / 2
        );
        return da - db;
      });
      return sorted[0].view.id;
    }
    return null;
  }, [allViews, placedParts]);

  const getNextOrder = useCallback(() => {
    let maxOrder = -1;
    for (const p of placedParts) {
      maxOrder = Math.max(maxOrder, p.pos.order ?? 0);
    }
    return maxOrder + 1;
  }, [placedParts]);

  // Compute screen transforms for each placed part (with auto-scale on 2+ grid connections)
  const { partTransforms, screenGrids, screenGridByKey } = useMemo(() => {
    const transforms = new Map<string, PartTransform>();
    const pad = 14;

    const basePart = baseViewId
      ? placedParts.find((p) => p.view.id === baseViewId)
      : undefined;
    const baseGeo = basePart ? geometryByViewId.get(basePart.view.id) : undefined;
    const baseScale =
      basePart && baseGeo
        ? Math.max(
            0.0005,
            Math.min(
              (basePart.dim.w - pad * 2) / Math.max(1, baseGeo.width),
              (basePart.dim.h - PART_HEADER_H - pad * 2) / Math.max(1, baseGeo.height)
            )
          )
        : 0;

    for (const part of placedParts) {
      const geo = geometryByViewId.get(part.view.id);
      if (!geo) continue;
      const isDraggingThis = dragPart?.viewId === part.view.id;
      const x = isDraggingThis ? dragPart.currX : part.pos.x;
      const y = isDraggingThis ? dragPart.currY : part.pos.y;
      const w = part.dim.w;
      const h = part.dim.h;
      const innerW = w - pad * 2;
      const innerH = h - PART_HEADER_H - pad * 2;
      const fitScale = Math.max(
        0.0005,
        Math.min(innerW / Math.max(1, geo.width), innerH / Math.max(1, geo.height))
      );

      let scale = fitScale;
      const alignment = viewAlignments.get(part.view.id);
      if (
        part.view.id !== baseViewId &&
        baseViewId &&
        alignment &&
        alignment.baseViewId === baseViewId &&
        alignment.connectionCount >= 2 &&
        baseScale > 0
      ) {
        const targetVisualScale = baseScale * alignment.autoDisplayScaleRatio;
        scale = Math.max(fitScale * 0.45, Math.min(fitScale * 1.35, targetVisualScale));
      }

      const drawW = geo.width * scale;
      const drawH = geo.height * scale;
      transforms.set(part.view.id, {
        x,
        y,
        w,
        h,
        scale,
        offsetX: x + (w - drawW) / 2,
        offsetY: y + PART_HEADER_H + (h - PART_HEADER_H - drawH) / 2,
      });
    }

    const grids: ScreenGridEntry[] = [];
    const byKey = new Map<string, ScreenGridEntry>();
    for (const part of placedParts) {
      const geo = geometryByViewId.get(part.view.id);
      const tf = transforms.get(part.view.id);
      if (!geo || !tf) continue;
      for (const g of geo.gridLines) {
        const p1 = {
          x: tf.offsetX + g.x1 * tf.scale,
          y: tf.offsetY + (geo.height - g.y1) * tf.scale,
        };
        const p2 = {
          x: tf.offsetX + g.x2 * tf.scale,
          y: tf.offsetY + (geo.height - g.y2) * tf.scale,
        };
        const mid = {
          x: tf.offsetX + g.midX * tf.scale,
          y: tf.offsetY + (geo.height - g.midY) * tf.scale,
        };
        const entry: ScreenGridEntry = {
          viewId: part.view.id,
          grid: g,
          isPlan: isPlanLikeViewKind(part.view.kind),
          x1: p1.x,
          y1: p1.y,
          x2: p2.x,
          y2: p2.y,
          midX: mid.x,
          midY: mid.y,
        };
        grids.push(entry);
        byKey.set(`${part.view.id}::${g.id}`, entry);
      }
    }

    return { partTransforms: transforms, screenGrids: grids, screenGridByKey: byKey };
  }, [placedParts, geometryByViewId, viewAlignments, baseViewId, dragPart]);

  const toSvgPoint = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    // Use exact CTM inverse so preserveAspectRatio="xMidYMid meet" letterboxing never shifts endpoints
    const ctm = typeof svg.getScreenCTM === "function" ? svg.getScreenCTM() : null;
    if (ctm && typeof svg.createSVGPoint === "function") {
      try {
        const pt = svg.createSVGPoint();
        pt.x = clientX;
        pt.y = clientY;
        const transformed = pt.matrixTransform(ctm.inverse());
        if (Number.isFinite(transformed.x) && Number.isFinite(transformed.y)) {
          return { x: transformed.x, y: transformed.y };
        }
      } catch {
        // Fallback below
      }
    }
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    const scale = Math.min(rect.width / PREMODEL_VB_W, rect.height / PREMODEL_VB_H);
    const padX = (rect.width - PREMODEL_VB_W * scale) / 2;
    const padY = (rect.height - PREMODEL_VB_H * scale) / 2;
    return {
      x: (clientX - rect.left - padX) / Math.max(0.0001, scale),
      y: (clientY - rect.top - padY) / Math.max(0.0001, scale),
    };
  }, []);

  const pickClosestAnchorSide = useCallback(
    (entry: ScreenGridEntry, sx: number, sy: number): GridAnchorSide => {
      const anchors = resolveGridBadgeAnchorsForEntry(entry, entry.isPlan);
      let best = anchors[0];
      let bestD = Infinity;
      for (const a of anchors) {
        const d = Math.hypot(sx - a.badgeX, sy - a.badgeY);
        if (d < bestD) {
          bestD = d;
          best = a;
        }
      }
      return best.side;
    },
    []
  );

  const findNearestOtherGrid = useCallback(
    (
      sx: number,
      sy: number,
      excludeViewId: string
    ): { entry: ScreenGridEntry; side: GridAnchorSide } | null => {
      let bestEntry: ScreenGridEntry | null = null;
      let bestSide: GridAnchorSide | null = null;
      let bestDist = 18;
      for (const entry of screenGrids) {
        if (entry.viewId === excludeViewId) continue;
        const anchors = resolveGridBadgeAnchorsForEntry(entry, entry.isPlan);
        for (const a of anchors) {
          const db = Math.hypot(sx - a.badgeX, sy - a.badgeY);
          if (db <= 16 && db < bestDist) {
            bestDist = db;
            bestEntry = entry;
            bestSide = a.side;
          }
        }
        const d = pointToSegmentDist(sx, sy, entry.x1, entry.y1, entry.x2, entry.y2);
        if (d < bestDist) {
          bestDist = d;
          bestEntry = entry;
          bestSide = pickClosestAnchorSide(entry, sx, sy);
        }
      }
      return bestEntry && bestSide ? { entry: bestEntry, side: bestSide } : null;
    },
    [screenGrids, pickClosestAnchorSide]
  );

  const createConnection = useCallback(
    (
      fromViewId: string,
      fromGridId: string,
      fromLabel: string,
      toViewId: string,
      toGridId: string,
      toLabel: string,
      fromAnchorSide?: GridAnchorSide,
      toAnchorSide?: GridAnchorSide
    ) => {
      if (readOnly || fromViewId === toViewId) return;
      const exists = connections.some(
        (c) =>
          (c.fromViewId === fromViewId &&
            c.fromGridId === fromGridId &&
            c.toViewId === toViewId &&
            c.toGridId === toGridId) ||
          (c.fromViewId === toViewId &&
            c.fromGridId === toGridId &&
            c.toViewId === fromViewId &&
            c.toGridId === fromGridId)
      );
      if (exists) {
        setNotice(`「${fromLabel}」と「${toLabel}」は既に接続されています。`);
        return;
      }
      const newConn: PreModelGridConnection = {
        id: `conn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        fromViewId,
        fromGridId,
        fromLabel,
        ...(fromAnchorSide ? { fromAnchorSide } : {}),
        toViewId,
        toGridId,
        toLabel,
        ...(toAnchorSide ? { toAnchorSide } : {}),
      };
      const nextConns = [...connections, newConn];
      let nextViews = attachGridConnectionsToViews(allViews, nextConns);
      const { viewAlignments: nextAlignments } = evaluatePreModelAlignment(
        nextViews,
        geometryByViewId,
        nextConns
      );
      let autoNotice = `通り芯「${fromLabel}」と「${toLabel}」を接続しました。`;
      for (const al of nextAlignments.values()) {
        if (
          al.connectionCount >= 2 &&
          al.recommendedCalibrationFactor &&
          al.recommendedScaleDenominator
        ) {
          const tv = nextViews.find((v) => v.id === al.targetViewId);
          if (al.inconsistentDrawing) {
            autoNotice = `図面不整合（通り芯スパン不一致）を検出しました（${tv?.label || "パーツ"}: ${al.summary}）。`;
          } else if (al.status === "mismatch") {
            nextViews = applyRecommendedAlignmentToViews(
              nextViews,
              al.targetViewId,
              al,
              geometryByViewId,
              nextConns
            );
            autoNotice = `通り芯スパン比から「${tv?.label || "パーツ"}」の縮尺を 1/${al.recommendedScaleDenominator} へ自動調整しました。`;
          }
        }
      }
      // Keep sectionAnchor.anchorSide & orientationAxis synchronized with the latest 2D grid connection
      const basePlanViews = nextViews.filter((v) => v.kind === "plan");
      if (basePlanViews.length > 0) {
        nextViews = nextViews.map((v) => {
          if (isPlanLikeViewKind(v.kind)) return v;
          const secGeo = geometryByViewId.get(v.id);
          for (const bv of basePlanViews) {
            const baseGeo = geometryByViewId.get(bv.id);
            const resolved = resolveConnectedSectionAxisAndLabel(
              v,
              bv,
              secGeo,
              baseGeo,
              nextConns
            );
            if (!resolved) continue;
            if (
              resolved.anchorSide &&
              (v.sectionAnchor?.anchorSide !== resolved.anchorSide ||
                v.sectionAnchor?.orientationAxis !== resolved.orientationAxis)
            ) {
              return {
                ...v,
                sectionAnchor: {
                  ...(v.sectionAnchor || {
                    x: v.cropBounds.x,
                    y: resolveSectionGlY(v),
                    gridLabel: resolved.gridLabel,
                    levelLabel: "GL",
                    elevationMm: 0,
                    orientationAxis: resolved.orientationAxis,
                    planeOffsetMm: 0,
                  }),
                  orientationAxis: resolved.orientationAxis,
                  anchorSide: resolved.anchorSide,
                },
              };
            }
            break;
          }
          return v;
        });
      }
      commitAllViews(nextViews);
      setNotice(autoNotice);
    },
    [readOnly, connections, allViews, geometryByViewId, commitAllViews, setNotice]
  );

  const removeConnection = useCallback(
    (connId: string) => {
      if (readOnly) return;
      commitAllViews(
        attachGridConnectionsToViews(
          allViews,
          connections.filter((c) => c.id !== connId)
        )
      );
      setNotice("通り芯の接続を解除しました。");
    },
    [readOnly, connections, allViews, commitAllViews, setNotice]
  );

  const unplacePart = useCallback(
    (viewId: string) => {
      if (readOnly) return;
      updateSingleView(viewId, (v) => {
        const rest = { ...v, canvasPosition: null };
        delete rest.layoutSlot;
        return rest;
      });
      setPendingGrid((prev) => (prev?.viewId === viewId ? null : prev));
      setNotice("パーツを未配置に戻しました。");
    },
    [readOnly, updateSingleView, setPendingGrid, setNotice]
  );

  const quickPlacePart = useCallback(
    (part: FlattenedPart) => {
      if (readOnly) return;
      const others = placedParts.map((p) => ({
        id: p.view.id,
        x: p.pos.x,
        y: p.pos.y,
        w: p.dim.w,
        h: p.dim.h,
      }));
      let rawX = Math.round((PREMODEL_VB_W - part.dim.w) / 2);
      let rawY = Math.round((PREMODEL_VB_H - part.dim.h) / 2);
      if (others.length > 0 && part.view.kind !== "plan") {
        rawX = Math.min(PREMODEL_VB_W - part.dim.w - 24, 48 + (others.length % 3) * 304);
        rawY = Math.min(PREMODEL_VB_H - part.dim.h - 24, 520);
      }
      const snapped = computeSnapGuides(rawX, rawY, part.dim.w, part.dim.h, others, 14);
      const nextOrder = getNextOrder();
      updateSingleView(part.view.id, (v) => {
        const rest = {
          ...v,
          canvasPosition: { x: snapped.x, y: snapped.y, order: nextOrder },
        };
        delete rest.layoutSlot;
        return rest;
      });
      setNotice(`「${part.view.label}」をキャンバスへ配置しました。`);
    },
    [readOnly, placedParts, getNextOrder, updateSingleView, setNotice]
  );

  const removePartFromModel = useCallback(
    (drawingId: string, viewId: string, label: string) => {
      if (readOnly) return;
      const nextViews = allViews
        .filter((v) => v.id !== viewId)
        .map((v) =>
          v.gridConnections && v.gridConnections.length > 0
            ? {
                ...v,
                gridConnections: v.gridConnections.filter(
                  (c) => c.fromViewId !== viewId && c.toViewId !== viewId
                ),
              }
            : v
        );
      commitAllViews(nextViews);
      setPendingGrid((prev) => (prev?.viewId === viewId ? null : prev));
      setNotice(`「${label}」をこのモデルから外しました（元図面の候補は残ります）。`);
    },
    [readOnly, allViews, commitAllViews, setNotice]
  );

  const candidateGroups = useMemo(
    () =>
      sources
        .filter((s) => (s.libraryViews?.length || 0) > 0)
        .map((s) => ({
          drawingId: s.drawingId,
          drawingTitle: s.drawingTitle,
          parts: s.libraryViews || [],
        })),
    [sources]
  );

  const importedSourceIdSet = useMemo(() => {
    const ids = new Set<string>();
    for (const p of allParts) {
      ids.add(p.view.id);
      if (p.view.sourceLibraryPartId) ids.add(p.view.sourceLibraryPartId);
    }
    return ids;
  }, [allParts]);

  const handleImportSelectedCandidates = useCallback(() => {
    if (readOnly || selectedCandidateKeys.size === 0) return;
    const byDrawing = new Map<string, DrawingViewDefinition[]>();
    for (const src of sources) {
      byDrawing.set(src.drawingId, [...(src.views || [])]);
    }
    let importedCount = 0;
    for (const src of sources) {
      const libList = src.libraryViews || [];
      if (libList.length === 0) continue;
      const targetList = byDrawing.get(src.drawingId) || [];
      for (const libPart of libList) {
        const key = `${src.drawingId}::${libPart.id}`;
        if (!selectedCandidateKeys.has(key)) continue;
        targetList.push(cloneLibraryPartForModel(libPart));
        importedCount += 1;
      }
      byDrawing.set(src.drawingId, targetList);
    }
    if (importedCount === 0) return;
    const updates = sources.map((src) => ({
      drawingId: src.drawingId,
      views: byDrawing.get(src.drawingId) || [],
    }));
    onChangeSources(updates);
    setSelectedCandidateKeys(new Set());
    setNotice(
      `選択した${importedCount}件をこのモデル専用として取り込みました（元図面と他モデルには影響しません）。`
    );
  }, [readOnly, selectedCandidateKeys, sources, onChangeSources, setNotice]);

  const toggleViewAttrFilter = useCallback(
    (
      viewId: string,
      field: "excludedColors" | "excludedLayerIds" | "excludedLineStyles",
      rawValue: string,
      label: string
    ) => {
      if (readOnly) return;
      const value =
        field === "excludedColors"
          ? normalizeColorKey(rawValue)
          : field === "excludedLineStyles"
            ? rawValue.trim().toLowerCase()
            : rawValue.trim();
      if (!value) return;
      let removed = false;
      updateSingleView(viewId, (v) => {
        const cur = normalizeEntityFilter(v.entityFilter);
        const nextSet = new Set(cur[field]);
        if (nextSet.has(value)) {
          nextSet.delete(value);
          removed = true;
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
        removed ? `${label} を抽出対象に復元しました。` : `${label} を一括除外しました。`
      );
    },
    [readOnly, updateSingleView, setNotice]
  );

  const pickedViewFilter = useMemo(() => {
    if (!pickedSeg) return null;
    const v = allViews.find((item) => item.id === pickedSeg.viewId);
    return v ? normalizeEntityFilter(v.entityFilter) : null;
  }, [pickedSeg, allViews]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPendingGrid(null);
        setDragConn(null);
        setHoverTargetKey(null);
        setHoverSvgPt(null);
        setPickedSeg(null);
        setDragPart(null);
        setDragGl(null);
        setDropGhost(null);
        setSnapGuides([]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Free-placement header drag
  const handlePartHeaderPointerDown = (
    e: React.PointerEvent<SVGElement>,
    part: FlattenedPart & { pos: CanvasPosition }
  ) => {
    if (readOnly || e.button !== 0) return;
    e.stopPropagation();
    const pt = toSvgPoint(e.clientX, e.clientY);
    svgRef.current?.setPointerCapture(e.pointerId);
    setDragPart({
      viewId: part.view.id,
      startSvgX: pt.x,
      startSvgY: pt.y,
      origX: part.pos.x,
      origY: part.pos.y,
      currX: part.pos.x,
      currY: part.pos.y,
      w: part.dim.w,
      h: part.dim.h,
      order: getNextOrder(),
      moved: false,
    });
  };

  // Section GL=0 horizontal datum line vertical drag
  const handleGlHandlePointerDown = (
    e: React.PointerEvent<SVGElement>,
    part: FlattenedPart,
    scale: number,
    cbMinY: number,
    cbH: number
  ) => {
    if (readOnly || e.button !== 0) return;
    e.stopPropagation();
    const pt = toSvgPoint(e.clientX, e.clientY);
    const origY = resolveSectionGlY(part.view);
    svgRef.current?.setPointerCapture(e.pointerId);
    setDragGl({
      viewId: part.view.id,
      viewLabel: part.view.label,
      startSvgY: pt.y,
      origGlY: origY,
      currGlY: origY,
      scale,
      minY: cbMinY,
      height: cbH,
      moved: false,
    });
  };

  // Grid line D&D / 2-click (remembers which end badge side was grabbed or closest)
  const handleGridPointerDown = (
    e: React.PointerEvent<SVGElement>,
    entry: ScreenGridEntry,
    preferredSide?: GridAnchorSide
  ) => {
    if (readOnly || e.button !== 0) return;
    e.stopPropagation();
    const pt = toSvgPoint(e.clientX, e.clientY);
    const chosenSide = preferredSide ?? pickClosestAnchorSide(entry, pt.x, pt.y);
    const anchor = resolveGridBadgeAnchor(entry, chosenSide);
    setDragConn({
      fromViewId: entry.viewId,
      fromGridId: entry.grid.id,
      fromLabel: entry.grid.label,
      fromAnchorSide: anchor.side,
      startX: anchor.badgeX,
      startY: anchor.badgeY,
      currX: anchor.badgeX,
      currY: anchor.badgeY,
      moved: false,
    });
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragGl) {
      const pt = toSvgPoint(e.clientX, e.clientY);
      const dySvg = pt.y - dragGl.startSvgY;
      const minBound = dragGl.minY - dragGl.height * 0.25;
      const maxBound = dragGl.minY + dragGl.height * 1.25;
      const rawNext = dragGl.origGlY - dySvg / Math.max(0.0001, dragGl.scale);
      const nextY = Math.round(Math.max(minBound, Math.min(maxBound, rawNext)) * 10) / 10;
      const moved = dragGl.moved || Math.abs(dySvg) > 2;
      setDragGl({ ...dragGl, currGlY: nextY, moved });
      return;
    }

    if (dragPart) {
      const pt = toSvgPoint(e.clientX, e.clientY);
      const dx = pt.x - dragPart.startSvgX;
      const dy = pt.y - dragPart.startSvgY;
      const moved = dragPart.moved || Math.hypot(dx, dy) > 3;
      if (moved) {
        const others = placedParts
          .filter((p) => p.view.id !== dragPart.viewId)
          .map((p) => ({
            id: p.view.id,
            x: p.pos.x,
            y: p.pos.y,
            w: p.dim.w,
            h: p.dim.h,
          }));
        const snap = computeSnapGuides(
          dragPart.origX + dx,
          dragPart.origY + dy,
          dragPart.w,
          dragPart.h,
          others,
          14
        );
        setSnapGuides(snap.guides);
        setDragPart({ ...dragPart, currX: snap.x, currY: snap.y, moved: true });
      }
      return;
    }

    if (dragConn) {
      const pt = toSvgPoint(e.clientX, e.clientY);
      const moved =
        dragConn.moved || Math.hypot(pt.x - dragConn.startX, pt.y - dragConn.startY) > 6;
      setDragConn({ ...dragConn, currX: pt.x, currY: pt.y, moved });
      if (moved) {
        const target = findNearestOtherGrid(pt.x, pt.y, dragConn.fromViewId);
        setHoverTargetKey(
          target ? `${target.entry.viewId}::${target.entry.grid.id}` : null
        );
      }
      return;
    }

    if (pendingGrid) {
      setHoverSvgPt(toSvgPoint(e.clientX, e.clientY));
    }
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragGl) {
      const dg = dragGl;
      setDragGl(null);
      if (dg.moved && !readOnly) {
        updateSingleView(dg.viewId, (v) => setSectionGlDatumY(v, dg.currGlY));
        setNotice(`「${dg.viewLabel}」の GL=0 基準線を更新しました。`);
      }
      return;
    }

    if (dragPart) {
      const dp = dragPart;
      setDragPart(null);
      setSnapGuides([]);
      if (dp.moved) {
        updateSingleView(dp.viewId, (v) => {
          const rest = {
            ...v,
            canvasPosition: { x: dp.currX, y: dp.currY, order: dp.order },
          };
          delete rest.layoutSlot;
          return rest;
        });
      }
      return;
    }

    if (!dragConn) return;
    const dc = dragConn;
    const pt = toSvgPoint(e.clientX, e.clientY);
    setDragConn(null);
    setHoverTargetKey(null);

    if (dc.moved) {
      const target = findNearestOtherGrid(pt.x, pt.y, dc.fromViewId);
      if (target) {
        createConnection(
          dc.fromViewId,
          dc.fromGridId,
          dc.fromLabel,
          target.entry.viewId,
          target.entry.grid.id,
          target.entry.grid.label,
          dc.fromAnchorSide,
          target.side
        );
        setPendingGrid(null);
      }
      return;
    }

    const clicked = screenGridByKey.get(`${dc.fromViewId}::${dc.fromGridId}`);
    if (!clicked) return;
    const clickedAnchor = resolveGridBadgeAnchor(clicked, dc.fromAnchorSide);

    if (!pendingGrid) {
      setPendingGrid({
        viewId: clicked.viewId,
        gridId: clicked.grid.id,
        label: clicked.grid.label,
        anchorSide: clickedAnchor.side,
        sx: clickedAnchor.badgeX,
        sy: clickedAnchor.badgeY,
      });
      setHoverSvgPt(pt);
      setNotice(
        `接続元の通り芯「${clicked.grid.label}」を選択しました。相手パーツの通り芯をクリックしてください。`
      );
    } else if (
      pendingGrid.viewId === clicked.viewId &&
      pendingGrid.gridId === clicked.grid.id &&
      pendingGrid.anchorSide === clickedAnchor.side
    ) {
      setPendingGrid(null);
      setHoverSvgPt(null);
      setNotice(null);
    } else if (pendingGrid.viewId !== clicked.viewId) {
      createConnection(
        pendingGrid.viewId,
        pendingGrid.gridId,
        pendingGrid.label,
        clicked.viewId,
        clicked.grid.id,
        clicked.grid.label,
        pendingGrid.anchorSide,
        clickedAnchor.side
      );
      setPendingGrid(null);
      setHoverSvgPt(null);
    } else {
      setPendingGrid({
        viewId: clicked.viewId,
        gridId: clicked.grid.id,
        label: clicked.grid.label,
        anchorSide: clickedAnchor.side,
        sx: clickedAnchor.badgeX,
        sy: clickedAnchor.badgeY,
      });
      setHoverSvgPt(pt);
    }
  };

  // HTML5 Drag & Drop from Left Sidebar onto Free Canvas
  const handleCanvasDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (readOnly) return;
    const viewId = draggingSidebarViewIdRef.current;
    if (!viewId) return;
    const part = allParts.find((p) => p.view.id === viewId);
    if (!part) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const pt = toSvgPoint(e.clientX, e.clientY);
    const others = placedParts
      .filter((p) => p.view.id !== viewId)
      .map((p) => ({
        id: p.view.id,
        x: p.pos.x,
        y: p.pos.y,
        w: p.dim.w,
        h: p.dim.h,
      }));
    const snap = computeSnapGuides(
      pt.x - part.dim.w / 2,
      pt.y - part.dim.h / 2,
      part.dim.w,
      part.dim.h,
      others,
      14
    );
    setSnapGuides(snap.guides);
    setDropGhost({ viewId, x: snap.x, y: snap.y, w: part.dim.w, h: part.dim.h });
  };

  const handleCanvasDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (readOnly) return;
    e.preventDefault();
    const viewId =
      e.dataTransfer.getData("text/plain") || draggingSidebarViewIdRef.current;
    draggingSidebarViewIdRef.current = null;
    const ghost = dropGhost;
    setDropGhost(null);
    setSnapGuides([]);
    if (!viewId) return;
    const part = allParts.find((p) => p.view.id === viewId);
    if (!part) return;

    const pt = toSvgPoint(e.clientX, e.clientY);
    const others = placedParts
      .filter((p) => p.view.id !== viewId)
      .map((p) => ({
        id: p.view.id,
        x: p.pos.x,
        y: p.pos.y,
        w: p.dim.w,
        h: p.dim.h,
      }));
    const finalPos =
      ghost && ghost.viewId === viewId
        ? { x: ghost.x, y: ghost.y }
        : computeSnapGuides(
            pt.x - part.dim.w / 2,
            pt.y - part.dim.h / 2,
            part.dim.w,
            part.dim.h,
            others,
            14
          );

    const nextOrder = getNextOrder();
    updateSingleView(viewId, (v) => {
      const rest = {
        ...v,
        canvasPosition: { x: finalPos.x, y: finalPos.y, order: nextOrder },
      };
      delete rest.layoutSlot;
      return rest;
    });
    setNotice(`「${part.view.label}」を自由配置キャンバスへ配置しました。`);
  };

  const mismatchedAlignments = useMemo(
    () =>
      Array.from(viewAlignments.values()).filter((a) => a.status === "mismatch"),
    [viewAlignments]
  );

  const okCount = useMemo(
    () =>
      Array.from(connectionResults.values()).filter((r) => r.status === "ok").length,
    [connectionResults]
  );

  return (
    <div
      data-testid="premodel-layout-canvas"
      className="flex-1 min-h-0 min-w-0 w-full max-w-full overflow-hidden flex flex-col bg-slate-950 text-slate-100"
    >
      {/* Top Legend & Action Strip */}
      <div className="shrink-0 w-full flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-4 py-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1 font-bold text-sky-300">
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>モデル前配置（自由配置キャンバス）</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] text-slate-300">
            <span className="inline-block h-0.5 w-4 bg-cyan-400" />
            <span>通り芯</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] text-slate-300">
            <span className="inline-block h-0.5 w-4 bg-slate-100" />
            <span>設計実線</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300">
            <span className="inline-block h-0.5 w-4 bg-emerald-500" />
            <span>整合OK</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] text-rose-300">
            <span className="inline-block h-0.5 w-4 bg-rose-500" />
            <span>ズレあり</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {pendingGrid && (
            <span className="inline-flex items-center gap-1.5 rounded bg-fuchsia-950/90 border border-fuchsia-500 px-2 py-0.5 text-[10px] text-fuchsia-200 font-bold">
              <span>「{pendingGrid.label}」選択中：相手パーツの通り芯をクリック</span>
              <button
                type="button"
                onClick={() => setPendingGrid(null)}
                className="text-fuchsia-300 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}
          {!readOnly && allParts.length > 0 && (
            <button
              type="button"
              data-testid="premodel-auto-arrange-btn"
              onClick={() => {
                commitAllViews(autoArrangePartsOnCanvas(allViews));
                setNotice("未配置のモデルパーツを見やすく自動整列しました。");
              }}
              className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1 text-[10px] font-bold text-sky-300"
            >
              <Sparkles className="h-3 w-3" />
              <span>自動整列</span>
            </button>
          )}
          {!readOnly && connections.length > 0 && (
            <button
              type="button"
              onClick={() => {
                commitAllViews(attachGridConnectionsToViews(allViews, []));
                setPendingGrid(null);
                setNotice("すべての通り芯接続を解除しました。");
              }}
              className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-rose-950 border border-slate-700 px-2 py-1 text-[10px] font-semibold text-slate-300 hover:text-rose-300"
            >
              <Unlink className="h-3 w-3" />
              <span>接続全解除</span>
            </button>
          )}
          {!readOnly && onSaveAll && (
            <button
              type="button"
              data-testid="premodel-save-all-btn"
              disabled={saving}
              onClick={onSaveAll}
              className="inline-flex items-center gap-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-2.5 py-1 text-[10px] font-bold text-white"
            >
              <Save className="h-3 w-3" />
              <span>{saving ? "保存中..." : "保存"}</span>
            </button>
          )}
          {onSwitchTo3D && (
            <button
              type="button"
              onClick={onSwitchTo3D}
              className="inline-flex items-center gap-1 rounded bg-amber-600 hover:bg-amber-500 px-2.5 py-1 text-[10px] font-bold text-white"
            >
              <Box className="h-3 w-3" />
              <span>3Dモデルで確認</span>
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="shrink-0 flex items-center justify-between gap-2 bg-sky-950/80 border-b border-sky-800 px-3 py-1 text-[11px] text-sky-200">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {pickedSeg && pickedViewFilter && (() => {
        const pickedColorKey = normalizeColorKey(pickedSeg.color);
        const pickedStyleKey = pickedSeg.lineStyle.toLowerCase();
        const colorExcluded = pickedViewFilter.excludedColors.includes(pickedColorKey);
        const layerExcluded = pickedViewFilter.excludedLayerIds.includes(pickedSeg.layerId);
        const styleExcluded = pickedViewFilter.excludedLineStyles.includes(pickedStyleKey);
        const reasonParts: string[] = [];
        if (layerExcluded) reasonParts.push(`レイヤー「${pickedSeg.layerName}」が除外設定`);
        if (colorExcluded) reasonParts.push(`色 ${pickedColorKey} が除外設定`);
        if (styleExcluded) reasonParts.push(`線種「${LINE_STYLE_LABELS[pickedStyleKey] || pickedStyleKey}」が除外設定`);
        const statusReason = reasonParts.join(" / ");

        return (
        <div
          data-testid="premodel-attr-bar"
          onMouseLeave={() => setHoverPreview(null)}
          className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-pink-600/70 bg-slate-900 px-3 py-1.5 text-[11px]"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-pink-300">
              [{pickedSeg.viewLabel}]
            </span>
            <span
              data-testid="premodel-attr-status"
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                statusReason
                  ? "bg-amber-950/80 border border-amber-700/80 text-amber-200"
                  : "bg-emerald-950/80 border border-emerald-700/80 text-emerald-300"
              }`}
            >
              {statusReason ? `状態：除外中（理由：${statusReason}）` : "状態：有効"}
            </span>
            <span className="inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px]">
              <span
                className="inline-block h-2.5 w-2.5 rounded-sm border border-slate-500"
                style={{ backgroundColor: pickedSeg.color }}
              />
              {pickedSeg.color}
            </span>
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200">
              レイヤー: {pickedSeg.layerName}
            </span>
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200">
              線種: {LINE_STYLE_LABELS[pickedSeg.lineStyle] || pickedSeg.lineStyle}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="premodel-attr-toggle-color"
              disabled={readOnly}
              onMouseEnter={() =>
                setHoverPreview({ viewId: pickedSeg.viewId, kind: "color", value: pickedColorKey })
              }
              onMouseLeave={() => setHoverPreview(null)}
              onClick={() => {
                setHoverPreview(null);
                toggleViewAttrFilter(
                  pickedSeg.viewId,
                  "excludedColors",
                  pickedSeg.color,
                  `色 ${pickedSeg.color}`
                );
              }}
              className={`rounded px-2 py-0.5 text-[10px] font-bold transition disabled:opacity-40 ${
                colorExcluded
                  ? "bg-emerald-700 hover:bg-emerald-600 text-white"
                  : "bg-slate-800 hover:bg-rose-900 border border-slate-600 text-slate-100"
              }`}
            >
              {colorExcluded ? "色を有効に戻す" : "同じ色を除外"}
            </button>
            <button
              type="button"
              data-testid="premodel-attr-toggle-layer"
              disabled={readOnly}
              onMouseEnter={() =>
                setHoverPreview({ viewId: pickedSeg.viewId, kind: "layer", value: pickedSeg.layerId })
              }
              onMouseLeave={() => setHoverPreview(null)}
              onClick={() => {
                setHoverPreview(null);
                toggleViewAttrFilter(
                  pickedSeg.viewId,
                  "excludedLayerIds",
                  pickedSeg.layerId,
                  `レイヤー「${pickedSeg.layerName}」`
                );
              }}
              className={`rounded px-2 py-0.5 text-[10px] font-bold transition disabled:opacity-40 ${
                layerExcluded
                  ? "bg-emerald-700 hover:bg-emerald-600 text-white"
                  : "bg-slate-800 hover:bg-rose-900 border border-slate-600 text-slate-100"
              }`}
            >
              {layerExcluded ? "レイヤーを有効に戻す" : "同じレイヤーを除外"}
            </button>
            <button
              type="button"
              data-testid="premodel-attr-toggle-style"
              disabled={readOnly}
              onMouseEnter={() =>
                setHoverPreview({ viewId: pickedSeg.viewId, kind: "style", value: pickedStyleKey })
              }
              onMouseLeave={() => setHoverPreview(null)}
              onClick={() => {
                setHoverPreview(null);
                toggleViewAttrFilter(
                  pickedSeg.viewId,
                  "excludedLineStyles",
                  pickedSeg.lineStyle,
                  `線種「${LINE_STYLE_LABELS[pickedSeg.lineStyle] || pickedSeg.lineStyle}」`
                );
              }}
              className={`rounded px-2 py-0.5 text-[10px] font-bold transition disabled:opacity-40 ${
                styleExcluded
                  ? "bg-emerald-700 hover:bg-emerald-600 text-white"
                  : "bg-slate-800 hover:bg-rose-900 border border-slate-600 text-slate-100"
              }`}
            >
              {styleExcluded ? "線種を有効に戻す" : "同じ線種を除外"}
            </button>
            <button
              type="button"
              onClick={() => {
                setHoverPreview(null);
                setPickedSeg(null);
              }}
              className="rounded p-0.5 text-slate-400 hover:text-white"
              title="閉じる"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        );
      })()}

      {/* Main Split: Left Model Parts Sidebar + Center Free-Placement Canvas */}
      <div className="flex-1 min-h-0 min-w-0 w-full flex overflow-hidden">
        {/* Left Sidebar: Drawing-Grouped Active Parts & Flat Candidate Picker */}
        <aside
          data-testid="premodel-parts-sidebar"
          className="w-[276px] shrink-0 min-w-0 border-r border-slate-800 bg-slate-900 flex flex-col min-h-0 overflow-hidden"
        >
          <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-800 px-3 py-2">
            <span className="font-bold text-xs text-slate-100">
              モデルパーツ ({allParts.length})
            </span>
            {!readOnly && onCreatePart && (
              <button
                type="button"
                data-testid="premodel-create-part-btn"
                onClick={() => onCreatePart()}
                className="inline-flex items-center gap-1 rounded bg-sky-600 hover:bg-sky-500 px-2 py-1 text-[10px] font-bold text-white shrink-0"
              >
                <Plus className="h-3 w-3" />
                <span>パーツを切り出す</span>
              </button>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden fitcad-table-scroll p-2 space-y-2.5">
            {allParts.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-700 p-2.5 text-[10px] text-slate-400 space-y-1.5">
                <p>このモデルに取り込まれたパーツはまだありません。</p>
                <p className="text-slate-500">
                  下の候補一覧から必要なパーツを選んで取り込むか、「パーツを切り出す」から新規作成してください。
                </p>
              </div>
            ) : (
              sources.map((src) => {
                const dParts = allParts.filter((p) => p.drawingId === src.drawingId);
                if (dParts.length === 0) return null;
                return (
                  <div
                    key={src.drawingId}
                    data-testid={`premodel-drawing-group-${src.drawingId}`}
                    className="rounded-lg border border-slate-800 bg-slate-950/50 overflow-hidden"
                  >
                    <div className="flex items-center justify-between gap-1 bg-slate-800/75 px-2 py-1">
                      <span className="text-[10px] font-bold text-slate-200 truncate">
                        {src.drawingTitle}
                      </span>
                      <span className="shrink-0 rounded bg-slate-700 px-1.5 py-0.5 text-[9px] font-bold text-slate-200">
                        {dParts.length}件
                      </span>
                    </div>
                    <div className="p-1.5 space-y-1.5">
                      {dParts.map((part) => {
                        const isPlaced = part.pos !== null;
                        const kindMeta = getDrawingViewKindMeta(part.view.kind);
                        const geo = geometryByViewId.get(part.view.id);
                        const manualCount = part.view.excludedEntityIds?.length || 0;

                        return (
                          <div
                            key={part.view.id}
                            data-testid={`part-card-${part.view.id}`}
                            draggable={!readOnly}
                            onDragStart={(e) => {
                              if (readOnly) return;
                              draggingSidebarViewIdRef.current = part.view.id;
                              e.dataTransfer.setData("text/plain", part.view.id);
                              e.dataTransfer.effectAllowed = "move";
                            }}
                            onDragEnd={() => {
                              draggingSidebarViewIdRef.current = null;
                              setDropGhost(null);
                              setSnapGuides([]);
                            }}
                            onClick={() => onEditPart?.(part.drawingId, part.view.id)}
                            className={`group rounded-lg border p-1.5 cursor-grab active:cursor-grabbing transition ${
                              isPlaced
                                ? "border-emerald-800/70 bg-slate-950/80 hover:border-emerald-500"
                                : "border-slate-700 bg-slate-950/40 hover:border-sky-500"
                            }`}
                            title="ドラッグしてキャンバスへ配置（クリックで編集）"
                          >
                            <div className="flex items-start gap-2">
                              <PartThumbnailSvg
                                geo={geo}
                                isPlan={part.view.kind === "plan"}
                                isUpperPlan={part.view.kind === "upper_plan"}
                              />
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-bold text-[11px] text-slate-100 truncate">
                                    {part.view.label}
                                  </span>
                                  <span
                                    className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-bold ${
                                      isPlaced
                                        ? "bg-emerald-950 text-emerald-300 border border-emerald-700/70"
                                        : "bg-slate-800 text-slate-400"
                                    }`}
                                  >
                                    {isPlaced ? "配置済" : "未配置"}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1 text-[9px] text-slate-400">
                                  <span
                                    className="rounded px-1 py-0.5 font-bold text-slate-950"
                                    style={{ backgroundColor: kindMeta.color }}
                                  >
                                    {kindMeta.label}
                                  </span>
                                  <span>1/{part.view.scale.scaleDenominator}</span>
                                  {part.view.kind === "upper_plan" && (
                                    <span className="text-teal-300 font-mono">
                                      H:{part.view.baseHeightMm ?? DEFAULT_UPPER_PLAN_BASE_HEIGHT_MM}〜
                                      {(part.view.baseHeightMm ?? DEFAULT_UPPER_PLAN_BASE_HEIGHT_MM) +
                                        (part.view.wallHeightMm ?? DEFAULT_UPPER_PLAN_WALL_HEIGHT_MM)}
                                    </span>
                                  )}
                                  {manualCount > 0 && (
                                    <span className="text-rose-300">除外{manualCount}</span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="mt-1 flex items-center justify-end gap-1 pt-1 border-t border-slate-800/70">
                              {onEditPart && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onEditPart(part.drawingId, part.view.id);
                                  }}
                                  className="inline-flex items-center gap-0.5 rounded bg-slate-800 hover:bg-slate-700 px-1.5 py-0.5 text-[9px] font-semibold text-slate-200"
                                >
                                  <Pencil className="h-2.5 w-2.5" />
                                  <span>編集</span>
                                </button>
                              )}
                              {!readOnly && (
                                <>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (isPlaced) unplacePart(part.view.id);
                                      else quickPlacePart(part);
                                    }}
                                    className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                                      isPlaced
                                        ? "bg-slate-800 hover:bg-amber-950 text-slate-300 hover:text-amber-300"
                                        : "bg-sky-900/80 hover:bg-sky-700 text-sky-200"
                                    }`}
                                  >
                                    {isPlaced ? "配置解除" : "配置する"}
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`premodel-remove-part-${part.view.id}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      removePartFromModel(
                                        part.drawingId,
                                        part.view.id,
                                        part.view.label
                                      );
                                    }}
                                    className="rounded bg-slate-800 hover:bg-rose-950 px-1.5 py-0.5 text-[9px] font-semibold text-slate-400 hover:text-rose-300"
                                    title="このモデルから外す（他モデルには影響しません）"
                                  >
                                    外す
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}

            {/* Flat Candidate Selection Picker from Linked Drawings */}
            {!readOnly && candidateGroups.length > 0 && (
              <div
                data-testid="premodel-candidate-picker"
                className="rounded-lg border border-sky-800/70 bg-slate-950/70 p-2 space-y-2"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-bold text-sky-300">
                    図面パーツ候補から取り込む
                  </span>
                </div>
                <div className="space-y-1.5">
                  {candidateGroups.map((grp) => (
                    <div
                      key={grp.drawingId}
                      data-testid={`premodel-candidate-group-${grp.drawingId}`}
                      className="rounded border border-slate-800 bg-slate-900/70 overflow-hidden"
                    >
                      <div className="flex items-center justify-between gap-1 bg-slate-800/60 px-2 py-1 text-[9px] font-bold text-slate-300">
                        <span className="truncate">{grp.drawingTitle}</span>
                        <span className="shrink-0">{grp.parts.length}件</span>
                      </div>
                      <div className="p-1 space-y-0.5">
                        {grp.parts.map((libPart) => {
                          const key = `${grp.drawingId}::${libPart.id}`;
                          const checked = selectedCandidateKeys.has(key);
                          const alreadyImported = importedSourceIdSet.has(libPart.id);
                          const kindMeta = getDrawingViewKindMeta(libPart.kind);
                          return (
                            <label
                              key={key}
                              className="flex items-center justify-between gap-1.5 rounded px-1.5 py-1 text-[10px] hover:bg-slate-800/80 cursor-pointer"
                            >
                              <span className="flex items-center gap-1.5 min-w-0">
                                <input
                                  type="checkbox"
                                  data-testid={`premodel-candidate-checkbox-${libPart.id}`}
                                  checked={checked}
                                  onChange={() => {
                                    setSelectedCandidateKeys((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(key)) next.delete(key);
                                      else next.add(key);
                                      return next;
                                    });
                                  }}
                                />
                                <span className="truncate text-slate-200">{libPart.label}</span>
                              </span>
                              <span className="flex items-center gap-1 shrink-0">
                                <span
                                  className="rounded px-1 py-0.5 text-[8px] font-bold text-slate-950"
                                  style={{ backgroundColor: kindMeta.color }}
                                >
                                  {kindMeta.label}
                                </span>
                                {alreadyImported && (
                                  <span className="rounded bg-emerald-950 text-emerald-300 border border-emerald-800 px-1 py-0.5 text-[8px] font-bold">
                                    取込済
                                  </span>
                                )}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  data-testid="premodel-import-candidates-btn"
                  disabled={selectedCandidateKeys.size === 0}
                  onClick={handleImportSelectedCandidates}
                  className="w-full inline-flex items-center justify-center gap-1 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-40 px-2 py-1 text-[10px] font-bold text-white"
                >
                  <Plus className="h-3 w-3" />
                  <span>選択パーツを取り込む ({selectedCandidateKeys.size})</span>
                </button>
              </div>
            )}
          </div>
          <div className="shrink-0 border-t border-slate-800 px-3 py-1.5 text-[9px] text-slate-500">
            左カードをキャンバスへドラッグ配置。選択取込はモデル別に独立保存されます。
          </div>
        </aside>

        {/* Center Free-Placement Canvas */}
        <div
          data-testid="premodel-free-canvas"
          onDragOver={handleCanvasDragOver}
          onDragLeave={() => {
            setDropGhost(null);
            setSnapGuides([]);
          }}
          onDrop={handleCanvasDrop}
          className="flex-1 min-w-0 min-h-0 relative overflow-hidden bg-slate-950"
        >
          <svg
            ref={svgRef}
            viewBox={`0 0 ${PREMODEL_VB_W} ${PREMODEL_VB_H}`}
            preserveAspectRatio="xMidYMid meet"
            className="w-full h-full block select-none"
            onPointerMove={handleSvgPointerMove}
            onPointerUp={handleSvgPointerUp}
            onPointerCancel={() => {
              setDragConn(null);
              setDragPart(null);
              setDragGl(null);
              setSnapGuides([]);
              setHoverTargetKey(null);
            }}
          >
            <defs>
              <pattern
                id="premodel-free-grid"
                width="30"
                height="30"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 30 0 L 0 0 0 30"
                  fill="none"
                  stroke="rgba(148,163,184,0.07)"
                  strokeWidth="1"
                />
              </pattern>
            </defs>
            <rect x="0" y="0" width={PREMODEL_VB_W} height={PREMODEL_VB_H} fill="url(#premodel-free-grid)" />

            {/* Subtle center crosshair guide */}
            <g pointerEvents="none" opacity={placedParts.length === 0 ? 0.75 : 0.35}>
              <line
                x1={PREMODEL_VB_W / 2}
                y1={24}
                x2={PREMODEL_VB_W / 2}
                y2={PREMODEL_VB_H - 24}
                stroke="#38bdf8"
                strokeWidth="1"
                strokeDasharray="6 6"
                strokeOpacity="0.45"
              />
              <line
                x1={24}
                y1={PREMODEL_VB_H / 2}
                x2={PREMODEL_VB_W - 24}
                y2={PREMODEL_VB_H / 2}
                stroke="#38bdf8"
                strokeWidth="1"
                strokeDasharray="6 6"
                strokeOpacity="0.45"
              />
              <circle
                cx={PREMODEL_VB_W / 2}
                cy={PREMODEL_VB_H / 2}
                r={5}
                fill="none"
                stroke="#38bdf8"
                strokeWidth="1"
                strokeOpacity="0.55"
              />
            </g>

            {placedParts.length === 0 && (
              <g pointerEvents="none">
                <text
                  x={PREMODEL_VB_W / 2}
                  y={PREMODEL_VB_H / 2 - 16}
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize="16"
                  fontWeight="700"
                >
                  中央に平面図を置くと分かりやすいです
                </text>
                <text
                  x={PREMODEL_VB_W / 2}
                  y={PREMODEL_VB_H / 2 + 12}
                  textAnchor="middle"
                  fill="#64748b"
                  fontSize="12"
                >
                  左ペインのモデルパーツを好きな位置へドラッグして配置できます
                </text>
              </g>
            )}

            {/* Placed Parts */}
            {placedParts.map((part) => {
              const tf = partTransforms.get(part.view.id);
              const geo = geometryByViewId.get(part.view.id);
              if (!tf || !geo) return null;
              const isBase = part.view.id === baseViewId;
              const alignment = viewAlignments.get(part.view.id);
              const strokeCol =
                alignment?.status === "mismatch"
                  ? "#ef4444"
                  : alignment?.status === "ok"
                    ? "#22c55e"
                    : isBase
                      ? "#38bdf8"
                      : "#64748b";
              const kindMeta = getDrawingViewKindMeta(part.view.kind);
              const clipId = `part-clip-${part.view.id}`;
              const isDraggingThis = dragPart?.viewId === part.view.id;
              let sectionGlOverlay: {
                cbMinY: number;
                cbH: number;
                clampedY: number;
                isDraggingGl: boolean;
              } | null = null;
              if (!isPlanLikeViewKind(part.view.kind)) {
                const cbMinY = Math.min(
                  part.view.cropBounds.y,
                  part.view.cropBounds.y + part.view.cropBounds.height
                );
                const cbH = Math.max(1, Math.abs(part.view.cropBounds.height));
                const glWorldY =
                  dragGl?.viewId === part.view.id
                    ? dragGl.currGlY
                    : resolveSectionGlY(part.view);
                const glLocalY = glWorldY - cbMinY;
                const rawScreenY = tf.offsetY + (geo.height - glLocalY) * tf.scale;
                const clampedY = Math.max(
                  tf.y + PART_HEADER_H + 8,
                  Math.min(tf.y + tf.h - 8, rawScreenY)
                );
                sectionGlOverlay = {
                  cbMinY,
                  cbH,
                  clampedY,
                  isDraggingGl: dragGl?.viewId === part.view.id,
                };
              }

              return (
                <g
                  key={part.view.id}
                  data-testid={`placed-part-${part.view.id}`}
                  opacity={isDraggingThis ? 0.92 : 1}
                >
                  <defs>
                    <clipPath id={clipId}>
                      <rect
                        x={tf.x + 2}
                        y={tf.y + PART_HEADER_H + 2}
                        width={tf.w - 4}
                        height={tf.h - PART_HEADER_H - 4}
                        rx="5"
                      />
                    </clipPath>
                  </defs>

                  {/* Card body */}
                  <rect
                    x={tf.x}
                    y={tf.y}
                    width={tf.w}
                    height={tf.h}
                    rx="8"
                    fill="rgba(15, 23, 42, 0.9)"
                    stroke={strokeCol}
                    strokeWidth={isBase || alignment?.status === "mismatch" || isDraggingThis ? 2 : 1.25}
                  />

                  {/* Draggable Header Bar */}
                  <g
                    className={readOnly ? "" : "cursor-move"}
                    onPointerDown={(e) => handlePartHeaderPointerDown(e, part)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      if (!readOnly) unplacePart(part.view.id);
                    }}
                  >
                    <rect
                      x={tf.x + 1}
                      y={tf.y + 1}
                      width={tf.w - 2}
                      height={PART_HEADER_H - 1}
                      rx="7"
                      fill="rgba(30, 41, 59, 0.95)"
                    />
                    <circle
                      cx={tf.x + 11}
                      cy={tf.y + PART_HEADER_H / 2}
                      r={4}
                      fill={kindMeta.color}
                    />
                    <text
                      x={tf.x + 20}
                      y={tf.y + PART_HEADER_H / 2 + 0.5}
                      dominantBaseline="middle"
                      fill="#f8fafc"
                      fontSize="10.5"
                      fontWeight="700"
                    >
                      {part.view.label}
                      {part.view.kind === "upper_plan"
                        ? ` [上階 H:${part.view.baseHeightMm ?? DEFAULT_UPPER_PLAN_BASE_HEIGHT_MM}〜${(part.view.baseHeightMm ?? DEFAULT_UPPER_PLAN_BASE_HEIGHT_MM) + (part.view.wallHeightMm ?? DEFAULT_UPPER_PLAN_WALL_HEIGHT_MM)}]`
                        : ` (1/${part.view.scale.scaleDenominator})`}
                      {isBase ? " ★基準" : ""}
                    </text>

                    {/* Edit cleanup icon button */}
                    {onEditPart && (
                      <g
                        className="cursor-pointer"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditPart(part.drawingId, part.view.id);
                        }}
                      >
                        <rect
                          x={tf.x + tf.w - 42}
                          y={tf.y + 4}
                          width="17"
                          height="16"
                          rx="3"
                          fill="rgba(51, 65, 85, 0.8)"
                        />
                        <text
                          x={tf.x + tf.w - 33.5}
                          y={tf.y + 12.5}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill="#bae6fd"
                          fontSize="9"
                          fontWeight="700"
                        >
                          ✎
                        </text>
                      </g>
                    )}

                    {/* Unplace × button */}
                    {!readOnly && (
                      <g
                        data-testid={`unplace-part-${part.view.id}`}
                        className="cursor-pointer"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          unplacePart(part.view.id);
                        }}
                      >
                        <rect
                          x={tf.x + tf.w - 22}
                          y={tf.y + 4}
                          width="17"
                          height="16"
                          rx="3"
                          fill="rgba(51, 65, 85, 0.8)"
                        />
                        <text
                          x={tf.x + tf.w - 13.5}
                          y={tf.y + 12.5}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill="#cbd5e1"
                          fontSize="11"
                          fontWeight="700"
                        >
                          ×
                        </text>
                      </g>
                    )}
                  </g>

                  {/* Clipped Part Geometry (excluded rendered first underneath, active rendered high-contrast on top across ALL part types) */}
                  <g clipPath={`url(#${clipId})`}>
                    {[...geo.designSegments]
                      .sort((a, b) => Number(Boolean(b.excluded)) - Number(Boolean(a.excluded)))
                      .map((seg, i) => {
                      const sx1 = tf.offsetX + seg.x1 * tf.scale;
                      const sy1 = tf.offsetY + (geo.height - seg.y1) * tf.scale;
                      const sx2 = tf.offsetX + seg.x2 * tf.scale;
                      const sy2 = tf.offsetY + (geo.height - seg.y2) * tf.scale;
                      const isPicked =
                        pickedSeg?.viewId === part.view.id &&
                        Boolean(seg.entityId) &&
                        pickedSeg.entityId === seg.entityId;
                      const isHoverMatched =
                        hoverPreview?.viewId === part.view.id &&
                        ((hoverPreview.kind === "color" &&
                          Boolean(seg.color) &&
                          normalizeColorKey(seg.color) === hoverPreview.value) ||
                          (hoverPreview.kind === "layer" && seg.layerId === hoverPreview.value) ||
                          (hoverPreview.kind === "style" &&
                            (seg.lineStyle || "solid").toLowerCase() === hoverPreview.value));
                      const stroke = isHoverMatched
                        ? "#ec4899"
                        : isPicked
                          ? "#f472b6"
                          : seg.excluded
                            ? "#475569"
                            : isBase
                              ? "#f8fafc"
                              : "#fde68a";
                      const canPick =
                        !readOnly && Boolean(seg.entityId && seg.color && seg.layerId);
                      const handlePick = (e: React.MouseEvent<SVGLineElement>) => {
                        if (!canPick) return;
                        e.stopPropagation();
                        setPickedSeg({
                          viewId: part.view.id,
                          viewLabel: part.view.label,
                          entityId: seg.entityId!,
                          color: seg.color!,
                          lineStyle: seg.lineStyle || "solid",
                          layerId: seg.layerId!,
                          layerName: seg.layerName || seg.layerId!,
                        });
                      };
                      return (
                        <g key={`ds-${i}`}>
                          <line
                            x1={sx1}
                            y1={sy1}
                            x2={sx2}
                            y2={sy2}
                            stroke={stroke}
                            strokeWidth={
                              isHoverMatched ? 2.6 : isPicked ? 2.4 : seg.excluded ? 0.6 : seg.dashed ? 1.1 : 1.4
                            }
                            strokeOpacity={
                              isHoverMatched || isPicked ? 1 : seg.excluded ? 0.15 : seg.dashed ? 0.78 : 0.96
                            }
                            strokeDasharray={
                              isHoverMatched ? undefined : seg.excluded ? "2 3" : seg.dashed ? "4 3" : undefined
                            }
                          />
                          {canPick && (
                            <line
                              x1={sx1}
                              y1={sy1}
                              x2={sx2}
                              y2={sy2}
                              stroke="transparent"
                              strokeWidth={7}
                              className="cursor-pointer"
                              onClick={handlePick}
                            />
                          )}
                        </g>
                      );
                    })}
                    {[...geo.designCircles]
                      .sort((a, b) => Number(Boolean(b.excluded)) - Number(Boolean(a.excluded)))
                      .map((c, i) => {
                      const isPicked =
                        pickedSeg?.viewId === part.view.id &&
                        Boolean(c.entityId) &&
                        pickedSeg.entityId === c.entityId;
                      const isHoverMatched =
                        hoverPreview?.viewId === part.view.id &&
                        ((hoverPreview.kind === "color" &&
                          Boolean(c.color) &&
                          normalizeColorKey(c.color) === hoverPreview.value) ||
                          (hoverPreview.kind === "layer" && c.layerId === hoverPreview.value) ||
                          (hoverPreview.kind === "style" &&
                            (c.lineStyle || "solid").toLowerCase() === hoverPreview.value));
                      const canPick =
                        !readOnly && Boolean(c.entityId && c.color && c.layerId);
                      return (
                        <circle
                          key={`dc-${i}`}
                          cx={tf.offsetX + c.cx * tf.scale}
                          cy={tf.offsetY + (geo.height - c.cy) * tf.scale}
                          r={Math.max(1.5, c.radius * tf.scale)}
                          fill="none"
                          pointerEvents="stroke"
                          stroke={
                            isHoverMatched
                              ? "#ec4899"
                              : isPicked
                                ? "#f472b6"
                                : c.excluded
                                  ? "#475569"
                                  : isBase
                                    ? "#f8fafc"
                                    : "#fde68a"
                          }
                          strokeWidth={isHoverMatched ? 2.6 : isPicked ? 2.2 : c.excluded ? 0.6 : 1.35}
                          strokeOpacity={isHoverMatched || isPicked ? 1 : c.excluded ? 0.15 : 0.95}
                          strokeDasharray={isHoverMatched ? undefined : c.excluded ? "2 3" : undefined}
                          className={canPick ? "cursor-pointer" : undefined}
                          onClick={(e) => {
                            if (!canPick) return;
                            e.stopPropagation();
                            setPickedSeg({
                              viewId: part.view.id,
                              viewLabel: part.view.label,
                              entityId: c.entityId!,
                              color: c.color!,
                              lineStyle: c.lineStyle || "solid",
                              layerId: c.layerId!,
                              layerName: c.layerName || c.layerId!,
                            });
                          }}
                        />
                      );
                    })}

                    {/* Alignment badge */}
                    {alignment && alignment.connectionCount >= 2 && (
                      <g>
                        <rect
                          x={tf.x + tf.w - 114}
                          y={tf.y + tf.h - 20}
                          width="108"
                          height="15"
                          rx="4"
                          fill={
                            alignment.status === "mismatch"
                              ? "rgba(153, 27, 27, 0.92)"
                              : "rgba(20, 83, 45, 0.92)"
                          }
                        />
                        <text
                          x={tf.x + tf.w - 60}
                          y={tf.y + tf.h - 12}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill="#ffffff"
                          fontSize="8.8"
                          fontWeight="700"
                        >
                          {alignment.status === "ok"
                            ? "整合OK / 縮尺補正済"
                            : `ズレ (${alignment.maxDiffMm > 0 ? "+" : ""}${alignment.maxDiffMm}mm)`}
                        </text>
                      </g>
                    )}

                    {geo.gridLines.length === 0 && (
                      <text
                        x={tf.x + tf.w / 2}
                        y={tf.y + tf.h - 12}
                        textAnchor="middle"
                        fill="#fbbf24"
                        fontSize="9.5"
                      >
                        通り芯が見つかりません
                      </text>
                    )}
                  </g>

                  {/* Section GL=0 datum line & vertical drag handle (never shown on plan / upper_plan) */}
                  {sectionGlOverlay && (
                    <g data-testid={`premodel-gl-line-${part.view.id}`}>
                      <line
                        x1={tf.x + 2}
                        y1={sectionGlOverlay.clampedY}
                        x2={tf.x + tf.w - 2}
                        y2={sectionGlOverlay.clampedY}
                        stroke="#f97316"
                        strokeWidth={sectionGlOverlay.isDraggingGl ? 2.4 : 1.5}
                        strokeDasharray="6 3"
                        pointerEvents="none"
                      />
                      <g
                        data-testid={`premodel-gl-handle-${part.view.id}`}
                        className={readOnly ? "" : "cursor-ns-resize"}
                        onPointerDown={(e) =>
                          handleGlHandlePointerDown(
                            e,
                            part,
                            tf.scale,
                            sectionGlOverlay.cbMinY,
                            sectionGlOverlay.cbH
                          )
                        }
                      >
                        <rect
                          x={tf.x - 16}
                          y={sectionGlOverlay.clampedY - 8}
                          width="34"
                          height="16"
                          rx="4"
                          fill={sectionGlOverlay.isDraggingGl ? "#ea580c" : "#c2410c"}
                          stroke="#fed7aa"
                          strokeWidth="1"
                        />
                        <text
                          x={tf.x + 1}
                          y={sectionGlOverlay.clampedY + 0.5}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill="#ffffff"
                          fontSize="8"
                          fontWeight="700"
                        >
                          {readOnly ? "GL=0" : "↕GL=0"}
                        </text>
                      </g>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Snap guide lines during drag or sidebar drop */}
            {snapGuides.map((g, idx) =>
              g.orientation === "vertical" ? (
                <line
                  key={`sg-v-${idx}`}
                  data-testid="premodel-snap-guide"
                  x1={g.pos}
                  y1={0}
                  x2={g.pos}
                  y2={PREMODEL_VB_H}
                  stroke={g.kind === "canvas" ? "#38bdf8" : "#22d3ee"}
                  strokeWidth="1.2"
                  strokeDasharray="5 4"
                  pointerEvents="none"
                />
              ) : (
                <line
                  key={`sg-h-${idx}`}
                  data-testid="premodel-snap-guide"
                  x1={0}
                  y1={g.pos}
                  x2={PREMODEL_VB_W}
                  y2={g.pos}
                  stroke={g.kind === "canvas" ? "#38bdf8" : "#22d3ee"}
                  strokeWidth="1.2"
                  strokeDasharray="5 4"
                  pointerEvents="none"
                />
              )
            )}

            {/* Sidebar D&D drop ghost box */}
            {dropGhost && (
              <rect
                x={dropGhost.x}
                y={dropGhost.y}
                width={dropGhost.w}
                height={dropGhost.h}
                rx="8"
                fill="rgba(56, 189, 248, 0.14)"
                stroke="#38bdf8"
                strokeWidth="2"
                strokeDasharray="6 4"
                pointerEvents="none"
              />
            )}

            {/* Selectable Grid Axis Lines */}
            {screenGrids.map((entry) => {
              const key = `${entry.viewId}::${entry.grid.id}`;
              const isPending =
                pendingGrid?.viewId === entry.viewId &&
                pendingGrid?.gridId === entry.grid.id;
              const isDragOrigin =
                dragConn?.fromViewId === entry.viewId &&
                dragConn?.fromGridId === entry.grid.id;
              const isOtherCandidate =
                (dragConn?.moved && dragConn.fromViewId !== entry.viewId) ||
                (pendingGrid && pendingGrid.viewId !== entry.viewId);
              const isHoveredTarget = hoverTargetKey === key;

              const color =
                isPending || isDragOrigin || isHoveredTarget
                  ? "#f472b6"
                  : isOtherCandidate
                    ? "#38bdf8"
                    : entry.grid.isFallback
                      ? "#f59e0b"
                      : "#22d3ee";

              const badges = resolveGridBadgeAnchorsForEntry(entry, entry.isPlan);

              return (
                <g
                  key={key}
                  className={readOnly ? "" : "cursor-pointer"}
                  onPointerDown={(e) => handleGridPointerDown(e, entry)}
                >
                  <line
                    x1={entry.x1}
                    y1={entry.y1}
                    x2={entry.x2}
                    y2={entry.y2}
                    stroke={color}
                    strokeWidth={
                      isPending || isHoveredTarget ? 3.2 : isOtherCandidate ? 2.4 : 1.8
                    }
                    strokeDasharray="8 3 2 3"
                    strokeOpacity={isPending || isHoveredTarget ? 1 : 0.92}
                  />
                  <line
                    x1={entry.x1}
                    y1={entry.y1}
                    x2={entry.x2}
                    y2={entry.y2}
                    stroke="transparent"
                    strokeWidth="14"
                  />
                  {badges.map((ba) => (
                    <g
                      key={`${key}::${ba.side}`}
                      data-testid={`premodel-grid-badge-${entry.viewId}-${entry.grid.id}-${ba.side}`}
                      className={readOnly ? "" : "cursor-grab active:cursor-grabbing"}
                      onPointerDown={(e) => handleGridPointerDown(e, entry, ba.side)}
                    >
                      <rect
                        x={ba.badgeX - 12}
                        y={ba.badgeY - 8}
                        width="24"
                        height="15"
                        rx="4"
                        fill="#0f172a"
                        stroke={color}
                        strokeWidth={
                          (isPending && pendingGrid?.anchorSide === ba.side) ||
                          (isDragOrigin && dragConn?.fromAnchorSide === ba.side)
                            ? "2"
                            : "1.2"
                        }
                      />
                      <text
                        x={ba.badgeX}
                        y={ba.badgeY + 0.5}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill={color}
                        fontSize="8.5"
                        fontWeight="700"
                      >
                        {entry.grid.label}
                      </text>
                    </g>
                  ))}
                </g>
              );
            })}

            {/* Connection lines between paired grid axes (dual-end badge anchors + non-overlapping pills) */}
            {(() => {
              const obstacles: RectObstacle[] = [];
              for (const sg of screenGrids) {
                for (const ba of resolveGridBadgeAnchorsForEntry(sg, sg.isPlan)) {
                  obstacles.push({ x: ba.badgeX - 14, y: ba.badgeY - 9, w: 28, h: 18 });
                }
              }
              const pairTotals = new Map<string, number>();
              const pairSeen = new Map<string, number>();
              for (const c of connections) {
                const pk = [c.fromViewId, c.toViewId].sort().join("::");
                pairTotals.set(pk, (pairTotals.get(pk) || 0) + 1);
              }

              return connections.map((conn) => {
                const a = screenGridByKey.get(`${conn.fromViewId}::${conn.fromGridId}`);
                const b = screenGridByKey.get(`${conn.toViewId}::${conn.toGridId}`);
                if (!a || !b) return null;
                const check = connectionResults.get(conn.id);
                const status = check?.status ?? "single";
                const strokeCol =
                  status === "ok"
                    ? "#22c55e"
                    : status === "mismatch"
                      ? "#ef4444"
                      : "#38bdf8";
                const pk = [conn.fromViewId, conn.toViewId].sort().join("::");
                const connIdx = pairSeen.get(pk) || 0;
                pairSeen.set(pk, connIdx + 1);
                const totalPair = pairTotals.get(pk) || 1;

                const { sx, sy, ex, ey } = selectBestGridConnectionAnchors(a, b, {
                  fromAnchorSide: conn.fromAnchorSide,
                  toAnchorSide: conn.toAnchorSide,
                  badgeOffsetPx: 10,
                });
                const d = buildConnectorPath(sx, sy, ex, ey);
                const pillText =
                  status === "mismatch" && check && check.diffMm !== null
                    ? `${a.grid.label}↔${b.grid.label} ${check.diffMm > 0 ? "+" : ""}${check.diffMm}mm`
                    : `${a.grid.label}↔${b.grid.label}`;
                const pw = Math.max(46, pillText.length * 6.5 + 22);
                const { mx, my } = computeNonOverlappingPillPosition(
                  sx,
                  sy,
                  ex,
                  ey,
                  pw,
                  18,
                  connIdx,
                  totalPair,
                  obstacles
                );
                obstacles.push({ x: mx - pw / 2, y: my - 9, w: pw, h: 18 });

                return (
                  <g
                    key={conn.id}
                    data-testid={`premodel-conn-${conn.id}`}
                    className={readOnly ? "" : "cursor-pointer"}
                    onClick={() => removeConnection(conn.id)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      removeConnection(conn.id);
                    }}
                  >
                    <title>
                      {`${conn.fromLabel || a.grid.label} ↔ ${conn.toLabel || b.grid.label}: ${check?.message || ""}（クリックで接続解除）`}
                    </title>
                    <path
                      d={d}
                      fill="none"
                      stroke={strokeCol}
                      strokeWidth={status === "mismatch" ? 2.6 : 2}
                      strokeDasharray={status === "single" ? "6 4" : undefined}
                      strokeOpacity="0.95"
                    />
                    <circle cx={sx} cy={sy} r={3.5} fill={strokeCol} />
                    <circle cx={ex} cy={ey} r={3.5} fill={strokeCol} />
                    <rect
                      x={mx - pw / 2}
                      y={my - 9}
                      width={pw}
                      height="18"
                      rx="9"
                      fill="#0f172a"
                      stroke={strokeCol}
                      strokeWidth="1.4"
                    />
                    <text
                      x={mx - 4}
                      y={my + 0.5}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill={
                        status === "mismatch"
                          ? "#fca5a5"
                          : status === "ok"
                            ? "#86efac"
                            : "#bae6fd"
                      }
                      fontSize="9"
                      fontWeight="700"
                    >
                      {pillText}
                    </text>
                    {!readOnly && (
                      <text
                        x={mx + pw / 2 - 9}
                        y={my + 0.5}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill="#94a3b8"
                        fontSize="10"
                        fontWeight="700"
                      >
                        ×
                      </text>
                    )}
                  </g>
                );
              });
            })()}

            {/* Live pink dashed preview line (D&D or 2-click) anchored strictly to live badge coordinates */}
            {(() => {
              if (dragConn?.moved) {
                const origin = screenGridByKey.get(
                  `${dragConn.fromViewId}::${dragConn.fromGridId}`
                );
                if (!origin) return null;
                const ba = resolveGridBadgeAnchor(origin, dragConn.fromAnchorSide);
                return (
                  <g pointerEvents="none">
                    <circle cx={ba.badgeX} cy={ba.badgeY} r={4} fill="#f472b6" />
                    <line
                      x1={ba.badgeX}
                      y1={ba.badgeY}
                      x2={dragConn.currX}
                      y2={dragConn.currY}
                      stroke="#f472b6"
                      strokeWidth="2.4"
                      strokeDasharray="5 3"
                    />
                  </g>
                );
              }
              if (pendingGrid && hoverSvgPt) {
                const origin = screenGridByKey.get(
                  `${pendingGrid.viewId}::${pendingGrid.gridId}`
                );
                if (!origin) return null;
                const ba = resolveGridBadgeAnchor(origin, pendingGrid.anchorSide);
                return (
                  <g pointerEvents="none">
                    <circle cx={ba.badgeX} cy={ba.badgeY} r={4} fill="#f472b6" />
                    <line
                      x1={ba.badgeX}
                      y1={ba.badgeY}
                      x2={hoverSvgPt.x}
                      y2={hoverSvgPt.y}
                      stroke="#f472b6"
                      strokeWidth="2.4"
                      strokeDasharray="5 3"
                    />
                  </g>
                );
              }
              return null;
            })()}
          </svg>

          {/* Compact floating alignment summary card (top-left) */}
          <div className="absolute left-3 top-3 w-[268px] max-w-[calc(100%-24px)] rounded-xl border border-slate-800 bg-slate-900/90 backdrop-blur-sm p-2.5 text-[10px] space-y-1.5 shadow-xl pointer-events-auto">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 font-bold text-slate-200 text-[11px]">
                <Link2 className="h-3.5 w-3.5 text-cyan-400" />
                <span>通り芯接続と整合性</span>
              </span>
              <span className="text-slate-400">
                配置 {placedParts.length}/{allParts.length} | 接続 {connections.length} (OK {okCount})
              </span>
            </div>

            {mismatchedAlignments.length > 0 ? (
              <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
                {mismatchedAlignments.map((al) => {
                  const tv = allViews.find((v) => v.id === al.targetViewId);
                  return (
                    <div
                      key={al.targetViewId}
                      data-testid={al.inconsistentDrawing ? "premodel-inconsistent-warning" : undefined}
                      className={`rounded border px-1.5 py-1 space-y-1 ${
                        al.inconsistentDrawing
                          ? "border-red-500 bg-red-950/80 text-red-100"
                          : "border-rose-800 bg-rose-950/60 text-rose-200"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate font-bold">
                          {al.inconsistentDrawing
                            ? `図面不整合（通り芯スパン不一致）: ${tv?.label || "パーツ"}`
                            : `${tv?.label || "パーツ"}: ${al.summary}`}
                        </span>
                        {!readOnly && al.recommendedScaleDenominator && (
                          <button
                            type="button"
                            onClick={() => {
                              const updated = applyRecommendedAlignmentToViews(
                                allViews,
                                al.targetViewId,
                                al,
                                geometryByViewId,
                                connections
                              );
                              commitAllViews(updated);
                              setNotice(
                                `「${tv?.label || ""}」の縮尺を通り芯スパン比から 1/${al.recommendedScaleDenominator} へ自動調整しました。`
                              );
                            }}
                            className="shrink-0 inline-flex items-center gap-0.5 rounded bg-rose-600 hover:bg-rose-500 px-1.5 py-0.5 text-[9px] font-bold text-white"
                          >
                            <RotateCcw className="h-2.5 w-2.5" />
                            <span>縮尺を自動調整</span>
                          </button>
                        )}
                      </div>
                      {al.inconsistentDrawing && (
                        <div className="text-[9px] text-red-200">
                          {al.summary}（元図面の通り芯間隔を確認してください）
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : connections.length === 0 ? (
              <div className="text-slate-400 leading-snug">
                シアン色の通り芯同士をドラッグ（または2クリック）で接続。2本以上接続すると縮尺を自動調整しズレを赤表示します。
              </div>
            ) : (
              <div className="rounded border border-emerald-800 bg-emerald-950/50 px-2 py-1 text-emerald-300 font-semibold">
                {Array.from(viewAlignments.values()).some((a) => a.status === "ok")
                  ? "全接続ペアのスパン整合OK。3Dモデルで確認できます。"
                  : "同じパーツ間でもう1本接続すると自動縮尺チェックを実行します。"}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
