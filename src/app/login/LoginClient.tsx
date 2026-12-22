"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  LanguageThemeControls,
  useAppPreferences,
} from "@/components/AppPreferencesProvider";
import { signInWithGoogleMinimalScope } from "@/lib/firebase-client";

export const GUEST_PROMOTION_STORAGE_KEY = "fitcad_guest_promotion_v1";

interface GuestPromotionStore {
  displayName?: string;
  drawingTokens?: string[];
  modelTokens?: string[];
}

function readGuestPromotionTokens(): {
  drawingTokens: string[];
  modelTokens: string[];
} {
  if (typeof window === "undefined") {
    return { drawingTokens: [], modelTokens: [] };
  }
  try {
    const raw = window.localStorage.getItem(GUEST_PROMOTION_STORAGE_KEY);
    if (!raw) return { drawingTokens: [], modelTokens: [] };
    const parsed = JSON.parse(raw) as GuestPromotionStore;
    return {
      drawingTokens: Array.isArray(parsed.drawingTokens)
        ? parsed.drawingTokens
        : [],
      modelTokens: Array.isArray(parsed.modelTokens) ? parsed.modelTokens : [],
    };
  } catch {
    return { drawingTokens: [], modelTokens: [] };
  }
}

export function LoginClient({
  showDevLogin,
  firebaseReady,
}: {
  showDevLogin: boolean;
  firebaseReady: boolean;
}) {
  const { t } = useAppPreferences();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tenantCodeInput, setTenantCodeInput] = useState("");
  const [inviteToken, setInviteToken] = useState("");
  const [isPromoteFlow, setIsPromoteFlow] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const inv = sp.get("invite") || "";
    const promote = sp.get("promote") === "1";
    queueMicrotask(() => {
      if (inv) setInviteToken(inv);
      if (promote) setIsPromoteFlow(true);
    });
  }, []);

  const clearGuestPromotionStore = () => {
    try {
      window.localStorage.removeItem(GUEST_PROMOTION_STORAGE_KEY);
    } catch {}
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    if (!firebaseReady) {
      setErrorMsg(
        "Firebase Web APIキー（NEXT_PUBLIC_FIREBASE_*）が未設定です。ローカル検証時は下の開発専用ログインボタンを使用してください。"
      );
      return;
    }
    setLoading(true);
    try {
      const idToken = await signInWithGoogleMinimalScope();
      const guestTokens = readGuestPromotionTokens();
      const res = await fetch("/api/auth/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idToken,
          tenantCode: tenantCodeInput.trim() || undefined,
          inviteToken: inviteToken || undefined,
          claimDrawingTokens: guestTokens.drawingTokens,
          claimModelTokens: guestTokens.modelTokens,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        redirectTo?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "認証に失敗しました");
      }
      clearGuestPromotionStore();
      router.push(data.redirectTo || "/projects");
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Googleログインに失敗しました");
    } finally {
      setLoading(false);
    }
  };

  const handleDevLogin = async (preset: "personal" | "corporate_sysadmin") => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const guestTokens = readGuestPromotionTokens();
      const res = await fetch("/api/auth/dev-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preset,
          inviteToken: inviteToken || undefined,
          claimDrawingTokens: guestTokens.drawingTokens,
          claimModelTokens: guestTokens.modelTokens,
        }),
      });
      if (!res.ok) {
        throw new Error("ローカル開発ログインが無効です");
      }
      const data = (await res.json()) as { redirectTo?: string };
      clearGuestPromotionStore();
      router.push(data.redirectTo || "/projects");
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "ログインエラー");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto max-w-5xl px-4 py-3 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 font-bold text-lg">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white text-sm">
              FC
            </span>
            <span>{t("app.title")}</span>
          </Link>
          <LanguageThemeControls />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 shadow-lg space-y-6">
          <div className="space-y-2 text-center">
            <h1 className="text-2xl font-bold">{t("login.title")}</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {t("login.desc")}
            </p>
          </div>

          {inviteToken && (
            <div className="rounded-lg border border-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 dark:border-indigo-800 px-3.5 py-2.5 text-xs text-indigo-800 dark:text-indigo-200">
              法人招待リンクが選択されています。個人の Google アカウント（@gmail.com 等）でログインすると自動的に法人ワークスペースへ参加します。
            </div>
          )}

          {isPromoteFlow && (
            <div className="rounded-lg border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 dark:border-emerald-800 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
              ログインすると、これまで閲覧・返信していた共有図面とモデルおよびコメント履歴が「他者から共有」へ自動で紐付けられます。
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/60 dark:border-red-800 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                8桁テナントコード（法人指定ログイン時のみ任意入力）
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={8}
                placeholder="例: 24482915（未入力で自動判定 / 新規個人作成）"
                value={tenantCodeInput}
                onChange={(e) => setTenantCodeInput(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleLogin}
              className="w-full rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 px-4 py-3 text-sm font-bold text-white shadow transition"
            >
              {t("login.googleBtn")}
            </button>
          </div>

          {showDevLogin && (
            <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                Development Environment Only (NODE_ENV=development)
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={() => handleDevLogin("personal")}
                className="w-full rounded-xl border-2 border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 px-4 py-2.5 text-xs font-bold text-emerald-800 dark:text-emerald-200 transition"
              >
                {t("login.devBtn")}
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => handleDevLogin("corporate_sysadmin")}
                className="w-full rounded-xl border border-purple-500 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-900/50 px-4 py-2 text-xs font-semibold text-purple-800 dark:text-purple-200 transition"
              >
                {t("login.devSysadminBtn")}
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
