"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Check,
  Copy,
  FileText,
  LogOut,
  ShieldCheck,
  Store,
  X,
} from "lucide-react";
import { signInWithGoogleMinimalScope } from "@/lib/firebase-client";
import { formatYen } from "@/lib/tenant-contract";
import {
  PARTNER_STATUS_LABELS,
  type CustomerFacingPartnerDocument,
  type PartnerStatus,
  type PartnerWholesaleRates,
} from "@/lib/partners";

interface PartnerSummary {
  id: string;
  companyName: string;
  slug: string;
  status: PartnerStatus;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  address: string;
  invoiceRegistrationNo: string;
  wholesaleRates: PartnerWholesaleRates;
  termsAcceptedAt?: string | null;
  approvedAt?: string | null;
}

interface PartnerContractRow {
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  planId: string;
  planLabel: string;
  isActive: boolean;
  sellingPriceYen: number;
  wholesaleCostYen: number;
  grossProfitYen: number;
  wholesaleRatePct: number;
  invoiceIssuanceEnabled: boolean;
  createdAt: string;
}

interface DashboardPayload {
  partner: PartnerSummary;
  referralUrl: string;
  referralQrDataUrl: string;
  summary: {
    contractCount: number;
    totalSellingPriceYen: number;
    totalWholesaleCostYen: number;
    totalGrossProfitYen: number;
  };
  contracts: PartnerContractRow[];
}

function summarizeRates(rates: PartnerWholesaleRates): string {
  if (rates.mode === "uniform") {
    return `一律 ${rates.uniformRatePct}%`;
  }
  return `Personal ${rates.planRatesPct.personal}% / Basic ${rates.planRatesPct.basic}% / Team ${rates.planRatesPct.team}% / Pro ${rates.planRatesPct.pro}%`;
}

