"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Box,
  Building2,
  CheckSquare,
  MonitorSmartphone,
  Plus,
  ShieldCheck,
  X,
} from "lucide-react";
import { useAppPreferences } from "@/components/AppPreferencesProvider";

export interface NavUserSummary {
  displayName: string;
  email: string;
  tenantName: string;
  tenantCode: string;
  planType: string;
  systemRole: string;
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
    | "admin"
    | "settings"
    | "device-settings"
    | "manual";
}) {
  const { t } = useAppPreferences();
  const router = useRouter();
  const [workspaces, setWorkspaces] = useState<WorkspaceOption[]>([]);
  const [currentRole, setCurrentRole] = useState<"OWNER" | "ADMIN" | "MEMBER">(
    "MEMBER"
  );
  const [switching, setSwitching] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newWsName, setNewWsName] = useState("");
  const [creatingWs, setCreatingWs] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch("/api/workspaces")
      .then(async (res) => {
        if (!active || !res.ok) return;
        const data = (await res.json()) as {
          currentRole?: "OWNER" | "ADMIN" | "MEMBER";
          workspaces?: WorkspaceOption[];
        };
        if (data.currentRole) setCurrentRole(data.currentRole);
        if (Array.isArray(data.workspaces)) setWorkspaces(data.workspaces);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user.tenantCode]);

  const currentWs = workspaces.find((w) => w.isCurrent);
  const canManageContract =
    currentRole === "OWNER" || currentRole === "ADMIN";
  const isCorpAdmin =
    currentWs?.tenantType === "CORPORATE" && canManageContract;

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
    <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
      {user.impersonatedByUserId && (
        <div className="bg-amber-600 text-white px-4 py-1.5 text-xs flex items-center justify-between">
          <span>
            システム管理者による代理ログイン中: {user.tenantName} (
            {user.tenantCode}) / {user.displayName} ({user.email})
          </span>
          <button
            type="button"
            onClick={handleStopImpersonate}
            className="rounded bg-white px-2.5 py-0.5 text-amber-800 font-semibold hover:bg-amber-50"
          >
            代理ログイン終了
          </button>
        </div>
      )}
      <div className="mx-auto max-w-[1440px] px-3 py-2 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2">
        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2.5 min-w-0">
          <Link href="/projects" className="flex items-center gap-2 shrink-0 whitespace-nowrap">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-white font-bold text-xs">
              FC
            </span>
            <div>
              <div className="font-bold text-sm leading-tight text-slate-900 dark:text-white">
                {t("app.title")}
              </div>
              <div className="text-[10px] leading-tight text-slate-500 dark:text-slate-400">
                ID: {currentWs ? currentWs.tenantNumber : user.tenantCode}
              </div>
            </div>
          </Link>

          <nav className="flex flex-wrap lg:flex-nowrap items-center gap-0.5 text-xs whitespace-nowrap">
            <Link
              href="/projects"
              className={`rounded-md px-2 py-1.5 font-medium transition whitespace-nowrap ${
                activeRoute === "projects"
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              {t("nav.projects")}
            </Link>
            <Link
              href="/tasks"
              title="タスク一覧"
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 font-medium transition whitespace-nowrap ${
                activeRoute === "tasks"
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <CheckSquare className="h-3.5 w-3.5 shrink-0" />
              <span>タスク</span>
            </Link>
            <Link
              href="/clash-check"
              title="2.5D干渉チェック"
              data-testid="nav-clash-check"
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 font-medium transition whitespace-nowrap ${
                activeRoute === "clash-check"
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <Box className="h-3.5 w-3.5 shrink-0" />
              <span>干渉チェック</span>
            </Link>
            {isCorpAdmin && (
              <Link
                href="/admin"
                data-testid="nav-admin"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 font-bold transition whitespace-nowrap ${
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
              className={`rounded-md px-2 py-1.5 font-medium transition whitespace-nowrap ${
                activeRoute === "settings"
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              {canManageContract ? t("nav.settings") : "個人設定"}
            </Link>
            <Link
              href="/device-settings"
              data-testid="nav-device-settings"
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 font-medium transition whitespace-nowrap ${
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
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 font-medium transition whitespace-nowrap ${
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

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1">
            {workspaces.length > 0 && (
              <>
                <Building2 className="h-3.5 w-3.5 text-slate-400 hidden xl:block shrink-0" />
                <select
                  aria-label="ワークスペース切替"
                  data-testid="workspace-switcher-select"
                  disabled={switching}
                  value={currentWs?.tenantId || ""}
                  onChange={(e) => void handleSwitchWorkspace(e.target.value)}
                  className="max-w-[150px] xl:max-w-[190px] truncate rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-xs font-semibold text-slate-800 dark:text-slate-100"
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
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-blue-50 hover:border-blue-400 hover:text-blue-700 dark:hover:bg-slate-700 transition"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="hidden sm:block text-right text-xs max-w-[110px] truncate font-semibold text-slate-800 dark:text-slate-100">
            {user.displayName}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="shrink-0 whitespace-nowrap rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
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
    </header>
  );
}
