"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Box,
  CalendarDays,
  CheckSquare,
  ExternalLink,
  FileText,
  LogIn,
  MessageSquare,
  ShieldCheck,
} from "lucide-react";
import {
  COMMENT_STATUS_META,
  type DrawingCommentStatus,
} from "@/components/EditorCommentsAndModals";
import { readGuestViewHistory } from "@/lib/guest-promotion-client";

interface GuestSharedDrawingItem {
  drawingId: string;
  shareToken: string;
  projectName: string;
  ownerTenantName: string;
  drawingNumber: string;
  title: string;
  currentRevisionNo: number;
  remainingDays?: number | null;
  lastViewedAt: string;
  updatedAt: string;
}

interface GuestSharedModelItem {
  modelSetId: string;
  shareToken: string;
  projectName: string;
  ownerTenantName: string;
  title: string;
  remainingDays?: number | null;
  lastViewedAt: string;
  updatedAt: string;
}

interface GuestSharedScheduleItem {
  scheduleId: string;
  shareToken: string;
  title: string;
  authorName: string;
  startDate: string;
  endDate: string;
  remainingDays?: number | null;
  lastViewedAt: string;
  updatedAt: string;
}

interface GuestTaskItem {
  id: string;
  drawingId: string;
  shareToken: string;
  projectName: string;
  drawingNumber: string;
  drawingTitle: string;
  pinNo: number;
  body: string;
  status: DrawingCommentStatus;
  authorName: string;
  replyCount: number;
  updatedAt: string;
}

