"use client";

import React from "react";

export interface CursorDynamicInputOverlayProps {
  hudRef: React.RefObject<HTMLDivElement | null>;
  inputRef: React.RefObject<HTMLInputElement | null>;
  visible: boolean;
  label: string;
  unit?: string;
  value: string;
  onChange: (nextValue: string) => void;
  onCommit: () => void;
  onCancel: () => void;
  hint?: string;
  testId?: string;
}

/**
 * カーソル近傍へ追従する数値入力オーバーレイ（共通UIコンポーネント）。
 * オフセット距離や今後の線分・矩形・移動・円ツールでも再利用できる疎結合構成。
 */
export function CursorDynamicInputOverlay({
  hudRef,
  inputRef,
  visible,
  label,
  unit = "mm",
  value,
  onChange,
  onCommit,
  onCancel,
  hint = "Enterまたはクリックで確定",
  testId = "cursor-dynamic-input-overlay",
}: CursorDynamicInputOverlayProps) {
  if (!visible) return null;

  return (
    <div
      ref={hudRef}
      data-testid={testId}
      style={{ left: "26px", top: "26px" }}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="pointer-events-auto absolute z-30 flex items-center gap-1.5 rounded-lg border border-sky-500/80 bg-slate-900/95 px-2 py-1 text-[11px] text-slate-100 shadow-2xl backdrop-blur"
    >
      <label className="flex items-center gap-1 rounded border border-sky-400 bg-sky-950/90 px-1.5 py-0.5 text-sky-100 ring-1 ring-sky-400/50">
        <span className="text-[10px] text-sky-200 whitespace-nowrap">{label}</span>
        <input
          ref={inputRef}
          data-cad-control-input="true"
          data-testid={`${testId}-input`}
          type="text"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              onCommit();
            } else if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              onCancel();
            }
          }}
          className="w-16 bg-transparent font-mono font-bold text-right text-white focus:outline-none"
        />
        {unit && <span className="text-[10px] text-sky-300">{unit}</span>}
      </label>
      <span className="hidden sm:inline text-[10px] text-slate-400 whitespace-nowrap">
        {hint}
      </span>
    </div>
  );
}
