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
  ShieldCheck,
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
    | "manual"
    | "sysadmin";
}) {
  const { t } = useAppPreferences();
  const router = useRouter();
  const [workspaces, setWorkspaces] = useState<WorkspaceOption[]>([]);
  const [currentRole, setCurrentRole] = useState<"OWNER" | "ADMIN" | "MEMBER">(
    "OWNER"
  );
  const [switching, setSwitching] = useState(false);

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
  const isCorpAdmin =
    currentWs?.tenantType === "CORPORATE" &&
    (currentRole === "OWNER" || currentRole === "ADMIN");

  const handleSwitchWorkspace = async (nextTenantId: string) => {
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
      <div className="mx-auto max-w-7xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <Link href="/projects" className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white font-bold text-sm">
              FC
            </span>
            <div>
              <div className="font-bold text-base leading-tight text-slate-900 dark:text-white">
                {t("app.title")}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                ID: {currentWs ? currentWs.tenantNumber : user.tenantCode} (
                {currentWs ? currentWs.planCode : user.planType})
              </div>
            </div>
          </Link>

          <nav className="flex flex-wrap items-center gap-1 text-sm">
            <Link
              href="/projects"
              className={`rounded-md px-3 py-1.5 font-medium transition ${
                activeRoute === "projects"
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              {t("nav.projects")}
            </Link>
            <Link
              href="/tasks"
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
                activeRoute === "tasks"
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <CheckSquare className="h-3.5 w-3.5" />
              <span>タスク一覧</span>
            </Link>
            <Link
              href="/clash-check"
              data-testid="nav-clash-check"
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
                activeRoute === "clash-check"
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <Box className="h-3.5 w-3.5" />
              <span>2.5D干渉チェック</span>
            </Link>
            {isCorpAdmin && (
              <Link
                href="/admin"
                data-testid="nav-admin"
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-bold transition ${
                  activeRoute === "admin"
                    ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
                    : "text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50/70 dark:hover:bg-slate-800"
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>管理画面</span>
              </Link>
            )}
            <Link
              href="/settings"
              data-testid="nav-settings"
              className={`rounded-md px-3 py-1.5 font-medium transition ${
                activeRoute === "settings"
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              {t("nav.settings")}
            </Link>
            <Link
              href="/device-settings"
              data-testid="nav-device-settings"
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
                activeRoute === "device-settings"
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <MonitorSmartphone className="h-3.5 w-3.5" />
              <span>端末設定</span>
            </Link>
            <Link
              href="/manual"
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
                activeRoute === "manual"
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>{t("nav.manual")}</span>
            </Link>
            {user.systemRole === "SYSADMIN" &&
              user.email.trim().toLowerCase() === "ryosuke.kamei@gmail.com" && (
              <Link
                href="/sysadmin"
                className={`rounded-md px-3 py-1.5 font-medium transition ${
                  activeRoute === "sysadmin"
                    ? "bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300"
                    : "text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-slate-800"
                }`}
              >
                {t("nav.sysadmin")}
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          {workspaces.length > 0 && (
            <div className="flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5 text-slate-400 hidden sm:block" />
              <select
                aria-label="ワークスペース切替"
                data-testid="workspace-switcher-select"
                disabled={switching}
                value={currentWs?.tenantId || ""}
                onChange={(e) => void handleSwitchWorkspace(e.target.value)}
                className="max-w-[220px] rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-xs font-semibold text-slate-800 dark:text-slate-100"
              >
                {workspaces.map((ws) => (
                  <option key={ws.tenantId} value={ws.tenantId}>
                    [{ws.tenantType === "CORPORATE" ? "法人" : "個人"}]{" "}
                    {ws.tenantName} ({ws.tenantNumber})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="hidden sm:block text-right text-xs">
            <div className="font-semibold text-slate-800 dark:text-slate-100">
              {user.displayName}
            </div>
            <div className="text-slate-500 dark:text-slate-400">
              {user.tenantName}
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-md border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {t("nav.logout")}
          </button>
        </div>
      </div>
    </header>
  );
}