export function GuestPortalClient({
  initialDisplayName,
}: {
  initialDisplayName: string;
}) {
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [sharedDrawings, setSharedDrawings] = useState<GuestSharedDrawingItem[]>(
    []
  );
  const [sharedModels, setSharedModels] = useState<GuestSharedModelItem[]>([]);
  const [sharedSchedules, setSharedSchedules] = useState<
    GuestSharedScheduleItem[]
  >([]);
  const [tasks, setTasks] = useState<GuestTaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [resourceTab, setResourceTab] = useState<
    "all" | "drawing" | "model" | "schedule"
  >("all");
  const [filter, setFilter] = useState<"all" | DrawingCommentStatus>("all");

  useEffect(() => {
    let cancelled = false;
    const localHistory = readGuestViewHistory();
    fetch("/api/public/guest/overview", {
      credentials: "include",
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            displayName?: string;
            sharedDrawings?: GuestSharedDrawingItem[];
            sharedModels?: GuestSharedModelItem[];
            sharedSchedules?: GuestSharedScheduleItem[];
            tasks?: GuestTaskItem[];
          } | null
        ) => {
          if (cancelled) return;
          if (data?.displayName) setDisplayName(data.displayName);
          const apiDrawings = data?.sharedDrawings || [];
          const seenTokens = new Set(apiDrawings.map((item) => item.shareToken));
          const mergedDrawings: GuestSharedDrawingItem[] = [...apiDrawings];
          for (const h of localHistory) {
            if ((h.resourceType || "drawing") !== "drawing") continue;
            if (!seenTokens.has(h.token)) {
              seenTokens.add(h.token);
              mergedDrawings.push({
                drawingId: `local-${h.token}`,
                shareToken: h.token,
                projectName: "この端末の閲覧履歴",
                ownerTenantName: h.companyName || "",
                drawingNumber: h.drawingNumber || "",
                title: h.title || "共有図面",
                currentRevisionNo: 1,
                lastViewedAt: h.viewedAt,
                updatedAt: h.viewedAt,
              });
            }
          }
          setSharedDrawings(mergedDrawings);
          setSharedModels(data?.sharedModels || []);
          setSharedSchedules(data?.sharedSchedules || []);
          setTasks(data?.tasks || []);
        }
      )
      .catch(() => {
        if (!cancelled && localHistory.length > 0) {
          setSharedDrawings(
            localHistory
              .filter((h) => (h.resourceType || "drawing") === "drawing")
              .map((h) => ({
                drawingId: `local-${h.token}`,
                shareToken: h.token,
                projectName: "この端末の閲覧履歴",
                ownerTenantName: h.companyName || "",
                drawingNumber: h.drawingNumber || "",
                title: h.title || "共有図面",
                currentRevisionNo: 1,
                lastViewedAt: h.viewedAt,
                updatedAt: h.viewedAt,
              }))
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredTasks = useMemo(
    () =>
      filter === "all" ? tasks : tasks.filter((t) => t.status === filter),
    [tasks, filter]
  );

  const counts = useMemo(() => {
    let OPEN = 0;
    let ANSWERED = 0;
    let RESOLVED = 0;
    for (const t of tasks) {
      if (t.status === "OPEN") OPEN += 1;
      else if (t.status === "ANSWERED") ANSWERED += 1;
      else RESOLVED += 1;
    }
    return { all: tasks.length, OPEN, ANSWERED, RESOLVED };
  }, [tasks]);

  const totalSharedCount =
    sharedDrawings.length + sharedModels.length + sharedSchedules.length;

  const renderRemainingBadge = (days?: number | null) => {
    if (typeof days !== "number") return null;
    if (days <= 0) {
      return (
        <span className="rounded bg-rose-100 dark:bg-rose-950 px-1.5 py-0.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
          期限終了
        </span>
      );
    }
    return (
      <span className="rounded bg-amber-100 dark:bg-amber-950 px-1.5 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
        残り{days}日
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto max-w-5xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white font-bold text-sm">
              FC
            </span>
            <div>
              <div className="font-bold text-sm">FitCAD ゲスト共有ポータル</div>
              <div className="text-xs text-slate-500">
                この端末の記憶名:{" "}
                <b className="text-slate-700 dark:text-slate-200">{displayName}</b>
              </div>
            </div>
          </div>

          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-1.5 text-xs font-bold text-white"
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>無料アカウント登録で閲覧延長と履歴引継</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 space-y-6">
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
          <div>
            この画面では、現在の端末で開いた<b>2D図面、3Dモデル、工程メモ</b>と、あなたが関わった<b>タスク（ピン留めコメント）</b>をまとめて確認できます。ゲスト閲覧は7日間有効です。無料アカウントを作成すると、閲覧期限が共有元の期限まで延長され、この端末の履歴とコメントがすべて引き継がれます。
          </div>
        </div>

        {/* Resource filter tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: "all", label: `すべて (${totalSharedCount})` },
              { key: "drawing", label: `2D図面 (${sharedDrawings.length})` },
              { key: "model", label: `3Dモデル (${sharedModels.length})` },
              { key: "schedule", label: `工程メモ (${sharedSchedules.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setResourceTab(t.key)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                resourceTab === t.key
                  ? "bg-slate-900 dark:bg-blue-600 text-white border-transparent"
                  : "bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* 2D Drawings */}
        {(resourceTab === "all" || resourceTab === "drawing") && (
          <section className="space-y-3">
            <h2 className="font-bold text-sm flex items-center gap-1.5">
              <FileText className="h-4 w-4 text-blue-600" />
              <span>共有された2D図面 ({sharedDrawings.length})</span>
            </h2>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
              {loading ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  読み込み中...
                </div>
              ) : sharedDrawings.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  この端末で開いた共有図面はありません。
                </div>
              ) : (
                sharedDrawings.map((d) => (
                  <div
                    key={d.drawingId}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <div className="min-w-0">
                      <div className="font-bold flex flex-wrap items-center gap-2">
                        <span className="font-mono text-blue-700 dark:text-blue-400">
                          [{d.drawingNumber || "-"}]
                        </span>
                        <span className="truncate">{d.title}</span>
                        <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-xs">
                          Rev.{d.currentRevisionNo}
                        </span>
                        {renderRemainingBadge(d.remainingDays)}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {d.projectName}
                        {d.ownerTenantName ? `（共有元: ${d.ownerTenantName}）` : ""}
                      </div>
                    </div>
                    <Link
                      href={`/v/${d.shareToken}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white"
                    >
                      <span>開く</span>
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {/* 3D Models */}
        {(resourceTab === "all" || resourceTab === "model") && (
          <section className="space-y-3">
            <h2 className="font-bold text-sm flex items-center gap-1.5">
              <Box className="h-4 w-4 text-indigo-600" />
              <span>共有された3Dモデル ({sharedModels.length})</span>
            </h2>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
              {loading ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  読み込み中...
                </div>
              ) : sharedModels.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  この端末で開いた共有3Dモデルはありません。
                </div>
              ) : (
                sharedModels.map((m) => (
                  <div
                    key={m.modelSetId}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <div className="min-w-0">
                      <div className="font-bold flex flex-wrap items-center gap-2">
                        <span className="truncate">{m.title}</span>
                        {renderRemainingBadge(m.remainingDays)}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {m.projectName}
                        {m.ownerTenantName ? `（共有元: ${m.ownerTenantName}）` : ""}
                      </div>
                    </div>
                    <Link
                      href={`/v/model/${m.shareToken}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 text-xs font-bold text-white"
                    >
                      <span>開く</span>
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {/* Schedule Memos */}
        {(resourceTab === "all" || resourceTab === "schedule") && (
          <section className="space-y-3">
            <h2 className="font-bold text-sm flex items-center gap-1.5">
              <CalendarDays className="h-4 w-4 text-emerald-600" />
              <span>共有された工程メモ ({sharedSchedules.length})</span>
            </h2>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
              {loading ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  読み込み中...
                </div>
              ) : sharedSchedules.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  この端末で開いた共有工程メモはありません。
                </div>
              ) : (
                sharedSchedules.map((sc) => (
                  <div
                    key={sc.scheduleId}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <div className="min-w-0">
                      <div className="font-bold flex flex-wrap items-center gap-2">
                        <span className="truncate">{sc.title}</span>
                        {renderRemainingBadge(sc.remainingDays)}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {sc.startDate} 〜 {sc.endDate}
                        {sc.authorName ? ` / 作成者: ${sc.authorName}` : ""}
                      </div>
                    </div>
                    <Link
                      href={`/v/schedule/${sc.shareToken}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white"
                    >
                      <span>開く</span>
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {/* Guest Tasks Section */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-sm flex items-center gap-1.5">
              <CheckSquare className="h-4 w-4 text-rose-600" />
              <span>あなたのコメントとタスク ({tasks.length})</span>
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { key: "all", label: "すべて", count: counts.all },
                  { key: "OPEN", label: "依頼中", count: counts.OPEN },
                  { key: "ANSWERED", label: "回答あり", count: counts.ANSWERED },
                  { key: "RESOLVED", label: "クローズ", count: counts.RESOLVED },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilter(tab.key)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
                    filter === tab.key
                      ? "bg-slate-800 dark:bg-blue-600 text-white border-transparent"
                      : "bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
            {loading ? (
              <div className="p-6 text-center text-xs text-slate-500">
                読み込み中...
              </div>
            ) : filteredTasks.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                該当するコメントはありません。
              </div>
            ) : (
              filteredTasks.map((t) => {
                const st =
                  COMMENT_STATUS_META[t.status] || COMMENT_STATUS_META.OPEN;
                return (
                  <div
                    key={t.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded border px-1.5 py-0.5 text-xs font-bold ${st.badgeClass}`}
                        >
                          {st.shortLabel}
                        </span>
                        <span className="font-mono text-xs text-blue-700 dark:text-blue-400">
                          [{t.drawingNumber || "-"}] {t.drawingTitle}
                        </span>
                        <span className="text-xs text-slate-500">
                          #{t.pinNo}
                        </span>
                      </div>
                      <div className="text-slate-800 dark:text-slate-100 truncate">
                        {t.body}
                      </div>
                      <div className="text-xs text-slate-500 flex items-center gap-2">
                        <span>{t.authorName}</span>
                        <span className="inline-flex items-center gap-0.5">
                          <MessageSquare className="h-3 w-3" />
                          {t.replyCount}
                        </span>
                      </div>
                    </div>
                    {t.shareToken && (
                      <Link
                        href={`/v/${t.shareToken}?commentId=${encodeURIComponent(t.id)}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-300 dark:border-blue-800 px-2.5 py-1 text-xs font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/50"
                      >
                        <span>該当箇所を開く</span>
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
