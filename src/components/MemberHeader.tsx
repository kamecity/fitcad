"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Building2,
  Check,
  CheckSquare,
  FolderOpen,
  MonitorSmartphone,
  Plus,
  Settings,
  Share2,
  ShieldCheck,
  User,
  X,
} from "lucide-react";
import { useAppPreferences } from "@/components/AppPreferencesProvider";
import { FONT_SIZE_OPTIONS, type UiFontSizePercent } from "@/lib/font-size";

export interface NavUserSummary {
  displayName: string;
  email: string;
  tenantName: string;
  tenantCode: string;
  planType: string;
  systemRole: string;
  appRole?: "editor" | "viewer" | "admin";
  impersonatedByUserId?: string | null;
}

interface WorkspaceOption {
  tenantId: string;
  tenantName: string;
  tenantCode: string;
  tenantNumber: string;
  tenantType: "PERSONAL" | "CORPORATE";
  planCode: string;
  role: "OWNER" | "ADMIN" | "MEMBER";
  isCurrent: boolean;
}

export function MemberHeader({
  user,
  activeRoute,
}: {
  user: NavUserSummary;
  activeRoute:
    | "projects"
    | "tasks"
    | "clash-check"
    | "shares"
    | "admin"
    | "settings"
    | "device-settings"
    | "manual";
}) {
  const { t, fontSizePercent, setFontSizePercent } = useAppPreferences();
  const router = useRouter();
  const [workspaces, setWorkspaces] = useState<WorkspaceOption[]>([]);
  const [currentRole, setCurrentRole] = useState<"OWNER" | "ADMIN" | "MEMBER">(
    "MEMBER"
  );
  const [fetchedAppRole, setFetchedAppRole] = useState<"editor" | "viewer" | "admin">(
    user.appRole || "editor"
  );
  const [shareManagementAllowed, setShareManagementAllowed] = useState<boolean>(false);
  const [switching, setSwitching] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newWsName, setNewWsName] = useState("");
  const [creatingWs, setCreatingWs] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [personalSettingsOpen, setPersonalSettingsOpen] = useState(false);
  const [fontSizeSavedNotice, setFontSizeSavedNotice] = useState(false);

  useEffect(() => {
    if (!personalSettingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPersonalSettingsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [personalSettingsOpen]);

  const handleSelectFontSize = (percent: UiFontSizePercent) => {
    setFontSizePercent(percent);
    setFontSizeSavedNotice(true);
    window.setTimeout(() => {
      setFontSizeSavedNotice(false);
    }, 1800);
  };

  useEffect(() => {
    let active = true;
    void fetch("/api/workspaces")
      .then(async (res) => {
        if (!active || !res.ok) return;
        const data = (await res.json()) as {
          currentRole?: "OWNER" | "ADMIN" | "MEMBER";
          currentAppRole?: "editor" | "viewer" | "admin";
          shareManagementAllowed?: boolean;
          workspaces?: WorkspaceOption[];
        };
        if (data.currentRole) setCurrentRole(data.currentRole);
        if (data.currentAppRole) setFetchedAppRole(data.currentAppRole);
        if (typeof data.shareManagementAllowed === "boolean") {
          setShareManagementAllowed(data.shareManagementAllowed);
        }
        if (Array.isArray(data.workspaces)) setWorkspaces(data.workspaces);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user.tenantCode]);

  const currentWs = workspaces.find((w) => w.isCurrent);
  const effectiveAppRole = user.appRole || fetchedAppRole;
  const isAdminOnly = effectiveAppRole === "admin";
  const canManageContract =
    isAdminOnly || currentRole === "OWNER" || currentRole === "ADMIN";
  const isCorpAdmin =
    isAdminOnly ||
    (currentWs?.tenantType === "CORPORATE" && canManageContract);

  const handleSwitchWorkspace = async (nextTenantId: string) => {
    if (nextTenantId === "__CREATE_NEW__") {
      setCreateError(null);
      setNewWsName("");
      setCreateOpen(true);
      return;
    }
    if (!nextTenantId || switching) return;
    setSwitching(true);
    try {
      const res = await fetch("/api/workspaces/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId: nextTenantId }),
      });
      if (res.ok) {
        router.push("/projects");
        router.refresh();
      }
    } finally {
      setSwitching(false);
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newWsName.trim();
    if (!trimmed) {
      setCreateError("ワークスペース名を入力してください。");
      return;
    }
    setCreatingWs(true);
    setCreateError(null);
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
        setCreateError(data.error || "ワークスペースの作成に失敗しました。");
        return;
      }
      setCreateOpen(false);
      setNewWsName("");
      router.push("/projects");
      router.refresh();
    } catch {
      setCreateError("ワークスペースの作成に失敗しました。");
    } finally {
      setCreatingWs(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  const handleStopImpersonate = async () => {
    const res = await fetch("/api/sysadmin/stop-impersonate", {
      method: "POST",
    });
    if (res.ok) {
      router.push("/sysadmin");
      router.refresh();
    }
  };

  return (
    <header className="overflow-x-clip border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
      {user.impersonatedByUserId && (
        <div className="bg-amber-600 text-white px-3 sm:px-4 py-1.5 text-xs flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0 break-words">
            システム管理者による代理ログイン中: {user.tenantName} (
            {user.tenantCode}) / {user.displayName} ({user.email})
          </span>
          <button
            type="button"
            onClick={handleStopImpersonate}
            className="rounded bg-white px-2.5 py-1 text-amber-800 font-semibold hover:bg-amber-50 whitespace-nowrap shrink-0"
          >
            代理ログイン終了
          </button>
        </div>
      )}
      <div className="w-full px-3 sm:px-4 py-2 flex flex-wrap 2xl:flex-nowrap items-center justify-between gap-2 min-w-0">
        <div className="contents lg:flex lg:flex-wrap xl:flex-nowrap lg:items-center lg:gap-2 min-w-0">
          <Link href={isAdminOnly ? "/admin" : "/projects"} className="flex items-center gap-2 shrink-0 whitespace-nowrap">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-white font-bold text-xs shrink-0">
              FC
            </span>
            <div className="font-bold text-sm leading-tight text-slate-900 dark:text-white">
              {t("app.title")}
            </div>
          </Link>

          <nav
            aria-label="アプリナビゲーション"
            className="order-3 w-full lg:order-none lg:w-auto flex flex-nowrap lg:flex-wrap xl:flex-nowrap items-center gap-1 lg:gap-0.5 overflow-x-auto fitcad-table-scroll pt-1.5 lg:pt-0 border-t border-slate-100 dark:border-slate-800 lg:border-t-0 text-xs whitespace-nowrap"
          >
            {!isAdminOnly && (
              <>
                <Link
                  href="/projects"
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-2 lg:px-2 lg:py-1.5 min-h-[36px] lg:min-h-0 shrink-0 font-medium transition whitespace-nowrap ${
                    activeRoute === "projects"
                      ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                      : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                  <span>{t("nav.projects")}</span>
                </Link>
                <Link
                  href="/tasks"
                  title="タスク一覧"
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-2 lg:px-2 lg:py-1.5 min-h-[36px] lg:min-h-0 shrink-0 font-medium transition whitespace-nowrap ${
                    activeRoute === "tasks"
                      ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                      : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  <CheckSquare className="h-3.5 w-3.5 shrink-0" />
                  <span>タスク</span>
                </Link>
              </>
            )}
            {shareManagementAllowed && (
              <Link
                href="/shares"
                data-testid="nav-shares"
                title={t("nav.shares")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-2 lg:px-2 lg:py-1.5 min-h-[36px] lg:min-h-0 shrink-0 font-medium transition whitespace-nowrap ${
                  activeRoute === "shares"
                    ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <Share2 className="h-3.5 w-3.5 shrink-0" />
                <span>{t("nav.shares")}</span>
              </Link>
            )}
            {isCorpAdmin && (
              <Link
                href="/admin"
                data-testid="nav-admin"
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-2 lg:px-2 lg:py-1.5 min-h-[36px] lg:min-h-0 shrink-0 font-bold transition whitespace-nowrap ${
                  activeRoute === "admin"
                    ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
                    : "text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50/70 dark:hover:bg-slate-800"
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span>管理画面</span>
              </Link>
            )}
            <Link
              href="/settings"
              data-testid="nav-settings"
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-2 lg:px-2 lg:py-1.5 min-h-[36px] lg:min-h-0 shrink-0 font-medium transition whitespace-nowrap ${
                activeRoute === "settings"
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <Settings className="h-3.5 w-3.5 shrink-0" />
              <span>{canManageContract ? t("nav.settings") : "個人設定"}</span>
            </Link>
            <Link
              href="/device-settings"
              data-testid="nav-device-settings"
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-2 lg:px-2 lg:py-1.5 min-h-[36px] lg:min-h-0 shrink-0 font-medium transition whitespace-nowrap ${
                activeRoute === "device-settings"
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <MonitorSmartphone className="h-3.5 w-3.5 shrink-0" />
              <span>端末設定</span>
            </Link>
            <Link
              href="/manual"
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-2 lg:px-2 lg:py-1.5 min-h-[36px] lg:min-h-0 shrink-0 font-medium transition whitespace-nowrap ${
                activeRoute === "manual"
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span>{t("nav.manual")}</span>
            </Link>
          </nav>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 min-w-0 ml-auto max-w-full">
          <div className="flex items-center gap-1 min-w-0">
            {workspaces.length > 0 && (
              <>
                <Building2 className="h-3.5 w-3.5 text-slate-400 hidden xl:block shrink-0" />
                <select
                  aria-label="ワークスペース切替"
                  data-testid="workspace-switcher-select"
                  disabled={switching}
                  value={currentWs?.tenantId || ""}
                  onChange={(e) => void handleSwitchWorkspace(e.target.value)}
                  className="max-w-[7rem] sm:max-w-[10.5rem] xl:max-w-[12rem] min-w-0 truncate rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 sm:py-1 text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  {workspaces.map((ws) => (
                    <option key={ws.tenantId} value={ws.tenantId}>
                      {ws.tenantName} ({ws.tenantNumber})
                    </option>
                  ))}
                  <option value="__CREATE_NEW__">
                    + 新しいワークスペースを作成
                  </option>
                </select>
              </>
            )}
            <button
              type="button"
              data-testid="open-create-workspace-btn"
              title="新しいワークスペースを作成"
              aria-label="新しいワークスペースを作成"
              onClick={() => {
                setCreateError(null);
                setNewWsName("");
                setCreateOpen(true);
              }}
              className="inline-flex h-8 w-8 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-blue-50 hover:border-blue-400 hover:text-blue-700 dark:hover:bg-slate-700 transition"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            data-testid="account-personal-settings-btn"
            title="個人設定を開く"
            aria-label="個人設定を開く"
            onClick={() => {
              setFontSizeSavedNotice(false);
              setPersonalSettingsOpen(true);
            }}
            className="inline-flex items-center gap-1.5 max-w-[9.5rem] min-h-[34px] shrink-0 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-blue-50 hover:border-blue-300 dark:hover:bg-slate-800 px-2 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 transition whitespace-nowrap"
          >
            <User className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
            <span className="truncate hidden sm:inline">{user.displayName}</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="min-h-[34px] shrink-0 whitespace-nowrap rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {t("nav.logout")}
          </button>
        </div>
      </div>

      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-workspace-modal-title"
          onClick={() => {
            if (!creatingWs) setCreateOpen(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="create-workspace-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  新しいワークスペースを作成
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  同じ Google アカウントに自分用の新しいワークスペースを追加して切り替えます（初期プラン: 無料トライアル / 最大ユーザー数: 2）。
                </p>
              </div>
              <button
                type="button"
                aria-label="閉じる"
                disabled={creatingWs}
                onClick={() => setCreateOpen(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createError && (
              <div className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/60 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {createError}
              </div>
            )}

            <form
              onSubmit={(e) => void handleCreateWorkspace(e)}
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="create-workspace-name-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1"
                >
                  ワークスペース名
                </label>
                <input
                  id="create-workspace-name-input"
                  data-testid="create-workspace-name-input"
                  type="text"
                  required
                  maxLength={120}
                  autoFocus
                  value={newWsName}
                  onChange={(e) => setNewWsName(e.target.value)}
                  placeholder="例: 個人検証用 / ○○現場チーム"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={creatingWs}
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  disabled={creatingWs}
                  data-testid="submit-create-workspace-btn"
                  className="rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 px-4 py-2 text-xs font-bold text-white"
                >
                  {creatingWs ? "作成中..." : "作成して切り替える"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {personalSettingsOpen && (
        <div
          data-testid="personal-settings-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="personal-settings-modal-title"
          onClick={() => setPersonalSettingsOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2
                  id="personal-settings-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  個人設定
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {user.displayName} ({user.email})
                </p>
              </div>
              <button
                type="button"
                aria-label="閉じる"
                onClick={() => setPersonalSettingsOpen(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    文字サイズ
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    画面全体の文字サイズを5段階で変更できます（標準が最小基準です）。
                  </p>
                </div>
                {fontSizeSavedNotice && (
                  <span
                    data-testid="font-size-saved-notice"
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 shrink-0"
                  >
                    <Check className="h-3 w-3" />
                    <span>保存済み</span>
                  </span>
                )}
              </div>

              <div
                className="grid grid-cols-2 sm:grid-cols-5 gap-1.5"
                role="group"
                aria-label="文字サイズ選択"
              >
                {FONT_SIZE_OPTIONS.map((opt) => {
                  const selected = fontSizePercent === opt.percent;
                  return (
                    <button
                      key={opt.percent}
                      type="button"
                      data-testid={`font-size-option-${opt.percent}`}
                      aria-pressed={selected}
                      onClick={() => handleSelectFontSize(opt.percent)}
                      className={`rounded-xl border px-2 py-2.5 text-center transition ${
                        selected
                          ? "border-blue-600 bg-blue-600 text-white shadow-sm"
                          : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 hover:border-blue-400 hover:bg-blue-50/70 dark:hover:bg-slate-800"
                      }`}
                    >
                      <div className="text-xs font-bold leading-tight whitespace-nowrap">
                        {opt.label}
                      </div>
                      <div
                        className={`text-xs font-mono mt-0.5 ${
                          selected ? "text-blue-100" : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {opt.percent}%
                      </div>
                    </button>
                  );
                })}
              </div>

              <div
                data-testid="font-size-preview"
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    プレビュー
                  </span>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    現在：{fontSizePercent}%
                  </span>
                </div>
                <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                  ファイル一覧
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  建築現場の施工図や3Dモデルの表示文字を読みやすいサイズに調整できます。
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="inline-flex items-center rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    図面取込
                  </span>
                  <span className="inline-flex items-center rounded-md bg-blue-600 px-3 py-1 text-xs font-bold text-white">
                    モデル編集
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <Link
                href="/device-settings"
                onClick={() => setPersonalSettingsOpen(false)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                <MonitorSmartphone className="h-3.5 w-3.5" />
                <span>端末設定へ</span>
              </Link>
              <button
                type="button"
                onClick={() => setPersonalSettingsOpen(false)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