export function PartnerPortalClient({
  firebaseReady,
}: {
  firebaseReady: boolean;
}) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [sessionName, setSessionName] = useState<string | null>(null);
  const [partner, setPartner] = useState<PartnerSummary | null>(null);
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [docModal, setDocModal] = useState<CustomerFacingPartnerDocument | null>(
    null
  );

  // Application form
  const [companyName, setCompanyName] = useState("");
  const [slug, setSlug] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [address, setAddress] = useState("");
  const [invoiceRegistrationNo, setInvoiceRegistrationNo] = useState("");
  const [memo, setMemo] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);

  // Profile edit (when active)
  const [showProfileEdit, setShowProfileEdit] = useState(false);
  const [editCompany, setEditCompany] = useState("");
  const [editContactName, setEditContactName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [editInvoiceNo, setEditInvoiceNo] = useState("");

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const meRes = await fetch("/api/partner/me");
      if (!meRes.ok) {
        setSessionEmail(null);
        setPartner(null);
        setDashboard(null);
        return;
      }
      const meJson = (await meRes.json()) as {
        session: { email: string; displayName: string };
        partner: PartnerSummary | null;
      };
      setSessionEmail(meJson.session.email);
      setSessionName(meJson.session.displayName);
      setPartner(meJson.partner);
      if (meJson.partner) {
        setEditCompany(meJson.partner.companyName);
        setEditContactName(meJson.partner.contactName);
        setEditPhone(meJson.partner.contactPhone);
        setEditAddress(meJson.partner.address);
        setEditInvoiceNo(meJson.partner.invoiceRegistrationNo);
        if (meJson.partner.status === "ACTIVE") {
          const dRes = await fetch("/api/partner/dashboard");
          if (dRes.ok) {
            const dJson = (await dRes.json()) as DashboardPayload;
            setDashboard(dJson);
          }
        } else {
          setDashboard(null);
        }
      } else {
        setContactName(meJson.session.displayName || "");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadState();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadState]);

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    if (!firebaseReady) {
      setErrorMsg("Google認証の設定が未完了です。管理者へお問い合わせください。");
      return;
    }
    setBusy(true);
    try {
      const idToken = await signInWithGoogleMinimalScope();
      const res = await fetch("/api/partner/auth/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErrorMsg(json.error || "Googleログインに失敗しました。");
        return;
      }
      await loadState();
    } catch {
      setErrorMsg("Googleログインに失敗しました。再度お試しください。");
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await fetch("/api/partner/auth/logout", { method: "POST" });
      setSessionEmail(null);
      setPartner(null);
      setDashboard(null);
    } finally {
      setBusy(false);
    }
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNoticeMsg(null);
    if (!termsAccepted) {
      setErrorMsg("販売パートナー規約への同意チェックが必要です。");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/partner/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName,
          slug,
          contactName,
          contactPhone,
          address,
          invoiceRegistrationNo,
          memo,
          termsAccepted,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErrorMsg(json.error || "申込の送信に失敗しました。");
        return;
      }
      setNoticeMsg("申込を受け付けました。承認完了までお待ちください。");
      await loadState();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/partner/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: editCompany,
          contactName: editContactName,
          contactPhone: editPhone,
          address: editAddress,
          invoiceRegistrationNo: editInvoiceNo,
        }),
      });
      if (!res.ok) {
        setErrorMsg("事業者情報の保存に失敗しました。");
        return;
      }
      setShowProfileEdit(false);
      setNoticeMsg("事業者情報を更新しました。");
      await loadState();
    } finally {
      setBusy(false);
    }
  };

  const handleToggleInvoice = async (
    tenantId: string,
    nextVal: boolean
  ) => {
    setBusy(true);
    setNoticeMsg(null);
    try {
      const res = await fetch(`/api/partner/contracts/${tenantId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceIssuanceEnabled: nextVal }),
      });
      if (res.ok) {
        setNoticeMsg(
          `請求書と領収書の発行機能を${nextVal ? "ON" : "OFF"}にしました。`
        );
        await loadState();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleOpenDoc = async (
    tenantId: string,
    type: "invoice" | "receipt"
  ) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/partner/invoices/${tenantId}?type=${type}`);
      if (!res.ok) {
        setErrorMsg("帳票発行がOFFになっているか、取得できませんでした。");
        return;
      }
      const json = (await res.json()) as {
        document?: CustomerFacingPartnerDocument;
      };
      if (json.document) {
        setDocModal(json.document);
      }
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 text-sm text-slate-500">
        読み込み中...
      </div>
    );
  }

  // State 1: Unauthenticated
  if (!sessionEmail) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 overflow-x-clip">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm space-y-6">
          <div className="space-y-2 text-center">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600/10 border border-blue-500/30 text-blue-600 dark:text-blue-400">
              <Store className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-bold">FitCAD 販売パートナーポータル</h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              販売会社専用のログインおよび新規申込窓口です。サービス本体の利用セッションとは完全に分離して管理されます。
            </p>
          </div>
          {errorMsg && (
            <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/60 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}
          <button
            type="button"
            disabled={busy}
            data-testid="partner-google-login-btn"
            onClick={() => void handleGoogleSignIn()}
            className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-3 text-sm font-bold transition"
          >
            {busy ? "認証確認中..." : "Googleアカウントでログイン / 申込開始"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen overflow-x-clip">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
        <div className="mx-auto max-w-6xl flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Store className="h-5 w-5 text-blue-600 shrink-0" />
            <span className="font-bold text-sm sm:text-base truncate">
              FitCAD 販売パートナーポータル
            </span>
            {partner && (
              <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-xs font-bold shrink-0">
                {PARTNER_STATUS_LABELS[partner.status]}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="text-slate-500 truncate max-w-[180px]">
              {sessionName || sessionEmail}
            </span>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>ログアウト</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-3 sm:px-4 py-6 sm:py-8 space-y-6 text-sm">
        {noticeMsg && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 dark:border-emerald-800 px-4 py-3 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
            {noticeMsg}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/50 dark:border-rose-800 px-4 py-3 text-xs font-semibold text-rose-700 dark:text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* State 2: Application Form */}
        {!partner && (
          <section className="mx-auto max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-7 space-y-5">
            <div>
              <h1 className="text-xl font-bold">販売パートナー新規申込</h1>
              <p className="text-xs text-slate-500 mt-1">
                申込完了後は「承認待ち」となり、運営側の承認後にダッシュボードが有効化されます。
              </p>
            </div>
            <form onSubmit={(e) => void handleApply(e)} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold mb-1">会社名（必須）</label>
                <input
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">
                    希望代理店コード（半角英数、必須）
                  </label>
                  <input
                    required
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="example-partner"
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">担当者名（必須）</label>
                  <input
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">電話番号</label>
                  <input
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    適格請求書発行事業者登録番号
                  </label>
                  <input
                    value={invoiceRegistrationNo}
                    onChange={(e) => setInvoiceRegistrationNo(e.target.value)}
                    placeholder="T1234567890123"
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">所在地住所</label>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">補足連絡事項（任意）</label>
                <textarea
                  rows={2}
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2 max-h-40 overflow-y-auto text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                <div className="font-bold text-slate-800 dark:text-slate-100">
                  販売パートナー規約（Web規約）
                </div>
                <p>
                  第1条（目的）本規約は、FitCAD の再販および紹介を行う販売会社（以下「パートナー」）と運営者との間の取引条件を定めるものです。
                </p>
                <p>
                  第2条（承認と仕切り率）申込は運営者の審査と承認をもって発効します。仕切り率は運営者が承認時に通知し、変更する場合は事前通知の上で適用します。
                </p>
                <p>
                  第3条（請求と精算）運営者はパートナーに対し、仕切り額を月次で一括請求します。パートナーが顧客向け帳票発行代行機能を利用する場合、自己の適格請求書発行事業者登録番号と所在地を正確に維持する責任を負います。
                </p>
                <p>
                  第4条（秘密保持と禁止事項）パートナーは他社顧客データへの不正アクセス、過度な誇大宣伝、または反社会的勢力との関与を行ってはなりません。
                </p>
              </div>

              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="partner-terms-checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="font-semibold">
                  上記の販売パートナー規約（Web規約）に同意して申し込みます。
                </span>
              </label>

              <button
                type="submit"
                disabled={busy || !termsAccepted}
                data-testid="partner-apply-submit-btn"
                className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white px-4 py-3 text-sm font-bold"
              >
                {busy ? "送信中..." : "販売パートナーを申し込む"}
              </button>
            </form>
          </section>
        )}

        {/* State 3: Pending or Suspended */}
        {partner && partner.status !== "ACTIVE" && (
          <section className="mx-auto max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 text-center space-y-4">
            <ShieldCheck
              className={`h-10 w-10 mx-auto ${
                partner.status === "PENDING"
                  ? "text-amber-500"
                  : "text-rose-500"
              }`}
            />
            <h1 className="text-xl font-bold">
              {partner.status === "PENDING"
                ? "現在、承認待ちです"
                : "アカウントは現在停止中です"}
            </h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              {partner.status === "PENDING"
                ? `「${partner.companyName}」（コード: ${partner.slug}）の申込を受け付けました。運営側での確認および承認が完了すると、この画面からダッシュボードをご利用いただけます。`
                : "利用再開については運営担当者へお問い合わせください。"}
            </p>
          </section>
        )}

        {/* State 4: Active Partner Dashboard */}
        {partner && partner.status === "ACTIVE" && dashboard && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-xl font-bold">{dashboard.partner.companyName}</h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  代理店コード: <span className="font-mono">{dashboard.partner.slug}</span> / 仕切り率: <b>{summarizeRates(dashboard.partner.wholesaleRates)}</b>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileEdit((v) => !v)}
                className="min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                事業者情報とインボイス番号設定
              </button>
            </div>

            {showProfileEdit && (
              <form
                onSubmit={(e) => void handleSaveProfile(e)}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs"
              >
                <div className="font-bold text-sm">事業者情報（顧客向け帳票に差し込み）</div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">商号（会社名）</label>
                    <input
                      value={editCompany}
                      onChange={(e) => setEditCompany(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">
                      適格請求書発行事業者登録番号
                    </label>
                    <input
                      value={editInvoiceNo}
                      onChange={(e) => setEditInvoiceNo(e.target.value)}
                      placeholder="T1234567890123"
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">住所</label>
                    <input
                      value={editAddress}
                      onChange={(e) => setEditAddress(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">担当者連絡先（電話）</label>
                    <input
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowProfileEdit(false)}
                    className="rounded border border-slate-300 dark:border-slate-700 px-3 py-1.5"
                  >
                    閉じる
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded bg-blue-600 text-white px-4 py-1.5 font-bold"
                  >
                    保存
                  </button>
                </div>
              </form>
            )}

            {/* Summary KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <div className="text-slate-500">契約顧客数</div>
                <div className="text-xl font-extrabold mt-1">
                  {dashboard.summary.contractCount} 社
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <div className="text-slate-500">売価合計（顧客請求）</div>
                <div className="text-xl font-extrabold mt-1">
                  {formatYen(dashboard.summary.totalSellingPriceYen)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <div className="text-slate-500">仕入合計（運営支払）</div>
                <div className="text-xl font-extrabold mt-1">
                  {formatYen(dashboard.summary.totalWholesaleCostYen)}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-4">
                <div className="text-emerald-700 dark:text-emerald-300">差額合計（粗利）</div>
                <div className="text-xl font-extrabold text-emerald-700 dark:text-emerald-300 mt-1">
                  {formatYen(dashboard.summary.totalGrossProfitYen)}
                </div>
              </div>
            </div>

            {/* Referral Link & QR */}
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-wrap items-center gap-5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={dashboard.referralQrDataUrl}
                alt="紹介登録用QRコード"
                className="h-28 w-28 rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-1 shrink-0"
              />
              <div className="flex-1 min-w-[220px] space-y-2 text-xs">
                <div className="font-bold text-sm">新規紹介と登録用リンク</div>
                <p className="text-slate-500">
                  このリンクまたはQRコード経由で新規登録された顧客は、自動的に自社に紐付きます。
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    readOnly
                    value={dashboard.referralUrl}
                    className="flex-1 min-w-[180px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-mono text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(dashboard.referralUrl);
                      setCopiedUrl(true);
                      setTimeout(() => setCopiedUrl(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3.5 py-2 font-bold"
                  >
                    {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedUrl ? "コピー済" : "リンクをコピー"}</span>
                  </button>
                </div>
              </div>
            </section>

            {/* Linked Customer Contracts */}
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3">
              <h2 className="text-base font-bold">自社に紐づく顧客契約一覧</h2>
              <div className="overflow-x-auto fitcad-table-scroll">
                <table className="w-full min-w-[760px] text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500 whitespace-nowrap">
                      <th className="p-2.5">顧客名</th>
                      <th className="p-2.5">プラン</th>
                      <th className="p-2.5">状態</th>
                      <th className="p-2.5 text-right">売価</th>
                      <th className="p-2.5 text-right">仕入</th>
                      <th className="p-2.5 text-right">粗利</th>
                      <th className="p-2.5 text-right">請求書と領収書の発行機能</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {dashboard.contracts.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-6 text-center text-slate-500">
                          現在紐付いている顧客はありません。
                        </td>
                      </tr>
                    ) : (
                      dashboard.contracts.map((c) => (
                        <tr key={c.tenantId}>
                          <td className="p-2.5">
                            <div className="font-bold">{c.tenantName}</div>
                            <div className="font-mono text-slate-500">#{c.tenantCode}</div>
                          </td>
                          <td className="p-2.5 font-semibold">{c.planLabel}</td>
                          <td className="p-2.5 whitespace-nowrap">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 font-bold ${
                                c.isActive
                                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                                  : "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                              }`}
                            >
                              {c.isActive ? "有効" : "停止"}
                            </span>
                          </td>
                          <td className="p-2.5 text-right font-mono font-semibold whitespace-nowrap">
                            {formatYen(c.sellingPriceYen)}
                          </td>
                          <td className="p-2.5 text-right font-mono whitespace-nowrap">
                            {formatYen(c.wholesaleCostYen)}
                          </td>
                          <td className="p-2.5 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            {formatYen(c.grossProfitYen)}
                          </td>
                          <td className="p-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleToggleInvoice(
                                    c.tenantId,
                                    !c.invoiceIssuanceEnabled
                                  )
                                }
                                className={`rounded-full px-2.5 py-1 font-bold border ${
                                  c.invoiceIssuanceEnabled
                                    ? "border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                                    : "border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                                }`}
                              >
                                {c.invoiceIssuanceEnabled ? "ON" : "OFF"}
                              </button>
                              {c.invoiceIssuanceEnabled && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleOpenDoc(c.tenantId, "invoice")}
                                    className="inline-flex items-center gap-1 rounded border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300 px-2 py-1 font-semibold"
                                  >
                                    <FileText className="h-3 w-3" />
                                    <span>請求書</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleOpenDoc(c.tenantId, "receipt")}
                                    className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 font-semibold"
                                  >
                                    領収書
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Customer-Facing Document Preview Modal (shows selling price ONLY) */}
      {docModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setDocModal(null)}
        >
          <div
            className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="font-bold text-base">
                顧客向け{docModal.documentType === "receipt" ? "領収書" : "請求書"}プレビュー
              </div>
              <button type="button" onClick={() => setDocModal(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <div className="text-slate-500">宛先</div>
                <div className="font-bold text-sm">{docModal.customerName} 御中</div>
                <div className="text-slate-500">顧客コード: {docModal.customerCode}</div>
                <div className="text-slate-500 mt-2">帳票番号: {docModal.documentNo}</div>
                <div className="text-slate-500">発行日: {docModal.issuedDate}</div>
              </div>
              <div>
                <div className="text-slate-500">発行元</div>
                <div className="font-bold text-sm">{docModal.issuerCompanyName}</div>
                <div>{docModal.issuerAddress}</div>
                {docModal.issuerInvoiceNumber && (
                  <div className="font-mono mt-1">
                    登録番号: {docModal.issuerInvoiceNumber}
                  </div>
                )}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                FitCAD {docModal.planLabel} ({docModal.billingMonth}分)
              </div>
              <div className="text-lg font-extrabold">
                {formatYen(docModal.sellingPriceYen)} ({docModal.taxNote})
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-lg bg-blue-600 text-white px-4 py-2 font-bold"
              >
                印刷
              </button>
              <button
                type="button"
                onClick={() => setDocModal(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
              >
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
