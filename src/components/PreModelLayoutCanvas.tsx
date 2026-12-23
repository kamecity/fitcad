"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Box, LayoutGrid, Link2, RotateCcw, Sparkles, Unlink, X } from "lucide-react";
import type { CadDocument } from "@/lib/cad/types";
import {
  getDrawingViewKindMeta,
  LINE_STYLE_LABELS,
  normalizeColorKey,
  normalizeEntityFilter,
  type DrawingViewDefinition,
  type PreModelGridConnection,
  type PreModelSlotId,
} from "@/lib/cad/drawing-views";
import {
  applyRecommendedAlignmentToViews,
  attachGridConnectionsToViews,
  autoAssignPreModelSlots,
  collectGridConnections,
  evaluatePreModelAlignment,
  extractPreModelViewGeometry,
  PREMODEL_SLOTS,
  type PreModelViewGeometry,
  type ViewGridLine,
} from "@/lib/cad/premodel-layout";

const VB_W = 1120;
const VB_H = 720;

interface SlotRect {
  id: PreModelSlotId;
  x: number;
  y: number;
  w: number;
  h: number;
  headerH: number;
}

const SLOT_RECTS: Record<PreModelSlotId, SlotRect> = {
  top: { id: "top", x: 340, y: 18, w: 440, h: 165, headerH: 26 },
  top_right: { id: "top_right", x: 805, y: 18, w: 297, h: 165, headerH: 26 },
  left: { id: "left", x: 18, y: 205, w: 297, h: 310, headerH: 26 },
  center: { id: "center", x: 340, y: 205, w: 440, h: 310, headerH: 26 },
  right: { id: "right", x: 805, y: 205, w: 297, h: 310, headerH: 26 },
  bottom: { id: "bottom", x: 340, y: 537, w: 440, h: 165, headerH: 26 },
};

interface ScreenGridEntry {
  viewId: string;
  slotId: PreModelSlotId;
  grid: ViewGridLine;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  midX: number;
  midY: number;
}

interface SlotTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  innerH: number;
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

