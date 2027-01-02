"use client";

import React, { useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import {
  addDaysToIsoDate,
  computeBarGeometry,
  getDayOfWeekUtc,
  getScheduleBarColorMeta,
  getTodayJstIsoDate,
  isValidIsoDate,
  listDateRangeDays,
  moveBarByDays,
  parseIsoDateToUtcMs,
  resizeBarByDays,
  SCHEDULE_BAR_COLORS,
  type ScheduleBarColor,
  type ScheduleMemoRow,
} from "@/lib/schedule-memos";

const DAY_COL_PX = 38;
const ROW_HEIGHT_PX = 56;
const WEEKDAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"];

interface ActiveDragState {
  rowId: string;
  mode: "move" | "resize-left" | "resize-right" | "create";
  pointerId: number;
  startClientX: number;
  origStartDate: string;
  origEndDate: string;
  anchorDate: string;
  lastDeltaDays: number;
}

function formatDayTick(isoDate: string): { month: number; day: number; dow: number } {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return {
    month: m ? Number(m[2]) : 1,
    day: m ? Number(m[3]) : 1,
    dow: getDayOfWeekUtc(isoDate),
  };
}

export function ScheduleGanttEditor({
  rangeStart,
  rangeEnd,
  rows,
  readOnly = false,
  onChangeRows,
  onAddRow,
}: {
  rangeStart: string;
  rangeEnd: string;
  rows: ScheduleMemoRow[];
  readOnly?: boolean;
  onChangeRows?: (nextRows: ScheduleMemoRow[]) => void;
  onAddRow?: () => void;
}) {
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<ActiveDragState | null>(null);
  const [draggingRowId, setDraggingRowId] = useState<string | null>(null);
  const [colorMenuRowId, setColorMenuRowId] = useState<string | null>(null);

  const days = useMemo(
    () => listDateRangeDays(rangeStart, rangeEnd),
    [rangeStart, rangeEnd]
  );
  const todayIso = useMemo(() => getTodayJstIsoDate(), []);
  const timelineWidthPx = Math.max(days.length * DAY_COL_PX, 320);

  // Build month header spans
  const monthSpans = useMemo(() => {
    const spans: { key: string; label: string; count: number }[] = [];
    for (const d of days) {
      const ym = d.slice(0, 7);
      const last = spans[spans.length - 1];
      if (last && last.key === ym) {
        last.count += 1;
      } else {
        const [y, mo] = ym.split("-");
        spans.push({ key: ym, label: `${y}年${Number(mo)}月`, count: 1 });
      }
    }
    return spans;
  }, [days]);

  const updateRow = (rowId: string, patch: Partial<ScheduleMemoRow>) => {
    if (!onChangeRows || readOnly) return;
    onChangeRows(rows.map((r) => (r.id === rowId ? { ...r, ...patch } : r)));
  };

  const handleDateInputChange = (
    row: ScheduleMemoRow,
    field: "startDate" | "endDate",
    value: string
  ) => {
    if (readOnly || !onChangeRows) return;
    if (!value) {
      updateRow(row.id, { startDate: "", endDate: "" });
      return;
    }
    if (!isValidIsoDate(value)) return;
    let nextStart = field === "startDate" ? value : row.startDate || value;
    let nextEnd = field === "endDate" ? value : row.endDate || value;
    if (parseIsoDateToUtcMs(nextEnd) < parseIsoDateToUtcMs(nextStart)) {
      if (field === "startDate") nextEnd = nextStart;
      else nextStart = nextEnd;
    }
    updateRow(row.id, { startDate: nextStart, endDate: nextEnd });
  };

  const handleMoveRow = (index: number, delta: -1 | 1) => {
    if (readOnly || !onChangeRows) return;
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= rows.length) return;
    const next = [...rows];
    const [moved] = next.splice(index, 1);
    next.splice(nextIdx, 0, moved);
    onChangeRows(next);
  };

  const handleDeleteRow = (rowId: string) => {
    if (readOnly || !onChangeRows) return;
    onChangeRows(rows.filter((r) => r.id !== rowId));
  };

  const dateAtClientX = (trackEl: HTMLElement, clientX: number): string => {
    if (days.length === 0) return rangeStart;
    const rect = trackEl.getBoundingClientRect();
    const localX = clientX - rect.left;
    const idx = Math.max(0, Math.min(days.length - 1, Math.floor(localX / DAY_COL_PX)));
    return days[idx];
  };

  const handleBarPointerDown = (
    e: React.PointerEvent<HTMLElement>,
    row: ScheduleMemoRow,
    mode: "move" | "resize-left" | "resize-right"
  ) => {
    if (readOnly || !onChangeRows || !row.startDate || !row.endDate) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      rowId: row.id,
      mode,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      origStartDate: row.startDate,
      origEndDate: row.endDate,
      anchorDate: row.startDate,
      lastDeltaDays: 0,
    };
    setDraggingRowId(row.id);
  };

  const handleBarPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !onChangeRows) return;
    const deltaDays = Math.round((e.clientX - drag.startClientX) / DAY_COL_PX);
    if (deltaDays === drag.lastDeltaDays) return;
    drag.lastDeltaDays = deltaDays;

    if (drag.mode === "move") {
      const next = moveBarByDays(
        { startDate: drag.origStartDate, endDate: drag.origEndDate },
        deltaDays
      );
      onChangeRows(
        rows.map((r) => (r.id === drag.rowId ? { ...r, ...next } : r))
      );
    } else if (drag.mode === "resize-left") {
      const next = resizeBarByDays(
        { startDate: drag.origStartDate, endDate: drag.origEndDate },
        "left",
        deltaDays
      );
      onChangeRows(
        rows.map((r) => (r.id === drag.rowId ? { ...r, ...next } : r))
      );
    } else if (drag.mode === "resize-right") {
      const next = resizeBarByDays(
        { startDate: drag.origStartDate, endDate: drag.origEndDate },
        "right",
        deltaDays
      );
      onChangeRows(
        rows.map((r) => (r.id === drag.rowId ? { ...r, ...next } : r))
      );
    }
  };

  const handleBarPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if capture already lost
    }
    dragRef.current = null;
    setDraggingRowId(null);
  };

  // Track pointer interactions: mouse drag creates exact span, touch/mouse short tap places bar without fighting horizontal scroll
  const trackPointerRef = useRef<{
    rowId: string;
    pointerId: number;
    pointerType: string;
    startX: number;
    startY: number;
    anchorDate: string;
    moved: boolean;
  } | null>(null);

  const handleTrackPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    row: ScheduleMemoRow
  ) => {
    if (readOnly || !onChangeRows) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const anchorDate = dateAtClientX(e.currentTarget, e.clientX);
    trackPointerRef.current = {
      rowId: row.id,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
      anchorDate,
      moved: false,
    };
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const tp = trackPointerRef.current;
    if (!tp || tp.pointerId !== e.pointerId || !onChangeRows) return;
    const distX = Math.abs(e.clientX - tp.startX);
    const distY = Math.abs(e.clientY - tp.startY);
    if (distX > 8 || distY > 8) {
      tp.moved = true;
    }
    // Mouse drag draws a new bar smoothly; touch drags scroll the timeline naturally
    if (tp.pointerType === "mouse" && distX >= 10) {
      const hoverDate = dateAtClientX(e.currentTarget, e.clientX);
      const aMs = parseIsoDateToUtcMs(tp.anchorDate);
      const bMs = parseIsoDateToUtcMs(hoverDate);
      const startDate = aMs <= bMs ? tp.anchorDate : hoverDate;
      const endDate = aMs <= bMs ? hoverDate : tp.anchorDate;
      onChangeRows(
        rows.map((r) => (r.id === tp.rowId ? { ...r, startDate, endDate } : r))
      );
    }
  };

  const handleTrackPointerUp = (
    e: React.PointerEvent<HTMLDivElement>,
    row: ScheduleMemoRow
  ) => {
    const tp = trackPointerRef.current;
    if (!tp || tp.pointerId !== e.pointerId || !onChangeRows) return;
    trackPointerRef.current = null;
    if (!tp.moved) {
      // Single tap or click on empty cell places a 3-day bar (clamped to rangeEnd)
      const startDate = tp.anchorDate;
      const candidateEnd = addDaysToIsoDate(startDate, 2);
      const endDate =
        isValidIsoDate(rangeEnd) &&
        parseIsoDateToUtcMs(candidateEnd) > parseIsoDateToUtcMs(rangeEnd)
          ? rangeEnd
          : candidateEnd;
      if (!row.startDate || !row.endDate) {
        updateRow(row.id, { startDate, endDate });
      }
    }
  };

  const handleTrackPointerCancel = () => {
    trackPointerRef.current = null;
  };

  const renderTimelineHeader = () => (
    <div className="sticky top-0 z-10 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
      <div className="flex h-6 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300">
        {monthSpans.map((ms) => (
          <div
            key={ms.key}
            style={{ width: `${ms.count * DAY_COL_PX}px` }}
            className="shrink-0 border-r border-slate-200 dark:border-slate-800 px-2 flex items-center truncate"
          >
            {ms.label}
          </div>
        ))}
      </div>
      <div className="flex h-10 text-xs">
        {days.map((d) => {
          const tick = formatDayTick(d);
          const isSun = tick.dow === 0;
          const isSat = tick.dow === 6;
          const isToday = d === todayIso;
          return (
            <div
              key={d}
              style={{ width: `${DAY_COL_PX}px` }}
              className={`shrink-0 border-r border-slate-200/80 dark:border-slate-800/80 flex flex-col items-center justify-center leading-tight ${
                isToday
                  ? "bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-bold"
                  : isSun
                    ? "bg-rose-50/70 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400"
                    : isSat
                      ? "bg-sky-50/70 dark:bg-sky-950/30 text-sky-600 dark:text-sky-400"
                      : "text-slate-600 dark:text-slate-300"
              }`}
            >
              <span>{tick.day}</span>
              <span>{WEEKDAY_LABELS[tick.dow]}</span>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      {/* Desktop / Tablet Landscape Split (aligned rows, fixed left pane without horizontal scroll) */}
      <div className="hidden md:flex items-stretch">
        {/* Left Fixed Pane */}
        <div
          data-testid="schedule-left-pane"
          className={`shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 ${
            readOnly ? "w-[320px] lg:w-[360px]" : "w-[440px] lg:w-[490px]"
          }`}
        >
          <div className="h-16 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 flex items-end pb-2 text-xs font-bold text-slate-600 dark:text-slate-300">
            <div className="flex w-full items-center gap-2">
              {!readOnly && <span className="w-6 shrink-0" />}
              <span className="flex-1 min-w-0">作業内容</span>
              <span className={readOnly ? "w-20 text-center" : "w-[116px]"}>
                着手日
              </span>
              <span className={readOnly ? "w-20 text-center" : "w-[116px]"}>
                完了日
              </span>
              {!readOnly && <span className="w-16 text-right shrink-0">操作</span>}
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map((row, idx) => {
              const colorMeta = getScheduleBarColorMeta(row.color);
              return (
                <div
                  key={row.id}
                  data-testid={`schedule-left-row-${row.id}`}
                  style={{ height: `${ROW_HEIGHT_PX}px` }}
                  className="px-3 flex items-center gap-2 text-xs"
                >
                  {!readOnly && (
                    <div className="relative shrink-0">
                      <button
                        type="button"
                        aria-label="バー色を選択"
                        title={`バー色: ${colorMeta.label}`}
                        onClick={() =>
                          setColorMenuRowId((prev) =>
                            prev === row.id ? null : row.id
                          )
                        }
                        className={`h-5 w-5 rounded-full border-2 border-white dark:border-slate-800 shadow-xs ${colorMeta.swatchClass}`}
                      />
                      {colorMenuRowId === row.id && (
                        <div className="absolute left-0 top-7 z-30 flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 shadow-lg">
                          {SCHEDULE_BAR_COLORS.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              title={c.label}
                              aria-label={c.label}
                              onClick={() => {
                                updateRow(row.id, {
                                  color: c.id as ScheduleBarColor,
                                });
                                setColorMenuRowId(null);
                              }}
                              className={`h-5 w-5 rounded-full ${c.swatchClass} ${
                                row.color === c.id
                                  ? "ring-2 ring-offset-1 ring-slate-900 dark:ring-white"
                                  : ""
                              }`}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {readOnly ? (
                    <div className="flex-1 min-w-0 truncate font-semibold text-slate-900 dark:text-slate-100">
                      <span
                        className={`inline-block h-2.5 w-2.5 rounded-full mr-1.5 align-middle ${colorMeta.swatchClass}`}
                      />
                      {row.title || "（無題）"}
                    </div>
                  ) : (
                    <input
                      type="text"
                      data-testid={`schedule-title-input-${idx}`}
                      value={row.title}
                      onChange={(e) =>
                        updateRow(row.id, { title: e.target.value })
                      }
                      placeholder="作業内容を入力"
                      className="flex-1 min-w-0 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  )}

                  {readOnly ? (
                    <>
                      <span className="w-20 text-center font-mono text-xs text-slate-600 dark:text-slate-300 shrink-0">
                        {row.startDate ? row.startDate.slice(5) : "—"}
                      </span>
                      <span className="w-20 text-center font-mono text-xs text-slate-600 dark:text-slate-300 shrink-0">
                        {row.endDate ? row.endDate.slice(5) : "—"}
                      </span>
                    </>
                  ) : (
                    <>
                      <input
                        type="date"
                        data-testid={`schedule-start-input-${idx}`}
                        value={row.startDate}
                        onChange={(e) =>
                          handleDateInputChange(row, "startDate", e.target.value)
                        }
                        className="w-[116px] shrink-0 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-1 text-xs font-mono"
                      />
                      <input
                        type="date"
                        data-testid={`schedule-end-input-${idx}`}
                        value={row.endDate}
                        onChange={(e) =>
                          handleDateInputChange(row, "endDate", e.target.value)
                        }
                        className="w-[116px] shrink-0 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-1 text-xs font-mono"
                      />
                      <div className="w-16 shrink-0 flex items-center justify-end gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveRow(idx, -1)}
                          title="上へ移動"
                          aria-label="上へ移動"
                          className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === rows.length - 1}
                          onClick={() => handleMoveRow(idx, 1)}
                          title="下へ移動"
                          aria-label="下へ移動"
                          className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRow(row.id)}
                          title="行を削除"
                          aria-label="行を削除"
                          className="rounded p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Horizontally Scrollable Timeline Pane */}
        <div
          ref={timelineScrollRef}
          data-testid="schedule-right-pane"
          className="flex-1 min-w-0 overflow-x-auto fitcad-table-scroll"
          style={{ touchAction: "pan-x pan-y" }}
        >
          <div style={{ width: `${timelineWidthPx}px` }}>
            {renderTimelineHeader()}

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((row, idx) => {
                const geom = computeBarGeometry(row, rangeStart, rangeEnd);
                const colorMeta = getScheduleBarColorMeta(row.color);
                const isDragging = draggingRowId === row.id;
                return (
                  <div
                    key={row.id}
                    data-testid={`schedule-track-${idx}`}
                    style={{ height: `${ROW_HEIGHT_PX}px` }}
                    onPointerDown={(e) => handleTrackPointerDown(e, row)}
                    onPointerMove={handleTrackPointerMove}
                    onPointerUp={(e) => handleTrackPointerUp(e, row)}
                    onPointerCancel={handleTrackPointerCancel}
                    className={`relative flex select-none ${
                      readOnly ? "" : "cursor-crosshair"
                    }`}
                  >
                    {/* Background day grid cells */}
                    {days.map((d) => {
                      const dow = getDayOfWeekUtc(d);
                      const isToday = d === todayIso;
                      return (
                        <div
                          key={d}
                          style={{ width: `${DAY_COL_PX}px` }}
                          className={`shrink-0 h-full border-r border-slate-100 dark:border-slate-800/70 ${
                            isToday
                              ? "bg-blue-50/70 dark:bg-blue-950/30"
                              : dow === 0
                                ? "bg-rose-50/35 dark:bg-rose-950/15"
                                : dow === 6
                                  ? "bg-sky-50/35 dark:bg-sky-950/15"
                                  : ""
                          }`}
                        />
                      );
                    })}

                    {/* Schedule Bar */}
                    {geom && (
                      <div
                        data-testid={`schedule-bar-${idx}`}
                        style={{
                          left: `${geom.startIndex * DAY_COL_PX + 2}px`,
                          width: `${Math.max(geom.spanDays * DAY_COL_PX - 4, 24)}px`,
                          touchAction: readOnly ? "pan-x pan-y" : "none",
                        }}
                        onPointerDown={(e) => handleBarPointerDown(e, row, "move")}
                        onPointerMove={handleBarPointerMove}
                        onPointerUp={handleBarPointerUp}
                        onPointerCancel={handleBarPointerUp}
                        className={`absolute top-2 bottom-2 rounded-md border shadow-xs flex items-center px-2.5 text-xs font-semibold transition-shadow ${
                          colorMeta.barClass
                        } ${
                          readOnly
                            ? "cursor-default"
                            : isDragging
                              ? "cursor-grabbing ring-2 ring-blue-300 shadow-md z-20"
                              : "cursor-grab z-10"
                        } ${geom.clippedLeft ? "rounded-l-none border-l-dashed" : ""} ${
                          geom.clippedRight ? "rounded-r-none border-r-dashed" : ""
                        }`}
                      >
                        {/* Left Resize Handle (extra-wide touch target) */}
                        {!readOnly && (
                          <div
                            data-testid={`schedule-bar-resize-left-${idx}`}
                            title="左端ドラッグで着手日を変更"
                            style={{ touchAction: "none" }}
                            onPointerDown={(e) =>
                              handleBarPointerDown(e, row, "resize-left")
                            }
                            onPointerMove={handleBarPointerMove}
                            onPointerUp={handleBarPointerUp}
                            onPointerCancel={handleBarPointerUp}
                            className="absolute -left-2.5 top-0 bottom-0 w-5 cursor-ew-resize flex items-center justify-center z-20"
                          >
                            <span className="h-5 w-1.5 rounded-full bg-white/85 shadow-xs" />
                          </div>
                        )}

                        <span className="truncate pointer-events-none select-none">
                          {row.title || `${row.startDate.slice(5)} 〜 ${row.endDate.slice(5)}`}
                        </span>

                        {/* Right Resize Handle (extra-wide touch target) */}
                        {!readOnly && (
                          <div
                            data-testid={`schedule-bar-resize-right-${idx}`}
                            title="右端ドラッグで完了日を変更"
                            style={{ touchAction: "none" }}
                            onPointerDown={(e) =>
                              handleBarPointerDown(e, row, "resize-right")
                            }
                            onPointerMove={handleBarPointerMove}
                            onPointerUp={handleBarPointerUp}
                            onPointerCancel={handleBarPointerUp}
                            className="absolute -right-2.5 top-0 bottom-0 w-5 cursor-ew-resize flex items-center justify-center z-20"
                          >
                            <span className="h-5 w-1.5 rounded-full bg-white/85 shadow-xs" />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Compact Stacked Rows + Scrollable Timeline */}
      <div className="md:hidden space-y-3 p-3">
        <div className="space-y-2">
          {rows.map((row, idx) => {
            const colorMeta = getScheduleBarColorMeta(row.color);
            return (
              <div
                key={row.id}
                className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <span
                      className={`h-3.5 w-3.5 shrink-0 rounded-full ${colorMeta.swatchClass}`}
                    />
                    {readOnly ? (
                      <span className="font-bold truncate">
                        {row.title || "（無題）"}
                      </span>
                    ) : (
                      <input
                        type="text"
                        value={row.title}
                        onChange={(e) =>
                          updateRow(row.id, { title: e.target.value })
                        }
                        placeholder="作業内容"
                        className="flex-1 min-w-0 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
                      />
                    )}
                  </div>
                  {!readOnly && (
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveRow(idx, -1)}
                        className="p-1.5 text-slate-500 disabled:opacity-30"
                        aria-label="上へ移動"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === rows.length - 1}
                        onClick={() => handleMoveRow(idx, 1)}
                        className="p-1.5 text-slate-500 disabled:opacity-30"
                        aria-label="下へ移動"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRow(row.id)}
                        className="p-1.5 text-rose-600"
                        aria-label="行を削除"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {readOnly ? (
                  <div className="font-mono text-xs text-slate-600 dark:text-slate-300">
                    期間: {row.startDate || "未設定"} 〜 {row.endDate || "未設定"}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-0.5">
                      <span className="text-slate-500">着手日</span>
                      <input
                        type="date"
                        value={row.startDate}
                        onChange={(e) =>
                          handleDateInputChange(row, "startDate", e.target.value)
                        }
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-mono"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-slate-500">完了日</span>
                      <input
                        type="date"
                        value={row.endDate}
                        onChange={(e) =>
                          handleDateInputChange(row, "endDate", e.target.value)
                        }
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-mono"
                      />
                    </label>
                  </div>
                )}

                {!readOnly && (
                  <div className="flex items-center gap-1.5">
                    {SCHEDULE_BAR_COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        aria-label={c.label}
                        onClick={() =>
                          updateRow(row.id, { color: c.id as ScheduleBarColor })
                        }
                        className={`h-5 w-5 rounded-full ${c.swatchClass} ${
                          row.color === c.id
                            ? "ring-2 ring-offset-1 ring-slate-900 dark:ring-white"
                            : ""
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Scrollable timeline preview/editor on mobile */}
        <div
          className="overflow-x-auto fitcad-table-scroll rounded-lg border border-slate-200 dark:border-slate-800"
          style={{ touchAction: "pan-x pan-y" }}
        >
          <div style={{ width: `${timelineWidthPx}px` }}>
            {renderTimelineHeader()}
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((row, idx) => {
                const geom = computeBarGeometry(row, rangeStart, rangeEnd);
                const colorMeta = getScheduleBarColorMeta(row.color);
                return (
                  <div
                    key={`m-${row.id}`}
                    style={{ height: `${ROW_HEIGHT_PX - 6}px` }}
                    onPointerDown={(e) => handleTrackPointerDown(e, row)}
                    onPointerMove={handleTrackPointerMove}
                    onPointerUp={(e) => handleTrackPointerUp(e, row)}
                    onPointerCancel={handleTrackPointerCancel}
                    className="relative flex"
                  >
                    {days.map((d) => {
                      const dow = getDayOfWeekUtc(d);
                      return (
                        <div
                          key={d}
                          style={{ width: `${DAY_COL_PX}px` }}
                          className={`shrink-0 h-full border-r border-slate-100 dark:border-slate-800/70 ${
                            dow === 0
                              ? "bg-rose-50/35 dark:bg-rose-950/15"
                              : dow === 6
                                ? "bg-sky-50/35 dark:bg-sky-950/15"
                                : ""
                          }`}
                        />
                      );
                    })}
                    {geom && (
                      <div
                        style={{
                          left: `${geom.startIndex * DAY_COL_PX + 2}px`,
                          width: `${Math.max(geom.spanDays * DAY_COL_PX - 4, 24)}px`,
                          touchAction: readOnly ? "pan-x pan-y" : "none",
                        }}
                        onPointerDown={(e) => handleBarPointerDown(e, row, "move")}
                        onPointerMove={handleBarPointerMove}
                        onPointerUp={handleBarPointerUp}
                        onPointerCancel={handleBarPointerUp}
                        className={`absolute top-2 bottom-2 rounded-md border px-2 flex items-center text-xs font-semibold ${colorMeta.barClass}`}
                      >
                        {!readOnly && (
                          <div
                            style={{ touchAction: "none" }}
                            onPointerDown={(e) =>
                              handleBarPointerDown(e, row, "resize-left")
                            }
                            onPointerMove={handleBarPointerMove}
                            onPointerUp={handleBarPointerUp}
                            onPointerCancel={handleBarPointerUp}
                            className="absolute -left-3 top-0 bottom-0 w-6 cursor-ew-resize flex items-center justify-center"
                          >
                            <span className="h-5 w-1.5 rounded-full bg-white/85" />
                          </div>
                        )}
                        <span className="truncate pointer-events-none">
                          {row.title || `${idx + 1}`}
                        </span>
                        {!readOnly && (
                          <div
                            style={{ touchAction: "none" }}
                            onPointerDown={(e) =>
                              handleBarPointerDown(e, row, "resize-right")
                            }
                            onPointerMove={handleBarPointerMove}
                            onPointerUp={handleBarPointerUp}
                            onPointerCancel={handleBarPointerUp}
                            className="absolute -right-3 top-0 bottom-0 w-6 cursor-ew-resize flex items-center justify-center"
                          >
                            <span className="h-5 w-1.5 rounded-full bg-white/85" />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Add row footer */}
      {!readOnly && onAddRow && (
        <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <button
            type="button"
            data-testid="schedule-add-row-btn"
            onClick={onAddRow}
            className="inline-flex items-center gap-1 rounded-md border border-blue-300 dark:border-blue-800 bg-white dark:bg-slate-900 px-3 py-1.5 font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>行を追加</span>
          </button>
          <span className="text-slate-500 dark:text-slate-400">
            空白マスのタップやドラッグで新規配置、バー中央ドラッグで移動、左右端ドラッグで期間調整ができます。
          </span>
        </div>
      )}
    </div>
  );
}
