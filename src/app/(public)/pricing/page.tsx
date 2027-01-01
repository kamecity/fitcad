import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Check, HelpCircle } from "lucide-react";
import {
  PUBLIC_SHOWCASE_PLANS,
  SELF_SERVICE_SUPPORT_POLICY_TEXT,
} from "@/lib/plans";

export const metadata: Metadata = {
  title: "プランと機能比較 | FitCAD",
  description:
    "FitCADのFree（フリー）、Personal（パーソナル）、Basic（ベーシック）、Team（チーム）、Pro（プロ）の機能比較一覧",
};

interface ComparisonRow {
  key: string;
  label: string;
  getValue: (plan: (typeof PUBLIC_SHOWCASE_PLANS)[number]) => string;
}

const COMPARISON_ROWS: ComparisonRow[] = [
  {
    key: "monthly-price",
    label: "月額料金",
    getValue: (p) => p.priceDisplay,
  },
  {
    key: "invoice-payment",
    label: "請求書払い",
    getValue: (p) => p.invoicePaymentLabel,
  },
  {
    key: "initial-editors",
    label: "初期編集ユーザー数",
    getValue: (p) => p.initialEditorsLabel,
  },
  {
    key: "viewer-users",
    label: "閲覧ユーザー追加",
    getValue: (p) => p.viewerAddLabel,
  },
  {
    key: "admin-only-users",
    label: "管理専用ユーザー",
    getValue: (p) => p.adminOnlyUserLabel,
  },
  {
    key: "per-editor-limit",
    label: "ファイル上限（1名あたり / 2Dと3D合算）",
    getValue: (p) => p.perEditorLimitLabel,
  },
  {
    key: "initial-tenant-total",
    label: "初期テナント合計枠（2Dと3D合算）",
    getValue: (p) => p.initialTenantTotalLabel,
  },
  {
    key: "pool-management",
    label: "ファイル枠の共有と管理",
    getValue: (p) => p.poolManagementLabel,
  },
  {
    key: "extra-quota-option",
    label: "ファイル枠の追加オプション",
    getValue: (p) => p.extraQuotaOptionLabel,
  },
  {
    key: "unified-file-list",
    label: "ファイル一覧（2Dと3D統合）",
    getValue: () => "〇",
  },
  {
    key: "bulk-export",
    label: "一括エクスポート",
    getValue: () => "〇",
  },
  {
    key: "single-share",
    label: "単体共有（リンクとQR）",
    getValue: () => "〇",
  },
  {
    key: "multi-language",
    label: "多言語対応（9言語）",
    getValue: () => "〇",
  },
  {
    key: "folder-project",
    label: "フォルダとプロジェクト管理",
    getValue: (p) => p.folderManagementLabel,
  },
  {
    key: "member-manage",
    label: "メンバー追加と削除",
    getValue: (p) => p.memberManageLabel,
  },
  {
    key: "force-logout-freeze",
    label: "強制ログアウトと一時停止（凍結）",
    getValue: (p) => p.forceLogoutFreezeLabel,
  },
  {
    key: "microsoft-auth",
    label: "Microsoft認証（Entra ID）",
    getValue: (p) => p.microsoftAuthLabel,
  },
  {
    key: "audit-log",
    label: "監査ログ",
    getValue: (p) => p.auditLogLabel,
  },
  {
    key: "ads",
    label: "広告表示",
    getValue: (p) => p.adsLabel,
  },
];

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-12 space-y-12">
      <div className="space-y-3 max-w-3xl">
        <span className="inline-block rounded-full bg-blue-100 dark:bg-blue-950 px-3 py-1 text-xs font-bold text-blue-700 dark:text-blue-300">
          Free（フリー）受付中（有料プランは準備中）
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
          プランと機能比較
        </h1>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
          単体利用の Free から、個人向けの Personal、チーム共有の Basic、個別クオータや端末統制を備えた Team、監査ログ対応の Pro まで5つのプランを用意しています。現在は Free のみ新規受付中で、有料プランの料金は準備中です。
        </p>
      </div>

      <div
        data-testid="pricing-coming-soon-banner"
        className="rounded-xl border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 p-4 text-xs sm:text-sm font-semibold text-blue-900 dark:text-blue-200"
      >
        現在お申し込み可能なのは Free（無料）のみです。Personal、Basic、Team、Pro は公開準備中です（Pro の請求書払いは準備中、年額一括で対応予定です）。
      </div>

      {/* Self-service support policy */}
      <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-xs sm:text-sm font-medium text-amber-900 dark:text-amber-200">
        {SELF_SERVICE_SUPPORT_POLICY_TEXT}
      </div>

      {/* 5 Plan Cards */}
      <section className="space-y-4">
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {PUBLIC_SHOWCASE_PLANS.map((plan) => (
            <div
              key={plan.id}
              data-testid={`pricing-card-${plan.id}`}
              className={`rounded-2xl border p-5 flex flex-col justify-between gap-5 bg-white dark:bg-slate-900 ${
                plan.availableNow
                  ? "border-blue-600 ring-1 ring-blue-600"
                  : "border-slate-200 dark:border-slate-800"
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-bold text-lg leading-tight">{plan.name}</h2>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {plan.kana}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold shrink-0 ${
                      plan.availableNow
                        ? "bg-blue-600 text-white"
                        : "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                    }`}
                  >
                    {plan.availableNow ? "受付中" : "準備中"}
                  </span>
                </div>

                <div>
                  <div
                    className={`text-2xl font-extrabold ${
                      plan.availableNow
                        ? "text-blue-600 dark:text-blue-400"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {plan.priceDisplay}
                  </div>
                  {plan.id === "pro" && (
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      請求書払い: {plan.invoicePaymentLabel}
                    </div>
                  )}
                </div>

                <dl className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
                  <div className="flex items-start gap-1.5">
                    <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <dt className="font-bold text-slate-800 dark:text-slate-200">
                        初期編集ユーザー数
                      </dt>
                      <dd>{plan.initialEditorsLabel}</dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-1.5">
                    <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <dt className="font-bold text-slate-800 dark:text-slate-200">
                        初期テナント合計枠
                      </dt>
                      <dd>
                        {plan.initialTenantTotalLabel}（1名あたり {plan.perEditorLimitLabel}）
                      </dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-1.5">
                    <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <dt className="font-bold text-slate-800 dark:text-slate-200">
                        管理専用ユーザー
                      </dt>
                      <dd>{plan.adminOnlyUserLabel}</dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-1.5">
                    <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <dt className="font-bold text-slate-800 dark:text-slate-200">
                        広告表示
                      </dt>
                      <dd>{plan.adsLabel}</dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-1.5">
                    <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <dt className="font-bold text-slate-800 dark:text-slate-200">
                        想定利用シーン
                      </dt>
                      <dd className="leading-relaxed">{plan.useCase}</dd>
                    </div>
                  </div>
                </dl>
              </div>

              {plan.availableNow ? (
                <Link
                  href="/login"
                  data-testid="pricing-start-free-btn"
                  className="block text-center rounded-xl bg-blue-600 hover:bg-blue-700 text-white py-2.5 text-xs font-bold transition"
                >
                  無料で始める
                </Link>
              ) : (
                <button
                  type="button"
                  disabled
                  data-testid={`pricing-coming-soon-${plan.id}`}
                  className="w-full rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 py-2.5 text-xs font-bold cursor-not-allowed"
                >
                  準備中
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* 5-Plan Comparison Table */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-bold">5プラン機能比較表</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            ファイル上限は2D図面と3Dモデルの合算（1件=1カウント）です。閲覧ユーザーはファイル上限枠を増やしません。
          </p>
        </div>

        {/* PC / Tablet */}
        <div
          data-testid="pricing-table-wrapper"
          className="hidden md:block overflow-x-auto fitcad-table-scroll rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
        >
          <table className="table-fixed w-full min-w-[860px] text-xs border-collapse">
            <colgroup>
              <col className="w-[25%]" />
              <col className="w-[15%]" />
              <col className="w-[15%]" />
              <col className="w-[15%]" />
              <col className="w-[15%]" />
              <col className="w-[15%]" />
            </colgroup>
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-left">
                <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 p-3.5 font-bold">
                  比較項目
                </th>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <th key={p.id} className="p-3.5 font-bold">
                    <div className="leading-tight">{p.name}</div>
                    <div className="text-xs font-normal text-slate-500 dark:text-slate-400">
                      {p.kana}
                    </div>
                    <div
                      className={`text-xs font-semibold mt-1 ${
                        p.availableNow
                          ? "text-blue-600 dark:text-blue-400"
                          : "text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      {p.priceDisplay}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.key} data-testid={`pricing-row-${row.key}`}>
                  <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 p-3 font-semibold">
                    {row.label}
                  </td>
                  {PUBLIC_SHOWCASE_PLANS.map((p) => {
                    const value = row.getValue(p);
                    return (
                      <td
                        key={`${row.key}-${p.id}`}
                        className={`p-3 leading-relaxed ${
                          value === "〇"
                            ? "font-bold text-emerald-700 dark:text-emerald-400"
                            : value === "—"
                              ? "text-slate-400"
                              : "font-medium"
                        }`}
                      >
                        {value}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr>
                <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 p-3 font-semibold">
                  サポート体制
                </td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={`sup-${p.id}`} className="p-3 text-slate-500">
                    FAQ / 自動操作マニュアル
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>

        {/* Mobile */}
        <div data-testid="pricing-mobile-comparison" className="md:hidden space-y-4">
          {PUBLIC_SHOWCASE_PLANS.map((p) => (
            <div
              key={`m-${p.id}`}
              className={`rounded-2xl border p-4 bg-white dark:bg-slate-900 space-y-3 ${
                p.availableNow
                  ? "border-blue-600"
                  : "border-slate-200 dark:border-slate-800"
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <div className="font-bold text-base leading-tight">{p.name}</div>
                  <div className="text-xs text-slate-500">{p.kana}</div>
                </div>
                <div className="text-right">
                  <div
                    className={`font-bold text-sm ${
                      p.availableNow ? "text-blue-600 dark:text-blue-400" : "text-slate-500"
                    }`}
                  >
                    {p.priceDisplay}
                  </div>
                  <div className="text-xs text-slate-500">
                    {p.availableNow ? "受付中" : "準備中"}
                  </div>
                </div>
              </div>
              <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {COMPARISON_ROWS.map((row) => (
                  <div
                    key={`m-${p.id}-${row.key}`}
                    className="flex justify-between gap-3 py-1.5"
                  >
                    <dt className="text-slate-500">{row.label}</dt>
                    <dd className="font-semibold text-right">
                      {row.getValue(p)}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-xs">
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <HelpCircle className="h-4 w-4 text-blue-600 shrink-0" />
          <span>
            解約条件や特定商取引法に基づく表記については各ページをご確認ください。
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 font-bold">
          <Link href="/faq" className="text-blue-600 hover:underline">
            よくある質問
          </Link>
          <Link href="/legal" className="text-blue-600 hover:underline">
            特定商取引法に基づく表記
          </Link>
          <Link href="/terms" className="text-blue-600 hover:underline">
            利用規約
          </Link>
          <Link href="/contact" className="text-blue-600 hover:underline">
            お問い合わせフォーム
          </Link>
        </div>
      </div>
    </div>
  );
}
