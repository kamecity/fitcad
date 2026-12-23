"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  KeyRound,
  LogOut,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  FOUR_CATEGORY_LABELS,
  PLAN_DEFINITIONS,
  type FourPlanCategory,
} from "@/lib/plans";
import { SYSADMIN_PLAN_OPTIONS } from "@/lib/sysadmin-plans";
import { DEFAULT_LEGAL_NOTICE, type LegalNoticeConfig } from "@/lib/legal";

interface SysTenantMember {
  membershipId: string;
  userId: string;
  displayName: string;
  email: string;
  role: string;
  membershipStatus: string;
  isSuspended: boolean;
  lastLoginAt: string | null;
}

interface DirectoryRow {
  membershipId: string;
  userId: string;
  userName: string;
  email: string;
  isSuspended: boolean;
  lastLoginAt: string | null;
  role: "OWNER" | "ADMIN" | "MEMBER";
  membershipStatus: "ACTIVE" | "INVITED" | "REVOKED";
  tenantId: string;
  tenantName: string;
  tenantNumber: string;
  tenantCode: string;
  tenantType: "PERSONAL" | "CORPORATE";
  tenantActive: boolean;
  fourCategory: FourPlanCategory;
  fourCategoryLabel: string;
  planCode: string;
  planName: string;
  seatLimit: number;
  usedDrawingCount: number;
  maxDrawings: number;
  usedDbMb: number;
  storageLimitMb: number;
  clashCheckUsedCount: number;
  clashCheckMonthlyLimit: number | null;
  stripeStatus: string;
  currentPeriodEnd: string | null;
}

interface SysTenantRow {
  id: string;
  tenantCode: string;
  tenantNumber: string;
  name: string;
  tenantType: string;
  planType: string;
  planCode: string;
  planName: string;
  fourCategory: FourPlanCategory;
  fourCategoryLabel: string;
  isActive: boolean;
  billingStatus: string;
  stripeStatus: string;
  currentPeriodEnd: string | null;
  billableSeats: number;
  seatLimit: number;
  maxBillableSeats: number;
  storageLimitMb: number;
  clashCheckMonthlyLimit: number | null;
  clashCheckUsedCount: number;
  apiEnabled: boolean;
  apiKeyPrefix: string | null;
  hasApiKey: boolean;
  apiAllowedIps: string[];
  totalUsers: number;
  usedDrawingCount: number;
  usedDbBytes: number;
  quotaOverrideDrawings: number | null;
  quotaOverrideDbMb: number | null;
  effectiveMaxDrawings: number;
  effectiveMaxDbMb: number;
  brandProductTitle: string;
  ooicpTenantRef: string;
  users: Array<{
    id: string;
    email: string;
    displayName: string;
    tenantRole: string;
    isActive: boolean;
    isSuspended: boolean;
    lastLoginAt: string | null;
    isBillable: boolean;
  }>;
  members: SysTenantMember[];
}

interface SysOverview {
  systemConfig: {
    appCode: string;
    externalApiEnabled: boolean;
    personalFreeMaxDrawings: number;
    personalFreeMaxDbMb: number;
    corporateFreeMaxDrawings: number;
    corporateFreeMaxDbMb: number;
    personalPaidMaxDrawings: number;
    personalPaidMaxDbMb: number;
    corporatePaidMaxDrawings: number;
    corporatePaidMaxDbMb: number;
  };
  legalNotice: LegalNoticeConfig;
  tenants: SysTenantRow[];
  directoryRows: DirectoryRow[];
  billingRecords: Array<{
    id: string;
    tenantId: string;
    tenantCode: string;
    tenantName: string;
    billingMonth: string;
    billableSeats: number;
    amountYen: number;
    status: string;
    note: string | null;
  }>;
  ads: Array<{
    id: string;
    title: string;
    sponsorName: string;
    bannerText: string;
    targetUrl: string;
    placement: string;
    isActive: boolean;
    priority: number;
  }>;
  devices: Array<{
    id: string;
    deviceId: string;
    label: string;
    approvedBy: string | null;
    isActive: boolean;
  }>;
}

const ALL_CATEGORIES: FourPlanCategory[] = [
  "PERSONAL_FREE",
  "PERSONAL_PAID",
  "CORP_FREE",
  "CORP_PAID",
];

const CATEGORY_BADGE_STYLES: Record<FourPlanCategory, string> = {
  PERSONAL_FREE: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  PERSONAL_PAID: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
  CORP_FREE: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  CORP_PAID: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300",
};

