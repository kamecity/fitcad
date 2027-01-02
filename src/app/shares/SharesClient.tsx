"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Ban,
  Box,
  CalendarDays,
  Check,
  Copy,
  FileText,
  RefreshCw,
  Search,
  Share2,
} from "lucide-react";
import { MemberHeader, type NavUserSummary } from "@/components/MemberHeader";
import {
  filterUnifiedShareItems,
  SHARE_RESOURCE_TYPE_LABELS,
  SHARE_STATUS_LABELS,
  type ShareLinkStatus,
  type ShareResourceType,
  type UnifiedShareItem,
} from "@/lib/share-management";

function formatDateInputValue(iso: string | null): string {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function SharesClient({ user }: { user: NavUserSummary }) {
  const [items, setItems] = useState<UnifiedShareItem[]>([]);
  const [counts, setCounts] = useState({
    total: 0,
    active: 0,
    expired: 0,
    inactive: 0,
  });
  const [canManage, setCanManage] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<"all" | ShareResourceType>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | ShareLinkStatus>("all");
  const [query, setQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadShares = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/shares", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as {
        items: UnifiedShareItem[];
        counts: typeof counts;
        canManage: boolean;
      };
      setItems(json.items || []);
      if (json.counts) setCounts(json.counts);
      setCanManage(Boolean(json.canManage));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadShares();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadShares]);

  const filtered = useMemo(
    () =>
      filterUnifiedShareItems(items, {
        resourceType: typeFilter,
        status: statusFilter,
        query,
      }),
    [items, typeFilter, statusFilter, query]
  );

  const patchShare = async (
    item: UnifiedShareItem,
    patch: {
      isActive?: boolean;
      expiresAt?: string | null;
      allowComments?: boolean;
    },
    successLabel: string
  ) => {
    const key = `${item.resourceType}:${item.id}`;
    setBusyKey(key);
    setNotice(null);
    try {
      const res = await fetch(`/api/shares/${item.resourceType}/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        setNotice(successLabel);
        await loadShares();
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setNotice(err.error || "共有設定の更新に失敗しました。");
      }
    } finally {
      setBusyKey(null);
    }
  };

  const renderTypeIcon = (type: ShareResourceType) => {
    if (type === "model") return <Box className="h-3.5 w-3.5 shrink-0" />;
    if (type === "schedule")
      return <CalendarDays className="h-3.5 w-3.5 shrink-0" />;
    return <FileText className="h-3.5 w-3.5 shrink-0" />;
  };

  const renderStatusBadge = (status: ShareLinkStatus) => {
    if (status === "active") {
      return (
        <span className="inline-flex rounded-full bg-emerald-100 dark:bg-emerald-950 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
          {SHARE_STATUS_LABELS.active}
        </span>
      );
    }
    if (status === "expired") {
      return (
        <span className="inline-flex rounded-full bg-amber-100 dark:bg-amber-950 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:text-amber-300">
          {SHARE_STATUS_LABELS.expired}
        </span>
      );
    }
    return (
      <span className="inline-flex rounded-full bg-slate-200 dark:bg-slate-800 px-2.5 py-0.5 text-xs font-bold text-slate-600 dark:text-slate-300">
        {SHARE_STATUS_LABELS.inactive}
      </span>
    );
  };

  return (
    <div className="min-h-screen flex flex-col overflow-x-clip bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <MemberHeader user={user} activeRoute="shares" />

      <main className="w-full flex-1 px-3 sm:px-5 py-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold flex items-center gap-2">
              <Share2 className="h-5 w-5 text-blue-600" />
              <span>共有管理</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              ワークスペース内の全共有リンク（2D図面、3Dモデル、工程メモ）を一覧表示し、公開停止、有効期限、コメント権限を一元管理します。変更履歴は監査ログへ記録されます。
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadShares()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>更新</span>
          </button>
        </div>

        {/* Summary KPI cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
            <div className="text-slate-500">共有リンク総数</div>
            <div className="text-xl font-extrabold mt-0.5">{counts.total}</div>
          </div>
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-slate-900 p-3.5">
            <div className="text-emerald-700 dark:text-emerald-400">有効</div>
            <div className="text-xl font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5">
              {counts.active}
            </div>
          </div>
          <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-white dark:bg-slate-900 p-3.5">
            <div className="text-amber-700 dark:text-amber-400">期限切れ</div>
            <div className="text-xl font-extrabold text-amber-700 dark:text-amber-300 mt-0.5">
              {counts.expired}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
            <div className="text-slate-500">無効（公開停止）</div>
            <div className="text-xl font-extrabold text-slate-600 dark:text-slate-300 mt-0.5">
              {counts.inactive}
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: "all", label: "全種別" },
                  { id: "drawing", label: "2D図面" },
                  { id: "model", label: "3Dモデル" },
                  { id: "schedule", label: "工程メモ" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`shares-filter-type-${opt.id}`}
                  onClick={() => setTypeFilter(opt.id)}
                  className={`rounded-md border px-2.5 py-1.5 font-semibold transition ${
                    typeFilter === opt.id
                      ? "border-blue-600 bg-blue-600 text-white"
                      : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              aria-label="公開ステータス絞り込み"
              data-testid="shares-filter-status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as "all" | ShareLinkStatus)
              }
              className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold"
            >
              <option value="all">ステータス: すべて</option>
              <option value="active">有効</option>
              <option value="expired">期限切れ</option>
              <option value="inactive">無効</option>
            </select>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              data-testid="shares-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ファイル名や作成者で検索"
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
        </div>

        {notice && (
          <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 px-3 py-2 text-xs text-blue-900 dark:text-blue-200">
            {notice}
          </div>
        )}

        {/* Table */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-xs text-slate-500">
              共有リンク一覧を読み込み中...
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              条件に一致する共有リンクはありません。
            </div>
          ) : (
            <div className="overflow-x-auto fitcad-table-scroll">
              <table className="w-full min-w-[880px] text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 font-semibold text-slate-500 whitespace-nowrap">
                    <th className="py-2.5 px-3">対象ファイル名</th>
                    <th className="py-2.5 px-3">種別</th>
                    <th className="py-2.5 px-3">作成者</th>
                    <th className="py-2.5 px-3">有効期限</th>
                    <th className="py-2.5 px-3">公開ステータス</th>
                    <th className="py-2.5 px-3">アクセス権限</th>
                    <th className="py-2.5 px-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filtered.map((item) => {
                    const rowKey = `${item.resourceType}:${item.id}`;
                    const isBusy = busyKey === rowKey;
                    const dateVal = formatDateInputValue(item.expiresAt);
                    return (
                      <tr key={rowKey} data-testid={`share-row-${item.id}`}>
                        <td className="py-2.5 px-3 min-w-[200px]">
                          <div className="font-bold text-slate-900 dark:text-slate-100">
                            {item.resourceName}
                          </div>
                          {item.label && (
                            <div className="text-slate-500 mt-0.5">
                              {item.label}
                            </div>
                          )}
                          <div className="flex flex-wrap gap-1 mt-1">
                            {item.disableDownload && (
                              <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-xs text-slate-700 dark:text-slate-300">
                                DL禁止
                              </span>
                            )}
                            {item.disableCopy && (
                              <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-xs text-slate-700 dark:text-slate-300">
                                複製禁止
                              </span>
                            )}
                            {item.disableReshare && (
                              <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-xs text-slate-700 dark:text-slate-300">
                                再共有禁止
                              </span>
                            )}
                            {item.reissueRequestedAt && (
                              <span className="rounded bg-rose-100 dark:bg-rose-950 px-1.5 py-0.5 text-xs font-bold text-rose-700 dark:text-rose-300">
                                再発行依頼あり
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-semibold text-slate-700 dark:text-slate-200">
                            {renderTypeIcon(item.resourceType)}
                            <span>
                              {SHARE_RESOURCE_TYPE_LABELS[item.resourceType]}
                            </span>
                          </span>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {item.authorName}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {canManage ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="date"
                                disabled={isBusy}
                                value={dateVal}
                                aria-label="有効期限"
                                onChange={(e) => {
                                  const v = e.target.value;
                                  const nextIso = v
                                    ? `${v}T23:59:59+09:00`
                                    : null;
                                  void patchShare(
                                    item,
                                    { expiresAt: nextIso },
                                    `「${item.resourceName}」の有効期限を更新しました。`
                                  );
                                }}
                                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-1 font-mono text-xs"
                              />
                              {dateVal && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void patchShare(
                                      item,
                                      { expiresAt: null },
                                      `「${item.resourceName}」の有効期限を無期限に変更しました。`
                                    )
                                  }
                                  className="rounded border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  解除
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="font-mono">
                              {dateVal || "無期限"}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {renderStatusBadge(item.status)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {item.allowComments === null ? (
                            <span className="text-slate-500">閲覧のみ</span>
                          ) : canManage ? (
                            <select
                              disabled={isBusy}
                              aria-label="アクセス権限"
                              value={item.allowComments ? "comment" : "view"}
                              onChange={(e) =>
                                void patchShare(
                                  item,
                                  {
                                    allowComments: e.target.value === "comment",
                                  },
                                  `「${item.resourceName}」のアクセス権限を更新しました。`
                                )
                              }
                              className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-semibold"
                            >
                              <option value="comment">閲覧とコメント</option>
                              <option value="view">閲覧のみ</option>
                            </select>
                          ) : (
                            <span>
                              {item.allowComments ? "閲覧とコメント" : "閲覧のみ"}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(item.shareUrl);
                                setCopiedId(rowKey);
                                window.setTimeout(() => setCopiedId(null), 1500);
                              }}
                              title="共有リンクをコピー"
                              className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {copiedId === rowKey ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              <span>{copiedId === rowKey ? "済" : "URL"}</span>
                            </button>
                            {canManage &&
                              (item.isActive ? (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  data-testid={`share-revoke-${item.id}`}
                                  onClick={() =>
                                    void patchShare(
                                      item,
                                      { isActive: false },
                                      `「${item.resourceName}」の共有リンクを公開停止しました。`
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-2.5 py-1 font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 disabled:opacity-50"
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                  <span>公開停止</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  data-testid={`share-enable-${item.id}`}
                                  onClick={() =>
                                    void patchShare(
                                      item,
                                      { isActive: true },
                                      `「${item.resourceName}」の共有リンクを再有効化しました。`
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-emerald-400 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-50"
                                >
                                  <span>再有効化</span>
                                </button>
                              ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
