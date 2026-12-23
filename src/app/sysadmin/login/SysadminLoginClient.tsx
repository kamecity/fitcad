"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, ShieldCheck } from "lucide-react";
import { signInWithGoogleMinimalScope } from "@/lib/firebase-client";

export function SysadminLoginClient({
  firebaseReady,
  showDevLogin,
  gateVia,
}: {
  firebaseReady: boolean;
  showDevLogin: boolean;
  gateVia: "ip" | "env_device" | "db_device";
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const gateLabel =
    gateVia === "ip"
      ? "許可固定IPで到達確認済み"
      : "承認済み管理端末で到達確認済み";

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    if (!firebaseReady) {
      setErrorMsg(
        "Firebase Web APIキー（NEXT_PUBLIC_FIREBASE_*）が未設定です。"
      );
      return;
    }
    setLoading(true);
    try {
      const idToken = await signInWithGoogleMinimalScope();
      const res = await fetch("/api/sysadmin/auth/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      });
      if (!res.ok) {
        setErrorMsg("このアカウントはシステム管理ログインを許可されていません");
        setLoading(false);
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        redirectTo?: string;
      };
      if (!data.ok) {
        setErrorMsg("このアカウントはシステム管理ログインを許可されていません");
        setLoading(false);
        return;
      }
      router.push(data.redirectTo || "/sysadmin");
      router.refresh();
    } catch {
      setErrorMsg("Googleログインに失敗しました。再度お試しください。");
      setLoading(false);
    }
  };

  const handleDevLogin = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await fetch("/api/sysadmin/auth/dev-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "ryosuke.kamei@gmail.com" }),
      });
      if (!res.ok) {
        setErrorMsg("ローカル開発ログインに失敗しました。");
        setLoading(false);
        return;
      }
      router.push("/sysadmin");
      router.refresh();
    } catch {
      setErrorMsg("ローカル開発ログインに失敗しました。");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-100 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-7 shadow-2xl space-y-6">
        <div className="space-y-2 text-center">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-xl bg-purple-600/20 border border-purple-500/40 text-purple-300">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold tracking-tight">
            FitCAD システム管理ログイン
          </h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            許可された管理者Googleアカウントのみでサインインできます。通常ユーザーセッションとは完全に分離されています。
          </p>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-3 py-1 text-[11px] font-semibold text-emerald-300">
            <Lock className="h-3 w-3" />
            <span>{gateLabel}</span>
          </div>
        </div>

        {errorMsg && (
          <div
            data-testid="sysadmin-login-error"
            className="rounded-lg border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-xs text-rose-200"
          >
            {errorMsg}
          </div>
        )}

        <button
          type="button"
          disabled={loading}
          data-testid="sysadmin-google-login-btn"
          onClick={() => void handleGoogleLogin()}
          className="w-full rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 px-4 py-3 text-sm font-bold text-white shadow transition"
        >
          {loading ? "認証確認中..." : "Googleアカウントで管理ログイン"}
        </button>

        {showDevLogin && (
          <div className="border-t border-slate-800 pt-4 space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
              Development Environment Only (NODE_ENV=development)
            </div>
            <button
              type="button"
              disabled={loading}
              data-testid="sysadmin-dev-login-btn"
              onClick={() => void handleDevLogin()}
              className="w-full rounded-xl border border-amber-500/40 bg-amber-950/40 hover:bg-amber-900/50 px-4 py-2.5 text-xs font-bold text-amber-200 transition"
            >
              ローカル検証用 システム管理ログイン
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
