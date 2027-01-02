"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  CreditCard,
  Link2,
  ShieldCheck,
  Trash2,
  UserMinus,
  Users,
} from "lucide-react";
import { MemberHeader, type NavUserSummary } from "@/components/MemberHeader";
import { SharePolicySection } from "@/components/SharePolicySection";
import type { EffectiveQuotaSummary } from "@/lib/quota";
import type {
  AppMemberRole,
  ClientPlanEntitlements,
  TenantAuditLogEntry,
} from "@/lib/plan-entitlements";
import {
  getTenantFacingPlanDisplay,
  PAID_PLANS_COMING_SOON,
  SELF_SERVICE_SUPPORT_POLICY_TEXT,
} from "@/lib/plans";

interface MemberRow {
  membershipId: string;
  userId: string;
  email: string;
  displayName: string;
  role: "OWNER" | "ADMIN" | "MEMBER";
  appRole?: AppMemberRole;
  allocatedMaxFiles?: number | null;
  usedDrawings2d?: number;
  usedModels3d?: number;
  usedFileCount?: number;
  status: "ACTIVE" | "INVITED" | "REVOKED";
  lastLoginAt: string | null;
  isSuspended: boolean;
  usedDrawingCount: number;
  usedDbMb: number;
}

interface InvitationRow {
  id: string;
  token: string;
  inviteUrl: string;
  email: string | null;
  role: "OWNER" | "ADMIN" | "MEMBER";
  maxUses: number;
  usedCount: number;
  expiresAt: string | null;
  isActive: boolean;
  createdByName: string;
}

