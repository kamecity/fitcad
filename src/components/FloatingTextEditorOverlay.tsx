"use client";

import React, { useEffect, useRef } from "react";
import { Check, X } from "lucide-react";
import type {
  Point2D,
  TextAlignH,
  TextAlignV,
  TextFontFamily,
} from "@/lib/cad/types";
import { worldToScreen, type ViewportTransform } from "@/lib/cad/renderer";

export interface InlineTextEditSession {
  mode: "create" | "edit";
  entityId?: string;
  position: Point2D;
  text: string;
  fontSize: number;
  fontFamily: TextFontFamily;
  color: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  alignH: TextAlignH;
  alignV: TextAlignV;
  rotation: number;
}

const COLOR_SWATCHES = [
  "#ffffff",
  "#0f172a",
  "#ef4444",
  "#f59e0b",
  "#22c55e",
  "#06b6d4",
  "#3b82f6",
  "#a855f7",
] as const;

const QUICK_SYMBOLS = ["⌀", "±", "㎡", "FL±0", "GL"] as const;

function resolveCssFontFamily(family: TextFontFamily): string {
  if (family === "serif") {
    return '"Hiragino Mincho ProN", "Yu Mincho", "MS PMincho", serif';
  }
  if (family === "mono") {
    return '"JetBrains Mono", "Consolas", "MS Gothic", monospace';
  }
  return '"Segoe UI", "Hiragino Kaku Gothic ProN", "Meiryo", sans-serif';
}

