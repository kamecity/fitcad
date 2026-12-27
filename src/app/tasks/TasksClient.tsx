"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckSquare,
  ExternalLink,
  MessageSquare,
  RefreshCw,
  Search,
} from "lucide-react";
import { MemberHeader, type NavUserSummary } from "@/components/MemberHeader";
import {
  COMMENT_STATUS_META,
  type DrawingCommentStatus,
} from "@/components/EditorCommentsAndModals";

interface TaskItem {
  id: string;
  drawingId: string;
  projectName: string;
  drawingNumber: string;
  drawingTitle: string;
  ownershipKind: "OWNER" | "REFERENCE" | "SYNCED" | "DUPLICATED";
  pinNo: number;
  worldX: number;
  worldY: number;
  body: string;
  status: DrawingCommentStatus;
  authorName: string;
  isGuestAuthor: boolean;
  replyCount: number;
  canClose: boolean;
  createdAt: string;
  updatedAt: string;
}

type SortKey =
  | "projectName"
  | "drawingNumber"
  | "drawingTitle"
  | "authorName"
  | "updatedAt"
  | "status";

const STATUS_RANK: Record<DrawingCommentStatus, number> = {
  OPEN: 0,
  ANSWERED: 1,
  RESOLVED: 2,
};

const OWNERSHIP_BADGE: Record<
  TaskItem["ownershipKind"],
  { label: string; className: string }
> = {
  OWNER: {
    label: "オーナー",
    className:
      "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700",
  },
  REFERENCE: {
    label: "参照",
    className:
      "bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-300 dark:border-purple-800",
  },
  SYNCED: {
    label: "同期",
    className:
      "bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-300 dark:border-sky-800",
  },
  DUPLICATED: {
    label: "複製",
    className:
      "bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border-teal-300 dark:border-teal-800",
  },
};

