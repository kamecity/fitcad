"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Check, Link2, Plus, RefreshCw, X } from "lucide-react";
import {
  DEFAULT_PARTNER_WHOLESALE_RATES,
  PARTNER_STATUS_LABELS,
  type PartnerRateHistoryEntry,
  type PartnerStatus,
  type PartnerWholesaleRates,
} from "@/lib/partners";
import { formatYen } from "@/lib/tenant-contract";

interface LinkedTenantSummary {
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  planId: string;
  planLabel: string;
  isActive: boolean;
  sellingPriceYen: number;
  wholesaleCostYen: number;
  grossProfitYen: number;
  wholesaleOverrideYen: number | null;
  invoiceIssuanceEnabled: boolean;
}

interface PartnerRow {
  id: string;
  companyName: string;
  slug: string;
  status: PartnerStatus;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  address: string;
  invoiceRegistrationNo: string;
  memo: string;
  termsAcceptedAt: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
  wholesaleRates: PartnerWholesaleRates;
  rateHistory: PartnerRateHistoryEntry[];
  linkedTenantCount: number;
  monthlySellingTotalYen: number;
  monthlyWholesaleTotalYen: number;
  monthlyGrossProfitTotalYen: number;
  linkedTenants: LinkedTenantSummary[];
  createdAt: string;
  updatedAt: string;
}

interface AvailableTenantOption {
  id: string;
  tenantCode: string;
  name: string;
  partnerId: string | null;
}

function summarizeRates(rates: PartnerWholesaleRates): string {
  if (rates.mode === "uniform") {
    return `一律 ${rates.uniformRatePct}%`;
  }
  return `Personal ${rates.planRatesPct.personal}% / Basic ${rates.planRatesPct.basic}% / Team ${rates.planRatesPct.team}% / Pro ${rates.planRatesPct.pro}% / Enterprise ${rates.planRatesPct.enterprise ?? rates.uniformRatePct}%`;
}

