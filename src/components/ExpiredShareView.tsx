"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Clock, LogIn, RefreshCw, CheckCircle2 } from "lucide-react";

export function ExpiredShareView({
  resourceType,
  token,
  canExtendWithFreeAccount,
  returnPath,
}: {
  resourceType: "drawing" | "model" | "schedule";
  token: string;
  canExtendWithFreeAccount: boolean;
  returnPath: string;
}) {
  const [requestState, setRequestState] = useState<
    "idle" | "sending" | "sent" | "error"
  >("idle");

  const handleRequestReissue = async () => {
    if (requestState === "sending" || requestState === "sent") return;
    setRequestState("sending");
    try {
      const res = await fetch("/api/public/share-reissue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resourceType, token }),
      });
      if (!res.ok) {
        setRequestState("error");
        return;
      }
      setRequestState("sent");
    } catch {
      setRequestState("error");
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {canExtendWithFreeAccount
                ? "ゲスト閲覧期限が終了しました"
                : "共有リンクの有効期限が切れています"}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {canExtendWithFreeAccount
                ? "無料アカウントを作成すると、共有元の有効期限まで閲覧を続けられます。"
                : "引き続き確認する場合は、共有者へ再発行をご依頼ください。"}
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          {canExtendWithFreeAccount && (
            <Link
              href={`/login?next=${encodeURIComponent(returnPath)}`}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 text-sm font-semibold transition-colors"
            >
              <LogIn className="w-4 h-4" />
              無料登録して閲覧を続ける
            </Link>
          )}

          <button
            type="button"
            onClick={handleRequestReissue}
            disabled={requestState === "sending" || requestState === "sent"}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 px-4 py-2.5 text-sm font-medium disabled:opacity-60 transition-colors"
          >
            {requestState === "sent" ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                再発行を依頼しました
              </>
            ) : (
              <>
                <RefreshCw
                  className={`w-4 h-4 ${requestState === "sending" ? "animate-spin" : ""}`}
                />
                {requestState === "sending"
                  ? "送信中..."
                  : "共有者へ再発行を依頼"}
              </>
            )}
          </button>

          {requestState === "error" && (
            <p className="text-xs text-rose-600 dark:text-rose-400 text-center">
              依頼の送信に失敗しました。時間をおいて再度お試しください。
            </p>
          )}
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-center">
          <Link
            href="/guest"
            className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 underline underline-offset-2"
          >
            ゲスト共有ポータルを開く
          </Link>
        </div>
      </div>
    </div>
  );
}
