"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Copy,
  History,
  RotateCcw,
  Save,
  Shield,
  ShieldOff,
  Trash2,
  X,
} from "lucide-react";

export interface RevisionListItem {
  id: string;
  revisionNo: number;
  kind: string;
  triggerType: string;
  label: string;
  comment: string;
  isProtected: boolean;
  isPinnedByActiveShare?: boolean;
  storageBackend?: string;
  compressedBytes?: number;
  dataSizeBytes: number;
  expiresAt?: string | null;
  authorName: string;
  createdAt: string;
}

interface RevisionLimits {
  normalMaxCount: number;
  normalRetentionDays: number;
  protectedMaxCount: number | null;
  autoBackupRetentionDays: number;
}

function formatBytesKb(bytes: number): string {
  if (!bytes || bytes <= 0) return "-";
  if (bytes < 1024) return `${bytes} B`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function DrawingRevisionsModal({
  drawingId,
  drawingTitle,
  canEdit,
  isDrawingProtected,
  onClose,
  onRestored,
}: {
  drawingId: string;
  drawingTitle: string;
  canEdit: boolean;
  isDrawingProtected: boolean;
  onClose: () => void;
  onRestored: (payload: {
    cadData: Record<string, unknown>;
    drawingViews?: unknown[];
    currentRevisionNo: number;
  }) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [manualAndMilestones, setManualAndMilestones] = useState<RevisionListItem[]>([]);
  const [autoBackups, setAutoBackups] = useState<RevisionListItem[]>([]);
  const [limits, setLimits] = useState<RevisionLimits | null>(null);
  const [protectedCount, setProtectedCount] = useState(0);
  const [showAutoBackups, setShowAutoBackups] = useState(false);
  const [snapshotLabel, setSnapshotLabel] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadRevisions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/drawings/${drawingId}/revisions`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        manualAndMilestones: RevisionListItem[];
        autoBackups: RevisionListItem[];
        limits: RevisionLimits;
        protectedCount: number;
      };
      setManualAndMilestones(json.manualAndMilestones || []);
      setAutoBackups(json.autoBackups || []);
      setLimits(json.limits || null);
      setProtectedCount(json.protectedCount || 0);
    } finally {
      setLoading(false);
    }
  }, [drawingId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadRevisions();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadRevisions]);

  const handleSaveSnapshot = async () => {
    if (!canEdit || busy) return;
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/drawings/${drawingId}/revisions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "manual_snapshot",
          label: snapshotLabel.trim() || "手動スナップショット",
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        code?: string;
      };
      if (!res.ok) {
        setErrorMsg(json.error || "スナップショットの保存に失敗しました。");
        return;
      }
      setSnapshotLabel("");
      setNotice("現在の状態を保護付きスナップショットとして保存しました。");
      await loadRevisions();
    } finally {
      setBusy(false);
    }
  };

  const handleToggleProtect = async (rev: RevisionListItem) => {
    if (!canEdit || busy || rev.kind === "AUTO_BACKUP") return;
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/drawings/${drawingId}/revisions/${rev.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isProtected: !rev.isProtected }),
        }
      );
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErrorMsg(json.error || "保護状態の更新に失敗しました。");
        return;
      }
      setNotice(
        !rev.isProtected
          ? `Rev.${rev.revisionNo} を保護対象に設定しました。`
          : `Rev.${rev.revisionNo} の保護を解除しました。`
      );
      await loadRevisions();
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (rev: RevisionListItem) => {
    if (!canEdit || busy || isDrawingProtected) return;
    const confirmed = window.confirm(
      `Rev.${rev.revisionNo}（${rev.label || rev.comment}）へ現在の2D図面を上書き復元しますか？\n復元前の状態は節目保存として退避されます。工程メモは変更されません。`
    );
    if (!confirmed) return;

    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/drawings/${drawingId}/revisions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "restore",
          revisionId: rev.id,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        cadData?: Record<string, unknown>;
        drawingViews?: unknown[];
        currentRevisionNo?: number;
      };
      if (!res.ok || !json.cadData) {
        setErrorMsg(json.error || "復元に失敗しました。");
        return;
      }
      onRestored({
        cadData: json.cadData,
        drawingViews: json.drawingViews,
        currentRevisionNo: json.currentRevisionNo || rev.revisionNo,
      });
      setNotice(`Rev.${rev.revisionNo} から復元しました。`);
      await loadRevisions();
    } finally {
      setBusy(false);
    }
  };

  const handleExtractCopy = async (rev: RevisionListItem) => {
    if (!canEdit || busy) return;
    const confirmed = window.confirm(
      `Rev.${rev.revisionNo} を別ファイルとして取り出しますか？\nファイル上限枠を 1 件消費します。`
    );
    if (!confirmed) return;
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/drawings/${drawingId}/revisions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "extract_copy",
          revisionId: rev.id,
          newTitle: `${drawingTitle} (Rev.${rev.revisionNo})`,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        extractedDrawing?: { id: string; title: string };
      };
      if (!res.ok) {
        setErrorMsg(json.error || "別ファイルへの取り出しに失敗しました。");
        return;
      }
      setNotice(
        `別ファイル「${json.extractedDrawing?.title || ""}」として取り出しました。`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (rev: RevisionListItem) => {
    if (!canEdit || busy || rev.isPinnedByActiveShare) return;
    if (!window.confirm(`Rev.${rev.revisionNo} を削除しますか？`)) return;
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/drawings/${drawingId}/revisions/${rev.id}`,
        { method: "DELETE" }
      );
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErrorMsg(json.error || "削除に失敗しました。");
        return;
      }
      setNotice(`Rev.${rev.revisionNo} を削除しました。`);
      await loadRevisions();
    } finally {
      setBusy(false);
    }
  };

  const renderKindBadge = (rev: RevisionListItem) => {
    if (rev.kind === "AUTO_BACKUP") {
      return (
        <span className="rounded bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
          自動退避
        </span>
      );
    }
    if (rev.kind === "MILESTONE") {
      return (
        <span className="rounded bg-blue-100 dark:bg-blue-950 px-1.5 py-0.5 text-xs font-semibold text-blue-700 dark:text-blue-300">
          節目保存
        </span>
      );
    }
    return (
      <span className="rounded bg-emerald-100 dark:bg-emerald-950 px-1.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
        手動保存
      </span>
    );
  };

  const renderRow = (rev: RevisionListItem) => (
    <div
      key={rev.id}
      className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-100">
            Rev.{rev.revisionNo}
          </span>
          {renderKindBadge(rev)}
          {rev.isProtected && (
            <span className="inline-flex items-center gap-1 rounded bg-amber-100 dark:bg-amber-950 px-1.5 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
              <Shield className="h-3 w-3" />
              保護中
            </span>
          )}
          {rev.isPinnedByActiveShare && (
            <span className="rounded bg-purple-100 dark:bg-purple-950 px-1.5 py-0.5 text-xs font-semibold text-purple-700 dark:text-purple-300">
              共有参照中
            </span>
          )}
          <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
            {rev.label || rev.comment}
          </span>
        </div>
        <span className="text-xs text-slate-500 font-mono">
          {formatBytesKb(rev.compressedBytes || rev.dataSizeBytes)}
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <div>
          {new Date(rev.createdAt).toLocaleString("ja-JP")}
          {rev.authorName ? ` / ${rev.authorName}` : ""}
          {rev.kind === "AUTO_BACKUP" && rev.expiresAt
            ? ` / 保持期限 ${new Date(rev.expiresAt).toLocaleDateString("ja-JP")}`
            : ""}
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-1.5">
            {rev.kind !== "AUTO_BACKUP" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleToggleProtect(rev)}
                className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {rev.isProtected ? (
                  <>
                    <ShieldOff className="h-3 w-3" />
                    <span>保護解除</span>
                  </>
                ) : (
                  <>
                    <Shield className="h-3 w-3" />
                    <span>保護</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              disabled={busy || isDrawingProtected}
              onClick={() => void handleRestore(rev)}
              className="inline-flex items-center gap-1 rounded bg-blue-600 hover:bg-blue-700 text-white px-2 py-1 text-xs font-semibold disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" />
              <span>この版に戻す</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleExtractCopy(rev)}
              className="inline-flex items-center gap-1 rounded border border-emerald-400 text-emerald-700 dark:text-emerald-300 px-2 py-1 text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
            >
              <Copy className="h-3 w-3" />
              <span>別ファイルで取出</span>
            </button>
            <button
              type="button"
              disabled={busy || Boolean(rev.isPinnedByActiveShare)}
              onClick={() => void handleDelete(rev)}
              title={
                rev.isPinnedByActiveShare
                  ? "共有リンクが参照中のため削除できません"
                  : "削除"
              }
              className="inline-flex items-center gap-1 rounded border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 px-2 py-1 text-xs hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-40"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-3"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-2 min-w-0">
            <History className="h-4 w-4 text-blue-600 shrink-0" />
            <h2 className="text-sm font-bold truncate">
              版管理と履歴（{drawingTitle}）
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="閉じる"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4">
          {limits && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-xs text-slate-600 dark:text-slate-300 space-y-1">
              <div>
                通常履歴：最大 <b>{limits.normalMaxCount}</b> 世代 かつ <b>{limits.normalRetentionDays}</b> 日保持 ／ 保護スナップショット：<b>{protectedCount}</b> /{" "}
                <b>{limits.protectedMaxCount === null ? "無制限" : `${limits.protectedMaxCount}件`}</b>
              </div>
              <div className="text-slate-500 dark:text-slate-400">
                過去版は圧縮保存され、ファイル上限枠を消費しません（別ファイルとして取り出す場合のみ1件消費）。工程メモは版管理対象外のため復元時にも巻き戻りません。
              </div>
            </div>
          )}

          {canEdit && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-3">
              <input
                type="text"
                value={snapshotLabel}
                onChange={(e) => setSnapshotLabel(e.target.value)}
                placeholder="版のメモ（例: 確認申請提出版）"
                className="flex-1 min-w-[180px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveSnapshot()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-bold disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                <span>版を保存</span>
              </button>
            </div>
          )}

          {notice && (
            <div className="rounded-lg border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
              {notice}
            </div>
          )}
          {errorMsg && (
            <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
              {errorMsg}
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
              手動保存と節目保存（{manualAndMilestones.length}件）
            </h3>
            {loading ? (
              <div className="text-xs text-slate-500 py-4 text-center">
                読み込み中...
              </div>
            ) : manualAndMilestones.length === 0 ? (
              <div className="text-xs text-slate-500 py-4 text-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700">
                まだ履歴はありません。
              </div>
            ) : (
              <div className="space-y-2">
                {manualAndMilestones.map(renderRow)}
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowAutoBackups((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            >
              {showAutoBackups ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
              <span>
                自動退避（保険）を表示（{autoBackups.length}件 / 7日間保持）
              </span>
            </button>

            {showAutoBackups && (
              <div className="mt-2 space-y-2">
                {autoBackups.length === 0 ? (
                  <div className="text-xs text-slate-500 py-3">
                    自動退避データはありません。
                  </div>
                ) : (
                  autoBackups.map(renderRow)
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