export function SysadminPartnersPanel({
  onNotice,
}: {
  onNotice: (msg: string) => void;
}) {
  const [partners, setPartners] = useState<PartnerRow[]>([]);
  const [availableTenants, setAvailableTenants] = useState<AvailableTenantOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [formCompanyName, setFormCompanyName] = useState("");
  const [formSlug, setFormSlug] = useState("");
  const [formContactName, setFormContactName] = useState("");
  const [formContactEmail, setFormContactEmail] = useState("");
  const [formContactPhone, setFormContactPhone] = useState("");
  const [formAddress, setFormAddress] = useState("");
  const [formInvoiceNo, setFormInvoiceNo] = useState("");
  const [formMemo, setFormMemo] = useState("");
  const [formUniformRate, setFormUniformRate] = useState("70");

  // Rate edit modal
  const [rateTarget, setRateTarget] = useState<PartnerRow | null>(null);
  const [rateDraft, setRateDraft] = useState<PartnerWholesaleRates>(
    DEFAULT_PARTNER_WHOLESALE_RATES
  );
  const [rateNote, setRateNote] = useState("");

  // Link tenants modal
  const [linkTarget, setLinkTarget] = useState<PartnerRow | null>(null);
  const [selectedTenantToLink, setSelectedTenantToLink] = useState("");

  const loadPartners = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/sysadmin/partners");
      if (res.ok) {
        const json = (await res.json()) as {
          partners?: PartnerRow[];
          availableTenants?: AvailableTenantOption[];
        };
        setPartners(json.partners || []);
        setAvailableTenants(json.availableTenants || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadPartners();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadPartners]);

  const handleCreatePartner = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const rateNum = Number(formUniformRate);
      const res = await fetch("/api/sysadmin/partners", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: formCompanyName,
          slug: formSlug,
          status: "ACTIVE",
          contactName: formContactName,
          contactEmail: formContactEmail,
          contactPhone: formContactPhone,
          address: formAddress,
          invoiceRegistrationNo: formInvoiceNo,
          memo: formMemo,
          wholesaleRates: {
            mode: "uniform",
            uniformRatePct: Number.isFinite(rateNum) ? rateNum : 70,
            planRatesPct: { ...DEFAULT_PARTNER_WHOLESALE_RATES.planRatesPct },
          },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErrorMsg(json.error || "販売会社の登録に失敗しました。");
        return;
      }
      setShowCreateModal(false);
      setFormCompanyName("");
      setFormSlug("");
      setFormContactName("");
      setFormContactEmail("");
      setFormContactPhone("");
      setFormAddress("");
      setFormInvoiceNo("");
      setFormMemo("");
      onNotice("販売会社を登録しました。");
      await loadPartners();
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (p: PartnerRow, nextStatus: PartnerStatus) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/sysadmin/partners/${p.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(json.error || "ステータス更新に失敗しました。");
        return;
      }
      onNotice(`「${p.companyName}」を${PARTNER_STATUS_LABELS[nextStatus]}に変更しました。`);
      await loadPartners();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRates = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rateTarget) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/sysadmin/partners/${rateTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wholesaleRates: rateDraft,
          rateChangeNote: rateNote,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErrorMsg(json.error || "仕切り率の更新に失敗しました。");
        return;
      }
      setRateTarget(null);
      setRateNote("");
      onNotice(`「${rateTarget.companyName}」の仕切り率を更新しました。`);
      await loadPartners();
    } finally {
      setBusy(false);
    }
  };

  const handleLinkTenant = async (partnerId: string, tenantId: string) => {
    if (!tenantId) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/sysadmin/partners/${partnerId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ linkTenantId: tenantId }),
      });
      if (res.ok) {
        setSelectedTenantToLink("");
        onNotice("顧客テナントを販売会社へ紐付けました。");
        await loadPartners();
        const refreshed = await fetch("/api/sysadmin/partners");
        if (refreshed.ok) {
          const j = (await refreshed.json()) as { partners?: PartnerRow[] };
          const updated = (j.partners || []).find((x) => x.id === partnerId) || null;
          setLinkTarget(updated);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUnlinkTenant = async (partnerId: string, tenantId: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/sysadmin/partners/${partnerId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ unlinkTenantId: tenantId }),
      });
      if (res.ok) {
        onNotice("顧客テナントの紐付けを解除しました。");
        await loadPartners();
        const refreshed = await fetch("/api/sysadmin/partners");
        if (refreshed.ok) {
          const j = (await refreshed.json()) as { partners?: PartnerRow[] };
          const updated = (j.partners || []).find((x) => x.id === partnerId) || null;
          setLinkTarget(updated);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleInvoice = async (
    partnerId: string,
    tenantId: string,
    nextVal: boolean
  ) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/sysadmin/partners/${partnerId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          updateContractTenantId: tenantId,
          invoiceIssuanceEnabled: nextVal,
        }),
      });
      if (res.ok) {
        onNotice(`請求書と領収書の発行代行を${nextVal ? "ON" : "OFF"}にしました。`);
        await loadPartners();
        const refreshed = await fetch("/api/sysadmin/partners");
        if (refreshed.ok) {
          const j = (await refreshed.json()) as { partners?: PartnerRow[] };
          const updated = (j.partners || []).find((x) => x.id === partnerId) || null;
          setLinkTarget(updated);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="sysadmin-partners-panel" className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold">販売会社一覧（卸売と再販）</h2>
          <p className="text-slate-500 mt-0.5">
            仕切り型では運営から販売会社へ月次で一括請求する前提で集計します。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadPartners()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>更新</span>
          </button>
          <button
            type="button"
            data-testid="sysadmin-add-partner-btn"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white px-3.5 py-1.5 font-bold"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>販売会社を新規登録</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/50 dark:border-rose-800 px-3 py-2 text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      <div className="overflow-x-auto fitcad-table-scroll rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full min-w-[960px] text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500 whitespace-nowrap">
              <th className="p-3">会社名</th>
              <th className="p-3">代理店コード</th>
              <th className="p-3">ステータス</th>
              <th className="p-3">仕切り率</th>
              <th className="p-3">契約テナント数</th>
              <th className="p-3">月次一括請求予定</th>
              <th className="p-3">担当者と連絡先</th>
              <th className="p-3">メモ</th>
              <th className="p-3 text-right">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {loading && partners.length === 0 ? (
              <tr>
                <td colSpan={9} className="p-6 text-center text-slate-500">
                  読み込み中...
                </td>
              </tr>
            ) : partners.length === 0 ? (
              <tr>
                <td colSpan={9} className="p-6 text-center text-slate-500">
                  登録されている販売会社はありません。
                </td>
              </tr>
            ) : (
              partners.map((p) => (
                <tr key={p.id} data-testid={`partner-row-${p.slug}`}>
                  <td className="p-3 font-bold">
                    <div>{p.companyName}</div>
                    {p.invoiceRegistrationNo && (
                      <div className="font-mono font-normal text-slate-500">
                        {p.invoiceRegistrationNo}
                      </div>
                    )}
                  </td>
                  <td className="p-3 font-mono whitespace-nowrap">{p.slug}</td>
                  <td className="p-3 whitespace-nowrap">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 font-bold ${
                        p.status === "ACTIVE"
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                          : p.status === "PENDING"
                            ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                            : "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                      }`}
                    >
                      {PARTNER_STATUS_LABELS[p.status]}
                    </span>
                  </td>
                  <td className="p-3">{summarizeRates(p.wholesaleRates)}</td>
                  <td className="p-3 whitespace-nowrap font-mono">
                    {p.linkedTenantCount} 社
                  </td>
                  <td className="p-3 whitespace-nowrap font-mono font-semibold">
                    {formatYen(p.monthlyWholesaleTotalYen)}
                  </td>
                  <td className="p-3">
                    <div>{p.contactName || "-"}</div>
                    <div className="text-slate-500">{p.contactEmail}</div>
                    {p.contactPhone && (
                      <div className="text-slate-500">{p.contactPhone}</div>
                    )}
                  </td>
                  <td className="p-3 max-w-[160px] truncate text-slate-500" title={p.memo}>
                    {p.memo || "-"}
                  </td>
                  <td className="p-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      {p.status === "PENDING" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleStatusChange(p, "ACTIVE")}
                          className="inline-flex items-center gap-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 font-bold"
                        >
                          <Check className="h-3 w-3" />
                          <span>承認</span>
                        </button>
                      )}
                      {p.status === "ACTIVE" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleStatusChange(p, "SUSPENDED")}
                          className="rounded border border-rose-300 text-rose-700 dark:text-rose-300 px-2 py-1 font-semibold hover:bg-rose-50 dark:hover:bg-rose-950"
                        >
                          停止
                        </button>
                      )}
                      {p.status === "SUSPENDED" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleStatusChange(p, "ACTIVE")}
                          className="rounded border border-emerald-400 text-emerald-700 dark:text-emerald-300 px-2 py-1 font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950"
                        >
                          解除
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setRateTarget(p);
                          setRateDraft(p.wholesaleRates);
                          setRateNote("");
                        }}
                        className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        仕切り率
                      </button>
                      <button
                        type="button"
                        onClick={() => setLinkTarget(p)}
                        className="inline-flex items-center gap-1 rounded border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300 px-2 py-1 font-semibold hover:bg-blue-50 dark:hover:bg-blue-950"
                      >
                        <Link2 className="h-3 w-3" />
                        <span>顧客紐付</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Create Partner Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">販売会社を新規登録</h3>
              <button type="button" onClick={() => setShowCreateModal(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreatePartner(e)} className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">会社名</label>
                <input
                  required
                  value={formCompanyName}
                  onChange={(e) => setFormCompanyName(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">代理店コード（半角英数）</label>
                  <input
                    required
                    value={formSlug}
                    onChange={(e) => setFormSlug(e.target.value)}
                    placeholder="example-partner"
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">初期仕切り率（%）</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    value={formUniformRate}
                    onChange={(e) => setFormUniformRate(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">担当者名</label>
                  <input
                    value={formContactName}
                    onChange={(e) => setFormContactName(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">電話番号</label>
                  <input
                    value={formContactPhone}
                    onChange={(e) => setFormContactPhone(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">ログイン用Googleメールアドレス</label>
                <input
                  required
                  type="email"
                  value={formContactEmail}
                  onChange={(e) => setFormContactEmail(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">住所</label>
                <input
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">適格請求書発行事業者登録番号</label>
                <input
                  value={formInvoiceNo}
                  onChange={(e) => setFormInvoiceNo(e.target.value)}
                  placeholder="T1234567890123"
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">メモ</label>
                <textarea
                  rows={2}
                  value={formMemo}
                  onChange={(e) => setFormMemo(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-purple-600 hover:bg-purple-700 text-white px-5 py-2 font-bold"
                >
                  登録する
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Wholesale Rate Modal */}
      {rateTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setRateTarget(null)}
        >
          <div
            className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                仕切り率編集 ({rateTarget.companyName})
              </h3>
              <button type="button" onClick={() => setRateTarget(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveRates(e)} className="space-y-3">
              <div className="flex gap-4">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={rateDraft.mode === "uniform"}
                    onChange={() => setRateDraft((prev) => ({ ...prev, mode: "uniform" }))}
                  />
                  <span>全プラン一律</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={rateDraft.mode === "per_plan"}
                    onChange={() => setRateDraft((prev) => ({ ...prev, mode: "per_plan" }))}
                  />
                  <span>プラン別設定</span>
                </label>
              </div>
              {rateDraft.mode === "uniform" ? (
                <div>
                  <label className="block font-semibold mb-1">一律仕切り率（%）</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    value={rateDraft.uniformRatePct}
                    onChange={(e) =>
                      setRateDraft((prev) => ({
                        ...prev,
                        uniformRatePct: Number(e.target.value),
                      }))
                    }
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {(["personal", "basic", "team", "pro", "enterprise"] as const).map((pid) => (
                    <div key={pid}>
                      <label className="block font-semibold mb-1 uppercase">
                        {pid} (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.5}
                        value={rateDraft.planRatesPct[pid]}
                        onChange={(e) =>
                          setRateDraft((prev) => ({
                            ...prev,
                            planRatesPct: {
                              ...prev.planRatesPct,
                              [pid]: Number(e.target.value),
                            },
                          }))
                        }
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                      />
                    </div>
                  ))}
                </div>
              )}
              <div>
                <label className="block font-semibold mb-1">変更理由メモ</label>
                <input
                  value={rateNote}
                  onChange={(e) => setRateNote(e.target.value)}
                  placeholder="例: 年間販売目標達成による優遇"
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRateTarget(null)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-purple-600 hover:bg-purple-700 text-white px-5 py-2 font-bold"
                >
                  仕切り率を保存
                </button>
              </div>
            </form>
            {rateTarget.rateHistory.length > 0 && (
              <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-1.5">
                <div className="font-bold text-slate-600 dark:text-slate-300">変更履歴</div>
                {rateTarget.rateHistory.map((h) => (
                  <div key={h.id} className="rounded bg-slate-50 dark:bg-slate-950 p-2 text-xs">
                    <div className="font-mono text-slate-500">
                      {new Date(h.changedAt).toLocaleString("ja-JP")} ({h.changedBy})
                    </div>
                    <div className="font-semibold">{summarizeRates(h.rates)}</div>
                    {h.note && <div className="text-slate-500">{h.note}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Linked Tenants Modal */}
      {linkTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setLinkTarget(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                顧客テナント紐付け管理 ({linkTarget.companyName})
              </h3>
              <button type="button" onClick={() => setLinkTarget(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                value={selectedTenantToLink}
                onChange={(e) => setSelectedTenantToLink(e.target.value)}
                className="flex-1 min-w-[200px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
              >
                <option value="">紐付ける顧客テナントを選択...</option>
                {availableTenants
                  .filter((t) => t.partnerId !== linkTarget.id)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} (#{t.tenantCode}){t.partnerId ? " [他社紐付済]" : ""}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                disabled={busy || !selectedTenantToLink}
                onClick={() => void handleLinkTenant(linkTarget.id, selectedTenantToLink)}
                className="rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white px-4 py-1.5 font-bold"
              >
                紐付ける
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
              {linkTarget.linkedTenants.length === 0 ? (
                <div className="p-4 text-center text-slate-500">
                  紐付け済みの顧客テナントはありません。
                </div>
              ) : (
                linkTarget.linkedTenants.map((lt) => (
                  <div
                    key={lt.tenantId}
                    className="p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold">
                        {lt.tenantName} ({lt.planLabel})
                      </div>
                      <div className="text-slate-500 font-mono">
                        売価 {formatYen(lt.sellingPriceYen)} / 仕入 {formatYen(lt.wholesaleCostYen)} / 粗利 {formatYen(lt.grossProfitYen)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleToggleInvoice(
                            linkTarget.id,
                            lt.tenantId,
                            !lt.invoiceIssuanceEnabled
                          )
                        }
                        className={`rounded-full px-3 py-1 font-bold border ${
                          lt.invoiceIssuanceEnabled
                            ? "border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                            : "border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                        }`}
                      >
                        請求書発行代行: {lt.invoiceIssuanceEnabled ? "ON" : "OFF"}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleUnlinkTenant(linkTarget.id, lt.tenantId)}
                        className="rounded border border-rose-300 text-rose-700 dark:text-rose-300 px-2.5 py-1 font-semibold"
                      >
                        解除
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