export function TasksClient({ user }: { user: NavUserSummary }) {
  const router = useRouter();
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [counts, setCounts] = useState({
    all: 0,
    OPEN: 0,
    ANSWERED: 0,
    RESOLVED: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<
    "all" | DrawingCommentStatus
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("updatedAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/tasks", { cache: "no-store" });
      if (!res.ok) {
        setError("タスク一覧の取得に失敗しました。");
        return;
      }
      const data = (await res.json()) as {
        tasks: TaskItem[];
        counts: { all: number; OPEN: number; ANSWERED: number; RESOLVED: number };
      };
      setTasks(data.tasks || []);
      if (data.counts) setCounts(data.counts);
    } catch {
      setError("通信エラーが発生しました。");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/tasks", { cache: "no-store" })
      .then(async (res) => {
        if (cancelled) return;
        if (!res.ok) {
          setError("タスク一覧の取得に失敗しました。");
          return;
        }
        const data = (await res.json()) as {
          tasks: TaskItem[];
          counts: { all: number; OPEN: number; ANSWERED: number; RESOLVED: number };
        };
        if (cancelled) return;
        setTasks(data.tasks || []);
        if (data.counts) setCounts(data.counts);
      })
      .catch(() => {
        if (!cancelled) setError("通信エラーが発生しました。");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "updatedAt" ? "desc" : "asc");
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />;
    }
    return sortDir === "asc" ? (
      <ArrowUp className="h-3.5 w-3.5 text-blue-600" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-blue-600" />
    );
  };

  const visibleTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = tasks.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.projectName.toLowerCase().includes(q) ||
        item.drawingNumber.toLowerCase().includes(q) ||
        item.drawingTitle.toLowerCase().includes(q) ||
        item.authorName.toLowerCase().includes(q) ||
        item.body.toLowerCase().includes(q)
      );
    });

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "projectName":
          cmp = a.projectName.localeCompare(b.projectName, "ja", {
            numeric: true,
            sensitivity: "base",
          });
          break;
        case "drawingNumber":
          cmp = (a.drawingNumber || "").localeCompare(
            b.drawingNumber || "",
            "ja",
            { numeric: true, sensitivity: "base" }
          );
          break;
        case "drawingTitle":
          cmp = a.drawingTitle.localeCompare(b.drawingTitle, "ja", {
            numeric: true,
            sensitivity: "base",
          });
          break;
        case "authorName":
          cmp = a.authorName.localeCompare(b.authorName, "ja", {
            numeric: true,
            sensitivity: "base",
          });
          break;
        case "status":
          cmp = STATUS_RANK[a.status] - STATUS_RANK[b.status];
          break;
        case "updatedAt":
        default:
          cmp =
            new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
          break;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return sorted;
  }, [tasks, statusFilter, searchQuery, sortKey, sortDir]);

  const filterButtons: {
    key: "all" | DrawingCommentStatus;
    label: string;
    count: number;
    activeClass: string;
  }[] = [
    {
      key: "all",
      label: "すべて",
      count: counts.all,
      activeClass: "bg-slate-800 dark:bg-blue-600 text-white border-transparent",
    },
    {
      key: "OPEN",
      label: "依頼中（未回答）",
      count: counts.OPEN,
      activeClass: "bg-rose-600 text-white border-transparent",
    },
    {
      key: "ANSWERED",
      label: "回答あり（確認待ち）",
      count: counts.ANSWERED,
      activeClass: "bg-amber-600 text-white border-transparent",
    },
    {
      key: "RESOLVED",
      label: "クローズ",
      count: counts.RESOLVED,
      activeClass: "bg-emerald-600 text-white border-transparent",
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <MemberHeader user={user} activeRoute="tasks" />

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 py-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold flex items-center gap-2">
              <CheckSquare className="h-5 w-5 text-blue-600" />
              <span>タスク一覧</span>
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              閲覧可能な全プロジェクトおよび共有図面のピン留めコメントを横断集計しています。行をクリックすると該当図面のピン座標へ直接移動します。
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadTasks()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>更新</span>
          </button>
        </div>

        {/* Filter KPI Tabs + Search */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {filterButtons.map((btn) => (
              <button
                key={btn.key}
                type="button"
                data-testid={`tasks-filter-${btn.key}`}
                onClick={() => setStatusFilter(btn.key)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                  statusFilter === btn.key
                    ? btn.activeClass
                    : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <span>{btn.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                    statusFilter === btn.key
                      ? "bg-white/25 text-white"
                      : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
                  }`}
                >
                  {btn.count}
                </span>
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="案件・図面・作成者・本文で絞り込み"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          <div className="overflow-x-auto fitcad-table-scroll">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-100 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleToggleSort("status")}
                      className="inline-flex items-center gap-1 hover:text-blue-600"
                    >
                      <span>ステータス</span>
                      {renderSortIcon("status")}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleToggleSort("projectName")}
                      className="inline-flex items-center gap-1 hover:text-blue-600"
                    >
                      <span>プロジェクト名</span>
                      {renderSortIcon("projectName")}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleToggleSort("drawingNumber")}
                      className="inline-flex items-center gap-1 hover:text-blue-600"
                    >
                      <span>図面番号</span>
                      {renderSortIcon("drawingNumber")}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleToggleSort("drawingTitle")}
                      className="inline-flex items-center gap-1 hover:text-blue-600"
                    >
                      <span>図面名</span>
                      {renderSortIcon("drawingTitle")}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 font-bold min-w-[160px]">
                    コメント内容
                  </th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleToggleSort("authorName")}
                      className="inline-flex items-center gap-1 hover:text-blue-600"
                    >
                      <span>作成者</span>
                      {renderSortIcon("authorName")}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleToggleSort("updatedAt")}
                      className="inline-flex items-center gap-1 hover:text-blue-600"
                    >
                      <span>更新日</span>
                      {renderSortIcon("updatedAt")}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 font-bold text-right whitespace-nowrap">
                    移動
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {loading ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-10 text-center text-slate-500"
                    >
                      読み込み中...
                    </td>
                  </tr>
                ) : visibleTasks.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-10 text-center text-slate-500"
                    >
                      該当するタスクはありません。図面を開き、閲覧モードの「コメント追加」から指示ピンを配置できます。
                    </td>
                  </tr>
                ) : (
                  visibleTasks.map((row) => {
                    const st =
                      COMMENT_STATUS_META[row.status] ||
                      COMMENT_STATUS_META.OPEN;
                    const own =
                      OWNERSHIP_BADGE[row.ownershipKind] ||
                      OWNERSHIP_BADGE.OWNER;
                    return (
                      <tr
                        key={row.id}
                        data-testid={`task-row-${row.id}`}
                        onClick={() =>
                          router.push(
                            `/editor/${row.drawingId}?commentId=${encodeURIComponent(row.id)}`
                          )
                        }
                        className="hover:bg-blue-50/60 dark:hover:bg-slate-800/70 cursor-pointer transition"
                      >
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-bold ${st.badgeClass}`}
                          >
                            {st.shortLabel}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap font-medium">
                          {row.projectName}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {row.drawingNumber || "-"}
                        </td>
                        <td className="px-3 py-2.5 max-w-[220px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="font-semibold truncate"
                              title={row.drawingTitle}
                            >
                              {row.drawingTitle}
                            </span>
                            <span
                              className={`shrink-0 rounded border px-1.5 py-0.2 text-[9px] font-bold ${own.className}`}
                            >
                              {own.label}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 max-w-[260px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`shrink-0 inline-flex items-center justify-center min-w-[20px] h-4 px-1 rounded-full text-[10px] font-bold text-white ${st.dotClass}`}
                            >
                              #{row.pinNo}
                            </span>
                            <span className="truncate">{row.body}</span>
                            {row.replyCount > 0 && (
                              <span className="shrink-0 inline-flex items-center gap-0.5 text-[10px] text-slate-500">
                                <MessageSquare className="h-3 w-3" />
                                {row.replyCount}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span>{row.authorName}</span>
                          {row.isGuestAuthor && (
                            <span className="ml-1 rounded bg-slate-200 dark:bg-slate-700 px-1 py-0.2 text-[9px]">
                              ゲスト
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[11px] text-slate-500">
                          {new Date(row.updatedAt).toLocaleString("ja-JP", {
                            year: "numeric",
                            month: "2-digit",
                            day: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 rounded border border-blue-300 dark:border-blue-800 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:text-blue-300">
                            <span>開く</span>
                            <ExternalLink className="h-3 w-3" />
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
}
