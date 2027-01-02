"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { ScheduleGanttEditor } from "@/components/ScheduleGanttEditor";
import {
  recordGuestShareVisitInLocalStorage,
  recordGuestViewHistory,
} from "@/lib/guest-promotion-client";
import type { ScheduleMemoRow } from "@/lib/schedule-memos";

export function PublicScheduleViewerClient({
  shareToken,
  schedule,
  workspaceName,
}: {
  shareToken?: string;
  schedule: {
    id: string;
    title: string;
    authorName: string;
    startDate: string;
    endDate: string;
    notes: string;
    rows: ScheduleMemoRow[];
    shareExpiresAt: string | null;
    updatedAt: string;
  };
  workspaceName: string;
}) {
  useEffect(() => {
    if (!shareToken) return;
    // ゲスト端末クッキー発行および閲覧記録を登録
    fetch(`/api/public/schedule-share/${shareToken}`, {
      credentials: "include",
    }).catch(() => {});
    recordGuestShareVisitInLocalStorage({
      scheduleToken: shareToken,
    });
    recordGuestViewHistory({
      resourceType: "schedule",
      token: shareToken,
      title: schedule.title,
      drawingNumber: "",
      companyName: workspaceName,
    });
  }, [shareToken, schedule.title, workspaceName]);

  return (
    <div className="min-h-screen overflow-x-clip bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
        <div className="mx-auto max-w-screen-2xl flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-white font-bold text-xs shrink-0">
              FC
            </span>
            <span className="font-bold text-sm truncate">FitCAD</span>
            <span className="rounded bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-300 px-2 py-0.5 text-xs font-bold shrink-0">
              工程メモ（閲覧専用）
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/guest"
              className="text-xs font-semibold text-blue-600 hover:underline whitespace-nowrap"
            >
              ゲスト共有ポータル
            </Link>
            <span className="text-xs text-slate-500 truncate">{workspaceName}</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-screen-2xl px-3 sm:px-5 py-5 space-y-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <h1 className="text-lg sm:text-xl font-bold">{schedule.title}</h1>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
            <div>
              <span className="text-slate-500">全体期間: </span>
              <span className="font-mono font-semibold">
                {schedule.startDate} 〜 {schedule.endDate}
              </span>
            </div>
            <div>
              <span className="text-slate-500">作成者: </span>
              <span className="font-semibold">{schedule.authorName}</span>
            </div>
            {schedule.shareExpiresAt && (
              <div>
                <span className="text-slate-500">有効期限: </span>
                <span className="font-mono">
                  {new Date(schedule.shareExpiresAt).toLocaleString("ja-JP", {
                    timeZone: "Asia/Tokyo",
                  })}
                </span>
              </div>
            )}
          </div>
        </div>

        <ScheduleGanttEditor
          rangeStart={schedule.startDate}
          rangeEnd={schedule.endDate}
          rows={schedule.rows}
          readOnly
        />

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <h2 className="text-sm font-bold">全体メモ</h2>
          <div className="whitespace-pre-wrap text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-300 min-h-[3rem]">
            {schedule.notes.trim() ? schedule.notes : "メモの記載はありません。"}
          </div>
        </section>
      </main>
    </div>
  );
}
