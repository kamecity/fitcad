"use client";

import React, { useState } from "react";
import { Mail, Send } from "lucide-react";
import type { CustomerSanitizedInquiry } from "@/lib/inquiry-store";

export function InquiryThreadClient({
  token,
  initialThread,
}: {
  token: string;
  initialThread: CustomerSanitizedInquiry;
}) {
  const [thread, setThread] = useState<CustomerSanitizedInquiry>(initialThread);
  const [messageBody, setMessageBody] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSendFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = messageBody.trim();
    if (!trimmed) return;
    setSending(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/public/inquiry/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: trimmed }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        thread?: CustomerSanitizedInquiry;
      };
      if (!res.ok || !json.ok || !json.thread) {
        setErrorMsg(
          json.error || "送信に失敗しました。有効期限が切れている可能性があります。"
        );
        return;
      }
      setThread(json.thread);
      setMessageBody("");
      setNotice("追加のご連絡を送信しました。");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 sm:px-4 py-8 overflow-x-clip">
      <div className="mx-auto max-w-3xl space-y-5">
        <header className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-blue-700 dark:text-blue-400 font-bold text-sm">
              <Mail className="h-4 w-4 shrink-0" />
              <span>FitCAD お問い合わせ専用スレッド</span>
            </div>
            <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-0.5 text-xs font-bold">
              {thread.statusLabel}
            </span>
          </div>
          <h1 className="text-lg sm:text-xl font-bold break-words">
            {thread.subject}
          </h1>
          <div className="flex flex-wrap gap-3 text-xs text-slate-500">
            <span>種別: {thread.categoryLabel}</span>
            <span>
              受付日時:{" "}
              {new Date(thread.createdAt).toLocaleString("ja-JP", {
                timeZone: "Asia/Tokyo",
              })}
            </span>
            {thread.threadExpiresAt && (
              <span>
                閲覧期限:{" "}
                {new Date(thread.threadExpiresAt).toLocaleDateString("ja-JP", {
                  timeZone: "Asia/Tokyo",
                })}
                まで
              </span>
            )}
          </div>
        </header>

        <section className="space-y-3">
          {/* Original customer inquiry */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-bold text-slate-800 dark:text-slate-200">
                お客様（最初のお問い合わせ）
              </span>
              <span className="font-mono">
                {new Date(thread.createdAt).toLocaleString("ja-JP", {
                  timeZone: "Asia/Tokyo",
                })}
              </span>
            </div>
            <div className="text-sm whitespace-pre-wrap leading-relaxed">
              {thread.body}
            </div>
          </div>

          {/* Replies and follow-ups */}
          {thread.messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-2xl border p-4 sm:p-5 space-y-2 ${
                msg.senderRole === "support"
                  ? "border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30"
                  : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span
                  className={`font-bold ${
                    msg.senderRole === "support"
                      ? "text-blue-700 dark:text-blue-300"
                      : "text-slate-800 dark:text-slate-200"
                  }`}
                >
                  {msg.senderLabel}
                </span>
                <span className="font-mono">
                  {new Date(msg.sentAt).toLocaleString("ja-JP", {
                    timeZone: "Asia/Tokyo",
                  })}
                </span>
              </div>
              {msg.subject && msg.senderRole === "support" && (
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {msg.subject}
                </div>
              )}
              <div className="text-sm whitespace-pre-wrap leading-relaxed">
                {msg.body}
              </div>
            </div>
          ))}
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-bold">追加のご連絡</h2>
          {notice && (
            <div className="rounded-lg border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 dark:border-emerald-800 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
              {notice}
            </div>
          )}
          {errorMsg && (
            <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/50 dark:border-rose-800 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-200">
              {errorMsg}
            </div>
          )}
          <form onSubmit={(e) => void handleSendFollowUp(e)} className="space-y-3">
            <textarea
              rows={4}
              required
              maxLength={5000}
              data-testid="inquiry-thread-followup-input"
              value={messageBody}
              onChange={(e) => setMessageBody(e.target.value)}
              placeholder="追加のご質問や補足内容を入力してください"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={sending || !messageBody.trim()}
                data-testid="inquiry-thread-followup-submit"
                className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white px-5 py-2 text-sm font-bold"
              >
                <Send className="h-4 w-4" />
                <span>{sending ? "送信中..." : "送信する"}</span>
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