export function AdminClient({
  navUser,
  currentRole,
  currentAppRole = "editor",
  planEntitlements: initialPlanEntitlements,
  tenant,
  quota,
}: {
  navUser: NavUserSummary;
  currentRole: "OWNER" | "ADMIN";
  currentAppRole?: AppMemberRole;
  planEntitlements?: ClientPlanEntitlements;
  tenant: {
    id: string;
    name: string;
    tenantNumber: string;
    tenantCode: string;
    planCode: string;
    seatLimit: number;
    storageLimitMb: number;
    clashCheckMonthlyLimit: number | null;
    stripeStatus: string;
    stripeCustomerId: string | null;
    stripeSubscriptionId: string | null;
    currentPeriodEnd: string | null;
    defaultLanguage: string;
  };
  quota: EffectiveQuotaSummary;
}) {
  const router = useRouter();
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [planEntitlements, setPlanEntitlements] =
    useState<ClientPlanEntitlements | null>(initialPlanEntitlements || null);
  const [auditLogs, setAuditLogs] = useState<TenantAuditLogEntry[]>([]);
  const [auditRetentionDays, setAuditRetentionDays] = useState<number>(365);
  const [auditCategory, setAuditCategory] = useState<
    "all" | "auth" | "members" | "files" | "security"
  >("all");
  const [auditSearch, setAuditSearch] = useState("");
  const [quotaDrafts, setQuotaDrafts] = useState<Record<string, string>>({});
  const [projectLimits, setProjectLimits] = useState<
    Array<{ id: string; name: string; isDefaultWork: boolean; usedFileCount: number; fileLimit: number | null }>
  >([]);
  const [projectLimitDrafts, setProjectLimitDrafts] = useState<Record<string, string>>({});
  const [activeSeatCount, setActiveSeatCount] = useState(
    quota.billableSeatCount
  );
  const [seatInput, setSeatInput] = useState(String(tenant.seatLimit));
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [invEmail, setInvEmail] = useState("");
  const [invRole, setInvRole] = useState<"MEMBER" | "ADMIN">("MEMBER");
  const [invMaxUses, setInvMaxUses] = useState("10");
  const [invDays, setInvDays] = useState("7");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [tenantNameInput, setTenantNameInput] = useState(tenant.name);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const tenantPlanView = getTenantFacingPlanDisplay(tenant.planCode);

  const loadData = useCallback(async () => {
    const [mRes, iRes, pRes] = await Promise.all([
      fetch("/api/admin/members"),
      fetch("/api/admin/invitations"),
      fetch("/api/admin/project-limits"),
    ]);
    if (mRes.ok) {
      const mJson = (await mRes.json()) as {
        activeSeatCount: number;
        planEntitlements?: ClientPlanEntitlements;
        members: MemberRow[];
      };
      const rows = mJson.members || [];
      setMembers(rows);
      setActiveSeatCount(mJson.activeSeatCount);
      if (mJson.planEntitlements) {
        setPlanEntitlements(mJson.planEntitlements);
      }
      const nextDrafts: Record<string, string> = {};
      for (const r of rows) {
        nextDrafts[r.membershipId] =
          typeof r.allocatedMaxFiles === "number" && r.allocatedMaxFiles > 0
            ? String(r.allocatedMaxFiles)
            : "";
      }
      setQuotaDrafts(nextDrafts);
      if (mJson.planEntitlements?.auditLogAllowed) {
        const aRes = await fetch("/api/admin/audit-logs");
        if (aRes.ok) {
          const aJson = (await aRes.json()) as {
            logs?: TenantAuditLogEntry[];
            retentionDays?: number;
          };
          setAuditLogs(aJson.logs || []);
          if (typeof aJson.retentionDays === "number") {
            setAuditRetentionDays(aJson.retentionDays);
          }
        }
      }
    }
    if (iRes.ok) {
      const iJson = (await iRes.json()) as { invitations: InvitationRow[] };
      setInvitations(iJson.invitations || []);
    }
    if (pRes.ok) {
      const pJson = (await pRes.json()) as {
        projects?: Array<{
          id: string;
          name: string;
          isDefaultWork: boolean;
          usedFileCount: number;
          fileLimit: number | null;
        }>;
      };
      const prows = pJson.projects || [];
      setProjectLimits(prows);
      const nextPDrafts: Record<string, string> = {};
      for (const p of prows) {
        nextPDrafts[p.id] =
          typeof p.fileLimit === "number" && p.fileLimit > 0
            ? String(p.fileLimit)
            : "";
      }
      setProjectLimitDrafts(nextPDrafts);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const handleSaveCompanyName = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/settings/tenant", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: tenantNameInput,
          defaultLanguage: tenant.defaultLanguage,
        }),
      });
      if (res.ok) {
        setMsg("法人名称を更新しました。");
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleStartCheckout = async (
    billingInterval: "monthly" | "annual",
    paymentMethod: "card" | "bank_transfer"
  ) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planCode: "CORP_STANDARD",
          billingInterval,
          paymentMethod,
          seatCount: Math.max(1, Number(seatInput) || tenant.seatLimit),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        checkoutUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.checkoutUrl) {
        setMsg(data.error || "決済画面の起動に失敗しました。");
        return;
      }
      window.location.href = data.checkoutUrl;
    } finally {
      setBusy(false);
    }
  };

  const handleOpenPortal = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const data = (await res.json()) as { portalUrl?: string; error?: string };
      if (!res.ok || !data.portalUrl) {
        setMsg(data.error || "請求管理ポータルの起動に失敗しました。");
        return;
      }
      window.location.href = data.portalUrl;
    } finally {
      setBusy(false);
    }
  };

  const handleToggleCancel = async (resume: boolean) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/billing/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resume }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      setMsg(
        res.ok ? data.message || "更新しました。" : data.error || "失敗しました。"
      );
      if (res.ok) router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateSeats = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/billing/seats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seatLimit: Number(seatInput) }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      setMsg(
        res.ok
          ? data.message || "シート数を更新しました。"
          : data.error || "更新に失敗しました。"
      );
      if (res.ok) {
        await loadData();
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCreateInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: invEmail.trim() || undefined,
          role: invRole,
          maxUses: Number(invMaxUses) || 10,
          expiresInDays: Number(invDays) || 7,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMsg(data.error || "招待リンクの発行に失敗しました。");
        return;
      }
      setInvEmail("");
      setMsg(
        "招待リンクを発行しました。個人Googleアカウント（@gmail.com等）でも参加できます。"
      );
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivateInvitation = async (id: string) => {
    await fetch(`/api/admin/invitations/${id}`, { method: "DELETE" });
    await loadData();
  };

  const handleUpdateMember = async (
    membershipId: string,
    patch: {
      role?: "OWNER" | "ADMIN" | "MEMBER";
      appRole?: AppMemberRole;
      allocatedMaxFiles?: number | null;
      status?: "ACTIVE" | "REVOKED";
    }
  ) => {
    setMsg(null);
    const res = await fetch(`/api/admin/members/${membershipId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setMsg(data.error || "メンバー更新に失敗しました。");
      return;
    }
    setMsg(
      patch.status === "REVOKED"
        ? "メンバーのアクセス権を停止しました。作成済みのファイルとコメントはワークスペース内に保持されます。"
        : "メンバー設定を更新しました。"
    );
    await loadData();
  };

  const handleForceLogout = async (m: MemberRow) => {
    if (!window.confirm(`${m.displayName} を強制ログアウトしますか？`)) return;
    setMsg(null);
    const res = await fetch(`/api/admin/members/${m.membershipId}/force-logout`, {
      method: "POST",
    });
    const data = (await res.json().catch(() => ({}))) as {
      message?: string;
      error?: string;
    };
    setMsg(res.ok ? data.message || "強制ログアウトしました。" : data.error || "失敗しました。");
    if (res.ok) await loadData();
  };

  const handleToggleSuspend = async (m: MemberRow, suspended: boolean) => {
    const promptMsg = suspended
      ? `${m.displayName} を一時停止（凍結）しますか？データは削除されずログインのみ制限されます。`
      : `${m.displayName} の一時停止を解除しますか？`;
    if (!window.confirm(promptMsg)) return;
    setMsg(null);
    const res = await fetch(`/api/admin/members/${m.membershipId}/suspend`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ suspended }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      message?: string;
      error?: string;
    };
    setMsg(res.ok ? data.message || "更新しました。" : data.error || "失敗しました。");
    if (res.ok) await loadData();
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <MemberHeader user={navUser} activeRoute="admin" />

      <main className="mx-auto max-w-6xl px-3 sm:px-4 py-6 sm:py-8 space-y-6 sm:space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2">
              <ShieldCheck className="h-6 w-6 text-indigo-600 shrink-0" />
              <span>法人テナント管理画面</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 break-words">
              6桁テナント番号:{" "}
              <span className="font-mono font-bold">{tenant.tenantNumber}</span>{" "}
              （8桁識別コード: {tenant.tenantCode}） / あなたのロール:{" "}
              <span className="font-bold">{currentRole}</span>
            </p>
          </div>
          {msg && (
            <div className="rounded-lg bg-indigo-50 dark:bg-indigo-950 border border-indigo-200 dark:border-indigo-800 px-3.5 py-2 text-xs font-medium text-indigo-800 dark:text-indigo-200">
              {msg}
            </div>
          )}
        </div>

        {/* 1. Contract Plan, Seats & Stripe Billing */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-blue-600" />
                <span>契約プランとシート数および請求管理</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">{tenantPlanView.summary}</p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="rounded-full bg-blue-100 dark:bg-blue-950 px-3 py-1 font-bold text-blue-800 dark:text-blue-300">
                {tenantPlanView.displayName}
              </span>
              <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 font-mono font-semibold">
                Stripe: {tenant.stripeStatus}
              </span>
            </div>
          </div>

          <div className="grid sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3">
              <div className="text-slate-500">プラン / 編集シート</div>
              <div className="text-lg font-bold mt-1">
                {planEntitlements
                  ? `${planEntitlements.planLabel} (${activeSeatCount}/${planEntitlements.isUnlimitedOverride ? "無制限" : planEntitlements.editorSeats}名)`
                  : `${activeSeatCount} / ${tenant.seatLimit} 名`}
              </div>
              {currentAppRole === "admin" && (
                <div className="text-xs text-indigo-700 dark:text-indigo-300 mt-0.5 font-semibold">
                  管理専用ロール（図面と3D非閲覧）
                </div>
              )}
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3">
              <div className="text-slate-500">ファイル数（2Dと3D合算）</div>
              <div className="text-lg font-bold mt-1">
                {quota.tenantUsedFiles} /{" "}
                {quota.isUnlimitedOverride || quota.tenantMaxFiles === null
                  ? "無制限"
                  : `${quota.tenantMaxFiles.toLocaleString()}件`}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                2D図面 {quota.tenantUsedDrawings2d}件 / 3Dモデル {quota.tenantUsedModels3d}件
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3">
              <div className="text-slate-500">保管容量上限</div>
              <div className="text-lg font-bold mt-1">
                {(quota.tenantUsedDbBytes / (1024 * 1024)).toFixed(1)} /{" "}
                {quota.isUnlimitedOverride ? "無制限" : `${quota.storageLimitMb} MB`}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3">
              <div className="text-slate-500">今月の干渉チェック</div>
              <div className="text-lg font-bold mt-1">
                {quota.clashCheckUsedCount} /{" "}
                {quota.clashCheckMonthlyLimit === null
                  ? "無制限"
                  : `${quota.clashCheckMonthlyLimit} 回`}
              </div>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="space-y-2 text-xs">
              <label className="font-semibold block">法人名称（図面枠連動）</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={tenantNameInput}
                  onChange={(e) => setTenantNameInput(e.target.value)}
                  className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveCompanyName}
                  className="rounded-lg bg-slate-800 hover:bg-slate-700 text-white px-3.5 py-1.5 font-bold whitespace-nowrap shrink-0"
                >
                  保存
                </button>
              </div>

              <label className="font-semibold block pt-2">
                契約シート上限の変更
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  max={2000}
                  disabled={PAID_PLANS_COMING_SOON}
                  data-testid="admin-seat-input"
                  value={seatInput}
                  onChange={(e) => setSeatInput(e.target.value)}
                  className="w-28 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm disabled:opacity-50"
                />
                <button
                  type="button"
                  disabled={busy || PAID_PLANS_COMING_SOON}
                  data-testid="admin-seat-save-btn"
                  onClick={handleUpdateSeats}
                  className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-1.5 font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {PAID_PLANS_COMING_SOON ? "準備中" : "シート数を更新"}
                </button>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="font-semibold">プラン契約とお支払い管理</div>
              {tenantPlanView.isHiddenPlan ? (
                <div
                  data-testid="admin-hidden-plan-notice"
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 font-semibold text-slate-700 dark:text-slate-200"
                >
                  契約中プランでご利用中です。プラン変更やユーザー数調整が必要な場合はシステム管理者へお問い合わせください。
                </div>
              ) : PAID_PLANS_COMING_SOON ? (
                <div
                  data-testid="admin-paid-coming-soon-banner"
                  className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-3 font-semibold text-blue-900 dark:text-blue-200"
                >
                  有料プランは準備中です。新規プラン契約およびシート課金変更の受付を停止しております。
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {tenant.planCode !== "CORP_STANDARD" && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        data-testid="corp-checkout-card-btn"
                        onClick={() => void handleStartCheckout("monthly", "card")}
                        className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 font-bold"
                      >
                        法人Standardを契約（月額カード）
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        data-testid="corp-checkout-bank-btn"
                        onClick={() =>
                          void handleStartCheckout("annual", "bank_transfer")
                        }
                        className="rounded-lg border border-blue-600 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800 px-3.5 py-2 font-bold"
                      >
                        年額契約（銀行振込バーチャル口座 / カード）
                      </button>
                    </>
                  )}
                  {tenant.stripeCustomerId && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleOpenPortal}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      カード変更 / 領収書ダウンロード（Stripe Portal）
                    </button>
                  )}
                  {tenant.stripeSubscriptionId &&
                    tenant.stripeStatus !== "CANCEL_AT_PERIOD_END" &&
                    tenant.stripeStatus !== "CANCELED" && (
                      <button
                        type="button"
                        disabled={busy}
                        data-testid="corp-cancel-sub-btn"
                        onClick={() => void handleToggleCancel(false)}
                        className="rounded-lg border border-rose-300 text-rose-700 dark:text-rose-300 px-3.5 py-2 font-semibold hover:bg-rose-50 dark:hover:bg-rose-950"
                      >
                        解約する（期間満了まで利用継続）
                      </button>
                    )}
                  {tenant.stripeStatus === "CANCEL_AT_PERIOD_END" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleCancel(true)}
                      className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 font-bold"
                    >
                      解約予約を取り消す
                    </button>
                  )}
                </div>
              )}
              {tenant.currentPeriodEnd && (
                <div className="text-xs text-slate-500">
                  現在の契約期間満了日:{" "}
                  {new Date(tenant.currentPeriodEnd).toLocaleDateString("ja-JP")}
                  {tenant.stripeStatus === "CANCEL_AT_PERIOD_END" &&
                    "（満了日に自動で法人無料枠へ移行します）"}
                </div>
              )}
              <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-2.5 text-xs text-amber-800 dark:text-amber-200">
                {SELF_SERVICE_SUPPORT_POLICY_TEXT}
              </div>
            </div>
          </div>
        </section>

        {/* 2. Invitation Links */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <Link2 className="h-4 w-4 text-emerald-600" />
              <span>招待リンクの発行（個人Googleアカウント参加対応）</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              有効期限と最大参加人数を指定して招待URLを発行できます。社員や外注パートナー個人の @gmail.com アカウントでそのまま参加可能です。
            </p>
          </div>

          <form
            onSubmit={handleCreateInvitation}
            className="grid sm:grid-cols-5 gap-2.5 items-end text-xs"
          >
            <div className="sm:col-span-2">
              <label className="block font-medium mb-1">
                対象メールアドレス（空欄でリンク共有全員可）
              </label>
              <input
                type="email"
                placeholder="指定する場合のみ: partner@gmail.com"
                value={invEmail}
                onChange={(e) => setInvEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">付与ロール</label>
              <select
                value={invRole}
                onChange={(e) =>
                  setInvRole(e.target.value as "MEMBER" | "ADMIN")
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
              >
                <option value="MEMBER">MEMBER（一般メンバー）</option>
                <option value="ADMIN">ADMIN（法人管理者）</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block font-medium mb-1">最大人数</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={invMaxUses}
                  onChange={(e) => setInvMaxUses(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">有効日数</label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={invDays}
                  onChange={(e) => setInvDays(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              data-testid="issue-invite-link-btn"
              className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 font-bold"
            >
              招待リンクを発行
            </button>
          </form>

          {invitations.length > 0 && (
            <div className="overflow-x-auto fitcad-table-scroll">
              <table className="w-full min-w-[600px] text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500 whitespace-nowrap">
                    <th className="py-2 pr-3">招待URL</th>
                    <th className="py-2 pr-3">ロール / 制限</th>
                    <th className="py-2 pr-3">使用数</th>
                    <th className="py-2 pr-3">有効期限</th>
                    <th className="py-2 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {invitations.map((inv) => (
                    <tr key={inv.id} className={inv.isActive ? "" : "opacity-45"}>
                      <td className="py-2 pr-3 font-mono text-xs max-w-xs truncate">
                        {inv.inviteUrl}
                      </td>
                      <td className="py-2 pr-3">
                        <span className="font-bold">{inv.role}</span>
                        {inv.email && (
                          <span className="ml-1.5 text-slate-500">
                            ({inv.email})
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3">
                        {inv.usedCount} / {inv.maxUses}
                      </td>
                      <td className="py-2 pr-3">
                        {inv.expiresAt
                          ? new Date(inv.expiresAt).toLocaleDateString("ja-JP")
                          : "無期限"}
                      </td>
                      <td className="py-2 text-right space-x-1.5">
                        {inv.isActive && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(
                                  inv.inviteUrl
                                );
                                setCopiedId(inv.id);
                                setTimeout(() => setCopiedId(null), 1800);
                              }}
                              className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {copiedId === inv.id ? (
                                <Check className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              <span>コピー</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleDeactivateInvitation(inv.id)
                              }
                              className="inline-flex items-center gap-1 rounded border border-rose-300 text-rose-600 px-2 py-1 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>無効化</span>
                            </button>
                          </>
                        )}
                        {!inv.isActive && (
                          <span className="text-slate-400">無効済</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 3. Corporate Membership & Offboarding (REVOKED) */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <Users className="h-4 w-4 text-indigo-600" />
              <span>所属メンバー管理と退職や外注終了時の切り離し</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              「アクセス停止」を実行すると、相手の個人アカウントを削除せずに当法人データへのアクセスのみ即座に制限します（図面とコメント履歴は法人側に残ります）。
            </p>
          </div>

          <div className="overflow-x-auto fitcad-table-scroll">
            <table className="w-full min-w-[820px] text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500 whitespace-nowrap">
                  <th className="sticky left-0 z-10 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 py-2 pr-3 min-w-[160px]">氏名 / メール</th>
                  <th className="py-2 px-3">利用区分</th>
                  <th className="py-2 px-3">ロール</th>
                  <th className="py-2 px-3">個別ファイル上限</th>
                  <th className="py-2 px-3">状態</th>
                  <th className="py-2 px-3">最終ログイン</th>
                  <th className="py-2 pl-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {members.map((m) => (
                  <tr key={m.membershipId}>
                    <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 py-2.5 pr-3 min-w-[160px] max-w-[210px]">
                      <div className="font-semibold truncate">{m.displayName}</div>
                      <div className="text-slate-500 truncate">{m.email}</div>
                      <div className="text-xs text-slate-400 whitespace-nowrap">
                        作成済: {m.usedFileCount ?? m.usedDrawingCount}件（2D {m.usedDrawings2d ?? m.usedDrawingCount} / 3D {m.usedModels3d ?? 0}）
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <select
                        disabled={m.status !== "ACTIVE"}
                        value={m.appRole || "editor"}
                        data-testid={`member-approle-${m.userId}`}
                        onChange={(e) =>
                          void handleUpdateMember(m.membershipId, {
                            appRole: e.target.value as AppMemberRole,
                          })
                        }
                        className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                      >
                        <option value="editor">編集 (editor)</option>
                        <option
                          value="viewer"
                          disabled={Boolean(planEntitlements && !planEntitlements.viewerAllowed)}
                        >
                          閲覧 (viewer)
                        </option>
                        <option
                          value="admin"
                          disabled={Boolean(planEntitlements && planEntitlements.adminOnlyMax === 0)}
                        >
                          管理専用 (admin)
                        </option>
                      </select>
                    </td>
                    <td className="py-2.5 pr-3">
                      <select
                        disabled={
                          m.status !== "ACTIVE" ||
                          (currentRole !== "OWNER" && m.role === "OWNER")
                        }
                        value={m.role}
                        onChange={(e) =>
                          void handleUpdateMember(m.membershipId, {
                            role: e.target.value as
                              | "OWNER"
                              | "ADMIN"
                              | "MEMBER",
                          })
                        }
                        className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                      >
                        <option value="OWNER">OWNER</option>
                        <option value="ADMIN">ADMIN</option>
                        <option value="MEMBER">MEMBER</option>
                      </select>
                    </td>
                    <td className="py-2.5 pr-3">
                      {planEntitlements?.perUserQuotaAllowed ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={1}
                            placeholder="共有"
                            value={quotaDrafts[m.membershipId] ?? ""}
                            onChange={(e) =>
                              setQuotaDrafts((prev) => ({
                                ...prev,
                                [m.membershipId]: e.target.value,
                              }))
                            }
                            className="w-20 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
                          />
                          <button
                            type="button"
                            data-testid={`save-quota-${m.userId}`}
                            onClick={() => {
                              const raw = (quotaDrafts[m.membershipId] ?? "").trim();
                              void handleUpdateMember(m.membershipId, {
                                allocatedMaxFiles: raw ? Math.max(1, Math.floor(Number(raw))) : null,
                              });
                            }}
                            className="rounded border border-blue-300 dark:border-blue-800 px-2 py-1 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950"
                          >
                            保存
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-400">共有</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 font-bold ${
                          m.isSuspended
                            ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                            : m.status === "ACTIVE"
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                              : "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                        }`}
                      >
                        {m.isSuspended
                          ? "一時停止"
                          : m.status === "ACTIVE"
                            ? "有効"
                            : m.status === "INVITED"
                              ? "招待中"
                              : "利用停止"}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                      {m.lastLoginAt
                        ? new Date(m.lastLoginAt).toLocaleString("ja-JP")
                        : "-"}
                    </td>
                    <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                      {planEntitlements?.forceLogoutFreezeAllowed &&
                        m.status === "ACTIVE" && (
                          <>
                            <button
                              type="button"
                              data-testid={`force-logout-${m.userId}`}
                              onClick={() => void handleForceLogout(m)}
                              className="inline-flex items-center min-h-[32px] whitespace-nowrap rounded border border-amber-400 text-amber-800 dark:text-amber-300 px-2.5 py-1 font-semibold hover:bg-amber-50 dark:hover:bg-amber-950"
                            >
                              強制ログアウト
                            </button>
                            <button
                              type="button"
                              data-testid={`suspend-member-${m.userId}`}
                              onClick={() =>
                                void handleToggleSuspend(m, !m.isSuspended)
                              }
                              className="inline-flex items-center min-h-[32px] whitespace-nowrap rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {m.isSuspended ? "再開" : "一時停止"}
                            </button>
                          </>
                        )}
                      {m.status === "ACTIVE" ? (
                        <button
                          type="button"
                          data-testid={`revoke-member-${m.userId}`}
                          onClick={() =>
                            void handleUpdateMember(m.membershipId, {
                              status: "REVOKED",
                            })
                          }
                          className="inline-flex items-center gap-1 min-h-[32px] whitespace-nowrap rounded border border-rose-300 text-rose-700 dark:text-rose-300 px-2.5 py-1 font-semibold hover:bg-rose-50 dark:hover:bg-rose-950"
                        >
                          <UserMinus className="h-3 w-3 shrink-0" />
                          <span>アクセス停止</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            void handleUpdateMember(m.membershipId, {
                              status: "ACTIVE",
                            })
                          }
                          className="min-h-[32px] whitespace-nowrap rounded border border-emerald-400 text-emerald-700 px-2.5 py-1 font-semibold hover:bg-emerald-50"
                        >
                          再有効化
                        </button>
                      )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 4. Project File Limits (Team / Pro plan) */}
        <section
          data-testid="admin-project-limits-section"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold">プロジェクト別ファイル上限管理</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                空欄の場合は上限なし（全体枠を共有）です。個人別上限、プロジェクト別上限、全体上限のうち最も厳しい上限で新規作成を停止します。
              </p>
            </div>
            {!planEntitlements?.perProjectQuotaAllowed && (
              <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-500">
                Team以上限定
              </span>
            )}
          </div>
          {!planEntitlements?.perProjectQuotaAllowed ? (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-4 text-xs text-slate-500">
              プロジェクト別上限の割当はTeam以上のプランでご利用いただけます。Basicではどのプロジェクトに作成しても作成者本人の個人別上限枠を消費し、個人別上限またはワークスペース全体上限の厳しい方で停止します。
            </div>
          ) : projectLimits.length === 0 ? (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-4 text-xs text-slate-500">
              登録されているプロジェクトがありません。
            </div>
          ) : (
            <div className="overflow-x-auto fitcad-table-scroll">
              <table className="w-full min-w-[540px] text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500 whitespace-nowrap">
                    <th className="py-2 pr-3">プロジェクト名</th>
                    <th className="py-2 pr-3">使用ファイル数</th>
                    <th className="py-2">上限件数（空欄で全体共有）</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {projectLimits.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 pr-3 font-semibold">
                        {p.name}
                        {p.isDefaultWork && (
                          <span className="ml-1.5 rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-xs font-normal text-slate-500">
                            既定
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap font-mono">
                        {p.usedFileCount} 件
                      </td>
                      <td className="py-2">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={1}
                            placeholder="共有"
                            value={projectLimitDrafts[p.id] ?? ""}
                            onChange={(e) =>
                              setProjectLimitDrafts((prev) => ({
                                ...prev,
                                [p.id]: e.target.value,
                              }))
                            }
                            className="w-24 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
                          />
                          <button
                            type="button"
                            data-testid={`save-project-limit-${p.id}`}
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setMsg(null);
                              try {
                                const raw = (projectLimitDrafts[p.id] ?? "").trim();
                                const res = await fetch("/api/admin/project-limits", {
                                  method: "PATCH",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({
                                    projectId: p.id,
                                    fileLimit: raw ? Math.max(1, Math.floor(Number(raw))) : null,
                                  }),
                                });
                                const json = (await res.json().catch(() => ({}))) as { error?: string };
                                if (!res.ok) {
                                  setMsg(json.error || "プロジェクト上限の更新に失敗しました。");
                                  return;
                                }
                                setMsg(`「${p.name}」の上限設定を保存しました。`);
                                await loadData();
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="rounded border border-blue-300 dark:border-blue-800 px-2.5 py-1 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950"
                          >
                            保存
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 5. Audit Logs (Pro plan+) */}
        <section
          data-testid="admin-audit-logs-section"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold">監査ログ</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                ログイン/ログアウト、権限変更、メンバー追加/削除、ファイル作成/削除/共有リンク発行、強制ログアウト/一時停止の履歴を記録します。
              </p>
            </div>
            {planEntitlements?.auditLogAllowed ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-indigo-100 dark:bg-indigo-950 px-3 py-1 font-semibold text-indigo-800 dark:text-indigo-300">
                  保持期間: {auditRetentionDays}日
                </span>
                {planEntitlements.auditLogExportAllowed && (
                  <>
                    <a
                      href={`/api/admin/audit-logs?format=csv&category=${auditCategory}&q=${encodeURIComponent(auditSearch)}`}
                      data-testid="audit-export-csv-btn"
                      className="rounded-lg border border-blue-300 dark:border-blue-800 px-3 py-1 font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950 whitespace-nowrap"
                    >
                      CSV出力
                    </a>
                    <a
                      href={`/api/admin/audit-logs?format=json&download=1&category=${auditCategory}&q=${encodeURIComponent(auditSearch)}`}
                      data-testid="audit-export-json-btn"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      JSON出力
                    </a>
                  </>
                )}
              </div>
            ) : (
              <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-500">
                Pro以上限定
              </span>
            )}
          </div>
          {!planEntitlements?.auditLogAllowed ? (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-4 text-xs text-slate-500">
              監査ログ機能（長期保持とCSV/JSON出力）はPro以上のプランでご利用いただけます。
            </div>
          ) : (() => {
            const visibleLogs = auditLogs.filter((log) => {
              const upper = log.action.toUpperCase();
              const cat =
                upper.includes("FORCE_LOGOUT") || upper.includes("SUSPEND")
                  ? "security"
                  : upper.startsWith("AUTH_") || upper.includes("LOGIN") || upper.includes("LOGOUT")
                    ? "auth"
                    : upper.includes("MEMBER") || upper.includes("ROLE") || upper.includes("USER_")
                      ? "members"
                      : "files";
              if (auditCategory !== "all" && cat !== auditCategory) return false;
              const q = auditSearch.trim().toLowerCase();
              if (q) {
                return `${log.action} ${log.actorName} ${log.actorEmail} ${log.summary}`
                  .toLowerCase()
                  .includes(q);
              }
              return true;
            });
            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ["all", "全て"],
                        ["auth", "認証"],
                        ["members", "権限とメンバー"],
                        ["files", "ファイルと共有"],
                        ["security", "セキュリティ統制"],
                      ] as const
                    ).map(([code, label]) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setAuditCategory(code)}
                        className={`rounded-full border px-2.5 py-1 font-bold transition ${
                          auditCategory === code
                            ? "border-blue-600 bg-blue-600 text-white"
                            : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="search"
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    placeholder="操作者や内容で絞り込み"
                    className="w-full sm:w-56 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1 text-xs"
                  />
                </div>
                {visibleLogs.length === 0 ? (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-4 text-xs text-slate-500">
                    該当する監査ログがありません。
                  </div>
                ) : (
                  <div className="overflow-x-auto fitcad-table-scroll">
                    <table className="w-full min-w-[620px] text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500 whitespace-nowrap">
                          <th className="py-2 pr-3 whitespace-nowrap">日時</th>
                          <th className="py-2 pr-3 whitespace-nowrap">操作者</th>
                          <th className="py-2 pr-3 whitespace-nowrap">操作種別</th>
                          <th className="py-2">内容</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {visibleLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="py-2 pr-3 font-mono whitespace-nowrap text-slate-500">
                              {new Date(log.timestamp).toLocaleString("ja-JP")}
                            </td>
                            <td className="py-2 pr-3 whitespace-nowrap">
                              {log.actorName} ({log.actorEmail})
                            </td>
                            <td className="py-2 pr-3 font-mono whitespace-nowrap">
                              {log.action}
                            </td>
                            <td className="py-2">{log.summary}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })()}
        </section>

        <SharePolicySection
          allowed={Boolean(planEntitlements?.sharePolicyAllowed)}
        />
      </main>
    </div>
  );
}
