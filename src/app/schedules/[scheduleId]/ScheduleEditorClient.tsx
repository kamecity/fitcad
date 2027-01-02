"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  QrCode,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { MemberHeader, type NavUserSummary } from "@/components/MemberHeader";
import { ScheduleGanttEditor } from "@/components/ScheduleGanttEditor";
import {
  parseIsoDateToUtcMs,
  type ScheduleBarColor,
  type ScheduleMemoRecord,
  type ScheduleMemoRow,
} from "@/lib/schedule-memos";

export function ScheduleEditorClient({
  user,
  initialSchedule,
  canEdit,
}: {
  user: NavUserSummary;
  initialSchedule: ScheduleMemoRecord;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initialSchedule.title);
  const [startDate, setStartDate] = useState(initialSchedule.startDate);
  const [endDate, setEndDate] = useState(initialSchedule.endDate);
  const [notes, setNotes] = useState(initialSchedule.notes);
  const [rows, setRows] = useState<ScheduleMemoRow[]>(initialSchedule.rows);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // QR share modal state
  const [shareOpen, setShareOpen] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareActive, setShareActive] = useState(initialSchedule.shareActive);
  const [shareUrl, setShareUrl] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [shareExpiresAt, setShareExpiresAt] = useState<string | null>(
    initialSchedule.shareExpiresAt
  );
  const [expiryChoice, setExpiryChoice] = useState<string>("keep");
  const [copied, setCopied] = useState(false);

  const markRows = (nextRows: ScheduleMemoRow[]) => {
    setRows(nextRows);
    setDirty(true);
  };

  const handleRangeChange = (field: "start" | "end", value: string) => {
    if (!value) return;
    if (field === "start") {
      setStartDate(value);
      if (parseIsoDateToUtcMs(endDate) < parseIsoDateToUtcMs(value)) {
        setEndDate(value);
      }
    } else {
      setEndDate(value);
      if (parseIsoDateToUtcMs(value) < parseIsoDateToUtcMs(startDate)) {
        setStartDate(value);
      }
    }
    setDirty(true);
  };

  const handleAddRow = () => {
    const colorOrder: ScheduleBarColor[] = [
      "blue",
      "emerald",
      "amber",
      "rose",
      "slate",
    ];
    const nextColor = colorOrder[rows.length % colorOrder.length];
    const nextRow: ScheduleMemoRow = {
      id: `row-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      title: "",
      startDate: "",
      endDate: "",
      color: nextColor,
    };
    markRows([...rows, nextRow]);
  };

  const handleSave = async () => {
    if (!canEdit || saving) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/schedules/${initialSchedule.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || "新規工程メモ",
          startDate,
          endDate,
          notes,
          rows,
        }),
      });
      if (res.ok) {
        setDirty(false);
        setStatusMsg("工程メモを保存しました。");
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setStatusMsg(err.error || "保存に失敗しました。");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!canEdit) return;
    if (!window.confirm(`工程メモ「${title}」を削除しますか？`)) return;
    const res = await fetch(`/api/schedules/${initialSchedule.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      router.push("/projects");
      router.refresh();
    }
  };

  const syncShareModal = async (payload: {
    shareActive?: boolean;
    expiresInDays?: number | null;
    rotateToken?: boolean;
  }) => {
    setShareBusy(true);
    setCopied(false);
    try {
      const res = await fetch(`/api/schedules/${initialSchedule.id}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          shareActive: boolean;
          shareExpiresAt: string | null;
          shareUrl: string;
          qrDataUrl: string;
        };
        setShareActive(data.shareActive);
        setShareExpiresAt(data.shareExpiresAt);
        setShareUrl(data.shareUrl);
        setQrDataUrl(data.qrDataUrl);
      }
    } finally {
      setShareBusy(false);
    }
  };

  const handleOpenShare = () => {
    setShareOpen(true);
    void syncShareModal({
      shareActive: shareActive ? true : true,
    });
  };

  return (
    <div className="min-h-screen flex flex-col overflow-x-clip bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <MemberHeader user={user} activeRoute="projects" />

      <main className="w-full flex-1 px-3 sm:px-5 py-4 space-y-4">
        {/* Top Metadata & Actions Bar */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
              <Link
                href="/projects"
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>一覧へ</span>
              </Link>
              <span className="rounded bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-300 px-2 py-0.5 text-xs font-bold shrink-0">
                工程メモ
              </span>
              {canEdit ? (
                <input
                  type="text"
                  data-testid="schedule-header-title-input"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="工事名称を入力"
                  className="flex-1 min-w-[180px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              ) : (
                <h1 className="text-base font-bold truncate">{title}</h1>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {canEdit && (
                <>
                  <button
                    type="button"
                    data-testid="schedule-save-btn"
                    disabled={saving}
                    onClick={() => void handleSave()}
                    className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-50 px-3.5 py-1.5 text-xs font-bold text-white"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{saving ? "保存中..." : dirty ? "保存 *" : "保存"}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="schedule-share-btn"
                    onClick={handleOpenShare}
                    className="inline-flex items-center gap-1.5 rounded-md border border-emerald-400 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    <span>QR共有</span>
                  </button>
                  <button
                    type="button"
                    data-testid="schedule-delete-btn"
                    onClick={() => void handleDelete()}
                    className="inline-flex items-center justify-center rounded-md border border-rose-300 dark:border-rose-800 p-1.5 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950"
                    title="工程メモを削除"
                    aria-label="工程メモを削除"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 dark:border-slate-800 pt-2.5 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 font-semibold">作成者:</span>
              <span className="font-bold">{initialSchedule.authorName}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-500 font-semibold">全体期間:</span>
              {canEdit ? (
                <>
                  <input
                    type="date"
                    data-testid="schedule-range-start"
                    value={startDate}
                    onChange={(e) => handleRangeChange("start", e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-mono"
                  />
                  <span>〜</span>
                  <input
                    type="date"
                    data-testid="schedule-range-end"
                    value={endDate}
                    onChange={(e) => handleRangeChange("end", e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-mono"
                  />
                </>
              ) : (
                <span className="font-mono font-bold">
                  {startDate} 〜 {endDate}
                </span>
              )}
            </div>
          </div>

          {statusMsg && (
            <div className="rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1.5 text-xs text-emerald-800 dark:text-emerald-200">
              {statusMsg}
            </div>
          )}
        </div>

        {/* Gantt Split Editor */}
        <ScheduleGanttEditor
          rangeStart={startDate}
          rangeEnd={endDate}
          rows={rows}
          readOnly={!canEdit}
          onChangeRows={markRows}
          onAddRow={handleAddRow}
        />

        {/* Site-wide Notes */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <label
            htmlFor="schedule-notes-textarea"
            className="block text-sm font-bold"
          >
            全体メモ（現場の申し送り、段取りメモ）
          </label>
          <textarea
            id="schedule-notes-textarea"
            data-testid="schedule-notes-textarea"
            readOnly={!canEdit}
            rows={5}
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setDirty(true);
            }}
            placeholder="資材搬入の注意点や近隣対応、作業時間帯などの申し送りを記入できます。"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 text-xs sm:text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </section>
      </main>

      {/* QR Share Modal */}
      {shareOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShareOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold flex items-center gap-1.5">
                <QrCode className="h-4 w-4 text-emerald-600" />
                <span>工程メモのQR共有（閲覧専用）</span>
              </h2>
              <button
                type="button"
                onClick={() => setShareOpen(false)}
                aria-label="閉じる"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 p-3">
              <label className="flex items-center gap-2 font-bold">
                <input
                  type="checkbox"
                  checked={shareActive}
                  disabled={shareBusy}
                  onChange={(e) =>
                    void syncShareModal({ shareActive: e.target.checked })
                  }
                />
                <span>公開リンクを有効化</span>
              </label>
              <select
                value={expiryChoice}
                disabled={shareBusy}
                onChange={(e) => {
                  const val = e.target.value;
                  setExpiryChoice(val);
                  if (val === "none") {
                    void syncShareModal({ shareActive: true, expiresInDays: null });
                  } else if (val !== "keep") {
                    void syncShareModal({
                      shareActive: true,
                      expiresInDays: Number(val),
                    });
                  }
                }}
                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
              >
                <option value="keep">有効期限を変更</option>
                <option value="7">7日間</option>
                <option value="30">30日間</option>
                <option value="90">90日間</option>
                <option value="none">無期限</option>
              </select>
            </div>

            {shareExpiresAt && (
              <div className="text-slate-500">
                現在の有効期限:{" "}
                <span className="font-mono">
                  {new Date(shareExpiresAt).toLocaleString("ja-JP", {
                    timeZone: "Asia/Tokyo",
                  })}
                </span>
              </div>
            )}

            {shareBusy ? (
              <div className="py-6 text-center text-slate-500">
                共有情報を更新中...
              </div>
            ) : shareActive && shareUrl ? (
              <div className="flex flex-col items-center gap-3">
                {qrDataUrl && (
                  <div className="rounded-lg border border-slate-200 bg-white p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrDataUrl}
                      alt="工程メモ共有QRコード"
                      className="h-44 w-44"
                    />
                  </div>
                )}
                <div className="w-full flex items-center gap-1.5">
                  <input
                    readOnly
                    value={shareUrl}
                    className="flex-1 min-w-0 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 font-mono text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(shareUrl);
                      setCopied(true);
                    }}
                    className="inline-flex items-center gap-1 rounded bg-slate-800 text-white px-2.5 py-1.5 font-bold shrink-0"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copied ? "コピー済" : "コピー"}</span>
                  </button>
                </div>
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-blue-600 hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>閲覧専用ページを開く</span>
                </a>
              </div>
            ) : (
              <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3 text-amber-900 dark:text-amber-200">
                この共有リンクは現在公開停止中です。
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
