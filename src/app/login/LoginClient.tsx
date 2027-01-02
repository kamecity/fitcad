"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2, Plus, User } from "lucide-react";
import {
  LanguageThemeControls,
  useAppPreferences,
} from "@/components/AppPreferencesProvider";
import {
  signInWithGoogleMinimalScope,
  signInWithMicrosoftMinimalScope,
} from "@/lib/firebase-client";

export const GUEST_PROMOTION_STORAGE_KEY = "fitcad_guest_promotion_v1";

interface GuestPromotionStore {
  displayName?: string;
  drawingTokens?: string[];
  modelTokens?: string[];
  scheduleTokens?: string[];
}

interface WorkspaceSelectionItem {
  membershipId: string;
  tenantId: string;
  tenantName: string;
  tenantNumber: string;
  tenantCode: string;
  tenantType: "PERSONAL" | "CORPORATE";
  planCode: string;
  role: "OWNER" | "ADMIN" | "MEMBER";
  commentTitle?: string;
}

function readGuestPromotionTokens(): {
  drawingTokens: string[];
  modelTokens: string[];
  scheduleTokens: string[];
} {
  if (typeof window === "undefined") {
    return { drawingTokens: [], modelTokens: [], scheduleTokens: [] };
  }
  try {
    const raw = window.localStorage.getItem(GUEST_PROMOTION_STORAGE_KEY);
    if (!raw) return { drawingTokens: [], modelTokens: [], scheduleTokens: [] };
    const parsed = JSON.parse(raw) as GuestPromotionStore;
    return {
      drawingTokens: Array.isArray(parsed.drawingTokens)
        ? parsed.drawingTokens
        : [],
      modelTokens: Array.isArray(parsed.modelTokens) ? parsed.modelTokens : [],
      scheduleTokens: Array.isArray(parsed.scheduleTokens)
        ? parsed.scheduleTokens
        : [],
    };
  } catch {
    return { drawingTokens: [], modelTokens: [], scheduleTokens: [] };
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
  const [hasTenantUrlParam, setHasTenantUrlParam] = useState(false);
  const [inviteToken, setInviteToken] = useState("");
  const [partnerSlug, setPartnerSlug] = useState("");
  const [isPromoteFlow, setIsPromoteFlow] = useState(false);
  const [workspaceChoices, setWorkspaceChoices] = useState<
    WorkspaceSelectionItem[] | null
  >(null);
  const [showCreateWsForm, setShowCreateWsForm] = useState(false);
  const [newWsName, setNewWsName] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const tenantParam = (sp.get("tenant") || "").trim();
    const inv = (sp.get("invite") || "").trim();
    const pSlug = (sp.get("partner") || "").trim();
    const promote = sp.get("promote") === "1";
    queueMicrotask(() => {
      if (tenantParam) {
        setTenantCodeInput(tenantParam);
        setHasTenantUrlParam(true);
      }
      if (inv) setInviteToken(inv);
      if (pSlug) setPartnerSlug(pSlug);
      if (promote) setIsPromoteFlow(true);
    });
  }, []);

  const clearGuestPromotionStore = () => {
    try {
      window.localStorage.removeItem(GUEST_PROMOTION_STORAGE_KEY);
    } catch {}
  };

  const handleSelectWorkspaceAfterLogin = async (tenantId: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/workspaces/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId }),
      });
      if (!res.ok) {
        throw new Error("ワークスペースの切替に失敗しました。");
      }
      router.push("/projects");
      router.refresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "ワークスペース選択エラー"
      );
      setLoading(false);
    }
  };

  const handleCreateWorkspaceAfterLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newWsName.trim();
    if (!trimmed) {
      setErrorMsg("ワークスペース名を入力してください。");
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "ワークスペースの作成に失敗しました。");
      }
      router.push("/projects");
      router.refresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "ワークスペース作成エラー"
      );
      setLoading(false);
    }
  };

  const processLoginResponse = (data: {
    redirectTo?: string;
    requiresWorkspaceSelection?: boolean;
    workspaces?: WorkspaceSelectionItem[];
  }) => {
    clearGuestPromotionStore();
    if (
      data.requiresWorkspaceSelection &&
      Array.isArray(data.workspaces) &&
      data.workspaces.length > 1
    ) {
      setWorkspaceChoices(data.workspaces);
      setLoading(false);
      return;
    }
    router.push(data.redirectTo || "/projects");
    router.refresh();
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
          partnerSlug: partnerSlug || undefined,
          claimDrawingTokens: guestTokens.drawingTokens,
          claimModelTokens: guestTokens.modelTokens,
          claimScheduleTokens: guestTokens.scheduleTokens,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        redirectTo?: string;
        requiresWorkspaceSelection?: boolean;
        workspaces?: WorkspaceSelectionItem[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "認証に失敗しました");
      }
      processLoginResponse(data);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Googleログインに失敗しました"
      );
      setLoading(false);
    }
  };

  const handleMicrosoftLogin = async () => {
    setErrorMsg(null);
    if (!firebaseReady) {
      setErrorMsg(
        "Firebase Web APIキー（NEXT_PUBLIC_FIREBASE_*）が未設定のためMicrosoft認証を起動できません。"
      );
      return;
    }
    setLoading(true);
    try {
      const idToken = await signInWithMicrosoftMinimalScope();
      const res = await fetch("/api/auth/microsoft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idToken,
          tenantCode: tenantCodeInput.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        redirectTo?: string;
        requiresWorkspaceSelection?: boolean;
        workspaces?: WorkspaceSelectionItem[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(
          data.error ||
            "Microsoft（Entra ID）認証はチーム以上のプランでご利用いただけます。"
        );
      }
      processLoginResponse(data);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Microsoft（Entra ID）ログインに失敗しました"
      );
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
          tenantCode: tenantCodeInput.trim() || undefined,
          inviteToken: inviteToken || undefined,
          partnerSlug: partnerSlug || undefined,
          claimDrawingTokens: guestTokens.drawingTokens,
          claimModelTokens: guestTokens.modelTokens,
          claimScheduleTokens: guestTokens.scheduleTokens,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        redirectTo?: string;
        requiresWorkspaceSelection?: boolean;
        workspaces?: WorkspaceSelectionItem[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "ローカル開発ログインが無効です");
      }
      processLoginResponse(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "ログインエラー");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col overflow-x-clip bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto max-w-5xl px-3 sm:px-4 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-2 font-bold text-base sm:text-lg shrink-0 whitespace-nowrap">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white text-sm shrink-0">
              FC
            </span>
            <span>{t("app.title")}</span>
          </Link>
          <LanguageThemeControls />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-3 sm:p-4">
        {workspaceChoices ? (
          <div
            data-testid="workspace-selector-card"
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-7 shadow-lg space-y-5"
          >
            <div className="space-y-1.5">
              <h1 className="text-xl font-bold">
                作業するワークスペースを選択
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                作業を開始するワークスペースを選択してください。新しいワークスペースの作成や切替は、ログイン後のヘッダーからもいつでも行えます。
              </p>
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/60 dark:border-red-800 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                {errorMsg}
              </div>
            )}

            <div className="space-y-2.5">
              {workspaceChoices.map((ws) => {
                const isCorp = ws.tenantType === "CORPORATE";
                return (
                  <button
                    key={ws.tenantId}
                    type="button"
                    disabled={loading}
                    data-testid={`select-workspace-${ws.tenantNumber}`}
                    onClick={() =>
                      void handleSelectWorkspaceAfterLogin(ws.tenantId)
                    }
                    className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 bg-slate-50/70 dark:bg-slate-950/60 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 p-4 flex items-center justify-between gap-3 transition disabled:opacity-50"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                          isCorp
                            ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
                            : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                        }`}
                      >
                        {isCorp ? (
                          <Building2 className="h-4 w-4" />
                        ) : (
                          <User className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`rounded px-1.5 py-0.5 text-xs font-bold ${
                              isCorp
                                ? "bg-indigo-600 text-white"
                                : "bg-emerald-600 text-white"
                            }`}
                          >
                            {isCorp ? "法人" : "個人"}
                          </span>
                          <span className="font-bold text-sm truncate">
                            {ws.tenantName}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          番号: <span className="font-mono">{ws.tenantNumber}</span>{" "}
                          / ロール: {ws.role} / プラン: {ws.planCode}
                          {ws.commentTitle ? ` / 肩書: ${ws.commentTitle}` : ""}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                  </button>
                );
              })}
            </div>

            <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2.5">
              {!showCreateWsForm ? (
                <button
                  type="button"
                  disabled={loading}
                  data-testid="login-open-create-workspace-btn"
                  onClick={() => {
                    setErrorMsg(null);
                    setShowCreateWsForm(true);
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>新しいワークスペースを作成</span>
                </button>
              ) : (
                <form
                  onSubmit={(e) => void handleCreateWorkspaceAfterLogin(e)}
                  className="space-y-2.5"
                >
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    新しいワークスペース名（初期プラン: 無料トライアル / 最大ユーザー数: 2）
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={newWsName}
                    onChange={(e) => setNewWsName(e.target.value)}
                    placeholder="例: 個人検証用 / ○○現場チーム"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setShowCreateWsForm(false);
                        setNewWsName("");
                      }}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      キャンセル
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className="rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 px-3.5 py-1.5 text-xs font-bold text-white"
                    >
                      作成して入室
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        ) : (
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-7 shadow-lg space-y-6">
            <div className="space-y-2 text-center">
              <h1 className="text-2xl font-bold">{t("login.title")}</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t("login.desc")}
              </p>
            </div>

            {hasTenantUrlParam && tenantCodeInput && (
              <div className="rounded-lg border border-blue-300 bg-blue-50 dark:bg-blue-950/60 dark:border-blue-800 px-3.5 py-2.5 text-xs text-blue-800 dark:text-blue-200">
                テナント番号 <b className="font-mono">{tenantCodeInput}</b>{" "}
                が指定されています。ログインすると該当ワークスペースを直接開きます。
              </div>
            )}

            {inviteToken && (
              <div className="rounded-lg border border-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 dark:border-indigo-800 px-3.5 py-2.5 text-xs text-indigo-800 dark:text-indigo-200">
                招待リンクが選択されています。Google アカウントでログインすると該当のワークスペースへ参加します。
              </div>
            )}

            {isPromoteFlow && (
              <div className="rounded-lg border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 dark:border-emerald-800 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                ログインすると、これまで閲覧や返信していた共有図面とモデルおよびコメント履歴が「他者から共有」へ自動で紐付けられます。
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
                  6桁テナント番号（ワークスペースを指定して開く場合のみ任意入力）
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={8}
                  data-testid="login-tenant-code-input"
                  placeholder="例: 482915（空欄で自動判定）"
                  value={tenantCodeInput}
                  onChange={(e) => setTenantCodeInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleLogin}
                className="w-full min-h-[44px] leading-snug rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 px-4 py-3 text-sm font-bold text-white shadow transition"
              >
                {t("login.googleBtn")}
              </button>
              <button
                type="button"
                disabled={loading}
                data-testid="login-microsoft-btn"
                onClick={handleMicrosoftLogin}
                className="w-full min-h-[44px] leading-snug rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 px-4 py-2.5 text-xs font-bold text-slate-800 dark:text-slate-100 shadow-xs transition"
              >
                Microsoftアカウントでログイン（チーム以上）
              </button>
            </div>

            {showDevLogin && (
              <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-2.5">
                <div className="text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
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
        )}
      </main>
    </div>
  );
}
