"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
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
  const [tasks, setTasks] = useState<GuestTaskItem[]>([]);
  const [loading, setLoading] = useState(true);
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
            tasks?: GuestTaskItem[];
          } | null
        ) => {
          if (cancelled) return;
          if (data?.displayName) setDisplayName(data.displayName);
          const apiList = data?.sharedDrawings || [];
          const seenTokens = new Set(apiList.map((item) => item.shareToken));
          const merged: GuestSharedDrawingItem[] = [...apiList];
          for (const h of localHistory) {
            if (!seenTokens.has(h.token)) {
              seenTokens.add(h.token);
              merged.push({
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
          setSharedDrawings(merged);
          setTasks(data?.tasks || []);
        }
      )
      .catch(() => {
        if (!cancelled && localHistory.length > 0) {
          setSharedDrawings(
            localHistory.map((h) => ({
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
              <div className="text-[11px] text-slate-500">
                この端末の記憶名: <b className="text-slate-700 dark:text-slate-200">{displayName}</b>
              </div>
            </div>
          </div>

          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-1.5 text-xs font-bold text-white"
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>アカウント登録 / ログインして引き継ぐ</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 space-y-6">
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
          <div>
            この画面では、現在の端末で開いた<b>共有図面</b>と、あなたが関わった<b>タスク（ピン留めコメント）</b>のみを確認できます。新規図面の作成やその他の図面へのアクセスはできません。後日アカウント登録またはログインすると、この端末の閲覧履歴とコメントは自動でアカウントへ統合されます。
          </div>
        </div>

        {/* Shared Drawings Section */}
        <section className="space-y-3">
          <h2 className="font-bold text-sm flex items-center gap-1.5">
            <FileText className="h-4 w-4 text-blue-600" />
            <span>共有された図面 ({sharedDrawings.length})</span>
          </h2>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
            {loading ? (
              <div className="p-6 text-center text-xs text-slate-500">
                読み込み中...
              </div>
            ) : sharedDrawings.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                まだこの端末で開いた共有図面はありません。
              </div>
            ) : (
              sharedDrawings.map((d) => (
                <div
                  key={d.drawingId}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <div className="min-w-0">
                    <div className="font-bold flex items-center gap-2">
                      <span className="font-mono text-blue-700 dark:text-blue-400">
                        [{d.drawingNumber || "-"}]
                      </span>
                      <span className="truncate">{d.title}</span>
                      <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px]">
                        Rev.{d.currentRevisionNo}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {d.projectName}（共有元: {d.ownerTenantName}）
                    </div>
                  </div>
                  <Link
                    href={`/v/${d.shareToken}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white"
                  >
                    <span>図面を開く</span>
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              ))
            )}
          </div>
        </section>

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
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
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
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${st.badgeClass}`}
                        >
                          {st.shortLabel}
                        </span>
                        <span className="font-mono text-[11px] text-blue-700 dark:text-blue-400">
                          [{t.drawingNumber || "-"}] {t.drawingTitle}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          #{t.pinNo}
                        </span>
                      </div>
                      <div className="text-slate-800 dark:text-slate-100 truncate">
                        {t.body}
                      </div>
                      <div className="text-[10px] text-slate-500 flex items-center gap-2">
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
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-300 dark:border-blue-800 px-2.5 py-1 text-[11px] font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/50"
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