export function FloatingTextEditorOverlay({
  session,
  vp,
  canvasWidth,
  canvasHeight,
  activeLayerColor,
  darkCanvas,
  onChange,
  onCommit,
  onCancel,
}: {
  session: InlineTextEditSession | null;
  vp: ViewportTransform;
  canvasWidth: number;
  canvasHeight: number;
  activeLayerColor: string;
  darkCanvas: boolean;
  onChange: (patch: Partial<InlineTextEditSession>) => void;
  onCommit: () => void;
  onCancel: () => void;
}) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const openedKeyRef = useRef<string>("");

  const sessionKey = session
    ? `${session.mode}:${session.entityId || ""}:${session.position.x}:${session.position.y}`
    : "";

  useEffect(() => {
    if (!session || !sessionKey) {
      openedKeyRef.current = "";
      return;
    }
    if (openedKeyRef.current === sessionKey) return;
    openedKeyRef.current = sessionKey;
    const raf = requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      if (session.mode === "edit") {
        el.select();
      } else {
        const len = el.value.length;
        el.setSelectionRange(len, len);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [session, sessionKey]);

  if (!session) return null;

  const anchor = worldToScreen(session.position, vp);
  const safeW = Math.max(320, canvasWidth || 960);
  const safeH = Math.max(240, canvasHeight || 640);

  const previewFontPx = Math.min(
    56,
    Math.max(14, Math.round(session.fontSize * vp.zoom))
  );
  const linesCount = Math.max(1, session.text.split(/\r?\n/).length);
  const minInputW = Math.min(440, Math.max(200, previewFontPx * 8));
  const inputLeft = Math.max(10, Math.min(safeW - minInputW - 14, anchor.x));
  const inputTop = Math.max(
    10,
    Math.min(safeH - 96, anchor.y - Math.round(previewFontPx * 0.85))
  );

  const barApproxW = Math.min(safeW - 16, 620);
  const barApproxH = 74;
  const barLeft = Math.max(
    8,
    Math.min(safeW - barApproxW - 8, inputLeft - 12)
  );
  const placeBarBelow = inputTop < barApproxH + 16;
  const barTop = placeBarBelow
    ? Math.min(
        safeH - barApproxH - 8,
        inputTop + Math.max(46, linesCount * (previewFontPx + 8) + 18)
      )
    : Math.max(8, inputTop - barApproxH - 8);

  const isByLayer =
    !session.color || session.color.toUpperCase() === "BYLAYER";
  const resolvedColor = isByLayer ? activeLayerColor : session.color;
  const pickerHex = /^#[0-9a-fA-F]{6}$/.test(resolvedColor)
    ? resolvedColor
    : darkCanvas
      ? "#ffffff"
      : "#0f172a";

  const decorations: string[] = [];
  if (session.underline) decorations.push("underline");
  if (session.strikethrough) decorations.push("line-through");

  const refocusTextarea = () => {
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  };

  const insertSymbolAtCursor = (sym: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChange({ text: session.text + sym });
      refocusTextarea();
      return;
    }
    const start = el.selectionStart ?? session.text.length;
    const end = el.selectionEnd ?? session.text.length;
    const next = session.text.slice(0, start) + sym + session.text.slice(end);
    onChange({ text: next });
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + sym.length;
      el.setSelectionRange(pos, pos);
    });
  };

  return (
    <>
      {/* Floating Format Bar */}
      <div
        data-testid="floating-text-format-bar"
        style={{
          left: `${barLeft}px`,
          top: `${barTop}px`,
          maxWidth: `${safeW - 16}px`,
        }}
        onMouseDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        className="absolute z-40 rounded-xl border border-slate-700 bg-slate-900/95 p-2 text-[11px] text-slate-100 shadow-2xl backdrop-blur select-none space-y-1.5"
      >
        {/* Row 1: Font family, Height(mm), Bold/Italic/Underline/Strike, Confirm & Cancel */}
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            data-testid="text-fmt-font"
            aria-label="フォント種類"
            value={session.fontFamily}
            onChange={(e) => {
              onChange({ fontFamily: e.target.value as TextFontFamily });
            }}
            className="rounded border border-slate-600 bg-slate-950 px-1.5 py-1 text-[11px] font-semibold text-white focus:border-sky-400 focus:outline-none"
          >
            <option value="sans">ゴシック</option>
            <option value="serif">明朝</option>
            <option value="mono">等幅</option>
          </select>

          <label className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5">
            <span className="text-[10px] text-slate-400">高さ</span>
            <input
              data-testid="text-fmt-size"
              aria-label="文字高さ(mm)"
              type="number"
              min={10}
              max={20000}
              step={10}
              value={session.fontSize}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v > 0) {
                  onChange({ fontSize: v });
                }
              }}
              className="w-14 bg-transparent font-mono font-bold text-right text-white focus:outline-none"
            />
            <span className="text-[10px] text-slate-400">mm</span>
          </label>

          {/* Style Toggles: B / I / U / S */}
          <div className="inline-flex items-center rounded border border-slate-700 bg-slate-950 p-0.5 gap-0.5">
            <button
              type="button"
              data-testid="text-fmt-bold"
              aria-pressed={session.bold}
              title="太字"
              onClick={() => {
                onChange({ bold: !session.bold });
                refocusTextarea();
              }}
              className={`h-6 w-6 rounded font-extrabold transition ${
                session.bold
                  ? "bg-blue-600 text-white"
                  : "text-slate-300 hover:bg-slate-800"
              }`}
            >
              B
            </button>
            <button
              type="button"
              data-testid="text-fmt-italic"
              aria-pressed={session.italic}
              title="斜体"
              onClick={() => {
                onChange({ italic: !session.italic });
                refocusTextarea();
              }}
              className={`h-6 w-6 rounded italic font-serif font-bold transition ${
                session.italic
                  ? "bg-blue-600 text-white"
                  : "text-slate-300 hover:bg-slate-800"
              }`}
            >
              I
            </button>
            <button
              type="button"
              data-testid="text-fmt-underline"
              aria-pressed={session.underline}
              title="下線"
              onClick={() => {
                onChange({ underline: !session.underline });
                refocusTextarea();
              }}
              className={`h-6 w-6 rounded underline font-bold transition ${
                session.underline
                  ? "bg-blue-600 text-white"
                  : "text-slate-300 hover:bg-slate-800"
              }`}
            >
              U
            </button>
            <button
              type="button"
              data-testid="text-fmt-strike"
              aria-pressed={session.strikethrough}
              title="取消線"
              onClick={() => {
                onChange({ strikethrough: !session.strikethrough });
                refocusTextarea();
              }}
              className={`h-6 w-6 rounded line-through font-bold transition ${
                session.strikethrough
                  ? "bg-blue-600 text-white"
                  : "text-slate-300 hover:bg-slate-800"
              }`}
            >
              S
            </button>
          </div>

          {/* Rotation Angle */}
          <label className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5">
            <span className="text-[10px] text-slate-400">回転</span>
            <input
              data-testid="text-fmt-rotation"
              aria-label="文字回転角度"
              type="number"
              step={15}
              value={session.rotation}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) {
                  onChange({ rotation: v });
                }
              }}
              className="w-12 bg-transparent font-mono font-bold text-right text-white focus:outline-none"
            />
            <span className="text-[10px] text-slate-400">°</span>
          </label>

          <div className="ml-auto inline-flex items-center gap-1">
            <button
              type="button"
              data-testid="text-fmt-commit"
              title="文字を確定 [Enter]"
              onClick={onCommit}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 font-bold text-white shadow-xs transition"
            >
              <Check className="h-3.5 w-3.5" />
              <span>確定</span>
            </button>
            <button
              type="button"
              data-testid="text-fmt-cancel"
              title="キャンセル [Esc]"
              onClick={onCancel}
              className="inline-flex items-center gap-0.5 rounded-md border border-slate-600 bg-slate-800 hover:bg-slate-700 px-2 py-1 font-semibold text-slate-200 transition"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Row 2: Color (ByLayer + swatches + picker), AlignH, AlignV, Quick symbols */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="text-fmt-bylayer"
            aria-pressed={isByLayer}
            onClick={() => {
              onChange({ color: "BYLAYER" });
              refocusTextarea();
            }}
            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold transition ${
              isByLayer
                ? "border-sky-400 bg-sky-950 text-sky-200"
                : "border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800"
            }`}
            title="レイヤー色に連動"
          >
            <span
              className="h-2.5 w-2.5 rounded-full border border-white/40"
              style={{ backgroundColor: activeLayerColor }}
            />
            <span>ByLayer</span>
          </button>

          <div className="inline-flex items-center gap-1">
            {COLOR_SWATCHES.map((hex) => {
              const selected =
                !isByLayer && session.color.toLowerCase() === hex.toLowerCase();
              return (
                <button
                  key={hex}
                  type="button"
                  title={`文字色 ${hex}`}
                  onClick={() => {
                    onChange({ color: hex });
                    refocusTextarea();
                  }}
                  style={{ backgroundColor: hex }}
                  className={`h-4 w-4 rounded-full border transition ${
                    selected
                      ? "border-sky-400 ring-2 ring-sky-400/70 scale-110"
                      : "border-slate-500 hover:scale-105"
                  }`}
                />
              );
            })}
            <input
              data-testid="text-fmt-color"
              aria-label="カスタム文字色"
              type="color"
              value={pickerHex}
              onChange={(e) => onChange({ color: e.target.value })}
              className="h-5 w-5 cursor-pointer rounded border border-slate-600 bg-transparent p-0"
              title="任意の色を選択"
            />
          </div>

          <span className="h-3.5 w-px bg-slate-700" aria-hidden="true" />

          {/* Horizontal Alignment */}
          <div
            className="inline-flex items-center rounded border border-slate-700 bg-slate-950 p-0.5 gap-0.5"
            aria-label="水平位置揃え"
          >
            {(
              [
                ["left", "左"],
                ["center", "中"],
                ["right", "右"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                data-testid={`text-fmt-align-h-${val}`}
                aria-pressed={session.alignH === val}
                title={`水平揃え: ${label}`}
                onClick={() => {
                  onChange({ alignH: val });
                  refocusTextarea();
                }}
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold transition ${
                  session.alignH === val
                    ? "bg-blue-600 text-white"
                    : "text-slate-300 hover:bg-slate-800"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Vertical Alignment */}
          <div
            className="inline-flex items-center rounded border border-slate-700 bg-slate-950 p-0.5 gap-0.5"
            aria-label="垂直位置揃え"
          >
            {(
              [
                ["top", "上"],
                ["middle", "中"],
                ["bottom", "下"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                data-testid={`text-fmt-align-v-${val}`}
                aria-pressed={session.alignV === val}
                title={`垂直揃え: ${label}`}
                onClick={() => {
                  onChange({ alignV: val });
                  refocusTextarea();
                }}
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold transition ${
                  session.alignV === val
                    ? "bg-indigo-600 text-white"
                    : "text-slate-300 hover:bg-slate-800"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <span className="h-3.5 w-px bg-slate-700" aria-hidden="true" />

          {/* Quick architectural symbols */}
          <div className="inline-flex items-center gap-0.5">
            {QUICK_SYMBOLS.map((sym) => (
              <button
                key={sym}
                type="button"
                title={`記号「${sym}」を挿入`}
                onClick={() => insertSymbolAtCursor(sym)}
                className="rounded border border-slate-700 bg-slate-950 hover:bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-slate-200"
              >
                {sym}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Inline Textarea directly at clicked / selected canvas position */}
      <div
        data-testid="inline-text-editor-box"
        style={{
          left: `${inputLeft}px`,
          top: `${inputTop}px`,
          minWidth: `${minInputW}px`,
        }}
        onMouseDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        className="absolute z-40"
      >
        {/* Anchor crosshair dot at exact insertion point */}
        <span
          aria-hidden="true"
          style={{
            left: `${Math.round(anchor.x - inputLeft)}px`,
            top: `${Math.round(anchor.y - inputTop)}px`,
          }}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full border-2 border-sky-400 bg-sky-500/40"
        />
        <textarea
          ref={textareaRef}
          data-testid="inline-text-textarea"
          aria-label="図面文字入力"
          rows={Math.min(8, Math.max(1, linesCount))}
          value={session.text}
          placeholder="文字を入力（Enter:確定 / Shift+Enter:改行）"
          onChange={(e) => onChange({ text: e.target.value })}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              onCancel();
              return;
            }
            if (
              e.key === "Enter" &&
              (!e.shiftKey || e.ctrlKey || e.metaKey)
            ) {
              e.preventDefault();
              e.stopPropagation();
              onCommit();
            }
          }}
          style={{
            fontFamily: resolveCssFontFamily(session.fontFamily),
            fontSize: `${previewFontPx}px`,
            fontWeight: session.bold ? 700 : 400,
            fontStyle: session.italic ? "italic" : "normal",
            textDecoration:
              decorations.length > 0 ? decorations.join(" ") : "none",
            textAlign: session.alignH,
            color: resolvedColor,
            lineHeight: 1.25,
          }}
          className={`w-full min-w-[200px] max-w-[520px] resize rounded-lg border-2 border-sky-400 px-2.5 py-1.5 shadow-xl focus:outline-none focus:ring-2 focus:ring-sky-400/50 ${
            darkCanvas
              ? "bg-slate-900/90 placeholder:text-slate-500"
              : "bg-white/95 placeholder:text-slate-400"
          }`}
        />
      </div>
    </>
  );
}
