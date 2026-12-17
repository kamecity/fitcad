"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  LanguageThemeControls,
  useAppPreferences,
} from "@/components/AppPreferencesProvider";
import type { CadDocument, Point2D } from "@/lib/cad/types";
import { findBestSnapPoint } from "@/lib/cad/geometry";
import {
  renderCadScene,
  screenToWorld,
  type ViewportTransform,
} from "@/lib/cad/renderer";

interface SharedDrawingPayload {
  title: string;
  drawingNumber: string;
  scale: string;
  paperSize: string;
  currentRevisionNo: number;
  isPinnedRevision?: boolean;
  pinnedRevisionNo?: number | null;
  companyName: string;
  cadData: Record<string, unknown>;
}

export function PublicQrViewerClient({
  token,
  requiresPasscode,
  initialDrawing,
}: {
  token: string;
  requiresPasscode: boolean;
  initialDrawing: SharedDrawingPayload | null;
}) {
  const { t, resolvedDark } = useAppPreferences();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [unlocked, setUnlocked] = useState(!requiresPasscode);
  const [passcode, setPasscode] = useState("");
  const [passError, setPassError] = useState(false);
  const [drawing, setDrawing] = useState<SharedDrawingPayload | null>(
    initialDrawing
  );
  const [doc, setDoc] = useState<CadDocument | null>(
    initialDrawing ? (initialDrawing.cadData as unknown as CadDocument) : null
  );

  const [vp, setVp] = useState<ViewportTransform>({
    panX: 260,
    panY: 500,
    zoom: 0.065,
  });
  const [measureActive, setMeasureActive] = useState(false);
  const [measurePts, setMeasurePts] = useState<Point2D[]>([]);
  const dragRef = useRef<{
    panning: boolean;
    lastX: number;
    lastY: number;
    pinchDist?: number;
  }>({ panning: false, lastX: 0, lastY: 0 });

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassError(false);
    const res = await fetch(`/api/public/share/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passcode }),
    });
    if (!res.ok) {
      setPassError(true);
      return;
    }
    const json = (await res.json()) as {
      validPasscode: boolean;
      drawing?: SharedDrawingPayload;
    };
    if (!json.validPasscode || !json.drawing) {
      setPassError(true);
      return;
    }
    setDrawing(json.drawing);
    setDoc(json.drawing.cadData as unknown as CadDocument);
    setUnlocked(true);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !doc) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const dpr = window.devicePixelRatio || 1;
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    renderCadScene(ctx, w, h, doc, vp, {
      darkCanvas: resolvedDark,
      selectedIds: new Set(),
      measurePoints: measurePts,
    });
  }, [doc, vp, resolvedDark, measurePts]);

  if (!unlocked || !drawing || !doc) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-lg"
        >
          <div className="font-bold text-lg">{t("viewer.readonlyBadge")}</div>
          <p className="text-xs text-slate-500">{t("viewer.passcodePrompt")}</p>
          {passError && (
            <div className="text-xs text-red-600 font-semibold">
              パスコードが一致しません。
            </div>
          )}
          <input
            type="password"
            required
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-blue-600 hover:bg-blue-700 py-2.5 text-sm font-bold text-white"
          >
            図面を開く
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="rounded bg-emerald-600 text-white px-2 py-0.5 text-xs font-bold">
            {t("viewer.readonlyBadge")}
          </span>
          <span
            className={`rounded px-2 py-0.5 text-[11px] font-bold ${
              drawing.isPinnedRevision
                ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                : "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300"
            }`}
          >
            {drawing.isPinnedRevision
              ? `版固定 (Rev.${drawing.pinnedRevisionNo})`
              : `最新版追従 (現在 Rev.${drawing.currentRevisionNo})`}
          </span>
          <div>
            <div className="font-bold text-sm">
              [{drawing.drawingNumber}] {drawing.title} (Rev.
              {drawing.currentRevisionNo})
            </div>
            <div className="text-[11px] text-slate-500">
              {drawing.companyName} | {drawing.paperSize} / {drawing.scale}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMeasureActive((v) => !v);
              setMeasurePts([]);
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              measureActive
                ? "bg-pink-600 text-white"
                : "border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            }`}
          >
            📏 {t("viewer.measureTool")}
          </button>
          <LanguageThemeControls />
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden">
        {/* Layer Visibility Toggle Panel */}
        <aside className="w-56 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 overflow-y-auto space-y-2 text-xs">
          <div className="font-bold text-slate-500 uppercase tracking-wider">
            レイヤー表示切替
          </div>
          {doc.layers.map((layer) => (
            <label
              key={layer.id}
              className="flex items-center gap-2 rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={layer.visible}
                onChange={(e) => {
                  setDoc({
                    ...doc,
                    layers: doc.layers.map((l) =>
                      l.id === layer.id
                        ? { ...l, visible: e.target.checked }
                        : l
                    ),
                  });
                }}
              />
              <span
                className="inline-block h-3 w-3 rounded-full border border-slate-400"
                style={{ backgroundColor: layer.color }}
              />
              <span className="truncate">{layer.name}</span>
            </label>
          ))}
        </aside>

        {/* Interactive Read-Only Canvas (Zoom, Pan, 2-Point Measure) */}
        <div className="flex-1 relative overflow-hidden">
          <canvas
            ref={canvasRef}
            className="touch-none cursor-grab active:cursor-grabbing"
            onWheel={(e) => {
              e.preventDefault();
              const rect = e.currentTarget.getBoundingClientRect();
              const sx = e.clientX - rect.left;
              const sy = e.clientY - rect.top;
              const worldBefore = screenToWorld({ x: sx, y: sy }, vp);
              const factor = e.deltaY < 0 ? 1.15 : 0.87;
              const nextZoom = Math.max(0.008, Math.min(4, vp.zoom * factor));
              setVp({
                zoom: nextZoom,
                panX: sx - worldBefore.x * nextZoom,
                panY: sy + worldBefore.y * nextZoom,
              });
            }}
            onMouseDown={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const sx = e.clientX - rect.left;
              const sy = e.clientY - rect.top;

              if (measureActive && e.button === 0) {
                const rawWorld = screenToWorld({ x: sx, y: sy }, vp);
                const snap = findBestSnapPoint(doc, rawWorld, 16 / vp.zoom);
                const pt = snap ? snap.point : rawWorld;
                setMeasurePts((prev) =>
                  prev.length >= 2 ? [pt] : [...prev, pt]
                );
                return;
              }
              dragRef.current = {
                panning: true,
                lastX: e.clientX,
                lastY: e.clientY,
              };
            }}
            onMouseMove={(e) => {
              if (!dragRef.current.panning) return;
              const dx = e.clientX - dragRef.current.lastX;
              const dy = e.clientY - dragRef.current.lastY;
              dragRef.current.lastX = e.clientX;
              dragRef.current.lastY = e.clientY;
              setVp((prev) => ({
                ...prev,
                panX: prev.panX + dx,
                panY: prev.panY + dy,
              }));
            }}
            onMouseUp={() => {
              dragRef.current.panning = false;
            }}
            onTouchStart={(e) => {
              if (e.touches.length === 1) {
                const t0 = e.touches[0];
                if (measureActive) {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const rawWorld = screenToWorld(
                    { x: t0.clientX - rect.left, y: t0.clientY - rect.top },
                    vp
                  );
                  const snap = findBestSnapPoint(doc, rawWorld, 24 / vp.zoom);
                  const pt = snap ? snap.point : rawWorld;
                  setMeasurePts((prev) =>
                    prev.length >= 2 ? [pt] : [...prev, pt]
                  );
                  return;
                }
                dragRef.current = {
                  panning: true,
                  lastX: t0.clientX,
                  lastY: t0.clientY,
                };
              } else if (e.touches.length === 2) {
                const d = Math.hypot(
                  e.touches[1].clientX - e.touches[0].clientX,
                  e.touches[1].clientY - e.touches[0].clientY
                );
                dragRef.current.pinchDist = d;
              }
            }}
            onTouchMove={(e) => {
              if (e.touches.length === 2 && dragRef.current.pinchDist) {
                const d = Math.hypot(
                  e.touches[1].clientX - e.touches[0].clientX,
                  e.touches[1].clientY - e.touches[0].clientY
                );
                const ratio = d / dragRef.current.pinchDist;
                dragRef.current.pinchDist = d;
                setVp((prev) => ({
                  ...prev,
                  zoom: Math.max(0.008, Math.min(4, prev.zoom * ratio)),
                }));
              } else if (e.touches.length === 1 && dragRef.current.panning) {
                const t0 = e.touches[0];
                const dx = t0.clientX - dragRef.current.lastX;
                const dy = t0.clientY - dragRef.current.lastY;
                dragRef.current.lastX = t0.clientX;
                dragRef.current.lastY = t0.clientY;
                setVp((prev) => ({
                  ...prev,
                  panX: prev.panX + dx,
                  panY: prev.panY + dy,
                }));
              }
            }}
            onTouchEnd={() => {
              dragRef.current.panning = false;
              dragRef.current.pinchDist = undefined;
            }}
          />
        </div>
      </div>
    </div>
  );
}