function chooseFacingEndpoints(
  a: ScreenGridEntry,
  b: ScreenGridEntry
): { sx: number; sy: number; ex: number; ey: number } {
  const candidates = [
    { sx: a.x1, sy: a.y1, ex: b.x1, ey: b.y1 },
    { sx: a.x1, sy: a.y1, ex: b.x2, ey: b.y2 },
    { sx: a.x2, sy: a.y2, ex: b.x1, ey: b.y1 },
    { sx: a.x2, sy: a.y2, ex: b.x2, ey: b.y2 },
  ];
  let best = candidates[0];
  let bestDist = Infinity;
  for (const c of candidates) {
    const d = Math.hypot(c.ex - c.sx, c.ey - c.sy);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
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

export function PreModelLayoutCanvas({
  cadData,
  views,
  onChangeViews,
  readOnly = false,
  onSwitchTo3D,
}: {
  cadData: CadDocument;
  views: DrawingViewDefinition[];
  onChangeViews: (nextViews: DrawingViewDefinition[]) => void;
  readOnly?: boolean;
  onSwitchTo3D?: () => void;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingGrid, setPendingGrid] = useState<{
    viewId: string;
    gridId: string;
    label: string;
    sx: number;
    sy: number;
  } | null>(null);
  const [dragConn, setDragConn] = useState<{
    fromViewId: string;
    fromGridId: string;
    fromLabel: string;
    startX: number;
    startY: number;
    currX: number;
    currY: number;
    moved: boolean;
  } | null>(null);
  const [hoverTargetKey, setHoverTargetKey] = useState<string | null>(null);
  const [pickedSeg, setPickedSeg] = useState<{
    viewId: string;
    viewLabel: string;
    entityId: string;
    color: string;
    lineStyle: string;
    layerId: string;
    layerName: string;
  } | null>(null);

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
      const nextViews = views.map((v) => {
        if (v.id !== viewId) return v;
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
      onChangeViews(nextViews);
      setNotice(
        removed
          ? `${label} を抽出対象に復元しました。`
          : `${label} を一括除外しました。`
      );
    },
    [readOnly, views, onChangeViews]
  );

  const pickedViewFilter = useMemo(() => {
    if (!pickedSeg) return null;
    const v = views.find((item) => item.id === pickedSeg.viewId);
    return v ? normalizeEntityFilter(v.entityFilter) : null;
  }, [pickedSeg, views]);

  const geometryByViewId = useMemo(() => {
    const map = new Map<string, PreModelViewGeometry>();
    for (const v of views) {
      map.set(v.id, extractPreModelViewGeometry(cadData, v));
    }
    return map;
  }, [cadData, views]);

  const connections = useMemo(() => collectGridConnections(views), [views]);

  const { connectionResults, viewAlignments } = useMemo(
    () => evaluatePreModelAlignment(views, geometryByViewId, connections),
    [views, geometryByViewId, connections]
  );

  const slotToView = useMemo(() => {
    const map = new Map<PreModelSlotId, DrawingViewDefinition>();
    for (const v of views) {
      if (v.layoutSlot && !map.has(v.layoutSlot)) {
        map.set(v.layoutSlot, v);
      }
    }
    return map;
  }, [views]);

  // Compute screen transforms with auto-scaling when 2+ grid axes are connected
  const { slotTransforms, screenGrids, screenGridByKey } = useMemo(() => {
    const transforms = new Map<PreModelSlotId, SlotTransform>();
    const pad = 16;

    const centerView = slotToView.get("center");
    const centerGeo = centerView ? geometryByViewId.get(centerView.id) : null;
    const centerRect = SLOT_RECTS.center;
    const centerScale = centerGeo
      ? Math.max(
          0.0005,
          Math.min(
            (centerRect.w - pad * 2) / Math.max(1, centerGeo.width),
            (centerRect.h - centerRect.headerH - pad * 2) /
              Math.max(1, centerGeo.height)
          )
        )
      : 0;

    for (const meta of PREMODEL_SLOTS) {
      const v = slotToView.get(meta.id);
      if (!v) continue;
      const geo = geometryByViewId.get(v.id);
      if (!geo) continue;
      const rect = SLOT_RECTS[meta.id];
      const innerW = rect.w - pad * 2;
      const innerH = rect.h - rect.headerH - pad * 2;
      const fitScale = Math.max(
        0.0005,
        Math.min(innerW / Math.max(1, geo.width), innerH / Math.max(1, geo.height))
      );

      let scale = fitScale;
      const alignment = viewAlignments.get(v.id);
      if (
        meta.id !== "center" &&
        centerView &&
        alignment &&
        alignment.baseViewId === centerView.id &&
        alignment.connectionCount >= 2 &&
        centerScale > 0
      ) {
        // Align visual scale to base center view's grid span ratio (clamped to keep visible)
        const targetVisualScale = centerScale * alignment.autoDisplayScaleRatio;
        scale = Math.max(fitScale * 0.45, Math.min(fitScale * 1.35, targetVisualScale));
      }

      const drawW = geo.width * scale;
      const drawH = geo.height * scale;
      transforms.set(meta.id, {
        scale,
        offsetX: rect.x + (rect.w - drawW) / 2,
        offsetY: rect.y + rect.headerH + (rect.h - rect.headerH - drawH) / 2,
        innerH: rect.h - rect.headerH,
      });
    }

    const toSvg = (
      slotId: PreModelSlotId,
      geo: PreModelViewGeometry,
      lx: number,
      ly: number
    ) => {
      const tf = transforms.get(slotId)!;
      return {
        x: tf.offsetX + lx * tf.scale,
        y: tf.offsetY + (geo.height - ly) * tf.scale,
      };
    };

    const grids: ScreenGridEntry[] = [];
    const byKey = new Map<string, ScreenGridEntry>();
    for (const meta of PREMODEL_SLOTS) {
      const v = slotToView.get(meta.id);
      if (!v) continue;
      const geo = geometryByViewId.get(v.id);
      if (!geo || !transforms.has(meta.id)) continue;
      for (const g of geo.gridLines) {
        const p1 = toSvg(meta.id, geo, g.x1, g.y1);
        const p2 = toSvg(meta.id, geo, g.x2, g.y2);
        const mid = toSvg(meta.id, geo, g.midX, g.midY);
        const entry: ScreenGridEntry = {
          viewId: v.id,
          slotId: meta.id,
          grid: g,
          x1: p1.x,
          y1: p1.y,
          x2: p2.x,
          y2: p2.y,
          midX: mid.x,
          midY: mid.y,
        };
        grids.push(entry);
        byKey.set(`${v.id}::${g.id}`, entry);
      }
    }

    return { slotTransforms: transforms, screenGrids: grids, screenGridByKey: byKey };
  }, [slotToView, geometryByViewId, viewAlignments]);

  const toSvgPoint = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: ((clientX - rect.left) / rect.width) * VB_W,
      y: ((clientY - rect.top) / rect.height) * VB_H,
    };
  }, []);

  const findNearestOtherGrid = useCallback(
    (sx: number, sy: number, excludeViewId: string): ScreenGridEntry | null => {
      let best: ScreenGridEntry | null = null;
      let bestDist = 18;
      for (const entry of screenGrids) {
        if (entry.viewId === excludeViewId) continue;
        const d = pointToSegmentDist(sx, sy, entry.x1, entry.y1, entry.x2, entry.y2);
        if (d < bestDist) {
          bestDist = d;
          best = entry;
        }
      }
      return best;
    },
    [screenGrids]
  );

  const createConnection = useCallback(
    (
      fromViewId: string,
      fromGridId: string,
      fromLabel: string,
      toViewId: string,
      toGridId: string,
      toLabel: string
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
        toViewId,
        toGridId,
        toLabel,
      };
      const nextViews = attachGridConnectionsToViews(views, [...connections, newConn]);
      onChangeViews(nextViews);
      setNotice(`通り芯「${fromLabel}」と「${toLabel}」を接続しました。`);
    },
    [readOnly, connections, views, onChangeViews]
  );

  const removeConnection = useCallback(
    (connId: string) => {
      if (readOnly) return;
      const nextConns = connections.filter((c) => c.id !== connId);
      onChangeViews(attachGridConnectionsToViews(views, nextConns));
      setNotice("通り芯の接続を解除しました。");
    },
    [readOnly, connections, views, onChangeViews]
  );

  const handleAssignSlot = useCallback(
    (slotId: PreModelSlotId, viewId: string) => {
      if (readOnly) return;
      const next = views.map((v) => {
        if (viewId && v.id === viewId) {
          return { ...v, layoutSlot: slotId };
        }
        if (v.layoutSlot === slotId) {
          const rest = { ...v };
          delete rest.layoutSlot;
          return rest;
        }
        return v;
      });
      onChangeViews(next);
      setPendingGrid(null);
    },
    [readOnly, views, onChangeViews]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPendingGrid(null);
        setDragConn(null);
        setHoverTargetKey(null);
        setPickedSeg(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleGridPointerDown = (
    e: React.PointerEvent<SVGElement>,
    entry: ScreenGridEntry
  ) => {
    if (readOnly || e.button !== 0) return;
    e.stopPropagation();
    const pt = toSvgPoint(e.clientX, e.clientY);
    setDragConn({
      fromViewId: entry.viewId,
      fromGridId: entry.grid.id,
      fromLabel: entry.grid.label,
      startX: pt.x,
      startY: pt.y,
      currX: pt.x,
      currY: pt.y,
      moved: false,
    });
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragConn) return;
    const pt = toSvgPoint(e.clientX, e.clientY);
    const moved =
      dragConn.moved || Math.hypot(pt.x - dragConn.startX, pt.y - dragConn.startY) > 6;
    setDragConn({ ...dragConn, currX: pt.x, currY: pt.y, moved });
    if (moved) {
      const target = findNearestOtherGrid(pt.x, pt.y, dragConn.fromViewId);
      setHoverTargetKey(target ? `${target.viewId}::${target.grid.id}` : null);
    }
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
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
          target.viewId,
          target.grid.id,
          target.grid.label
        );
        setPendingGrid(null);
      }
      return;
    }

    // 2-click fallback connection mode
    const clicked = screenGridByKey.get(`${dc.fromViewId}::${dc.fromGridId}`);
    if (!clicked) return;

    if (!pendingGrid) {
      setPendingGrid({
        viewId: clicked.viewId,
        gridId: clicked.grid.id,
        label: clicked.grid.label,
        sx: clicked.midX,
        sy: clicked.midY,
      });
      setNotice(`接続元の通り芯「${clicked.grid.label}」を選択しました。相手ビューの通り芯をクリックしてください。`);
    } else if (
      pendingGrid.viewId === clicked.viewId &&
      pendingGrid.gridId === clicked.grid.id
    ) {
      setPendingGrid(null);
      setNotice(null);
    } else if (pendingGrid.viewId !== clicked.viewId) {
      createConnection(
        pendingGrid.viewId,
        pendingGrid.gridId,
        pendingGrid.label,
        clicked.viewId,
        clicked.grid.id,
        clicked.grid.label
      );
      setPendingGrid(null);
    } else {
      setPendingGrid({
        viewId: clicked.viewId,
        gridId: clicked.grid.id,
        label: clicked.grid.label,
        sx: clicked.midX,
        sy: clicked.midY,
      });
    }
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
      className="flex-1 min-h-0 flex flex-col bg-slate-950 text-slate-100"
    >
      {/* Top Legend & Action Strip */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-3 py-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1 font-bold text-sky-300">
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>モデル前配置（展開図UI）</span>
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
          <span className="hidden xl:inline text-[10px] text-slate-400">
            （寸法線とテキストは自動非表示）
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {pendingGrid && (
            <span className="inline-flex items-center gap-1.5 rounded bg-fuchsia-950/90 border border-fuchsia-500 px-2 py-0.5 text-[10px] text-fuchsia-200 font-bold">
              <span>「{pendingGrid.label}」選択中：相手ビューの通り芯をクリック</span>
              <button
                type="button"
                onClick={() => setPendingGrid(null)}
                className="text-fuchsia-300 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}
          {!readOnly && views.length > 0 && (
            <button
              type="button"
              data-testid="premodel-auto-assign-btn"
              onClick={() => {
                onChangeViews(autoAssignPreModelSlots(views));
                setNotice("未割り当てビューを各スロットへ自動配置しました。");
              }}
              className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1 text-[10px] font-bold text-sky-300"
            >
              <Sparkles className="h-3 w-3" />
              <span>自動スロット配置</span>
            </button>
          )}
          {!readOnly && connections.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onChangeViews(attachGridConnectionsToViews(views, []));
                setPendingGrid(null);
                setNotice("すべての通り芯接続を解除しました。");
              }}
              className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-rose-950 border border-slate-700 px-2 py-1 text-[10px] font-semibold text-slate-300 hover:text-rose-300"
            >
              <Unlink className="h-3 w-3" />
              <span>接続全解除</span>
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

      {pickedSeg && pickedViewFilter && (
        <div
          data-testid="premodel-attr-bar"
          className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-fuchsia-700/70 bg-slate-900 px-3 py-1.5 text-[11px]"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-fuchsia-300">
              [{pickedSeg.viewLabel}] 選択属性:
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
            {(() => {
              const colorExcluded = pickedViewFilter.excludedColors.includes(
                normalizeColorKey(pickedSeg.color)
              );
              const layerExcluded = pickedViewFilter.excludedLayerIds.includes(
                pickedSeg.layerId
              );
              const styleExcluded = pickedViewFilter.excludedLineStyles.includes(
                pickedSeg.lineStyle.toLowerCase()
              );
              return (
                <>
                  <button
                    type="button"
                    data-testid="premodel-attr-toggle-color"
                    disabled={readOnly}
                    onClick={() =>
                      toggleViewAttrFilter(
                        pickedSeg.viewId,
                        "excludedColors",
                        pickedSeg.color,
                        `色 ${pickedSeg.color}`
                      )
                    }
                    className={`rounded px-2 py-0.5 text-[10px] font-bold transition disabled:opacity-40 ${
                      colorExcluded
                        ? "bg-emerald-700 hover:bg-emerald-600 text-white"
                        : "bg-slate-800 hover:bg-rose-900 border border-slate-600 text-slate-100"
                    }`}
                  >
                    {colorExcluded ? "同じ色を採用" : "同じ色を一括除外"}
                  </button>
                  <button
                    type="button"
                    data-testid="premodel-attr-toggle-layer"
                    disabled={readOnly}
                    onClick={() =>
                      toggleViewAttrFilter(
                        pickedSeg.viewId,
                        "excludedLayerIds",
                        pickedSeg.layerId,
                        `レイヤー「${pickedSeg.layerName}」`
                      )
                    }
                    className={`rounded px-2 py-0.5 text-[10px] font-bold transition disabled:opacity-40 ${
                      layerExcluded
                        ? "bg-emerald-700 hover:bg-emerald-600 text-white"
                        : "bg-slate-800 hover:bg-rose-900 border border-slate-600 text-slate-100"
                    }`}
                  >
                    {layerExcluded ? "同じレイヤーを採用" : "同じレイヤーを一括除外"}
                  </button>
                  <button
                    type="button"
                    data-testid="premodel-attr-toggle-style"
                    disabled={readOnly}
                    onClick={() =>
                      toggleViewAttrFilter(
                        pickedSeg.viewId,
                        "excludedLineStyles",
                        pickedSeg.lineStyle,
                        `線種「${LINE_STYLE_LABELS[pickedSeg.lineStyle] || pickedSeg.lineStyle}」`
                      )
                    }
                    className={`rounded px-2 py-0.5 text-[10px] font-bold transition disabled:opacity-40 ${
                      styleExcluded
                        ? "bg-emerald-700 hover:bg-emerald-600 text-white"
                        : "bg-slate-800 hover:bg-rose-900 border border-slate-600 text-slate-100"
                    }`}
                  >
                    {styleExcluded ? "同じ線種を採用" : "同じ線種を一括除外"}
                  </button>
                </>
              );
            })()}
            <button
              type="button"
              onClick={() => setPickedSeg(null)}
              className="rounded p-0.5 text-slate-400 hover:text-white"
              title="閉じる"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Unfolded Blueprint Area */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-2 overflow-hidden">
        <div
          className="relative w-full h-full max-w-[1120px] max-h-[720px]"
          style={{ aspectRatio: `${VB_W} / ${VB_H}` }}
        >
          <svg
            ref={svgRef}
            viewBox={`0 0 ${VB_W} ${VB_H}`}
            className="w-full h-full block select-none rounded-xl border border-slate-800 bg-slate-950"
            onPointerMove={handleSvgPointerMove}
            onPointerUp={handleSvgPointerUp}
            onPointerCancel={() => {
              setDragConn(null);
              setHoverTargetKey(null);
            }}
          >
            <defs>
              <pattern
                id="premodel-bg-grid"
                width="28"
                height="28"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 28 0 L 0 0 0 28"
                  fill="none"
                  stroke="rgba(148,163,184,0.08)"
                  strokeWidth="1"
                />
              </pattern>
            </defs>
            <rect x="0" y="0" width={VB_W} height={VB_H} fill="url(#premodel-bg-grid)" />

            {/* Slot frames & drawn geometry */}
            {PREMODEL_SLOTS.map((meta) => {
              const rect = SLOT_RECTS[meta.id];
              const view = slotToView.get(meta.id);
              const geo = view ? geometryByViewId.get(view.id) : null;
              const tf = slotTransforms.get(meta.id);
              const alignment = view ? viewAlignments.get(view.id) : undefined;
              const strokeCol =
                alignment?.status === "mismatch"
                  ? "#ef4444"
                  : alignment?.status === "ok"
                    ? "#22c55e"
                    : meta.id === "center"
                      ? "#38bdf8"
                      : view
                        ? "#64748b"
                        : "#334155";
              const clipId = `slot-clip-${meta.id}`;
              const viewKindColor = view ? getDrawingViewKindMeta(view.kind).color : "#64748b";

              return (
                <g key={meta.id}>
                  <defs>
                    <clipPath id={clipId}>
                      <rect
                        x={rect.x + 2}
                        y={rect.y + rect.headerH + 2}
                        width={rect.w - 4}
                        height={rect.h - rect.headerH - 4}
                        rx="6"
                      />
                    </clipPath>
                  </defs>
                  <rect
                    x={rect.x}
                    y={rect.y}
                    width={rect.w}
                    height={rect.h}
                    rx="10"
                    fill={view ? "rgba(15, 23, 42, 0.85)" : "rgba(15, 23, 42, 0.42)"}
                    stroke={strokeCol}
                    strokeWidth={meta.id === "center" || alignment?.status === "mismatch" ? 2 : 1.2}
                    strokeDasharray={view ? undefined : "6 4"}
                  />
                  {/* Header bar background */}
                  <rect
                    x={rect.x + 1}
                    y={rect.y + 1}
                    width={rect.w - 2}
                    height={rect.headerH - 1}
                    rx="9"
                    fill="rgba(30, 41, 59, 0.9)"
                  />
                  {!view && (
                    <text
                      x={rect.x + rect.w / 2}
                      y={rect.y + rect.headerH + (rect.h - rect.headerH) / 2}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#64748b"
                      fontSize="12"
                      fontWeight="600"
                    >
                      {meta.placeholder}
                    </text>
                  )}

                  {view && geo && tf && (
                    <g clipPath={`url(#${clipId})`}>
                      {/* Design lines (white / amber tint, excluded shown faint gray, clickable for attribute toggle) */}
                      {geo.designSegments.map((seg, i) => {
                        const sx1 = tf.offsetX + seg.x1 * tf.scale;
                        const sy1 = tf.offsetY + (geo.height - seg.y1) * tf.scale;
                        const sx2 = tf.offsetX + seg.x2 * tf.scale;
                        const sy2 = tf.offsetY + (geo.height - seg.y2) * tf.scale;
                        const isPicked =
                          pickedSeg?.viewId === view.id &&
                          Boolean(seg.entityId) &&
                          pickedSeg.entityId === seg.entityId;
                        const stroke = isPicked
                          ? "#f472b6"
                          : seg.excluded
                            ? "#475569"
                            : meta.id === "center"
                              ? "#f8fafc"
                              : "#fed7aa";
                        const canPick = !readOnly && Boolean(seg.entityId && seg.color && seg.layerId);
                        const handlePick = (e: React.MouseEvent<SVGLineElement>) => {
                          if (!canPick) return;
                          e.stopPropagation();
                          setPickedSeg({
                            viewId: view.id,
                            viewLabel: view.label,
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
                              strokeWidth={isPicked ? 2.4 : seg.excluded ? 0.75 : seg.dashed ? 0.85 : 1.15}
                              strokeOpacity={isPicked ? 1 : seg.excluded ? 0.22 : seg.dashed ? 0.65 : 0.9}
                              strokeDasharray={seg.excluded ? "2 3" : seg.dashed ? "4 3" : undefined}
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
                      {geo.designCircles.map((c, i) => {
                        const isPicked =
                          pickedSeg?.viewId === view.id &&
                          Boolean(c.entityId) &&
                          pickedSeg.entityId === c.entityId;
                        const canPick = !readOnly && Boolean(c.entityId && c.color && c.layerId);
                        return (
                          <circle
                            key={`dc-${i}`}
                            cx={tf.offsetX + c.cx * tf.scale}
                            cy={tf.offsetY + (geo.height - c.cy) * tf.scale}
                            r={Math.max(1.5, c.radius * tf.scale)}
                            fill="none"
                            stroke={
                              isPicked
                                ? "#f472b6"
                                : c.excluded
                                  ? "#475569"
                                  : meta.id === "center"
                                    ? "#f8fafc"
                                    : "#fed7aa"
                            }
                            strokeWidth={isPicked ? 2.2 : c.excluded ? 0.75 : 1.1}
                            strokeOpacity={isPicked ? 1 : c.excluded ? 0.22 : 0.9}
                            strokeDasharray={c.excluded ? "2 3" : undefined}
                            className={canPick ? "cursor-pointer" : undefined}
                            onClick={(e) => {
                              if (!canPick) return;
                              e.stopPropagation();
                              setPickedSeg({
                                viewId: view.id,
                                viewLabel: view.label,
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
                      {/* Subtle alignment scale indicator badge inside bottom-right */}
                      {alignment && alignment.connectionCount >= 2 && (
                        <g>
                          <rect
                            x={rect.x + rect.w - 118}
                            y={rect.y + rect.h - 20}
                            width="112"
                            height="15"
                            rx="4"
                            fill={
                              alignment.status === "mismatch"
                                ? "rgba(153, 27, 27, 0.9)"
                                : "rgba(20, 83, 45, 0.9)"
                            }
                          />
                          <text
                            x={rect.x + rect.w - 62}
                            y={rect.y + rect.h - 12}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            fill="#ffffff"
                            fontSize="9"
                            fontWeight="700"
                          >
                            {alignment.status === "ok"
                              ? `整合OK / 縮尺補正済`
                              : `ズレあり (${alignment.maxDiffMm > 0 ? "+" : ""}${alignment.maxDiffMm}mm)`}
                          </text>
                        </g>
                      )}
                      {view && geo.gridLines.length === 0 && (
                        <text
                          x={rect.x + rect.w / 2}
                          y={rect.y + rect.h - 12}
                          textAnchor="middle"
                          fill="#fbbf24"
                          fontSize="10"
                        >
                          通り芯が見つかりません（フィルタ確認）
                        </text>
                      )}
                    </g>
                  )}

                  {/* Slot accent dot */}
                  <circle
                    cx={rect.x + 12}
                    cy={rect.y + 13}
                    r={4}
                    fill={view ? viewKindColor : "#475569"}
                  />
                </g>
              );
            })}

            {/* Selectable Grid Axis Lines (rendered above design geometry for crisp grabbing) */}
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

              const color = isPending || isDragOrigin || isHoveredTarget
                ? "#f472b6"
                : isOtherCandidate
                  ? "#38bdf8"
                  : entry.grid.isFallback
                    ? "#f59e0b"
                    : "#22d3ee";

              return (
                <g
                  key={key}
                  className={readOnly ? "" : "cursor-pointer"}
                  onPointerDown={(e) => handleGridPointerDown(e, entry)}
                >
                  {/* Visible dash-dot grid line */}
                  <line
                    x1={entry.x1}
                    y1={entry.y1}
                    x2={entry.x2}
                    y2={entry.y2}
                    stroke={color}
                    strokeWidth={isPending || isHoveredTarget ? 3.2 : isOtherCandidate ? 2.4 : 1.8}
                    strokeDasharray="8 3 2 3"
                    strokeOpacity={isPending || isHoveredTarget ? 1 : 0.92}
                  />
                  {/* Label pill at line start */}
                  <rect
                    x={entry.x1 - 12}
                    y={entry.y1 - 8}
                    width="24"
                    height="15"
                    rx="4"
                    fill="#0f172a"
                    stroke={color}
                    strokeWidth="1.2"
                  />
                  <text
                    x={entry.x1}
                    y={entry.y1 + 0.5}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill={color}
                    fontSize="8.5"
                    fontWeight="700"
                  >
                    {entry.grid.label}
                  </text>
                  {/* Wide transparent hit target for easy D&D / click */}
                  <line
                    x1={entry.x1}
                    y1={entry.y1}
                    x2={entry.x2}
                    y2={entry.y2}
                    stroke="transparent"
                    strokeWidth="14"
                  />
                </g>
              );
            })}

            {/* Connection lines between paired grid axes */}
            {connections.map((conn) => {
              const a = screenGridByKey.get(`${conn.fromViewId}::${conn.fromGridId}`);
              const b = screenGridByKey.get(`${conn.toViewId}::${conn.toGridId}`);
              if (!a || !b) return null;
              const check = connectionResults.get(conn.id);
              const status = check?.status ?? "single";
              const strokeCol =
                status === "ok" ? "#22c55e" : status === "mismatch" ? "#ef4444" : "#38bdf8";
              const { sx, sy, ex, ey } = chooseFacingEndpoints(a, b);
              const d = buildConnectorPath(sx, sy, ex, ey);
              const mx = (sx + ex) / 2;
              const my = (sy + ey) / 2;
              const pillText =
                status === "mismatch" && check && check.diffMm !== null
                  ? `${a.grid.label}↔${b.grid.label} ${check.diffMm > 0 ? "+" : ""}${check.diffMm}mm`
                  : `${a.grid.label}↔${b.grid.label}`;
              const pw = Math.max(46, pillText.length * 6.5 + 22);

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
                    fill={status === "mismatch" ? "#fca5a5" : status === "ok" ? "#86efac" : "#bae6fd"}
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
            })}

            {/* Live D&D preview line */}
            {dragConn?.moved && (
              <line
                x1={dragConn.startX}
                y1={dragConn.startY}
                x2={dragConn.currX}
                y2={dragConn.currY}
                stroke="#f472b6"
                strokeWidth="2.4"
                strokeDasharray="5 3"
                pointerEvents="none"
              />
            )}
          </svg>

          {/* HTML Overlay: Slot assignment dropdowns */}
          {PREMODEL_SLOTS.map((meta) => {
            const rect = SLOT_RECTS[meta.id];
            const view = slotToView.get(meta.id);
            return (
              <div
                key={`sel-${meta.id}`}
                style={{
                  position: "absolute",
                  left: `${((rect.x + 22) / VB_W) * 100}%`,
                  top: `${((rect.y + 3) / VB_H) * 100}%`,
                  width: `${((rect.w - 30) / VB_W) * 100}%`,
                  height: `${((rect.headerH - 6) / VB_H) * 100}%`,
                }}
                className="flex items-center justify-between gap-1 pointer-events-auto"
              >
                <select
                  aria-label={`${meta.label} の割り当てビュー`}
                  data-testid={`premodel-slot-select-${meta.id}`}
                  disabled={readOnly}
                  value={view?.id || ""}
                  onChange={(e) => handleAssignSlot(meta.id, e.target.value)}
                  className="w-full h-full rounded bg-slate-900/90 border border-slate-700/80 px-1.5 text-[10px] font-bold text-slate-100 truncate focus:outline-none focus:border-sky-500"
                >
                  <option value="">{meta.label}：未割り当て</option>
                  {views.map((v) => (
                    <option key={v.id} value={v.id}>
                      {meta.label}：{v.label} (1/{v.scale.scaleDenominator})
                    </option>
                  ))}
                </select>
              </div>
            );
          })}

          {/* HTML Overlay: Top-Left Summary & Auto-Correction Panel */}
          <div
            style={{
              position: "absolute",
              left: `${(18 / VB_W) * 100}%`,
              top: `${(18 / VB_H) * 100}%`,
              width: `${(297 / VB_W) * 100}%`,
              height: `${(165 / VB_H) * 100}%`,
            }}
            className="rounded-xl border border-slate-800 bg-slate-900/90 p-2.5 flex flex-col justify-between text-[10px] overflow-hidden"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-1 font-bold text-slate-200 text-[11px]">
                <Link2 className="h-3.5 w-3.5 text-cyan-400" />
                <span>通り芯接続と整合性</span>
              </div>
              <div className="text-slate-400 leading-snug">
                配置済み {slotToView.size}/{views.length}ビュー / 接続 {connections.length}本（整合OK {okCount}）
              </div>
              {mismatchedAlignments.length > 0 ? (
                <div className="space-y-1 max-h-[68px] overflow-y-auto pr-0.5">
                  {mismatchedAlignments.map((al) => {
                    const tv = views.find((v) => v.id === al.targetViewId);
                    return (
                      <div
                        key={al.targetViewId}
                        className="flex items-center justify-between gap-1 rounded border border-rose-800 bg-rose-950/60 px-1.5 py-1 text-rose-200"
                      >
                        <span className="truncate font-semibold">
                          {tv?.label || "ビュー"}: {al.summary}
                        </span>
                        {!readOnly && al.recommendedScaleDenominator && (
                          <button
                            type="button"
                            onClick={() => {
                              const updated = applyRecommendedAlignmentToViews(
                                views,
                                al.targetViewId,
                                al,
                                geometryByViewId,
                                connections
                              );
                              onChangeViews(updated);
                              setNotice(
                                `「${tv?.label || ""}」の縮尺を 1/${al.recommendedScaleDenominator} へ自動補正しました。`
                              );
                            }}
                            className="shrink-0 inline-flex items-center gap-0.5 rounded bg-rose-600 hover:bg-rose-500 px-1.5 py-0.5 text-[9px] font-bold text-white"
                          >
                            <RotateCcw className="h-2.5 w-2.5" />
                            <span>縮尺を自動補正</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : connections.length === 0 ? (
                <div className="text-slate-400 leading-relaxed pt-1">
                  シアン色の通り芯を別ビューの通り芯へドラッグ（または2クリック）して接続してください。2本以上接続すると縮尺を自動調整しズレを赤表示します。
                </div>
              ) : (
                <div className="rounded border border-emerald-800 bg-emerald-950/50 px-2 py-1 text-emerald-300 font-semibold">
                  {Array.from(viewAlignments.values()).some((a) => a.status === "ok")
                    ? "全接続ペアのスパン整合OK。3Dモデルで確認できます。"
                    : "同じビュー間でもう1本接続すると自動縮尺チェックを実行します。"}
                </div>
              )}
            </div>
            <div className="text-[9px] text-slate-500">
              接続線クリックまたは右クリックで個別解除
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