export function SysadminClient({
  sysadminUser,
}: {
  sysadminUser: {
    displayName: string;
    email: string;
  };
}) {
  const router = useRouter();
  const [data, setData] = useState<SysOverview | null>(null);
  const [activeTab, setActiveTab] = useState<
    "directory" | "api_gateway" | "quotas" | "billing" | "ads" | "devices" | "legal"
  >("directory");
  const [msg, setMsg] = useState<string | null>(null);

  // 4-Category Multi-Select, Unified Search & Accordion
  const [selectedCategories, setSelectedCategories] = useState<Set<FourPlanCategory>>(
    () => new Set(ALL_CATEGORIES)
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedTenantIds, setExpandedTenantIds] = useState<Set<string>>(
    () => new Set()
  );
  const [editingTenantId, setEditingTenantId] = useState<string | null>(null);

  // Newly issued API key banner (shown once!)
  const [newlyIssuedKey, setNewlyIssuedKey] = useState<{
    tenantName: string;
    rawKey: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  // New tenant issuance state
  const [newName, setNewName] = useState("");
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [newAdminName, setNewAdminName] = useState("契約管理者");
  const [newPlanCode, setNewPlanCode] = useState("CORP_FREE");
  const [newMaxUsers, setNewMaxUsers] = useState(5);

  // Legal notice editor state
  const [legalForm, setLegalForm] = useState<LegalNoticeConfig>(DEFAULT_LEGAL_NOTICE);
  const [savingLegal, setSavingLegal] = useState(false);

  // Bulk quota state
  const [bulkPlan, setBulkPlan] = useState("PERSONAL_FREE");
  const [bulkDrawings, setBulkDrawings] = useState("");
  const [bulkDbMb, setBulkDbMb] = useState("");

  // Billing reconciliation state
  const [billTenantId, setBillTenantId] = useState("");
  const [billMonth, setBillMonth] = useState("2026-12");
  const [billAmount, setBillAmount] = useState("6000");
  const [billNote, setBillNote] = useState("銀行振込入金消込済");

  // Ad state
  const [adTitle, setAdTitle] = useState("");
  const [adSponsor, setAdSponsor] = useState("FitCAD Partner");
  const [adText, setAdText] = useState("");
  const [adUrl, setAdUrl] = useState("/settings");

  // Device state
  const [devId, setDevId] = useState("");
  const [devLabel, setDevLabel] = useState("");

  const loadOverview = useCallback(async () => {
    const res = await fetch("/api/sysadmin/overview");
    if (res.ok) {
      const json = (await res.json()) as SysOverview;
      setData(json);
      if (json.legalNotice) {
        setLegalForm(json.legalNotice);
      }
      if (!billTenantId && json.tenants.length > 0) {
        setBillTenantId(json.tenants[0].id);
      }
    }
  }, [billTenantId]);

  useEffect(() => {
    let active = true;
    void fetch("/api/sysadmin/overview").then(async (res) => {
      if (!active || !res.ok) return;
      const json = (await res.json()) as SysOverview;
      setData(json);
      if (json.legalNotice) {
        setLegalForm(json.legalNotice);
      }
      if (json.tenants.length > 0) {
        setBillTenantId((prev) => prev || json.tenants[0].id);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const toggleCategory = (cat: FourPlanCategory) => {
    setSelectedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  const toggleTenantExpanded = (tenantId: string) => {
    setExpandedTenantIds((prev) => {
      const next = new Set(prev);
      if (next.has(tenantId)) next.delete(tenantId);
      else next.add(tenantId);
      return next;
    });
  };

  const tenantMap = useMemo(() => {
    const map = new Map<string, SysTenantRow>();
    for (const t of data?.tenants || []) {
      map.set(t.id, t);
    }
    return map;
  }, [data]);

  const filteredTenants = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.tenants.filter((t) => {
      if (!selectedCategories.has(t.fourCategory)) return false;
      if (!q) return true;
      if (
        t.name.toLowerCase().includes(q) ||
        t.tenantNumber.toLowerCase().includes(q) ||
        t.tenantCode.toLowerCase().includes(q) ||
        t.planCode.toLowerCase().includes(q) ||
        t.planName.toLowerCase().includes(q)
      ) {
        return true;
      }
      return (t.members || []).some(
        (m) =>
          m.displayName.toLowerCase().includes(q) ||
          m.email.toLowerCase().includes(q)
      );
    });
  }, [data, selectedCategories, searchQuery]);

  const handleSaveLegalNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingLegal(true);
    setMsg(null);
    try {
      const res = await fetch("/api/sysadmin/legal", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(legalForm),
      });
      const out = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        legalNotice?: LegalNoticeConfig;
        error?: string;
      };
      if (!res.ok || !out.ok) {
        setMsg(out.error || "特商法表記の保存に失敗しました。");
        return;
      }
      if (out.legalNotice) {
        setLegalForm(out.legalNotice);
      }
      setMsg("特定商取引法に基づく表記を保存し、公開ページへ即時反映しました。");
    } finally {
      setSavingLegal(false);
    }
  };

  const handleIssueTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const planDef =
      PLAN_DEFINITIONS[newPlanCode as keyof typeof PLAN_DEFINITIONS];
    const isFixedSingleUser =
      planDef?.tenantType === "PERSONAL" && planDef.defaultSeatLimit <= 1;
    const res = await fetch("/api/sysadmin/tenants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newName,
        planCode: newPlanCode,
        adminEmail: newAdminEmail,
        adminName: newAdminName,
        maxUsers: isFixedSingleUser ? 1 : Math.max(1, newMaxUsers),
      }),
    });
    const out = (await res.json()) as {
      ok?: boolean;
      tenant?: { tenantCode: string };
      error?: string;
    };
    if (!res.ok) {
      setMsg(out.error || "発行に失敗しました");
      return;
    }
    setNewName("");
    setNewAdminEmail("");
    setMsg(`8桁テナントコード ${out.tenant?.tenantCode} を新規発行しました。`);
    await loadOverview();
  };

  const handleImpersonate = async (userId: string) => {
    const res = await fetch("/api/sysadmin/impersonate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetUserId: userId }),
    });
    if (res.ok) {
      router.push("/projects");
      router.refresh();
    }
  };

  const handleToggleSuspendUser = async (userId: string, nextSuspend: boolean) => {
    setMsg(null);
    const res = await fetch(`/api/sysadmin/users/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isSuspended: nextSuspend }),
    });
    const out = (await res.json()) as { error?: string };
    if (!res.ok) {
      setMsg(out.error || "アカウント状態の変更に失敗しました。");
      return;
    }
    setMsg(
      nextSuspend
        ? "対象ユーザーアカウントを一時停止しました。"
        : "対象ユーザーアカウントを再開しました。"
    );
    await loadOverview();
  };

  const handlePatchTenant = async (
    tenantId: string,
    patch: Record<string, unknown>,
    tenantNameForKey?: string
  ) => {
    setMsg(null);
    const res = await fetch(`/api/sysadmin/tenants/${tenantId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const out = (await res.json()) as {
      ok?: boolean;
      issuedApiKey?: string | null;
      error?: string;
    };
    if (!res.ok) {
      setMsg(out.error || "テナント設定の更新に失敗しました。");
      return;
    }
    if (out.issuedApiKey) {
      setNewlyIssuedKey({
        tenantName: tenantNameForKey || tenantId,
        rawKey: out.issuedApiKey,
      });
      setCopiedKey(false);
    }
    setMsg("テナント設定を更新しました。");
    await loadOverview();
  };

  const handleToggleGlobalExternalApi = async (nextEnabled: boolean) => {
    setMsg(null);
    const res = await fetch("/api/sysadmin/api-config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ externalApiEnabled: nextEnabled }),
    });
    if (res.ok) {
      setMsg(
        nextEnabled
          ? "外部API全体スイッチを ON（公開）にしました。"
          : "外部API全体スイッチを OFF（全外部リクエストを0バイト404遮断）にしました。"
      );
      await loadOverview();
    }
  };

  const handleSaveSystemDefaults = async () => {
    if (!data) return;
    const res = await fetch("/api/sysadmin/quotas", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "system_defaults",
        ...data.systemConfig,
      }),
    });
    if (res.ok) {
      setMsg("システム全体デフォルトクォータ（第1層）を更新しました。");
      await loadOverview();
    }
  };

  const handleBulkPlanOverride = async () => {
    const res = await fetch("/api/sysadmin/quotas", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "bulk_plan_override",
        targetPlan: bulkPlan,
        bulkMaxDrawings: bulkDrawings ? Number(bulkDrawings) : null,
        bulkMaxDbMb: bulkDbMb ? Number(bulkDbMb) : null,
      }),
    });
    if (res.ok) {
      setMsg(`${bulkPlan} テナントへ第2層クォータ一括変更を適用しました。`);
      await loadOverview();
    }
  };

  const handleConfirmBilling = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/sysadmin/billing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenantId: billTenantId,
        billingMonth: billMonth,
        amountYen: Number(billAmount),
        status: "PAID",
        note: billNote,
      }),
    });
    if (res.ok) {
      setMsg("法人入金消込を登録しました。");
      await loadOverview();
    }
  };

  const handleCreateAd = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/sysadmin/ads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: adTitle,
        sponsorName: adSponsor,
        bannerText: adText,
        targetUrl: adUrl,
      }),
    });
    if (res.ok) {
      setAdTitle("");
      setAdText("");
      setMsg("無料プラン向け広告枠を追加しました。");
      await loadOverview();
    }
  };

  const handleRegisterDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/sysadmin/devices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deviceId: devId,
        label: devLabel,
        isActive: true,
      }),
    });
    if (res.ok) {
      setDevId("");
      setDevLabel("");
      setMsg("承認済み管理端末を追加しました。");
      await loadOverview();
    }
  };

  const handleSysadminLogout = async () => {
    await fetch("/api/sysadmin/auth/logout", { method: "POST" });
    router.push("/sysadmin/login");
    router.refresh();
  };

  const handleFillCurrentBrowserDeviceId = () => {
    if (typeof document === "undefined") return;
    const match = document.cookie
      .split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith("fitcad_device_id="));
    if (match) {
      const value = decodeURIComponent(match.slice("fitcad_device_id=".length));
      setDevId(value);
      setMsg("現在ブラウザの端末IDを入力しました。");
    } else {
      setMsg("端末ID Cookie が見つかりません。ページを再読み込みしてお試しください。");
    }
  };

  const editingTenant = editingTenantId ? tenantMap.get(editingTenantId) : null;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-slate-900 text-slate-100">
        <div className="mx-auto max-w-7xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-purple-600 text-white">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <div className="font-bold text-base leading-tight">
                FitCAD システム管理
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <div className="text-right hidden sm:block">
              <div className="font-semibold text-white">
                {sysadminUser.displayName}
              </div>
              <div className="text-slate-400 font-mono">
                {sysadminUser.email}
              </div>
            </div>
            <button
              type="button"
              data-testid="sysadmin-logout-btn"
              onClick={() => void handleSysadminLogout()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 font-semibold text-slate-100 transition"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>ログアウト</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">
              FitCAD システム管理コンソール
            </h1>
          </div>
          {msg && (
            <div className="rounded-lg bg-purple-50 dark:bg-purple-950 border border-purple-300 dark:border-purple-800 px-3.5 py-2 text-xs font-medium text-purple-800 dark:text-purple-200">
              {msg}
            </div>
          )}
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 text-xs font-semibold">
          {(
            [
              ["directory", "テナントとユーザー管理"],
              ["api_gateway", "外部API公開制御 / ooicp連携窓口"],
              ["quotas", "3層クォータ規定値"],
              ["billing", "法人入金消込履歴"],
              ["ads", "無料枠広告管理"],
              ["devices", "承認済み端末管理"],
              ["legal", "特商法表記"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              data-testid={`sysadmin-tab-${key}`}
              onClick={() => setActiveTab(key)}
              className={`rounded-lg px-3.5 py-2 transition ${
                activeTab === key
                  ? "bg-purple-600 text-white"
                  : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {!data ? (
          <div className="text-sm text-slate-500">読み込み中...</div>
        ) : (
          <>
            {/* TAB 1: Unified User / Tenant / Membership 4-Category Search */}
            {activeTab === "directory" && (
              <div className="space-y-6">
                {/* Filter & Search Bar */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-slate-600 dark:text-slate-300">
                        4分類フィルタ（複数選択可）:
                      </span>
                      {ALL_CATEGORIES.map((cat) => {
                        const active = selectedCategories.has(cat);
                        return (
                          <button
                            key={cat}
                            type="button"
                            data-testid={`sysadmin-filter-${cat}`}
                            aria-pressed={active}
                            onClick={() => toggleCategory(cat)}
                            className={`rounded-full px-3 py-1 font-bold border transition ${
                              active
                                ? "border-purple-600 bg-purple-600 text-white"
                                : "border-slate-300 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                            }`}
                          >
                            {FOUR_CATEGORY_LABELS[cat]}
                          </button>
                        );
                      })}
                    </div>

                    <div className="relative flex-1 min-w-[260px] max-w-md">
                      <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="search"
                        data-testid="sysadmin-directory-search"
                        placeholder="表示名 / メール / 法人名 / 6桁テナント番号で検索"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-9 pr-3 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* Selected Tenant Detail Override Modal / Panel */}
                {editingTenant && (
                  <div className="rounded-xl border-2 border-purple-500 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs">
                    <div className="flex items-center justify-between">
                      <div className="font-bold text-sm">
                        個別クォータと干渉チェック上限設定: {editingTenant.name} (6桁番号:{" "}
                        {editingTenant.tenantNumber})
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditingTenantId(null)}
                        className="text-slate-500 hover:text-slate-800 font-bold"
                      >
                        閉じる ✕
                      </button>
                    </div>
                    <div className="grid sm:grid-cols-5 gap-3 items-end">
                      <div>
                        <label className="block mb-1 font-medium">プラン</label>
                        <select
                          defaultValue={editingTenant.planCode}
                          id={`plan-select-${editingTenant.id}`}
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                        >
                          {(() => {
                            const tType =
                              editingTenant.tenantType === "CORPORATE"
                                ? "CORPORATE"
                                : "PERSONAL";
                            const opts = SYSADMIN_PLAN_OPTIONS[tType];
                            const hasCurrent = opts.some(
                              (o) => o.code === editingTenant.planCode
                            );
                            return (
                              <>
                                {opts.map((opt) => (
                                  <option key={opt.code} value={opt.code}>
                                    {opt.label}
                                  </option>
                                ))}
                                {!hasCurrent && (
                                  <option value={editingTenant.planCode}>
                                    {PLAN_DEFINITIONS[
                                      editingTenant.planCode as keyof typeof PLAN_DEFINITIONS
                                    ]?.name || editingTenant.planCode}
                                  </option>
                                )}
                              </>
                            );
                          })()}
                        </select>
                      </div>
                      <div>
                        <label className="block mb-1 font-medium">最大ユーザー数</label>
                        <input
                          type="number"
                          min={1}
                          defaultValue={editingTenant.seatLimit}
                          id={`seat-override-${editingTenant.id}`}
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                        />
                      </div>
                      <div>
                        <label className="block mb-1 font-medium">図面枚数上限(空=規定)</label>
                        <input
                          type="number"
                          placeholder={String(editingTenant.effectiveMaxDrawings)}
                          defaultValue={editingTenant.quotaOverrideDrawings ?? ""}
                          id={`drw-override-${editingTenant.id}`}
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                        />
                      </div>
                      <div>
                        <label className="block mb-1 font-medium">容量上限MB</label>
                        <input
                          type="number"
                          defaultValue={editingTenant.storageLimitMb}
                          id={`mb-override-${editingTenant.id}`}
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                        />
                      </div>
                      <div>
                        <label className="block mb-1 font-medium">
                          月間干渉回数(空=無制限)
                        </label>
                        <input
                          type="number"
                          min={0}
                          placeholder="空欄で無制限"
                          defaultValue={editingTenant.clashCheckMonthlyLimit ?? ""}
                          id={`clash-override-${editingTenant.id}`}
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                        />
                      </div>
                    </div>
                    <div className="flex justify-between items-center pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          void handlePatchTenant(editingTenant.id, {
                            isActive: !editingTenant.isActive,
                          })
                        }
                        className={`rounded px-3 py-1.5 font-bold ${
                          editingTenant.isActive
                            ? "bg-rose-100 text-rose-800"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {editingTenant.isActive
                          ? "テナント全体を一時停止"
                          : "テナントを再開"}
                      </button>
                      <button
                        type="button"
                        data-testid="sysadmin-save-tenant-override-btn"
                        onClick={() => {
                          const planVal = (
                            document.getElementById(
                              `plan-select-${editingTenant.id}`
                            ) as HTMLSelectElement
                          )?.value;
                          const seatVal = Number(
                            (
                              document.getElementById(
                                `seat-override-${editingTenant.id}`
                              ) as HTMLInputElement
                            )?.value
                          );
                          const drwRaw = (
                            document.getElementById(
                              `drw-override-${editingTenant.id}`
                            ) as HTMLInputElement
                          )?.value;
                          const mbVal = Number(
                            (
                              document.getElementById(
                                `mb-override-${editingTenant.id}`
                              ) as HTMLInputElement
                            )?.value
                          );
                          const clashRaw = (
                            document.getElementById(
                              `clash-override-${editingTenant.id}`
                            ) as HTMLInputElement
                          )?.value;

                          void handlePatchTenant(editingTenant.id, {
                            planCode: planVal,
                            seatLimit: seatVal || editingTenant.seatLimit,
                            quotaMaxDrawings: drwRaw ? Number(drwRaw) : null,
                            storageLimitMb: mbVal || editingTenant.storageLimitMb,
                            quotaMaxDbMb: mbVal || null,
                            clashCheckMonthlyLimit:
                              clashRaw === "" ? null : Number(clashRaw),
                          });
                        }}
                        className="rounded-lg bg-purple-600 hover:bg-purple-700 text-white px-4 py-1.5 font-bold"
                      >
                        上書き設定を保存
                      </button>
                    </div>
                  </div>
                )}

                {/* Tenant-Centric Accordion Table */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50/70 dark:bg-slate-950/50">
                        <th className="p-3 w-8"></th>
                        <th className="p-3">4分類</th>
                        <th className="p-3">テナント (6桁番号)</th>
                        <th className="p-3">プラン</th>
                        <th className="p-3">ユーザー数</th>
                        <th className="p-3">利用クォータ / 干渉回数</th>
                        <th className="p-3">Stripe状態</th>
                        <th className="p-3 text-right">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredTenants.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="p-6 text-center text-slate-400">
                            条件に一致するテナントはありません。
                          </td>
                        </tr>
                      ) : (
                        filteredTenants.map((tenant) => {
                          const q = searchQuery.trim().toLowerCase();
                          const memberMatchesQuery =
                            q.length > 0 &&
                            (tenant.members || []).some(
                              (m) =>
                                m.displayName.toLowerCase().includes(q) ||
                                m.email.toLowerCase().includes(q)
                            );
                          const isExpanded =
                            expandedTenantIds.has(tenant.id) || memberMatchesQuery;
                          const usedDbMb = Number(
                            (tenant.usedDbBytes / (1024 * 1024)).toFixed(2)
                          );
                          return (
                            <React.Fragment key={tenant.id}>
                              <tr
                                data-testid={`sysadmin-tenant-row-${tenant.tenantNumber}`}
                                onClick={() => toggleTenantExpanded(tenant.id)}
                                className={`cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition ${
                                  !tenant.isActive
                                    ? "opacity-55 bg-rose-50/30 dark:bg-rose-950/10"
                                    : ""
                                }`}
                              >
                                <td className="p-3 text-slate-400">
                                  {isExpanded ? (
                                    <ChevronDown className="h-4 w-4" />
                                  ) : (
                                    <ChevronRight className="h-4 w-4" />
                                  )}
                                </td>
                                <td className="p-3 whitespace-nowrap">
                                  <span
                                    className={`rounded-full px-2.5 py-0.5 font-bold ${CATEGORY_BADGE_STYLES[tenant.fourCategory]}`}
                                  >
                                    {tenant.fourCategoryLabel}
                                  </span>
                                </td>
                                <td className="p-3">
                                  <div className="font-semibold">
                                    {tenant.name}
                                    {!tenant.isActive && (
                                      <span className="ml-2 rounded bg-rose-100 text-rose-700 px-1.5 py-0.5 text-[10px] font-bold">
                                        停止中
                                      </span>
                                    )}
                                  </div>
                                  <div className="font-mono text-slate-500">
                                    #{tenant.tenantNumber} ({tenant.tenantCode})
                                  </div>
                                </td>
                                <td className="p-3 whitespace-nowrap">
                                  <div className="font-bold">{tenant.planName}</div>
                                  <div className="font-mono text-[11px] text-slate-500">
                                    {tenant.planCode}
                                  </div>
                                </td>
                                <td className="p-3 whitespace-nowrap font-mono">
                                  {tenant.billableSeats} / {tenant.seatLimit} 名
                                </td>
                                <td className="p-3 whitespace-nowrap">
                                  <div>
                                    図面: {tenant.usedDrawingCount} /{" "}
                                    {tenant.effectiveMaxDrawings}
                                  </div>
                                  <div className="text-slate-500">
                                    {usedDbMb} / {tenant.storageLimitMb} MB | 干渉:{" "}
                                    {tenant.clashCheckUsedCount} /{" "}
                                    {tenant.clashCheckMonthlyLimit === null
                                      ? "無制限"
                                      : tenant.clashCheckMonthlyLimit}
                                  </div>
                                </td>
                                <td className="p-3 whitespace-nowrap">
                                  <span className="font-mono font-semibold">
                                    {tenant.stripeStatus}
                                  </span>
                                </td>
                                <td
                                  className="p-3 whitespace-nowrap text-right"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    data-testid={`sysadmin-edit-tenant-${tenant.tenantNumber}`}
                                    onClick={() => setEditingTenantId(tenant.id)}
                                    className="rounded border border-purple-300 dark:border-purple-700 px-2.5 py-1 font-semibold text-purple-700 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950"
                                  >
                                    上限変更
                                  </button>
                                </td>
                              </tr>
                              {isExpanded && (
                                <tr
                                  data-testid={`sysadmin-tenant-members-${tenant.tenantNumber}`}
                                  className="bg-slate-50/90 dark:bg-slate-950/60"
                                >
                                  <td colSpan={8} className="p-3 pl-10">
                                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                                      <table className="w-full text-left text-xs border-collapse">
                                        <thead>
                                          <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-[11px]">
                                            <th className="px-3 py-2">表示名</th>
                                            <th className="px-3 py-2">Google メール</th>
                                            <th className="px-3 py-2">ロール</th>
                                            <th className="px-3 py-2">状態</th>
                                            <th className="px-3 py-2">最終ログイン</th>
                                            <th className="px-3 py-2 text-right">操作</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                          {(tenant.members || []).length === 0 ? (
                                            <tr>
                                              <td
                                                colSpan={6}
                                                className="px-3 py-3 text-slate-400"
                                              >
                                                所属ユーザーはまだ登録されていません。
                                              </td>
                                            </tr>
                                          ) : (
                                            (tenant.members || []).map((m) => (
                                              <tr
                                                key={m.membershipId}
                                                className={
                                                  m.isSuspended ||
                                                  m.membershipStatus === "REVOKED"
                                                    ? "opacity-60"
                                                    : ""
                                                }
                                              >
                                                <td className="px-3 py-2 font-semibold">
                                                  {m.displayName}
                                                </td>
                                                <td className="px-3 py-2 font-mono text-slate-500">
                                                  {m.email}
                                                </td>
                                                <td className="px-3 py-2 whitespace-nowrap">
                                                  {tenant.tenantType === "PERSONAL"
                                                    ? "本人 (OWNER)"
                                                    : m.role}
                                                </td>
                                                <td className="px-3 py-2 whitespace-nowrap">
                                                  {m.isSuspended ? (
                                                    <span className="rounded bg-rose-100 text-rose-700 px-1.5 py-0.5 text-[10px] font-bold">
                                                      停止中
                                                    </span>
                                                  ) : (
                                                    <span className="rounded bg-emerald-100 text-emerald-800 px-1.5 py-0.5 text-[10px] font-bold">
                                                      {m.membershipStatus}
                                                    </span>
                                                  )}
                                                </td>
                                                <td className="px-3 py-2 whitespace-nowrap text-slate-500">
                                                  {m.lastLoginAt
                                                    ? new Date(
                                                        m.lastLoginAt
                                                      ).toLocaleString("ja-JP")
                                                    : "-"}
                                                </td>
                                                <td className="px-3 py-2 whitespace-nowrap text-right space-x-1.5">
                                                  <button
                                                    type="button"
                                                    data-testid={`sysadmin-suspend-user-${m.userId}`}
                                                    onClick={() =>
                                                      void handleToggleSuspendUser(
                                                        m.userId,
                                                        !m.isSuspended
                                                      )
                                                    }
                                                    className={`rounded border px-2 py-1 font-semibold ${
                                                      m.isSuspended
                                                        ? "border-emerald-400 text-emerald-700"
                                                        : "border-rose-300 text-rose-700"
                                                    }`}
                                                  >
                                                    {m.isSuspended ? "再開" : "停止"}
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      void handleImpersonate(m.userId)
                                                    }
                                                    className="rounded bg-slate-800 hover:bg-slate-700 text-white px-2 py-1 font-semibold"
                                                  >
                                                    代理ログイン
                                                  </button>
                                                </td>
                                              </tr>
                                            ))
                                          )}
                                        </tbody>
                                      </table>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Manual New Tenant Issuance */}
                <form
                  onSubmit={handleIssueTenant}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
                >
                  <div>
                    <label className="block text-xs mb-1">新規テナント名</label>
                    <input
                      type="text"
                      required
                      placeholder="例: 大井建設株式会社"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs mb-1">
                      初期管理者 Google メール
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="google-account@gmail.com"
                      title="Googleログインに使用するアカウントのメールアドレスを入力してください"
                      value={newAdminEmail}
                      onChange={(e) => setNewAdminEmail(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs mb-1">初期管理者名</label>
                    <input
                      type="text"
                      required
                      value={newAdminName}
                      onChange={(e) => setNewAdminName(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs mb-1">初期プラン</label>
                    <select
                      data-testid="sysadmin-new-plan-select"
                      value={newPlanCode}
                      onChange={(e) => {
                        const next = e.target.value;
                        setNewPlanCode(next);
                        const nextDef =
                          PLAN_DEFINITIONS[next as keyof typeof PLAN_DEFINITIONS];
                        if (nextDef) {
                          setNewMaxUsers(nextDef.defaultSeatLimit);
                        }
                      }}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
                    >
                      <optgroup label="法人">
                        {SYSADMIN_PLAN_OPTIONS.CORPORATE.map((opt) => (
                          <option key={opt.code} value={opt.code}>
                            {opt.label}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="個人">
                        {SYSADMIN_PLAN_OPTIONS.PERSONAL.map((opt) => (
                          <option key={opt.code} value={opt.code}>
                            {opt.label}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs mb-1">最大ユーザー数</label>
                    {(() => {
                      const selDef =
                        PLAN_DEFINITIONS[
                          newPlanCode as keyof typeof PLAN_DEFINITIONS
                        ];
                      const isFixedSingle =
                        selDef?.tenantType === "PERSONAL" &&
                        selDef.defaultSeatLimit <= 1;
                      return (
                        <input
                          type="number"
                          min={1}
                          disabled={isFixedSingle}
                          value={isFixedSingle ? 1 : newMaxUsers}
                          onChange={(e) =>
                            setNewMaxUsers(
                              Math.max(1, Number(e.target.value) || 1)
                            )
                          }
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-60 px-2.5 py-1.5 text-xs"
                        />
                      );
                    })()}
                  </div>
                  <button
                    type="submit"
                    data-testid="sysadmin-issue-tenant-btn"
                    className="rounded-lg bg-purple-600 hover:bg-purple-700 px-4 py-2 text-xs font-bold text-white"
                  >
                    テナント新規発行
                  </button>
                </form>
              </div>
            )}

            {/* TAB 2: External API Public Switch & ooicp Integration Gateway */}
            {activeTab === "api_gateway" && (
              <div className="space-y-6 text-xs">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-base font-bold flex items-center gap-2">
                      <ShieldAlert className="h-5 w-5 text-purple-600" />
                      <span>外部 API 公開（全体マスタースイッチ）</span>
                    </div>
                    <p className="text-slate-500">
                      OFF（既定）のとき、外部連携窓口（/api/external/v1/*）への全アクセスに対してボディ完全空（0バイト）の HTTP 404 を返します。
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="sysadmin-global-api-toggle"
                    onClick={() =>
                      void handleToggleGlobalExternalApi(
                        !data.systemConfig.externalApiEnabled
                      )
                    }
                    className={`rounded-xl px-5 py-2.5 text-sm font-extrabold transition ${
                      data.systemConfig.externalApiEnabled
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    外部 API 公開:{" "}
                    {data.systemConfig.externalApiEnabled ? "ON（有効）" : "OFF（遮断中）"}
                  </button>
                </div>

                {newlyIssuedKey && (
                  <div className="rounded-xl border-2 border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 p-4 space-y-2">
                    <div className="font-bold text-emerald-900 dark:text-emerald-200">
                      APIキーを発行しました（対象: {newlyIssuedKey.tenantName}）※平文キーはこの画面で一度のみ表示されます。DBにはSHA-256ハッシュのみ保存されています。
                    </div>
                    <div className="flex items-center gap-2">
                      <code
                        data-testid="newly-issued-api-key"
                        className="flex-1 rounded bg-white dark:bg-slate-900 border border-emerald-300 px-3 py-1.5 font-mono text-xs select-all"
                      >
                        {newlyIssuedKey.rawKey}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(newlyIssuedKey.rawKey);
                          setCopiedKey(true);
                        }}
                        className="inline-flex items-center gap-1 rounded bg-emerald-700 text-white px-3 py-1.5 font-bold"
                      >
                        {copiedKey ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>コピー</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
                  <div className="font-bold text-sm">
                    ooicp（大井コーポレートポータル）連携窓口エンドポイント一覧
                  </div>
                  <div className="grid sm:grid-cols-3 gap-2 font-mono text-[11px]">
                    <div className="rounded bg-slate-50 dark:bg-slate-800 p-2.5">
                      <div className="font-bold text-blue-600">
                        GET /api/external/v1/projects
                      </div>
                      <div className="font-sans text-slate-500 mt-0.5">
                        案件・フォルダ・図面・モデルセット一覧取得
                      </div>
                    </div>
                    <div className="rounded bg-slate-50 dark:bg-slate-800 p-2.5">
                      <div className="font-bold text-blue-600">
                        POST /api/external/v1/share-links
                      </div>
                      <div className="font-sans text-slate-500 mt-0.5">
                        図面 / 2.5DモデルのQR共有リンク発行
                      </div>
                    </div>
                    <div className="rounded bg-slate-50 dark:bg-slate-800 p-2.5">
                      <div className="font-bold text-blue-600">
                        GET / POST /api/external/v1/sync
                      </div>
                      <div className="font-sans text-slate-500 mt-0.5">
                        コメント・軽量2.5D干渉チェック結果の非同期同期
                      </div>
                    </div>
                  </div>
                </div>

                {/* Per-Tenant API Access Table */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="p-3">テナント (6桁番号)</th>
                        <th className="p-3">個別APIスイッチ</th>
                        <th className="p-3">APIキー状態</th>
                        <th className="p-3">許可IPホワイトリスト / ooicp識別子</th>
                        <th className="p-3 text-right">キー操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {data.tenants.map((t) => (
                        <tr key={t.id}>
                          <td className="p-3">
                            <div className="font-bold">{t.name}</div>
                            <div className="font-mono text-slate-500">
                              #{t.tenantNumber} ({t.fourCategoryLabel})
                            </div>
                          </td>
                          <td className="p-3">
                            <button
                              type="button"
                              data-testid={`tenant-api-toggle-${t.tenantNumber}`}
                              onClick={() =>
                                void handlePatchTenant(t.id, {
                                  apiEnabled: !t.apiEnabled,
                                })
                              }
                              className={`rounded-full px-3 py-1 font-bold ${
                                t.apiEnabled
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                              }`}
                            >
                              {t.apiEnabled ? "許可 (ON)" : "無効 (OFF)"}
                            </button>
                          </td>
                          <td className="p-3 font-mono">
                            {t.hasApiKey ? t.apiKeyPrefix || "設定済" : "未発行"}
                          </td>
                          <td className="p-3">
                            <div className="flex flex-wrap gap-1.5 items-center">
                              <input
                                type="text"
                                defaultValue={
                                  t.apiAllowedIps.length > 0
                                    ? t.apiAllowedIps.join(", ")
                                    : "43.244.58.126"
                                }
                                id={`api-ips-${t.id}`}
                                placeholder="43.244.58.126"
                                className="w-44 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 font-mono"
                              />
                              <input
                                type="text"
                                defaultValue={t.ooicpTenantRef}
                                id={`ooicp-ref-${t.id}`}
                                placeholder="ooicp識別子(任意)"
                                className="w-32 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                              />
                              <button
                                type="button"
                                data-testid={`save-api-ips-${t.tenantNumber}`}
                                onClick={() => {
                                  const rawIps =
                                    (
                                      document.getElementById(
                                        `api-ips-${t.id}`
                                      ) as HTMLInputElement
                                    )?.value || "";
                                  const refVal =
                                    (
                                      document.getElementById(
                                        `ooicp-ref-${t.id}`
                                      ) as HTMLInputElement
                                    )?.value || "";
                                  void handlePatchTenant(t.id, {
                                    apiAllowedIps: rawIps
                                      .split(",")
                                      .map((s) => s.trim())
                                      .filter(Boolean),
                                    ooicpTenantRef: refVal,
                                  });
                                }}
                                className="rounded bg-slate-800 text-white px-2.5 py-1 font-semibold"
                              >
                                保存
                              </button>
                            </div>
                          </td>
                          <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              data-testid={`issue-api-key-${t.tenantNumber}`}
                              onClick={() =>
                                void handlePatchTenant(
                                  t.id,
                                  { apiKeyAction: "issue", apiEnabled: true },
                                  t.name
                                )
                              }
                              className="inline-flex items-center gap-1 rounded bg-purple-600 hover:bg-purple-700 text-white px-2.5 py-1 font-bold"
                            >
                              <KeyRound className="h-3 w-3" />
                              <span>{t.hasApiKey ? "再発行" : "キー発行"}</span>
                            </button>
                            {t.hasApiKey && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handlePatchTenant(t.id, {
                                    apiKeyAction: "revoke",
                                    apiEnabled: false,
                                  })
                                }
                                className="rounded border border-rose-300 text-rose-700 px-2 py-1 font-semibold"
                              >
                                失効
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 3: Quotas */}
            {activeTab === "quotas" && (
              <div className="space-y-6 text-xs">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                  <div className="font-bold text-sm">
                    第1層：システム全体デフォルトクォータ
                  </div>
                  <div className="grid sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block mb-1">個人無料 最大図面枚数</label>
                      <input
                        type="number"
                        value={data.systemConfig.personalFreeMaxDrawings}
                        onChange={(e) =>
                          setData({
                            ...data,
                            systemConfig: {
                              ...data.systemConfig,
                              personalFreeMaxDrawings: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block mb-1">個人無料 容量(MB)</label>
                      <input
                        type="number"
                        value={data.systemConfig.personalFreeMaxDbMb}
                        onChange={(e) =>
                          setData({
                            ...data,
                            systemConfig: {
                              ...data.systemConfig,
                              personalFreeMaxDbMb: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block mb-1">法人無料 最大図面枚数</label>
                      <input
                        type="number"
                        value={data.systemConfig.corporateFreeMaxDrawings}
                        onChange={(e) =>
                          setData({
                            ...data,
                            systemConfig: {
                              ...data.systemConfig,
                              corporateFreeMaxDrawings: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block mb-1">法人無料 容量(MB)</label>
                      <input
                        type="number"
                        value={data.systemConfig.corporateFreeMaxDbMb}
                        onChange={(e) =>
                          setData({
                            ...data,
                            systemConfig: {
                              ...data.systemConfig,
                              corporateFreeMaxDbMb: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveSystemDefaults}
                    className="rounded-lg bg-purple-600 hover:bg-purple-700 text-white px-4 py-2 font-bold"
                  >
                    デフォルト値を保存
                  </button>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <div className="font-bold text-sm">
                    第2層：プラン種別ごとの一括上書き
                  </div>
                  <div className="grid sm:grid-cols-4 gap-3 items-end">
                    <select
                      value={bulkPlan}
                      onChange={(e) => setBulkPlan(e.target.value)}
                      className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    >
                      <option value="PERSONAL_FREE">PERSONAL_FREE</option>
                      <option value="PERSONAL_PAID">PERSONAL_PAID</option>
                      <option value="CORPORATE_FREE">CORPORATE_FREE</option>
                      <option value="CORPORATE_PAID">CORPORATE_PAID</option>
                    </select>
                    <input
                      type="number"
                      placeholder="図面枚数上限 (空欄で解除)"
                      value={bulkDrawings}
                      onChange={(e) => setBulkDrawings(e.target.value)}
                      className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                    <input
                      type="number"
                      placeholder="容量上限MB (空欄で解除)"
                      value={bulkDbMb}
                      onChange={(e) => setBulkDbMb(e.target.value)}
                      className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                    <button
                      type="button"
                      onClick={handleBulkPlanOverride}
                      className="rounded-lg bg-slate-800 text-white px-4 py-2 font-bold"
                    >
                      一括適用
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: Manual Corporate Billing Records */}
            {activeTab === "billing" && (
              <div className="space-y-6 text-xs">
                <form
                  onSubmit={handleConfirmBilling}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid sm:grid-cols-5 gap-3 items-end"
                >
                  <div>
                    <label className="block mb-1">対象テナント</label>
                    <select
                      value={billTenantId}
                      onChange={(e) => setBillTenantId(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    >
                      {data.tenants.map((t) => (
                        <option key={t.id} value={t.id}>
                          [{t.tenantCode}] {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block mb-1">対象年月</label>
                    <input
                      type="text"
                      value={billMonth}
                      onChange={(e) => setBillMonth(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block mb-1">消込金額(円)</label>
                    <input
                      type="number"
                      value={billAmount}
                      onChange={(e) => setBillAmount(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block mb-1">備考</label>
                    <input
                      type="text"
                      value={billNote}
                      onChange={(e) => setBillNote(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-4 py-2 font-bold text-white"
                  >
                    入金消込を確定
                  </button>
                </form>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-2">対象年月</th>
                        <th className="py-2">8桁コード / テナント名</th>
                        <th className="py-2">課金ID数</th>
                        <th className="py-2">金額</th>
                        <th className="py-2">状態</th>
                        <th className="py-2">メモ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {data.billingRecords.map((b) => (
                        <tr key={b.id}>
                          <td className="py-2 font-mono">{b.billingMonth}</td>
                          <td className="py-2">
                            [{b.tenantCode}] {b.tenantName}
                          </td>
                          <td className="py-2">{b.billableSeats} ID</td>
                          <td className="py-2">¥{b.amountYen.toLocaleString()}</td>
                          <td className="py-2 font-bold text-emerald-600">
                            {b.status}
                          </td>
                          <td className="py-2 text-slate-500">{b.note}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 5: Ads */}
            {activeTab === "ads" && (
              <div className="space-y-6">
                <form
                  onSubmit={handleCreateAd}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid sm:grid-cols-5 gap-3 items-end text-xs"
                >
                  <input
                    type="text"
                    required
                    placeholder="広告タイトル"
                    value={adTitle}
                    onChange={(e) => setAdTitle(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                  <input
                    type="text"
                    required
                    placeholder="スポンサー名"
                    value={adSponsor}
                    onChange={(e) => setAdSponsor(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                  <input
                    type="text"
                    required
                    placeholder="バナー告知文"
                    value={adText}
                    onChange={(e) => setAdText(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                  <input
                    type="text"
                    required
                    placeholder="リンク先URL"
                    value={adUrl}
                    onChange={(e) => setAdUrl(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-purple-600 hover:bg-purple-700 px-4 py-2 font-bold text-white"
                  >
                    広告枠を追加
                  </button>
                </form>

                <div className="grid sm:grid-cols-2 gap-4">
                  {data.ads.map((ad) => (
                    <div
                      key={ad.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm">{ad.title}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch("/api/sysadmin/ads", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                id: ad.id,
                                isActive: !ad.isActive,
                              }),
                            });
                            await loadOverview();
                          }}
                          className={`rounded px-2 py-0.5 font-semibold ${
                            ad.isActive
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {ad.isActive ? "配信中" : "停止"}
                        </button>
                      </div>
                      <div className="text-slate-500">
                        提供: {ad.sponsorName} | 配置: {ad.placement}
                      </div>
                      <div>{ad.bannerText}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 6: Approved Devices */}
            {activeTab === "devices" && (
              <div className="space-y-6">
                <form
                  onSubmit={handleRegisterDevice}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid sm:grid-cols-4 gap-3 items-end text-xs"
                >
                  <input
                    type="text"
                    required
                    placeholder="承認端末識別ID (UUID等)"
                    value={devId}
                    onChange={(e) => setDevId(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                  <input
                    type="text"
                    required
                    placeholder="端末ラベル (例: 現場巡回ノートPC)"
                    value={devLabel}
                    onChange={(e) => setDevLabel(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={handleFillCurrentBrowserDeviceId}
                    className="rounded-lg border border-purple-300 dark:border-purple-700 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 px-3 py-2 font-semibold text-purple-700 dark:text-purple-200"
                  >
                    現在ブラウザの端末IDを入力
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-purple-600 hover:bg-purple-700 px-4 py-2 font-bold text-white"
                  >
                    承認端末を登録
                  </button>
                </form>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-2">端末ID</th>
                        <th className="py-2">ラベル</th>
                        <th className="py-2">承認者</th>
                        <th className="py-2">ステータス</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {data.devices.map((d) => (
                        <tr key={d.id}>
                          <td className="py-2 font-mono">{d.deviceId}</td>
                          <td className="py-2">{d.label}</td>
                          <td className="py-2">{d.approvedBy}</td>
                          <td className="py-2">
                            <button
                              type="button"
                              onClick={async () => {
                                await fetch("/api/sysadmin/devices", {
                                  method: "POST",
                                  headers: {
                                    "Content-Type": "application/json",
                                  },
                                  body: JSON.stringify({
                                    deviceId: d.deviceId,
                                    isActive: !d.isActive,
                                  }),
                                });
                                await loadOverview();
                              }}
                              className={`rounded px-2 py-0.5 font-bold ${
                                d.isActive
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-red-100 text-red-800"
                              }`}
                            >
                              {d.isActive ? "承認有効" : "無効化済"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 7: Legal Notice Editor (/legal) */}
            {activeTab === "legal" && (
              <form
                onSubmit={handleSaveLegalNotice}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div>
                    <h2 className="text-base font-bold">
                      特定商取引法に基づく表記
                    </h2>
                  </div>
                  <a
                    href="/legal"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>公開ページを確認</span>
                  </a>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block mb-1 font-semibold">販売事業者名</label>
                    <input
                      type="text"
                      required
                      data-testid="legal-input-sellerName"
                      value={legalForm.sellerName}
                      onChange={(e) =>
                        setLegalForm({ ...legalForm, sellerName: e.target.value })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-semibold">運営統括責任者</label>
                    <input
                      type="text"
                      required
                      value={legalForm.representativeName}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          representativeName: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-semibold">郵便番号</label>
                    <input
                      type="text"
                      required
                      value={legalForm.postalCode}
                      onChange={(e) =>
                        setLegalForm({ ...legalForm, postalCode: e.target.value })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-semibold">最終更新日</label>
                    <input
                      type="text"
                      required
                      value={legalForm.effectiveDate}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          effectiveDate: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-semibold">所在地</label>
                    <input
                      type="text"
                      required
                      value={legalForm.address}
                      onChange={(e) =>
                        setLegalForm({ ...legalForm, address: e.target.value })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-semibold">電話番号</label>
                    <input
                      type="text"
                      required
                      value={legalForm.contactPhone}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          contactPhone: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-semibold">メールアドレス</label>
                    <input
                      type="email"
                      required
                      value={legalForm.contactEmail}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          contactEmail: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-semibold">サービス名</label>
                    <input
                      type="text"
                      required
                      value={legalForm.serviceName}
                      onChange={(e) =>
                        setLegalForm({ ...legalForm, serviceName: e.target.value })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-semibold">販売URL</label>
                    <input
                      type="text"
                      required
                      value={legalForm.publicUrl}
                      onChange={(e) =>
                        setLegalForm({ ...legalForm, publicUrl: e.target.value })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-semibold">受付時間</label>
                    <textarea
                      rows={2}
                      required
                      value={legalForm.businessHours}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          businessHours: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-semibold">
                      商品代金以外の必要料金
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={legalForm.additionalFees}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          additionalFees: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-semibold">支払方法</label>
                    <textarea
                      rows={2}
                      required
                      value={legalForm.paymentMethods}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          paymentMethods: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-semibold">支払時期</label>
                    <textarea
                      rows={3}
                      required
                      value={legalForm.paymentTiming}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          paymentTiming: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-semibold">
                      役務または商品の引渡時期
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={legalForm.deliveryTiming}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          deliveryTiming: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-semibold">
                      解約および返品と返金に関する条件
                    </label>
                    <textarea
                      rows={4}
                      required
                      value={legalForm.cancellationPolicy}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          cancellationPolicy: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-semibold">サポート体制</label>
                    <textarea
                      rows={2}
                      required
                      value={legalForm.supportPolicy}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          supportPolicy: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-semibold">動作環境</label>
                    <textarea
                      rows={2}
                      required
                      value={legalForm.operatingEnvironment}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          operatingEnvironment: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={savingLegal}
                    data-testid="sysadmin-save-legal-btn"
                    className="rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-50 px-5 py-2 font-bold text-white"
                  >
                    {savingLegal ? "保存中..." : "特商法表記を保存"}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </main>
    </div>
  );
}
