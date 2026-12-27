"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { CadToolIcon } from "@/components/CadToolIcon";
import {
  CAD_TOOL_DEFINITIONS,
  CAD_TOOLBAR_CATEGORY_GROUPS,
  formatToolTooltip,
  getToolbarCategoryForTool,
  type CadTool,
  type CadToolbarCategoryId,
} from "@/lib/cad/tools-catalog";

export function CadCategoryToolbar({
  activeTool,
  position,
  effectiveMode,
  onSelectTool,
}: {
  activeTool: CadTool;
  position: "top" | "bottom";
  effectiveMode: "pc" | "tablet";
  onSelectTool: (tool: Exclude<CadTool, "pasteBase">) => void;
}) {
  const navRef = useRef<HTMLElement | null>(null);
  const [openCategory, setOpenCategory] = useState<CadToolbarCategoryId | null>(
    null
  );
  const [lastToolByCategory, setLastToolByCategory] = useState<
    Record<CadToolbarCategoryId, Exclude<CadTool, "pasteBase">>
  >({
    draw: "line",
    edit: "move",
    annotate: "text",
  });

  const activeCategory = getToolbarCategoryForTool(activeTool);

  useEffect(() => {
    if (!activeCategory || activeTool === "pasteBase") return;
    queueMicrotask(() => {
      setLastToolByCategory((prev) =>
        prev[activeCategory] === activeTool
          ? prev
          : { ...prev, [activeCategory]: activeTool }
      );
    });
  }, [activeCategory, activeTool]);

  useEffect(() => {
    if (!openCategory) return;
    const onPointerDown = (e: PointerEvent) => {
      const root = navRef.current;
      if (root && e.target instanceof Node && !root.contains(e.target)) {
        setOpenCategory(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenCategory(null);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openCategory]);

  const selectDef = CAD_TOOL_DEFINITIONS.find((d) => d.id === "select");
  const measureDef = CAD_TOOL_DEFINITIONS.find((d) => d.id === "measure");
  const btnPad =
    effectiveMode === "tablet"
      ? "px-2.5 py-1.5 text-xs"
      : "px-2 py-1 text-[11px]";

  const pickTool = (
    id: Exclude<CadTool, "pasteBase">,
    catId?: CadToolbarCategoryId
  ) => {
    if (catId) {
      setLastToolByCategory((prev) =>
        prev[catId] === id ? prev : { ...prev, [catId]: id }
      );
    }
    setOpenCategory(null);
    onSelectTool(id);
  };

  return (
    <nav
      ref={navRef}
      aria-label="作図ツールバー"
      data-testid="editor-main-toolbar"
      data-toolbar-position={position}
      className={`shrink-0 relative z-30 ${
        position === "bottom" ? "border-t" : "border-b"
      } border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 sm:px-2.5 py-1 flex flex-wrap items-center gap-1 sm:gap-1.5`}
    >
      {/* 1. Direct Select Button */}
      {selectDef && (
        <button
          type="button"
          data-tool-id="select"
          data-testid="toolbar-select-btn"
          aria-pressed={activeTool === "select"}
          aria-label={`${selectDef.label} (${selectDef.shortcut})`}
          title={formatToolTooltip(selectDef)}
          onClick={() => pickTool("select")}
          className={`shrink-0 inline-flex items-center gap-1 rounded-md border font-semibold transition ${btnPad} ${
            activeTool === "select"
              ? "border-blue-600 bg-blue-600 text-white shadow-sm"
              : "border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          <CadToolIcon tool="select" className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">{selectDef.shortLabel}</span>
        </button>
      )}

      {/* 2. Category Split Buttons (作図 / 編集 / 注釈) */}
      {CAD_TOOLBAR_CATEGORY_GROUPS.map((group) => {
        const repId =
          activeCategory === group.id && activeTool !== "pasteBase"
            ? activeTool
            : lastToolByCategory[group.id] || group.defaultTool;
        const repDef =
          CAD_TOOL_DEFINITIONS.find((d) => d.id === repId) ||
          CAD_TOOL_DEFINITIONS.find((d) => d.id === group.defaultTool)!;
        const isGroupActive = activeCategory === group.id;
        const isOpen = openCategory === group.id;

        const popoverVertical =
          position === "bottom" ? "bottom-full mb-1" : "top-full mt-1";
        const popoverHorizontal =
          group.id === "annotate"
            ? "right-0 sm:left-0 sm:right-auto"
            : "left-0";
        const popoverWidth =
          group.id === "edit"
            ? "w-[min(22rem,calc(100vw-16px))]"
            : "w-[min(17rem,calc(100vw-16px))]";
        const popoverGrid =
          group.id === "edit"
            ? "grid-cols-2"
            : "grid-cols-1 sm:grid-cols-2";

        return (
          <div key={group.id} className="relative inline-flex items-stretch">
            <div
              className={`inline-flex items-stretch rounded-md border overflow-hidden transition ${
                isGroupActive
                  ? "border-blue-600 bg-blue-600 text-white shadow-sm"
                  : isOpen
                    ? "border-blue-400 dark:border-blue-500 bg-blue-50 dark:bg-blue-950/60 text-slate-900 dark:text-white"
                    : "border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              }`}
            >
              <button
                type="button"
                data-tool-id={repDef.id}
                data-testid={`toolbar-category-${group.id}`}
                aria-pressed={isGroupActive}
                aria-label={`${group.label}: ${repDef.label} (${repDef.shortcut})`}
                title={`${group.label} (${repDef.label} [${repDef.shortcut}])\n${repDef.guideIdle}`}
                onClick={() => {
                  if (isGroupActive && effectiveMode === "tablet") {
                    setOpenCategory((prev) =>
                      prev === group.id ? null : group.id
                    );
                    return;
                  }
                  pickTool(repDef.id, group.id);
                }}
                className={`inline-flex items-center gap-1 font-semibold transition ${btnPad} ${
                  isGroupActive
                    ? "hover:bg-blue-700"
                    : "hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <CadToolIcon tool={repDef.id} className="h-3.5 w-3.5 shrink-0" />
                <span
                  className={`hidden lg:inline text-[10px] font-bold ${
                    isGroupActive
                      ? "text-blue-100"
                      : "text-slate-400 dark:text-slate-400"
                  }`}
                >
                  {group.label}
                </span>
                <span className="hidden sm:inline">{repDef.shortLabel}</span>
              </button>
              <button
                type="button"
                data-testid={`toolbar-category-toggle-${group.id}`}
                aria-expanded={isOpen}
                aria-haspopup="menu"
                aria-label={`${group.label}メニューを開閉`}
                title={`${group.label}ツール一覧を表示`}
                onClick={() =>
                  setOpenCategory((prev) =>
                    prev === group.id ? null : group.id
                  )
                }
                className={`inline-flex items-center justify-center px-1 border-l transition ${
                  isGroupActive
                    ? "border-blue-500 hover:bg-blue-700"
                    : "border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    isOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
            </div>

            {isOpen && (
              <div
                role="menu"
                aria-label={`${group.label}ツール`}
                data-testid={`toolbar-category-popover-${group.id}`}
                className={`absolute ${popoverVertical} ${popoverHorizontal} ${popoverWidth} z-40 max-h-[70dvh] overflow-y-auto fitcad-table-scroll rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-2xl`}
              >
                <div className="px-2 py-1 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                  {group.label}ツール
                </div>
                <div className={`grid ${popoverGrid} gap-1`}>
                  {group.tools.map((toolId) => {
                    const def = CAD_TOOL_DEFINITIONS.find(
                      (d) => d.id === toolId
                    );
                    if (!def) return null;
                    const itemActive = activeTool === def.id;
                    return (
                      <button
                        key={def.id}
                        type="button"
                        role="menuitem"
                        data-tool-id={def.id}
                        title={formatToolTooltip(def)}
                        onClick={() => pickTool(def.id, group.id)}
                        className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-semibold transition ${
                          itemActive
                            ? "bg-blue-600 text-white"
                            : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                          <CadToolIcon
                            tool={def.id}
                            className="h-3.5 w-3.5 shrink-0"
                          />
                          <span className="truncate">{def.label}</span>
                        </span>
                        <span
                          className={`shrink-0 rounded px-1 py-0.5 font-mono text-[10px] ${
                            itemActive
                              ? "bg-blue-700 text-blue-100"
                              : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                          }`}
                        >
                          {def.shortcut}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })}

      {/* 3. Direct Measure Button */}
      {measureDef && (
        <button
          type="button"
          data-tool-id="measure"
          data-testid="toolbar-measure-btn"
          aria-pressed={activeTool === "measure"}
          aria-label={`${measureDef.label} (${measureDef.shortcut})`}
          title={formatToolTooltip(measureDef)}
          onClick={() => pickTool("measure")}
          className={`shrink-0 inline-flex items-center gap-1 rounded-md border font-semibold transition ${btnPad} ${
            activeTool === "measure"
              ? "border-blue-600 bg-blue-600 text-white shadow-sm"
              : "border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          <CadToolIcon tool="measure" className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">{measureDef.shortLabel}</span>
        </button>
      )}
    </nav>
  );
}
