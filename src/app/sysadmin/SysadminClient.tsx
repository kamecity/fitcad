"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MemberHeader, type NavUserSummary } from "@/components/MemberHeader";

interface SysOverview {
  systemConfig: {
    appCode: string;
    personalFreeMaxDrawings: number;
    personalFreeMaxDbMb: number;
    corporateFreeMaxDrawings: number;
    corporateFreeMaxDbMb: number;
    personalPaidMaxDrawings: number;
    personalPaidMaxDbMb: number;
    corporatePaidMaxDrawings: number;
    corporatePaidMaxDbMb: number;
  };
  tenants: Array<{
    id: string;
    tenantCode: string;
    name: string;
    tenantType: string;
    planType: string;
    isActive: boolean;
    billingStatus: string;
    billableSeats: number;
    maxBillableSeats: number;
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
      isBillable: boolean;
    }>;
  }>;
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

export function SysadminClient({ navUser }: { navUser: NavUserSummary }) {
  const router = useRouter();
  const [data, setData] = useState<SysOverview | null>(null);
  const [activeTab, setActiveTab] = useState<
    "tenants" | "quotas" | "billing" | "ads" | "devices"
  >("tenants");
  const [msg, setMsg] = useState<string | null>(null);

  // New tenant state
  const [newName, setNewName] = useState("");
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [newAdminName, setNewAdminName] = useState("契約管理者");
  const [newPlan, setNewPlan] = useState("CORPORATE_FREE");
  const [newSeats, setNewSeats] = useState(5);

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
      if (json.tenants.length > 0) {
        setBillTenantId((prev) => prev || json.tenants[0].id);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleIssueTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const tenantType = newPlan.startsWith("CORPORATE")
      ? "CORPORATE"
      : "PERSONAL";
    const res = await fetch("/api/sysadmin/tenants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newName,
        tenantType,
        planType: newPlan,
        adminEmail: newAdminEmail,
        adminName: newAdminName,
        maxBillableSeats: newSeats,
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

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <MemberHeader user={navUser} activeRoute="sysadmin" />

      <main className="mx-auto max-w-7xl px-4 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">
              FitCAD システム最高管理者コンソール (/sysadmin)
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              許可固定IP (43.244.58.126) または承認済み端末 OR条件 ＋ SYSADMIN 認可保護中（未認可時は0バイト404応答）
            </p>
          </div>
          {msg && (
            <div className="rounded-lg bg-purple-50 dark:bg-purple-950 border border-purple-300 dark:border-purple-800 px-3.5 py-2 text-xs font-medium text-purple-800 dark:text-purple-200">
              {msg}
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 text-xs font-semibold">
          {(
            [
              ["tenants", "テナント発行・代理ログイン"],
              ["quotas", "3層クォータデフォルト・一括変更"],
              ["billing", "法人入金消込管理"],
              ["ads", "無料枠広告配信管理"],
              ["devices", "承認済み端末管理"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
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
            {activeTab === "tenants" && (
              <div className="space-y-6">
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
                    <label className="block text-xs mb-1">プラン種別</label>
                    <select
                      value={newPlan}
                      onChange={(e) => setNewPlan(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
                    >
                      <option value="CORPORATE_FREE">CORPORATE_FREE</option>
                      <option value="CORPORATE_PAID">CORPORATE_PAID</option>
                      <option value="PERSONAL_FREE">PERSONAL_FREE</option>
                      <option value="PERSONAL_PAID">PERSONAL_PAID</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs mb-1">初期管理者メール</label>
                    <input
                      type="email"
                      required
                      placeholder="admin@example.jp"
                      value={newAdminEmail}
                      onChange={(e) => setNewAdminEmail(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs mb-1">初期管理者氏名</label>
                    <input
                      type="text"
                      required
                      value={newAdminName}
                      onChange={(e) => setNewAdminName(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs mb-1">課金シート上限</label>
                    <input
                      type="number"
                      min={1}
                      value={newSeats}
                      onChange={(e) => setNewSeats(Number(e.target.value))}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-purple-600 hover:bg-purple-700 px-4 py-2 text-xs font-bold text-white"
                  >
                    8桁テナント発行
                  </button>
                </form>

                <div className="space-y-4">
                  {data.tenants.map((ten) => (
                    <div
                      key={ten.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <span className="font-mono font-bold text-blue-600 dark:text-blue-400 mr-2">
                            [{ten.tenantCode}]
                          </span>
                          <span className="font-bold text-base">{ten.name}</span>
                          <span className="ml-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs">
                            {ten.planType}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          <span>
                            課金ID: <b>{ten.billableSeats}</b> / {ten.maxBillableSeats}（総登録 {ten.totalUsers}名）
                          </span>
                          <span>
                            図面: <b>{ten.usedDrawingCount}</b> / {ten.effectiveMaxDrawings}枚
                          </span>
                          <span>
                            容量: <b>{(ten.usedDbBytes / (1024 * 1024)).toFixed(2)}</b> / {ten.effectiveMaxDbMb}MB
                          </span>
                        </div>
                      </div>

                      {/* Layer 2 Individual Tenant Override */}
                      <div className="flex flex-wrap items-center gap-2 text-xs bg-slate-50 dark:bg-slate-950 p-2.5 rounded-lg">
                        <span className="font-semibold">個別クォータ上書き(第2層):</span>
                        <input
                          type="number"
                          placeholder="図面上限(空欄で規定値)"
                          defaultValue={ten.quotaOverrideDrawings ?? ""}
                          onBlur={async (e) => {
                            await fetch(`/api/sysadmin/tenants/${ten.id}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                quotaMaxDrawings: e.target.value
                                  ? Number(e.target.value)
                                  : null,
                              }),
                            });
                            await loadOverview();
                          }}
                          className="w-40 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                        />
                        <input
                          type="number"
                          placeholder="DB容量MB(空欄で規定値)"
                          defaultValue={ten.quotaOverrideDbMb ?? ""}
                          onBlur={async (e) => {
                            await fetch(`/api/sysadmin/tenants/${ten.id}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                quotaMaxDbMb: e.target.value
                                  ? Number(e.target.value)
                                  : null,
                              }),
                            });
                            await loadOverview();
                          }}
                          className="w-40 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                        />
                        <span className="font-semibold ml-2">OEM / ooicp連携(管理者専用):</span>
                        <input
                          type="text"
                          placeholder="OEMブランド名"
                          defaultValue={ten.brandProductTitle || "FitCAD"}
                          onBlur={async (e) => {
                            await fetch(`/api/sysadmin/tenants/${ten.id}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                brandProductTitle: e.target.value,
                              }),
                            });
                            await loadOverview();
                          }}
                          className="w-36 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                        />
                        <input
                          type="text"
                          placeholder="ooicp識別子(大井建設等)"
                          defaultValue={ten.ooicpTenantRef || ""}
                          onBlur={async (e) => {
                            await fetch(`/api/sysadmin/tenants/${ten.id}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                ooicpTenantRef: e.target.value,
                              }),
                            });
                            await loadOverview();
                          }}
                          className="w-40 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                        />
                      </div>

                      {/* Users & Impersonate */}
                      <div className="flex flex-wrap gap-2 pt-1">
                        {ten.users.map((u) => (
                          <div
                            key={u.id}
                            className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs"
                          >
                            <span>
                              {u.displayName} ({u.tenantRole})
                            </span>
                            <button
                              type="button"
                              onClick={() => handleImpersonate(u.id)}
                              className="rounded bg-amber-500 hover:bg-amber-600 px-2 py-0.5 text-[11px] font-bold text-white"
                            >
                              代理ログイン
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === "quotas" && (
              <div className="grid md:grid-cols-2 gap-6">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                  <h2 className="font-bold text-base">
                    第1層: システム全体デフォルト上限値
                  </h2>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block mb-1">個人無料 最大図面数</label>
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
                      <label className="block mb-1">個人無料 最大DB容量(MB)</label>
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
                      <label className="block mb-1">法人無料 最大図面数</label>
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
                      <label className="block mb-1">法人無料 最大DB容量(MB)</label>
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
                    className="rounded-lg bg-purple-600 hover:bg-purple-700 px-4 py-2 text-xs font-bold text-white"
                  >
                    システムデフォルト値を保存
                  </button>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                  <h2 className="font-bold text-base">
                    第2層: プラン別テナント一括クォータ上書き
                  </h2>
                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="block mb-1">対象プラン</label>
                      <select
                        value={bulkPlan}
                        onChange={(e) => setBulkPlan(e.target.value)}
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                      >
                        <option value="PERSONAL_FREE">PERSONAL_FREE</option>
                        <option value="PERSONAL_PAID">PERSONAL_PAID</option>
                        <option value="CORPORATE_FREE">CORPORATE_FREE</option>
                        <option value="CORPORATE_PAID">CORPORATE_PAID</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <input
                        type="number"
                        placeholder="一括図面上限枚数"
                        value={bulkDrawings}
                        onChange={(e) => setBulkDrawings(e.target.value)}
                        className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                      />
                      <input
                        type="number"
                        placeholder="一括DB容量(MB)"
                        value={bulkDbMb}
                        onChange={(e) => setBulkDbMb(e.target.value)}
                        className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleBulkPlanOverride}
                    className="rounded-lg bg-slate-800 hover:bg-slate-900 px-4 py-2 text-xs font-bold text-white"
                  >
                    対象プラン全テナントへ一括適用
                  </button>
                </div>
              </div>
            )}

            {activeTab === "billing" && (
              <div className="space-y-6">
                <form
                  onSubmit={handleConfirmBilling}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid sm:grid-cols-5 gap-3 items-end text-xs"
                >
                  <div>
                    <label className="block mb-1">対象テナント</label>
                    <select
                      value={billTenantId}
                      onChange={(e) => setBillTenantId(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    >
                      {data.tenants.map((ten) => (
                        <option key={ten.id} value={ten.id}>
                          [{ten.tenantCode}] {ten.name} (課金ID:{ten.billableSeats})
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
                          <td className="py-2">
                            ¥{b.amountYen.toLocaleString()}
                          </td>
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

            {activeTab === "devices" && (
              <div className="space-y-6">
                <form
                  onSubmit={handleRegisterDevice}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid sm:grid-cols-3 gap-3 items-end text-xs"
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
          </>
        )}
      </main>
    </div>
  );
}
