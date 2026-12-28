"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Compass, Layers, RotateCcw } from "lucide-react";
import type {
  ModelClashItem,
  NonOrthoAnnotation3D,
  Scene25D,
  Vec3,
} from "@/lib/cad/model-25d";
import type { CommentDisplayMode } from "@/lib/cad/renderer";
import {
  computeFitCamera3D,
  hitTestClash3D,
  hitTestNonOrtho3D,
  hitTestSpatialCommentPin3D,
  panCameraByScreenDelta,
  renderScene3D,
  unprojectScreenToHorizontalPlane,
  type Camera3D,
  type SpatialCommentOverlayItem,
} from "@/lib/cad/model-viewer-3d";

export function ModelViewer3DCanvas({
  scene,
  clashes,
  comments,
  camera,
  onChangeCamera,
  darkCanvas = true,
  showClashes = true,
  showViewLabels = true,
  showNonOrthoAnnotations = true,
  showLegend = true,
  showUpperPlanWalls,
  onToggleUpperPlanWalls,
  activeClashId = null,
  activeNonOrthoId = null,
  commentDisplayMode = "pins",
  activeCommentId = null,
  commentAddMode = false,
  canDragPins = true,
  onSelectClash,
  onSelectNonOrtho,
  onSelectComment,
  onPickCommentPoint,
  onMoveCommentPin,
}: {
  scene: Scene25D;
  clashes: ModelClashItem[];
  comments: SpatialCommentOverlayItem[];
  camera: Camera3D;
  onChangeCamera: (next: Camera3D) => void;
  darkCanvas?: boolean;
  showClashes?: boolean;
  showViewLabels?: boolean;
  showNonOrthoAnnotations?: boolean;
  showLegend?: boolean;
  showUpperPlanWalls?: boolean;
  onToggleUpperPlanWalls?: (next: boolean) => void;
  activeClashId?: string | null;
  activeNonOrthoId?: string | null;
  commentDisplayMode?: CommentDisplayMode;
  activeCommentId?: string | null;
  commentAddMode?: boolean;
  canDragPins?: boolean;
  onSelectClash?: (clash: ModelClashItem) => void;
  onSelectNonOrtho?: (ann: NonOrthoAnnotation3D) => void;
  onSelectComment?: (comment: SpatialCommentOverlayItem) => void;
  onPickCommentPoint?: (point: Vec3, cam: Camera3D) => void;
  onMoveCommentPin?: (id: string, x: number, y: number, z: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef({ w: 800, h: 520, dpr: 1 });
  const hoveredCommentIdRef = useRef<string | null>(null);
  const [resizeTick, setResizeTick] = useState(0);
  const [internalShowUpperWalls, setInternalShowUpperWalls] = useState(true);
  const [showDrawingSheets, setShowDrawingSheets] = useState(true);
  const [showSectionSheets, setShowSectionSheets] = useState(true);
  const [showPlanSheets, setShowPlanSheets] = useState(true);
  const [hiddenSheetIds, setHiddenSheetIds] = useState<Set<string>>(() => new Set());
  const [sheetPanelOpen, setSheetPanelOpen] = useState(false);
  const effectiveShowUpperWalls = showUpperPlanWalls ?? internalShowUpperWalls;
  const hasUpperPlanWalls = (scene.stats.upperPlanPrimitiveCount ?? 0) > 0;
  const sectionSheets = scene.verticalPlanes;
  const planSheets = scene.planSheets ?? [];
  const totalSheetCount = sectionSheets.length + planSheets.length;

  const toggleSingleSheetId = (sheetId: string) => {
    setHiddenSheetIds((prev) => {
      const next = new Set(prev);
      if (next.has(sheetId)) next.delete(sheetId);
      else next.add(sheetId);
      return next;
    });
  };

  const dragRef = useRef<
    | {
        mode: "orbit" | "pan";
        startX: number;
        startY: number;
        lastX: number;
        lastY: number;
        moved: boolean;
      }
    | {
        mode: "pin";
        id: string;
        planeZ: number;
        startX: number;
        startY: number;
        worldX: number;
        worldY: number;
        worldZ: number;
        moved: boolean;
      }
    | null
  >(null);

  const touchRef = useRef<{
    lastDist: number;
    lastMidX: number;
    lastMidY: number;
    lastX: number;
    lastY: number;
  }>({ lastDist: 0, lastMidX: 0, lastMidY: 0, lastX: 0, lastY: 0 });

  const camRef = useRef(camera);
  useEffect(() => {
    camRef.current = camera;
  }, [camera]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setResizeTick((t) => t + 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const drawNow = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = containerRef.current;
    if (!canvas || !wrap) return;
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    if (w <= 0 || h <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    const tw = Math.round(w * dpr);
    const th = Math.round(h * dpr);
    if (canvas.width !== tw || canvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }
    sizeRef.current = { w, h, dpr };
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const drag = dragRef.current;
    renderScene3D(ctx, w, h, scene, clashes, comments, camRef.current, {
      darkCanvas,
      showClashes,
      showViewLabels,
      showNonOrthoAnnotations,
      showUpperPlanWalls: effectiveShowUpperWalls,
      showDrawingSheets,
      showSectionSheets,
      showPlanSheets,
      hiddenSheetIds,
      activeClashId,
      activeNonOrthoId,
      commentDisplayMode,
      activeCommentId,
      hoveredCommentId: hoveredCommentIdRef.current,
      draggingCommentOverride:
        drag && drag.mode === "pin"
          ? {
              id: drag.id,
              worldX: drag.worldX,
              worldY: drag.worldY,
              worldZ: drag.worldZ,
            }
          : null,
    });
  }, [
    scene,
    clashes,
    comments,
    darkCanvas,
    showClashes,
    showViewLabels,
    showNonOrthoAnnotations,
    effectiveShowUpperWalls,
    showDrawingSheets,
    showSectionSheets,
    showPlanSheets,
    hiddenSheetIds,
    activeClashId,
    activeNonOrthoId,
    commentDisplayMode,
    activeCommentId,
  ]);

  useEffect(() => {
    const raf = requestAnimationFrame(drawNow);
    return () => cancelAnimationFrame(raf);
  }, [drawNow, camera, resizeTick]);

  // Prevent browser page zoom/scroll on wheel & multi-touch pinch strictly inside canvas wrapper
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.cancelable) e.preventDefault();
      const factor = e.deltaY > 0 ? 1.12 : 0.89;
      const cur = camRef.current;
      onChangeCamera({
        ...cur,
        dist: Math.max(1200, Math.min(250000, cur.dist * factor)),
      });
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2 && e.cancelable) {
        e.preventDefault();
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchmove", onTouchMove);
    };
  }, [onChangeCamera]);

  const applyPreset = (preset: "iso" | "top" | "front" | "side" | "fit") => {
    const fit = computeFitCamera3D(scene.bounds);
    if (preset === "fit" || preset === "iso") {
      onChangeCamera(fit);
    } else if (preset === "top") {
      onChangeCamera({ ...fit, yaw: -Math.PI / 2, pitch: 1.44 });
    } else if (preset === "front") {
      onChangeCamera({ ...fit, yaw: -Math.PI / 2, pitch: 0.04 });
    } else if (preset === "side") {
      onChangeCamera({ ...fit, yaw: 0, pitch: 0.04 });
    }
  };

  return (
    <div className="flex flex-col w-full h-full min-h-0 min-w-0 overflow-hidden bg-slate-900">
      {/* Consolidated 3D View Top Bar (Viewpoints + Toggles + Legend) */}
      <div
        data-testid="model-3d-topbar"
        className="shrink-0 z-20 relative border-b border-slate-700/80 bg-slate-950/95 px-2.5 py-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10px] font-bold text-slate-200"
      >
        <div className="flex flex-wrap items-center gap-1 min-w-0">
          <span className="inline-flex items-center gap-1 pr-0.5 text-slate-400 shrink-0">
            <Compass className="h-3 w-3" />
            <span>視点</span>
          </span>
          {(
            [
              ["iso", "鳥瞰"],
              ["top", "平面"],
              ["front", "正面"],
              ["side", "側面"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                applyPreset(key);
              }}
              className="rounded px-1.5 py-0.5 hover:bg-blue-600 hover:text-white text-slate-200 transition whitespace-nowrap"
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              applyPreset("fit");
            }}
            className="inline-flex items-center gap-1 rounded border-l border-slate-700 pl-2 pr-1.5 py-0.5 hover:text-blue-400 text-slate-300 whitespace-nowrap"
            title="全体フィット"
          >
            <RotateCcw className="h-3 w-3" />
            <span>全体</span>
          </button>
          {hasUpperPlanWalls && (
            <button
              type="button"
              data-testid="toggle-upper-plan-walls-btn"
              aria-pressed={effectiveShowUpperWalls}
              onClick={(e) => {
                e.stopPropagation();
                const next = !effectiveShowUpperWalls;
                if (onToggleUpperPlanWalls) onToggleUpperPlanWalls(next);
                else setInternalShowUpperWalls(next);
              }}
              className={`inline-flex items-center gap-1 rounded border-l border-slate-700 pl-2 pr-1.5 py-0.5 transition whitespace-nowrap ${
                effectiveShowUpperWalls
                  ? "text-teal-300 bg-teal-950/70"
                  : "text-slate-400 hover:text-slate-200"
              }`}
              title="平面図(上階)由来の半透明壁の表示を切替"
            >
              <Layers className="h-3 w-3" />
              <span>上層階表示</span>
            </button>
          )}
          {totalSheetCount > 0 && (
            <div className="relative inline-flex items-center border-l border-slate-700 pl-1.5 gap-1">
              <button
                type="button"
                data-testid="toggle-2d-sheets-btn"
                aria-pressed={showDrawingSheets}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setShowDrawingSheets((v) => !v);
                }}
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition whitespace-nowrap ${
                  showDrawingSheets
                    ? "text-emerald-300 bg-emerald-950/70"
                    : "text-slate-400 hover:text-slate-200"
                }`}
                title="浮かせた2D図面シートの一括表示切替"
              >
                <Layers className="h-3 w-3" />
                <span>2D図面シート</span>
              </button>
              <button
                type="button"
                data-testid="toggle-sheet-panel-btn"
                aria-expanded={sheetPanelOpen}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setSheetPanelOpen((v) => !v);
                }}
                className={`rounded px-1.5 py-0.5 transition whitespace-nowrap ${
                  sheetPanelOpen
                    ? "bg-blue-600 text-white"
                    : "text-slate-300 hover:bg-slate-800"
                }`}
                title="2D図面シートの種別ごと、個別パーツごとの表示切替"
              >
                図面切替
              </button>

              {sheetPanelOpen && (
                <div
                  data-testid="sheet-visibility-panel"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  className="absolute left-0 top-full mt-1.5 z-30 w-64 max-w-[calc(100vw-24px)] max-h-[70dvh] flex flex-col rounded-xl border border-slate-700 bg-slate-900/95 p-3 shadow-2xl space-y-2.5 text-[11px] font-normal text-slate-200 backdrop-blur"
                >
                  <div className="shrink-0 flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800">
                    <span className="font-bold text-xs">2D図面シート表示</span>
                    <button
                      type="button"
                      onClick={() => setShowDrawingSheets((v) => !v)}
                      className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                        showDrawingSheets
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      一括表示: {showDrawingSheets ? "ON" : "OFF"}
                    </button>
                  </div>

                  <div className="shrink-0 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      data-testid="toggle-section-sheets-btn"
                      aria-pressed={showSectionSheets}
                      disabled={!showDrawingSheets}
                      onClick={() => setShowSectionSheets((v) => !v)}
                      className={`rounded border px-2 py-1 text-[10px] font-bold transition disabled:opacity-40 ${
                        showSectionSheets
                          ? "border-emerald-500 bg-emerald-950/60 text-emerald-200"
                          : "border-slate-700 text-slate-400"
                      }`}
                    >
                      断面図 ({sectionSheets.length})
                    </button>
                    <button
                      type="button"
                      data-testid="toggle-plan-sheets-btn"
                      aria-pressed={showPlanSheets}
                      disabled={!showDrawingSheets}
                      onClick={() => setShowPlanSheets((v) => !v)}
                      className={`rounded border px-2 py-1 text-[10px] font-bold transition disabled:opacity-40 ${
                        showPlanSheets
                          ? "border-emerald-500 bg-emerald-950/60 text-emerald-200"
                          : "border-slate-700 text-slate-400"
                      }`}
                    >
                      平面図と伏図 ({planSheets.length})
                    </button>
                  </div>

                  <div className="flex-1 min-h-0 max-h-48 overflow-y-auto fitcad-table-scroll space-y-1 pt-1 border-t border-slate-800">
                    {sectionSheets.map((vp) => {
                      const checked = showDrawingSheets && showSectionSheets && !hiddenSheetIds.has(vp.id);
                      return (
                        <label
                          key={vp.id}
                          className="flex items-center justify-between gap-2 rounded px-1.5 py-1 hover:bg-slate-800 cursor-pointer"
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!showDrawingSheets || !showSectionSheets}
                              onChange={() => toggleSingleSheetId(vp.id)}
                            />
                            <span className="truncate">{vp.drawingTitle}</span>
                          </span>
                          <span className="shrink-0 rounded bg-emerald-950 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                            断面
                          </span>
                        </label>
                      );
                    })}
                    {planSheets.map((ps) => {
                      const checked = showDrawingSheets && showPlanSheets && !hiddenSheetIds.has(ps.id);
                      return (
                        <label
                          key={ps.id}
                          className="flex items-center justify-between gap-2 rounded px-1.5 py-1 hover:bg-slate-800 cursor-pointer"
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!showDrawingSheets || !showPlanSheets}
                              onChange={() => toggleSingleSheetId(ps.id)}
                            />
                            <span className="truncate">{ps.drawingTitle}</span>
                          </span>
                          <span className="shrink-0 rounded bg-emerald-950 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                            {ps.placement === "sky" ? "上空" : "地中"}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {showLegend && (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] font-semibold text-slate-300 shrink-0">
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <span className="inline-block h-2 w-2 rounded-sm bg-red-500 border border-red-300" />
              <span>赤: 干渉箇所</span>
            </span>
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <span className="inline-block h-2 w-2 rounded-sm bg-blue-600 border border-blue-300" />
              <span>青: 図面確認線 ({scene.stats.interpolatedCount})</span>
            </span>
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <span className="inline-block h-2 w-2 rounded-sm bg-amber-500 border border-amber-200" />
              <span>黄: 非直交注記 ({scene.nonOrthoAnnotations.length})</span>
            </span>
          </div>
        )}
      </div>

      {/* Interactive 3D Canvas Viewport */}
      <div
        ref={containerRef}
        className={`relative flex-1 min-h-0 w-full overflow-hidden select-none touch-none ${
          commentAddMode ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"
        }`}
      onContextMenu={(e) => e.preventDefault()}
      onMouseDown={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const { w, h } = sizeRef.current;

        if (e.button === 0 && !commentAddMode && !e.shiftKey) {
          const hitPin = hitTestSpatialCommentPin3D(
            sx,
            sy,
            comments,
            commentDisplayMode,
            camRef.current,
            w,
            h
          );
          if (hitPin) {
            e.preventDefault();
            if (canDragPins) {
              dragRef.current = {
                mode: "pin",
                id: hitPin.id,
                planeZ: hitPin.worldZ,
                startX: e.clientX,
                startY: e.clientY,
                worldX: hitPin.worldX,
                worldY: hitPin.worldY,
                worldZ: hitPin.worldZ,
                moved: false,
              };
            } else {
              onSelectComment?.(hitPin);
            }
            return;
          }
        }

        const isPan = e.button === 2 || e.button === 1 || e.shiftKey;
        dragRef.current = {
          mode: isPan ? "pan" : "orbit",
          startX: e.clientX,
          startY: e.clientY,
          lastX: e.clientX,
          lastY: e.clientY,
          moved: false,
        };
      }}
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const { w, h } = sizeRef.current;
        const drag = dragRef.current;

        if (drag) {
          if (drag.mode === "pin") {
            if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 4) {
              drag.moved = true;
            }
            const pt = unprojectScreenToHorizontalPlane(
              sx,
              sy,
              drag.planeZ,
              camRef.current,
              w,
              h
            );
            if (pt) {
              drag.worldX = pt.x;
              drag.worldY = pt.y;
              drag.worldZ = pt.z;
              drawNow();
            }
            return;
          }
          const dx = e.clientX - drag.lastX;
          const dy = e.clientY - drag.lastY;
          drag.lastX = e.clientX;
          drag.lastY = e.clientY;
          if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 4) {
            drag.moved = true;
          }
          if (drag.mode === "orbit") {
            const cur = camRef.current;
            onChangeCamera({
              ...cur,
              yaw: cur.yaw - dx * 0.008,
              pitch: Math.max(-1.45, Math.min(1.45, cur.pitch + dy * 0.008)),
            });
          } else {
            onChangeCamera(panCameraByScreenDelta(camRef.current, dx, dy, w, h));
          }
          return;
        }

        const hitPin = hitTestSpatialCommentPin3D(
          sx,
          sy,
          comments,
          commentDisplayMode,
          camRef.current,
          w,
          h
        );
        const nextHover = hitPin ? hitPin.id : null;
        if (hoveredCommentIdRef.current !== nextHover) {
          hoveredCommentIdRef.current = nextHover;
          drawNow();
        }
      }}
      onMouseUp={(e) => {
        const drag = dragRef.current;
        dragRef.current = null;
        if (!drag) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const { w, h } = sizeRef.current;

        if (drag.mode === "pin") {
          drawNow();
          if (drag.moved) {
            onMoveCommentPin?.(drag.id, drag.worldX, drag.worldY, drag.worldZ);
          } else {
            const target = comments.find((c) => c.id === drag.id);
            if (target) onSelectComment?.(target);
          }
          return;
        }

        if (!drag.moved && e.button === 0) {
          if (showClashes) {
            const hitClash = hitTestClash3D(sx, sy, clashes, camRef.current, w, h);
            if (hitClash) {
              if (commentAddMode) {
                onPickCommentPoint?.(
                  { x: hitClash.x, y: hitClash.y, z: hitClash.z },
                  camRef.current
                );
              } else {
                onSelectClash?.(hitClash);
              }
              return;
            }
          }
          if (showNonOrthoAnnotations && !commentAddMode && scene.nonOrthoAnnotations.length > 0) {
            const hitAnn = hitTestNonOrtho3D(
              sx,
              sy,
              scene.nonOrthoAnnotations,
              camRef.current,
              w,
              h
            );
            if (hitAnn) {
              onSelectNonOrtho?.(hitAnn);
              return;
            }
          }
          if (commentAddMode) {
            const picked =
              unprojectScreenToHorizontalPlane(
                sx,
                sy,
                camRef.current.targetZ,
                camRef.current,
                w,
                h
              ) || {
                x: Math.round(camRef.current.targetX),
                y: Math.round(camRef.current.targetY),
                z: Math.round(camRef.current.targetZ),
              };
            onPickCommentPoint?.(picked, camRef.current);
          }
        }
      }}
      onTouchStart={(e) => {
        if (e.touches.length === 1) {
          touchRef.current.lastX = e.touches[0].clientX;
          touchRef.current.lastY = e.touches[0].clientY;
        } else if (e.touches.length >= 2) {
          const [a, b] = [e.touches[0], e.touches[1]];
          touchRef.current.lastDist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
          touchRef.current.lastMidX = (a.clientX + b.clientX) / 2;
          touchRef.current.lastMidY = (a.clientY + b.clientY) / 2;
        }
      }}
      onTouchMove={(e) => {
        const { w, h } = sizeRef.current;
        if (e.touches.length === 1) {
          const dx = e.touches[0].clientX - touchRef.current.lastX;
          const dy = e.touches[0].clientY - touchRef.current.lastY;
          touchRef.current.lastX = e.touches[0].clientX;
          touchRef.current.lastY = e.touches[0].clientY;
          const cur = camRef.current;
          onChangeCamera({
            ...cur,
            yaw: cur.yaw - dx * 0.008,
            pitch: Math.max(-1.45, Math.min(1.45, cur.pitch + dy * 0.008)),
          });
        } else if (e.touches.length >= 2) {
          const [a, b] = [e.touches[0], e.touches[1]];
          const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
          const midX = (a.clientX + b.clientX) / 2;
          const midY = (a.clientY + b.clientY) / 2;
          const ratio =
            touchRef.current.lastDist > 0 ? touchRef.current.lastDist / dist : 1;
          const dMx = midX - touchRef.current.lastMidX;
          const dMy = midY - touchRef.current.lastMidY;
          touchRef.current.lastDist = dist;
          touchRef.current.lastMidX = midX;
          touchRef.current.lastMidY = midY;
          const panned = panCameraByScreenDelta(camRef.current, dMx, dMy, w, h);
          onChangeCamera({
            ...panned,
            dist: Math.max(1200, Math.min(250000, panned.dist * ratio)),
          });
        }
      }}
    >
      <canvas
        ref={canvasRef}
        data-testid="model-3d-canvas"
        data-yaw={camera.yaw.toFixed(3)}
        data-pitch={camera.pitch.toFixed(3)}
        data-dist={Math.round(camera.dist)}
        data-clash-count={clashes.length}
        data-primitive-count={scene.stats.primitiveCount}
        data-interpolated-count={scene.stats.interpolatedCount}
        data-non-ortho-count={scene.nonOrthoAnnotations.length}
        className="block w-full h-full"
      />

        {/* Compact bottom control guide & stats */}
        <div className="pointer-events-none absolute bottom-1 left-2 right-2 flex flex-wrap items-center justify-between gap-1 text-[9px] leading-tight">
          <span className="rounded bg-slate-900/75 text-slate-100 px-1.5 py-0.5 backdrop-blur">
            {commentAddMode
              ? "空間コメント追加ON: モデルまたは干渉箇所をクリック"
              : "左:回転 右/Shift:パン ホイール:ズーム ピン:移動"}
          </span>
          <span className="rounded bg-slate-900/75 text-slate-200 px-1.5 py-0.5 font-mono backdrop-blur hidden sm:inline">
            要素:{scene.stats.primitiveCount} | 干渉:{clashes.length}
            {scene.stats.interpolatedCount > 0 ? ` | 補完線:${scene.stats.interpolatedCount}` : ""}
            {scene.nonOrthoAnnotations.length > 0 ? ` | 非直交:${scene.nonOrthoAnnotations.length}` : ""}
            {" | 距離:"}
            {Math.round(camera.dist)}mm
          </span>
        </div>
      </div>
    </div>
  );
}
