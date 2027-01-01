"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  CreditCard,
  MonitorSmartphone,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { MemberHeader, type NavUserSummary } from "@/components/MemberHeader";
import { useAppPreferences } from "@/components/AppPreferencesProvider";
import {
  LANGUAGE_LABELS,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from "@/i18n/dictionaries";
import type { EffectiveQuotaSummary } from "@/lib/quota";
import type {
  AppMemberRole,
  ClientPlanEntitlements,
} from "@/lib/plan-entitlements";
import {
  getPublicPlanPriceDisplay,
  getTenantFacingPlanDisplay,
  PAID_PLANS_COMING_SOON,
  PLAN_DEFINITIONS,
  SELF_SERVICE_SUPPORT_POLICY_TEXT,
} from "@/lib/plans";

const OUTPUT_PAPER_OPTIONS = [
  { value: "A4", label: "A4 (297×210 mm)" },
  { value: "A3", label: "A3 (420×297 mm)" },
  { value: "A2", label: "A2 (594×420 mm)" },
  { value: "A1", label: "A1 (841×594 mm)" },
] as const;

const OUTPUT_SCALE_OPTIONS = [
  "1:10",
  "1:20",
  "1:30",
  "1:50",
  "1:100",
  "1:200",
  "1:500",
] as const;

const PERSONAL_PLAN_CODES = (
  [
    "PERSONAL_FREE",
    "PERSONAL_ADFREE",
    "PERSONAL_PRO",
    "PERSONAL_MAX",
  ] as const
).filter(
  (code) =>
    PLAN_DEFINITIONS[code].isPublic &&
    !PLAN_DEFINITIONS[code].hiddenFromTenantAdmin
);

export function SettingsClient({
  navUser,
  membershipRole,
  appRole = "editor",
  planEntitlements,
  profile,
  corporateMemberships = [],
  tenant,
  quota,
}: {
  navUser: NavUserSummary;
  membershipRole: "OWNER" | "ADMIN" | "MEMBER";
  appRole?: AppMemberRole;
  planEntitlements?: ClientPlanEntitlements;
  profile: {
    id: string;
    displayName: string;
    personalTitle: string;
    email: string;
    tenantRole: "ADMIN_AND_USER" | "CAD_USER" | "ADMIN_ONLY";
    preferredLanguage: string;
    preferredTheme: string;
    showCanvasGrid: boolean;
    defaultOutputPaperSize: string;
    defaultOutputScale: string;
  };
  corporateMemberships?: {
    membershipId: string;
    tenantId: string;
    tenantName: string;
    tenantNumber: string;
    role: "OWNER" | "ADMIN" | "MEMBER";
    commentTitle: string;
    isCurrent: boolean;
  }[];
  tenant: {
    id: string;
    tenantCode: string;
    appCode: string;
    tenantNumber: string;
    name: string;
    tenantType: "PERSONAL" | "CORPORATE";
    planType: string;
    planCode: string;
    stripeStatus: string;
    stripeCustomerId: string | null;
    stripeSubscriptionId: string | null;
    currentPeriodEnd: string | null;
    defaultLanguage: string;
    allowsDesktopExe: boolean;
    showsAds: boolean;
    isTenantAdmin: boolean;
  };
  quota: EffectiveQuotaSummary;
}) {
  const {
    t,
    language,
    setLanguage,
    operationMode,
    setOperationMode,
  } = useAppPreferences();
  const router = useRouter();

  const [displayName, setDisplayName] = useState(profile.displayName);
  const [personalTitle, setPersonalTitle] = useState(
    profile.personalTitle || ""
  );
  const [corporateTitles, setCorporateTitles] = useState<
    Record<string, string>
  >(() => {
    const init: Record<string, string> = {};
    for (const m of corporateMemberships) {
      init[m.membershipId] = m.commentTitle || "";
    }
    return init;
  });
  const [prefLang, setPrefLang] = useState<SupportedLanguage>(
    (profile.preferredLanguage as SupportedLanguage) || language || "ja"
  );
  const [defaultOutputPaperSize, setDefaultOutputPaperSize] = useState(
    profile.defaultOutputPaperSize || "A3"
  );
  const [defaultOutputScale, setDefaultOutputScale] = useState(
    profile.defaultOutputScale || "1:100"
  );

  const [tenantName, setTenantName] = useState(tenant.name);
  const [tenantLang, setTenantLang] = useState(tenant.defaultLanguage);
  const [defaultMemberFileLimitInput, setDefaultMemberFileLimitInput] = useState(
    planEntitlements?.defaultMemberFileLimit
      ? String(planEntitlements.defaultMemberFileLimit)
      : ""
  );
  const [defaultProjectFileLimitInput, setDefaultProjectFileLimitInput] =
    useState(
      planEntitlements?.defaultProjectFileLimit
        ? String(planEntitlements.defaultProjectFileLimit)
        : ""
    );
  const [partnerDocPreview, setPartnerDocPreview] = useState<{
    documentNo: string;
    documentType: string;
    issuedDate: string;
    billingMonth: string;
    issuerCompanyName: string;
    issuerAddress: string;
    issuerInvoiceNumber: string;
    customerName: string;
    customerCode: string;
    planLabel: string;
    sellingPriceYen: number;
    taxNote: string;
  } | null>(null);
  const [partnerDocAvailable, setPartnerDocAvailable] = useState(false);

  const canManageContract =
    appRole === "admin" ||
    membershipRole === "OWNER" ||
    membershipRole === "ADMIN";

  useEffect(() => {
    if (!canManageContract) return;
    let active = true;
    void fetch("/api/billing/partner-document?type=invoice")
      .then((res) => {
        if (!active) return;
        setPartnerDocAvailable(res.ok);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [canManageContract]);

  const handleOpenPartnerDoc = async (docType: "invoice" | "receipt") => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/billing/partner-document?type=${docType}`);
      if (!res.ok) {
        setStatusMsg("現在、帳票の発行は無効になっています。");
        return;
      }
      const data = await res.json();
      if (data?.document) {
        setPartnerDocPreview(data.document);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDefaultLimits = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const payload: {
        defaultMemberFileLimit?: number | null;
        defaultProjectFileLimit?: number | null;
      } = {};
      if (planEntitlements?.perUserQuotaAllowed) {
        const trimmed = defaultMemberFileLimitInput.trim();
        payload.defaultMemberFileLimit = trimmed ? Number(trimmed) : null;
      }
      if (planEntitlements?.perProjectQuotaAllowed) {
        const trimmed = defaultProjectFileLimitInput.trim();
        payload.defaultProjectFileLimit = trimmed ? Number(trimmed) : null;
      }
      const res = await fetch("/api/settings/tenant", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setStatusMsg(json.error || "初期上限設定の保存に失敗しました。");
        return;
      }
      setStatusMsg("ファイル上限の初期値設定を保存しました。");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  // Personal -> Corporate Creation
  const [newCorpName, setNewCorpName] = useState("");
  const [migrateMode, setMigrateMode] = useState<"keep" | "migrate">("keep");
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const tenantPlanView = getTenantFacingPlanDisplay(tenant.planCode);
  const isPersonal = tenant.tenantType === "PERSONAL";
  const canManageMembers =
    canManageContract ||
    Boolean(planEntitlements?.memberManageAllowed && appRole === "editor");
  const memberManageAllowed = planEntitlements
    ? planEntitlements.memberManageAllowed
    : true;
  const isCorpAdmin =
    tenant.tenantType === "CORPORATE" && canManageContract;

  // User Management (OWNER / ADMIN only)
  const [members, setMembers] = useState<
    Array<{
      membershipId: string;
      userId: string;
      displayName: string;
      email: string;
      role: "OWNER" | "ADMIN" | "MEMBER";
      status: string;
      isSuspended: boolean;
      lastLoginAt: string | null;
    }>
  >([]);
  const [memberSeatLimit, setMemberSeatLimit] = useState<number | null>(null);
  const [memberActiveCount, setMemberActiveCount] = useState(0);
  const [memberLoading, setMemberLoading] = useState(false);
  const [memberNameInput, setMemberNameInput] = useState("");
  const [memberEmailInput, setMemberEmailInput] = useState("");
  const [memberRoleInput, setMemberRoleInput] = useState<
    "OWNER" | "ADMIN" | "MEMBER"
  >("MEMBER");
  const [memberError, setMemberError] = useState<string | null>(null);

  const loadMembers = useCallback(async () => {
    if (!canManageMembers) return;
    setMemberLoading(true);
    try {
      const res = await fetch("/api/settings/members");
      if (!res.ok) return;
      const out = (await res.json()) as {
        seatLimit?: number;
        activeSeatCount?: number;
        members?: typeof members;
      };
      if (typeof out.seatLimit === "number") setMemberSeatLimit(out.seatLimit);
      if (typeof out.activeSeatCount === "number") {
        setMemberActiveCount(out.activeSeatCount);
      }
      if (Array.isArray(out.members)) setMembers(out.members);
    } finally {
      setMemberLoading(false);
    }
  }, [canManageMembers]);

  useEffect(() => {
    if (!canManageMembers) return;
    let active = true;
    void fetch("/api/settings/members")
      .then(async (res) => {
        if (!active || !res.ok) return;
        const out = (await res.json()) as {
          seatLimit?: number;
          activeSeatCount?: number;
          members?: typeof members;
        };
        if (!active) return;
        if (typeof out.seatLimit === "number") setMemberSeatLimit(out.seatLimit);
        if (typeof out.activeSeatCount === "number") {
          setMemberActiveCount(out.activeSeatCount);
        }
        if (Array.isArray(out.members)) setMembers(out.members);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [canManageMembers, tenant.id]);

  const activeOwnerCount = members.filter(
    (m) => m.role === "OWNER" && m.status === "ACTIVE"
  ).length;
  const memberLimitReached =
    memberSeatLimit !== null && memberActiveCount >= memberSeatLimit;

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setMemberError(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/settings/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: memberNameInput,
          email: memberEmailInput,
          role: memberRoleInput,
        }),
      });
      const out = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !out.ok) {
        setMemberError(out.error || "メンバーの追加に失敗しました。");
        return;
      }
      setMemberNameInput("");
      setMemberEmailInput("");
      setMemberRoleInput("MEMBER");
      setStatusMsg("メンバーを追加しました。");
      await loadMembers();
    } finally {
      setBusy(false);
    }
  };

  const handleChangeMemberRole = async (
    membershipId: string,
    nextRole: "OWNER" | "ADMIN" | "MEMBER"
  ) => {
    setMemberError(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/settings/members/${membershipId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: nextRole }),
      });
      const out = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !out.ok) {
        setMemberError(out.error || "ロール変更に失敗しました。");
        return;
      }
      setStatusMsg("メンバーのロールを更新しました。");
      await loadMembers();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteMember = async (
    membershipId: string,
    displayNameLabel: string
  ) => {
    if (!window.confirm(`「${displayNameLabel}」をワークスペースから削除しますか？`)) {
      return;
    }
    setMemberError(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/settings/members/${membershipId}`, {
        method: "DELETE",
      });
      const out = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !out.ok) {
        setMemberError(out.error || "メンバー削除に失敗しました。");
        return;
      }
      setStatusMsg("メンバーを削除しました。");
      await loadMembers();
    } finally {
      setBusy(false);
    }
  };

  const saveProfile = async () => {
    setStatusMsg(null);
    const res = await fetch("/api/settings/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        displayName,
        personalTitle,
        corporateTitles,
        preferredLanguage: prefLang,
        defaultOutputPaperSize,
        defaultOutputScale,
      }),
    });
    if (res.ok) {
      setLanguage(prefLang);
      setStatusMsg(
        `表示名、コメント肩書、出力既定値（${defaultOutputPaperSize} / ${defaultOutputScale}）を保存しました。`
      );
      router.refresh();
    }
  };

  const saveTenantSettings = async () => {
    setStatusMsg(null);
    const res = await fetch("/api/settings/tenant", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: tenantName,
        defaultLanguage: tenantLang,
      }),
    });
    if (res.ok) {
      setStatusMsg("ワークスペース基本設定を保存しました。");
      router.refresh();
    }
  };

  const handlePersonalCheckout = async (planCode: string) => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planCode,
          billingInterval: "monthly",
          paymentMethod: "card",
        }),
      });
      const data = (await res.json()) as {
        checkoutUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.checkoutUrl) {
        setStatusMsg(data.error || "決済画面の起動に失敗しました。");
        return;
      }
      window.location.href = data.checkoutUrl;
    } finally {
      setBusy(false);
    }
  };

  const handleOpenPortal = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const data = (await res.json()) as { portalUrl?: string; error?: string };
      if (!res.ok || !data.portalUrl) {
        setStatusMsg(data.error || "請求ポータルの起動に失敗しました。");
        return;
      }
      window.location.href = data.portalUrl;
    } finally {
      setBusy(false);
    }
  };

  const handleToggleCancel = async (resume: boolean) => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/billing/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resume }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      setStatusMsg(
        res.ok ? data.message || "解約予約を更新しました。" : data.error || "失敗しました。"
      );
      if (res.ok) router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCorporateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCorpName.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: newCorpName.trim(),
          migratePersonalData: migrateMode,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setStatusMsg(data.error || "法人ワークスペースの開設に失敗しました。");
        return;
      }
      router.push("/admin");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <MemberHeader user={navUser} activeRoute="settings" />

      <main className="mx-auto max-w-6xl px-3 sm:px-4 py-6 sm:py-8 space-y-6 sm:space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold">
              {canManageContract ? t("settings.title") : "個人設定"}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 break-words">
              6桁テナント番号:{" "}
              <span className="font-mono font-bold">{tenant.tenantNumber}</span>{" "}
              （8桁テナントコード: {tenant.tenantCode}） / 所属ロール:{" "}
              <span className="font-bold">{membershipRole}</span>
            </p>
          </div>
          {statusMsg && (
            <div className="rounded-lg bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 px-3.5 py-2 text-xs font-medium text-blue-800 dark:text-blue-200">
              {statusMsg}
            </div>
          )}
        </div>

        {/* Corporate OWNER / ADMIN guidance banner to /admin */}
        {isCorpAdmin && (
          <section className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/70 dark:bg-indigo-950/40 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="font-bold text-sm flex items-center gap-1.5 text-indigo-900 dark:text-indigo-200">
                <ShieldCheck className="h-4 w-4" />
                <span>法人契約プラン、ユーザー数、招待リンク、請求管理は「管理画面」に集約されています</span>
              </div>
              <p className="text-xs text-indigo-700 dark:text-indigo-300">
                この画面ではあなた個人の表示名、言語、出力既定値を設定できます。法人全体の契約管理やメンバー招待や退職者切り離しは上部メニューの「管理画面」から行えます。
              </p>
            </div>
            <Link
              href="/admin"
              className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold whitespace-nowrap"
            >
              法人管理画面を開く →
            </Link>
          </section>
        )}

        {/* Overview & Quota Status (Contract/Billing info visible to OWNER / ADMIN only) */}
        {canManageContract && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-4">
          <h2 className="font-bold text-base">
            {isPersonal
              ? "契約プランおよび利用上限状況"
              : "現在の所属ワークスペース確認"}
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 text-xs">
            <div className="min-w-0 rounded-lg bg-slate-50 dark:bg-slate-950 p-3.5 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">ワークスペース / プラン</div>
              <div className="font-bold text-sm mt-1 break-words">{tenant.name}</div>
              <div className="mt-1 text-slate-500 break-words">
                {tenantPlanView.displayName} ({membershipRole})
              </div>
            </div>
            <div className="min-w-0 rounded-lg bg-slate-50 dark:bg-slate-950 p-3.5 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">今月の干渉チェック</div>
              <div className="font-bold text-sm mt-1 whitespace-nowrap">
                {quota.clashCheckUsedCount} /{" "}
                {quota.clashCheckMonthlyLimit === null
                  ? "無制限"
                  : `${quota.clashCheckMonthlyLimit} 回`}
              </div>
              <div className="mt-1 text-slate-500">
                広告表示: {tenant.showsAds ? "あり" : "非表示"}
              </div>
            </div>
            <div className="min-w-0 rounded-lg bg-slate-50 dark:bg-slate-950 p-3.5 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">登録ファイル数（2Dと3D合算）</div>
              <div className="font-bold text-sm mt-1 whitespace-nowrap">
                {quota.tenantUsedFiles} /{" "}
                {quota.isUnlimitedOverride || quota.tenantMaxFiles === null
                  ? "無制限"
                  : `${quota.tenantMaxFiles.toLocaleString()} 件`}
              </div>
              <div className="mt-1 text-slate-500">
                2D図面 {quota.tenantUsedDrawings2d}件 / 3Dモデル {quota.tenantUsedModels3d}件
              </div>
            </div>
            <div className="min-w-0 rounded-lg bg-slate-50 dark:bg-slate-950 p-3.5 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">保管容量</div>
              <div className="font-bold text-sm mt-1 break-words">
                {(quota.tenantUsedDbBytes / (1024 * 1024)).toFixed(2)} MB /{" "}
                {quota.isUnlimitedOverride
                  ? "無制限"
                  : `${quota.storageLimitMb.toLocaleString()} MB`}
              </div>
              <div className="mt-1 text-slate-500">
                デスクトップ(.exe): {tenant.allowsDesktopExe ? "対応" : "上位限定"}
              </div>
            </div>
          </div>
        </section>
        )}

        {/* Personal Plan Only: 4-Plan Selector, Stripe Checkout / Portal / Cancel */}
        {canManageContract && isPersonal && (
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            {tenantPlanView.isHiddenPlan ? (
              <div
                data-testid="settings-hidden-plan-notice"
                className="space-y-2 text-xs"
              >
                <h2 className="font-bold text-base flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-blue-600" />
                  <span>契約中プラン（広告非表示）</span>
                </h2>
                <p className="text-slate-600 dark:text-slate-300">
                  {tenantPlanView.summary}
                </p>
              </div>
            ) : (
              <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-base flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-blue-600" />
                  <span>
                    {PAID_PLANS_COMING_SOON
                      ? "個人プラン確認（有料プランは準備中です）"
                      : "個人プラン変更とお支払い管理（Stripe クレジットカード決済）"}
                  </span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {PAID_PLANS_COMING_SOON
                    ? "現在は個人無料プラン（10図面 / 10MB）のみ提供中です。有料プランは準備中です。"
                    : `契約状態: ${tenant.stripeStatus}`}
                </p>
              </div>
              {!PAID_PLANS_COMING_SOON && (
                <div className="flex flex-wrap gap-2 text-xs">
                  {tenant.stripeCustomerId && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleOpenPortal}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      カード変更 / 領収書ダウンロード
                    </button>
                  )}
                  {tenant.stripeSubscriptionId &&
                    tenant.stripeStatus !== "CANCEL_AT_PERIOD_END" &&
                    tenant.stripeStatus !== "CANCELED" && (
                      <button
                        type="button"
                        disabled={busy}
                        data-testid="personal-cancel-sub-btn"
                        onClick={() => void handleToggleCancel(false)}
                        className="rounded-lg border border-rose-300 text-rose-700 dark:text-rose-300 px-3 py-1.5 font-semibold hover:bg-rose-50"
                      >
                        解約する（満了日まで継続）
                      </button>
                    )}
                  {tenant.stripeStatus === "CANCEL_AT_PERIOD_END" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleCancel(true)}
                      className="rounded-lg bg-emerald-600 text-white px-3 py-1.5 font-bold"
                    >
                      解約予約を取り消す
                    </button>
                  )}
                </div>
              )}
            </div>

            {PAID_PLANS_COMING_SOON && (
              <div
                data-testid="settings-paid-coming-soon-banner"
                className="rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 p-3 text-xs font-semibold text-blue-900 dark:text-blue-200"
              >
                有料プランは準備中です。現在は個人無料プラン（10図面 / 10MB）のみご利用いただけます。
              </div>
            )}

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              {PERSONAL_PLAN_CODES.map((code) => {
                const def = PLAN_DEFINITIONS[code];
                const isCurrent = tenant.planCode === code;
                return (
                  <div
                    key={code}
                    className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                      isCurrent
                        ? "border-blue-600 bg-blue-50/50 dark:bg-blue-950/30"
                        : "border-slate-200 dark:border-slate-800 opacity-85"
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="font-bold text-sm">{def.name}</div>
                      <div
                        className={`text-base font-extrabold ${
                          isCurrent || !PAID_PLANS_COMING_SOON
                            ? "text-blue-700 dark:text-blue-300"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {getPublicPlanPriceDisplay(def)}
                      </div>
                      <p className="text-slate-500 leading-relaxed">{def.summary}</p>
                    </div>
                    {isCurrent ? (
                      <span className="block text-center rounded-lg bg-slate-200 dark:bg-slate-800 py-1.5 font-bold">
                        現在のプラン
                      </span>
                    ) : PAID_PLANS_COMING_SOON ? (
                      <button
                        type="button"
                        disabled
                        data-testid={`personal-upgrade-${code}`}
                        className="w-full rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 py-1.5 font-bold cursor-not-allowed"
                      >
                        有料プランは準備中です
                      </button>
                    ) : def.isPaid ? (
                      <button
                        type="button"
                        disabled={busy}
                        data-testid={`personal-upgrade-${code}`}
                        onClick={() => void handlePersonalCheckout(code)}
                        className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 text-white py-1.5 font-bold"
                      >
                        このプランを選択
                      </button>
                    ) : (
                      <span className="block text-center text-xs text-slate-400">
                        解約満了後に自動移行
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-3 text-xs text-amber-800 dark:text-amber-200">
              {SELF_SERVICE_SUPPORT_POLICY_TEXT}
            </div>
              </>
            )}
          </section>
        )}

        {/* User Management Section (OWNER / ADMIN, or Basic+ editor) */}
        {canManageMembers && (
          <section
            data-testid="settings-user-management-section"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-base flex items-center gap-2">
                  <Users className="h-4 w-4 text-blue-600" />
                  <span>ユーザー管理</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  ワークスペースのメンバー追加、ロール変更、削除を行います。
                </p>
              </div>
              <span
                data-testid="settings-member-seat-badge"
                className={`rounded-full px-3 py-1 text-xs font-bold ${
                  memberLimitReached
                    ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                    : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                }`}
              >
                利用中 {memberActiveCount} / {memberSeatLimit ?? "-"} 名
              </span>
            </div>

            {!memberManageAllowed && (
              <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                メンバーの追加と削除はベーシック以上のプランで利用できます。
              </div>
            )}

            {memberError && (
              <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/60 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 font-medium">
                {memberError}
              </div>
            )}

            {memberLimitReached && (
              <div
                data-testid="settings-member-limit-banner"
                className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200"
              >
                プランの最大ユーザー数（{memberSeatLimit}名）に達しています。追加するには不要なメンバーを削除するか、管理者へ上限変更をご依頼ください。
              </div>
            )}

            <form
              onSubmit={(e) => void handleAddMember(e)}
              className="grid sm:grid-cols-4 gap-3 items-end text-xs"
            >
              <div>
                <label className="block font-medium mb-1">表示名</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  data-testid="settings-member-name-input"
                  value={memberNameInput}
                  onChange={(e) => setMemberNameInput(e.target.value)}
                  placeholder="例: 施工太郎"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">
                  Google メールアドレス
                </label>
                <input
                  type="email"
                  required
                  data-testid="settings-member-email-input"
                  value={memberEmailInput}
                  onChange={(e) => setMemberEmailInput(e.target.value)}
                  placeholder="member@gmail.com"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">ロール</label>
                <select
                  data-testid="settings-member-role-select"
                  value={memberRoleInput}
                  onChange={(e) =>
                    setMemberRoleInput(
                      e.target.value as "OWNER" | "ADMIN" | "MEMBER"
                    )
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                >
                  {membershipRole === "OWNER" && (
                    <option value="OWNER">OWNER（オーナー）</option>
                  )}
                  <option value="ADMIN">ADMIN（管理者）</option>
                  <option value="MEMBER">MEMBER（メンバー）</option>
                </select>
              </div>
              <button
                type="submit"
                data-testid="settings-add-member-btn"
                disabled={busy || memberLimitReached}
                className="w-full sm:w-auto min-h-[40px] whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed px-4 py-2 font-bold text-white"
              >
                <UserPlus className="h-3.5 w-3.5 shrink-0" />
                <span>メンバーを追加</span>
              </button>
            </form>

            <div className="overflow-x-auto fitcad-table-scroll rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full min-w-[540px] text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500 whitespace-nowrap">
                    <th className="p-2.5">表示名</th>
                    <th className="p-2.5">Google メール</th>
                    <th className="p-2.5">ロール</th>
                    <th className="p-2.5 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {memberLoading && members.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-4 text-center text-slate-400">
                        読み込み中...
                      </td>
                    </tr>
                  ) : members.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-4 text-center text-slate-400">
                        登録済みのメンバーはいません。
                      </td>
                    </tr>
                  ) : (
                    members.map((m) => {
                      const isSelfOwner =
                        m.userId === profile.id && m.role === "OWNER";
                      const isLastOwner =
                        m.role === "OWNER" && activeOwnerCount <= 1;
                      const adminCannotEditOwner =
                        membershipRole !== "OWNER" && m.role === "OWNER";
                      const roleChangeDisabled =
                        busy || adminCannotEditOwner || isLastOwner;
                      const deleteDisabled =
                        busy || isSelfOwner || isLastOwner || adminCannotEditOwner;

                      return (
                        <tr
                          key={m.membershipId}
                          data-testid={`settings-member-row-${m.membershipId}`}
                        >
                          <td className="p-2.5 font-semibold whitespace-nowrap">
                            {m.displayName}
                          </td>
                          <td className="p-2.5 font-mono text-slate-500">
                            {m.email}
                          </td>
                          <td className="p-2.5 whitespace-nowrap">
                            <select
                              aria-label={`${m.displayName} のロール`}
                              value={m.role}
                              disabled={roleChangeDisabled}
                              onChange={(e) =>
                                void handleChangeMemberRole(
                                  m.membershipId,
                                  e.target.value as "OWNER" | "ADMIN" | "MEMBER"
                                )
                              }
                              className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-60 px-2 py-1 text-xs"
                            >
                              {(membershipRole === "OWNER" ||
                                m.role === "OWNER") && (
                                <option value="OWNER">OWNER</option>
                              )}
                              <option value="ADMIN">ADMIN</option>
                              <option value="MEMBER">MEMBER</option>
                            </select>
                          </td>
                          <td className="p-2.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              disabled={deleteDisabled}
                              title={
                                isSelfOwner
                                  ? "OWNER自身は削除できません"
                                  : isLastOwner
                                    ? "最後のOWNERは削除できません"
                                    : "メンバーを削除"
                              }
                              onClick={() =>
                                void handleDeleteMember(
                                  m.membershipId,
                                  m.displayName
                                )
                              }
                              className="inline-flex items-center gap-1 rounded border border-rose-300 dark:border-rose-800 px-2.5 py-1 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/60 disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>削除</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Personal Account, Comment Titles & Default Output Settings (Visible to ALL roles including Corporate MEMBER) */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-bold text-base">アカウントとコメント肩書、出力既定設定</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                表示名（図面枠作成者欄およびコメント投稿者名と連動）、コメント表示用の肩書（個人枠と所属法人ごとに個別設定可）、表示言語（9言語）、出力時の既定用紙サイズと既定縮尺を管理します。
              </p>
            </div>
            <Link
              href="/device-settings"
              data-testid="open-device-settings-link"
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-3 py-1.5 text-xs font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 whitespace-nowrap"
            >
              <MonitorSmartphone className="h-3.5 w-3.5" />
              <span>端末設定を開く →</span>
            </Link>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">
                表示名（図面枠およびコメント連動）
              </label>
              <input
                type="text"
                maxLength={80}
                data-testid="profile-display-name-input"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                個人枠のコメント用肩書（任意）
              </label>
              <input
                type="text"
                maxLength={60}
                data-testid="profile-personal-title-input"
                placeholder="例: 一級建築士 / 設備設計"
                value={personalTitle}
                onChange={(e) => setPersonalTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              />
              <div className="mt-1 text-xs text-slate-500">
                個人枠表示:{" "}
                <b className="text-slate-700 dark:text-slate-200">
                  {personalTitle.trim()
                    ? `${displayName.trim() || "ユーザー"}（${personalTitle.trim()}）`
                    : displayName.trim() || "ユーザー"}
                </b>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                表示言語（9言語）
              </label>
              <select
                value={prefLang}
                onChange={(e) => {
                  const next = e.target.value as SupportedLanguage;
                  setPrefLang(next);
                  setLanguage(next);
                }}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              >
                {SUPPORTED_LANGUAGES.map((code) => (
                  <option key={code} value={code}>
                    {LANGUAGE_LABELS[code]} ({code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                CAD操作モード
              </label>
              <select
                data-testid="settings-operation-mode-select"
                value={operationMode}
                onChange={(e) =>
                  setOperationMode(
                    e.target.value === "jww_style" ? "jww_style" : "standard"
                  )
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              >
                <option value="standard">標準</option>
                <option value="jww_style">JWWスタイル</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                出力時の既定用紙サイズ
              </label>
              <select
                data-testid="default-output-paper-select"
                value={defaultOutputPaperSize}
                onChange={(e) => setDefaultOutputPaperSize(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              >
                {OUTPUT_PAPER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                出力時の既定縮尺
              </label>
              <select
                value={defaultOutputScale}
                onChange={(e) => setDefaultOutputScale(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              >
                {OUTPUT_SCALE_OPTIONS.map((sc) => (
                  <option key={sc} value={sc}>
                    {sc}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {corporateMemberships.length > 0 && (
            <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
              <div>
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  所属法人ごとのコメント表示用肩書（法人ごとに個別設定可 / 任意）
                </h3>
                <p className="text-xs text-slate-500">
                  法人ワークスペースでコメントや返信を投稿すると「表示名（所属法人名 / 肩書）」（肩書未入力時は「表示名（所属法人名）」）が自動セットされます。
                </p>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                {corporateMemberships.map((corp) => {
                  const val = corporateTitles[corp.membershipId] ?? "";
                  const baseName = displayName.trim() || "ユーザー";
                  const preview = val.trim()
                    ? `${baseName}（${corp.tenantName} / ${val.trim()}）`
                    : `${baseName}（${corp.tenantName}）`;
                  return (
                    <div
                      key={corp.membershipId}
                      className={`rounded-xl border p-3.5 space-y-2 text-xs ${
                        corp.isCurrent
                          ? "border-indigo-400 bg-indigo-50/40 dark:border-indigo-700 dark:bg-indigo-950/30"
                          : "border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold truncate">
                          {corp.tenantName}{" "}
                          <span className="font-mono text-slate-500">
                            (#{corp.tenantNumber})
                          </span>
                        </span>
                        {corp.isCurrent && (
                          <span className="rounded bg-indigo-600 text-white px-2 py-0.5 text-xs font-bold shrink-0">
                            現在選択中
                          </span>
                        )}
                      </div>
                      <input
                        type="text"
                        maxLength={60}
                        data-testid={`corp-comment-title-${corp.tenantNumber}`}
                        placeholder="例: 現場代理人 / 施工管理主任 / 設備担当"
                        value={val}
                        onChange={(e) =>
                          setCorporateTitles((prev) => ({
                            ...prev,
                            [corp.membershipId]: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs"
                      />
                      <div className="text-xs text-slate-500">
                        コメント表示:{" "}
                        <b className="text-slate-700 dark:text-slate-200">
                          {preview}
                        </b>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              data-testid="save-profile-settings-btn"
              onClick={saveProfile}
              className="w-full sm:w-auto min-h-[40px] whitespace-nowrap rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-bold text-white"
            >
              {t("settings.save")}
            </button>
          </div>
        </section>

        {/* Workspace Default File Limits (Basic+: member default, Team+: project default) */}
        {canManageContract && (
          <section
            data-testid="settings-default-limits-section"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-4"
          >
            <div>
              <h2 className="font-bold text-base">ファイル上限の初期値設定</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                空欄の場合は上限なし（ワークスペース全体枠を共有）として適用されます。設定後もメンバー別、プロジェクト別に個別変更できます。
              </p>
            </div>
            <div className="grid sm:grid-cols-2 gap-4 text-xs">
              <div className="min-w-0 space-y-1">
                <label className="block font-medium">
                  個人別の初期値（件、新規メンバー追加時に適用）
                </label>
                <input
                  type="number"
                  min={1}
                  disabled={!planEntitlements?.perUserQuotaAllowed}
                  data-testid="default-member-limit-input"
                  placeholder="空欄で上限なし（全体枠共有）"
                  value={defaultMemberFileLimitInput}
                  onChange={(e) => setDefaultMemberFileLimitInput(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                />
                {!planEntitlements?.perUserQuotaAllowed ? (
                  <p className="text-xs text-slate-500">
                    Basic以上のプランで設定できます。
                  </p>
                ) : !planEntitlements?.perProjectQuotaAllowed ? (
                  <p className="text-xs text-slate-500">
                    Basicではどのプロジェクトに作成しても作成者本人の個人枠を消費し、個人別上限またはワークスペース全体上限の厳しい方で停止します。
                  </p>
                ) : null}
              </div>
              <div className="min-w-0 space-y-1">
                <label className="block font-medium">
                  プロジェクト別の初期値（件、新規プロジェクト作成時に適用）
                </label>
                <input
                  type="number"
                  min={1}
                  disabled={!planEntitlements?.perProjectQuotaAllowed}
                  data-testid="default-project-limit-input"
                  placeholder="空欄で上限なし（全体枠共有）"
                  value={defaultProjectFileLimitInput}
                  onChange={(e) => setDefaultProjectFileLimitInput(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                />
                {!planEntitlements?.perProjectQuotaAllowed && (
                  <p className="text-xs text-slate-500">
                    Team以上のプランで設定できます。
                  </p>
                )}
              </div>
            </div>
            {(planEntitlements?.perUserQuotaAllowed ||
              planEntitlements?.perProjectQuotaAllowed) && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busy}
                  data-testid="save-default-limits-btn"
                  onClick={() => void handleSaveDefaultLimits()}
                  className="w-full sm:w-auto min-h-[40px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-xs font-bold whitespace-nowrap"
                >
                  初期上限を保存
                </button>
              </div>
            )}
          </section>
        )}

        {/* Partner-Issued Customer Invoice / Receipt (only visible when partner toggle is ON) */}
        {canManageContract && partnerDocAvailable && (
          <section
            data-testid="settings-partner-docs-section"
            className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-3"
          >
            <h2 className="font-bold text-base">請求書と領収書</h2>
            <p className="text-xs text-slate-500">
              販売会社情報に基づく顧客向け帳票を確認、印刷できます。
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleOpenPartnerDoc("invoice")}
                className="min-h-[40px] rounded-lg border border-emerald-400 text-emerald-700 dark:text-emerald-300 px-4 py-2 text-xs font-bold hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
              >
                請求書を表示
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleOpenPartnerDoc("receipt")}
                className="min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                領収書を表示
              </button>
            </div>
            {partnerDocPreview && (
              <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
                  <div className="font-bold text-sm">
                    {partnerDocPreview.documentType === "receipt" ? "領収書" : "請求書"} ({partnerDocPreview.documentNo})
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 font-semibold hover:bg-slate-200 dark:hover:bg-slate-800"
                    >
                      印刷
                    </button>
                    <button
                      type="button"
                      onClick={() => setPartnerDocPreview(null)}
                      className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 font-semibold hover:bg-slate-200 dark:hover:bg-slate-800"
                    >
                      閉じる
                    </button>
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <div className="text-slate-500">宛先</div>
                    <div className="font-bold">{partnerDocPreview.customerName} 御中</div>
                    <div className="text-slate-500">顧客コード: {partnerDocPreview.customerCode}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">発行元</div>
                    <div className="font-bold">{partnerDocPreview.issuerCompanyName}</div>
                    <div>{partnerDocPreview.issuerAddress}</div>
                    {partnerDocPreview.issuerInvoiceNumber && (
                      <div className="font-mono">登録番号: {partnerDocPreview.issuerInvoiceNumber}</div>
                    )}
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap justify-between gap-2">
                  <span>対象: FitCAD {partnerDocPreview.planLabel} ({partnerDocPreview.billingMonth})</span>
                  <span className="font-bold text-sm">
                    請求金額: ¥{partnerDocPreview.sellingPriceYen.toLocaleString()} ({partnerDocPreview.taxNote})
                  </span>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Personal Workspace Basic Name */}
        {canManageContract && isPersonal && (
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div>
              <h2 className="font-bold text-base">
                ワークスペース基本設定と図面枠連動
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                屋号やワークスペース名称を変更すると、図面枠の会社名欄へ自動連動します。
              </p>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">
                  屋号 / ワークスペース名称（図面枠連動）
                </label>
                <input
                  type="text"
                  value={tenantName}
                  onChange={(e) => setTenantName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  ワークスペース規定言語
                </label>
                <select
                  value={tenantLang}
                  onChange={(e) => setTenantLang(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                >
                  {SUPPORTED_LANGUAGES.map((code) => (
                    <option key={code} value={code}>
                      {LANGUAGE_LABELS[code]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={saveTenantSettings}
                className="rounded-lg bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 px-4 py-2 text-xs font-bold text-white"
              >
                設定を保存
              </button>
            </div>
          </section>
        )}

        {/* Personal -> Corporate Workspace Creation (with data migration choice) */}
        {canManageContract && isPersonal && (
          <section className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div>
              <h2 className="font-bold text-base flex items-center gap-2">
                <Building2 className="h-4 w-4 text-indigo-600" />
                <span>新規法人ワークスペースを開設（準備中）</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                チームでの図面共有や招待リンク運用を行う法人向けプランは現在準備中です。
              </p>
            </div>
            {PAID_PLANS_COMING_SOON ? (
              <div
                data-testid="settings-corp-coming-soon-banner"
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 text-xs text-slate-600 dark:text-slate-300"
              >
                有料プランおよび新規法人ワークスペースの開設は準備中です（近日公開）。
              </div>
            ) : (
              <form onSubmit={handleCreateCorporateWorkspace} className="space-y-4 text-xs">
                <div>
                  <label className="block font-medium mb-1">会社名 / 法人名称</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    data-testid="create-corp-name-input"
                    placeholder="例: 株式会社大井施工パートナーズ"
                    value={newCorpName}
                    onChange={(e) => setNewCorpName(e.target.value)}
                    className="w-full max-w-md rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="font-medium">既存の個人図面と3Dモデルの扱い</div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="migratePersonalData"
                      checked={migrateMode === "keep"}
                      onChange={() => setMigrateMode("keep")}
                    />
                    <span>個人ワークスペースにそのまま残す（法人側は空の状態で開始）</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="migratePersonalData"
                      checked={migrateMode === "migrate"}
                      onChange={() => setMigrateMode("migrate")}
                    />
                    <span>既存の個人図面、フォルダ、3Dモデルをすべて新法人へ移行する</span>
                  </label>
                </div>
                <div>
                  <button
                    type="submit"
                    disabled={busy}
                    data-testid="create-corp-submit-btn"
                    className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 font-bold"
                  >
                    法人ワークスペースを開設する
                  </button>
                </div>
              </form>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
