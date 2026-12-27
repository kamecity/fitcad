import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Check, HelpCircle } from "lucide-react";
import {
  PUBLIC_SHOWCASE_PLANS,
  SELF_SERVICE_SUPPORT_POLICY_TEXT,
} from "@/lib/plans";

export const metadata: Metadata = {
  title: "プラン一覧 | FitCAD",
  description:
    "FitCADのTrial（トライアル）および準備中のMini（ミニ）、Basic（ベーシック）、Pro（プロ）プランの利用構成比較一覧",
};

const OPTION_ROWS = [
  {
    key: "add-user",
    label: "ユーザー追加",
    note: "Trialは対象外",
    getValue: (plan: (typeof PUBLIC_SHOWCASE_PLANS)[number]) => plan.optionAddUserLabel,
  },
  {
    key: "add-storage",
    label: "図面/容量追加",
    note: "Trialは対象外",
    getValue: (plan: (typeof PUBLIC_SHOWCASE_PLANS)[number]) => plan.optionAddStorageLabel,
  },
  {
    key: "add-model",
    label: "干渉モデル利用数追加",
    note: "Trialは対象外",
    getValue: (plan: (typeof PUBLIC_SHOWCASE_PLANS)[number]) => plan.optionAddModelLabel,
  },
] as const;

const PAID_SHOWCASE_PLANS = PUBLIC_SHOWCASE_PLANS.filter((p) => p.id !== "trial");

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-12 space-y-12">
      <div className="space-y-3 max-w-3xl">
        <span className="inline-block rounded-full bg-blue-100 dark:bg-blue-950 px-3 py-1 text-xs font-bold text-blue-700 dark:text-blue-300">
          Trial（トライアル）受付中（有料プランは準備中）
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
          プラン詳細
        </h1>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
          機能確認や1対1の図面共有から、広告なしの実務使い切り運用、タスク管理（現場での絞り込み）、管理専用ユーザーを含む組織運用まで4つのプランを用意しています。現在は Trial（トライアル）のみ新規受付中であり、Mini、Basic、Pro の料金は準備中です。
        </p>
      </div>

      <div
        data-testid="pricing-coming-soon-banner"
        className="rounded-xl border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 p-4 text-xs sm:text-sm font-semibold text-blue-900 dark:text-blue-200"
      >
        現在お申し込み可能なのは Trial（トライアル）のみです。Mini、Basic、Pro は公開準備中のため金額表示および新規お申し込みを停止しております。
      </div>

      {/* Self-service support policy */}
      <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-xs sm:text-sm font-medium text-amber-900 dark:text-amber-200">
        {SELF_SERVICE_SUPPORT_POLICY_TEXT}
      </div>

      {/* 4 Plan Cards */}
      <section className="space-y-4">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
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
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {plan.kana}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold shrink-0 ${
                      plan.availableNow
                        ? "bg-blue-600 text-white"
                        : "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                    }`}
                  >
                    {plan.availableNow ? "受付中" : "準備中"}
                  </span>
                </div>

                <div
                  className={`text-2xl font-extrabold ${
                    plan.availableNow
                      ? "text-blue-600 dark:text-blue-400"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {plan.priceDisplay}
                </div>

                <dl className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
                  <div className="flex items-start gap-1.5">
                    <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <dt className="font-bold text-slate-800 dark:text-slate-200">
                        初期ユーザー数
                      </dt>
                      <dd>{plan.initialUsersLabel}</dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-1.5">
                    <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <dt className="font-bold text-slate-800 dark:text-slate-200">
                        図面/容量
                      </dt>
                      <dd>{plan.drawingsAndStorageLabel}</dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-1.5">
                    <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <dt className="font-bold text-slate-800 dark:text-slate-200">
                        プロジェクト数（作業用除く）
                      </dt>
                      <dd>{plan.projectLimitLabel}</dd>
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
                        管理専用ユーザー
                      </dt>
                      <dd>{plan.adminOnlyUserLabel}</dd>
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

      {/* 4-Plan Comparison Table (PC / Tablet: fixed 5x20% grid + sticky col 1, Mobile: stacked cards) */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold">4プラン比較表</h2>

        {/* PC (>=1024px) & Tablet (768px-1023px) */}
        <div
          data-testid="pricing-table-wrapper"
          className="hidden md:block overflow-x-auto fitcad-table-scroll rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
        >
          <table className="table-fixed w-full min-w-[720px] text-xs border-collapse">
            <colgroup>
              <col className="w-1/5" />
              <col className="w-1/5" />
              <col className="w-1/5" />
              <col className="w-1/5" />
              <col className="w-1/5" />
            </colgroup>
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-left">
                <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 p-3.5 font-bold">
                  比較項目
                </th>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <th key={p.id} className="p-3.5 font-bold">
                    <div className="leading-tight">{p.name}</div>
                    <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                      {p.kana}
                    </div>
                    <div
                      className={`text-[11px] font-semibold mt-1 ${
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
              <tr>
                <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 p-3.5 font-semibold">
                  料金
                </td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5 font-semibold">
                    {p.priceDisplay}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 p-3.5 font-semibold">
                  初期ユーザー数
                </td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5">
                    {p.initialUsersLabel}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 p-3.5 font-semibold">
                  図面/容量
                </td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5 font-medium">
                    {p.drawingsAndStorageLabel}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 p-3.5 font-semibold">
                  プロジェクト数（作業用除く）
                </td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5 font-medium">
                    {p.projectLimitLabel}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 p-3.5 font-semibold">
                  広告表示
                </td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5">
                    {p.adsLabel}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 p-3.5 font-semibold">
                  想定利用シーン
                </td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5 leading-relaxed">
                    {p.useCase}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 p-3.5 font-semibold">
                  DXF形式とJWW形式の入出力 / PDF出力
                </td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5">
                    標準対応
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 p-3.5 font-semibold">
                  QR図面共有とピンコメント
                </td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5">
                    標準対応
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 p-3.5 font-semibold">
                  タスク管理（現場での絞り込み）
                </td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5">
                    {p.supportsMultiSiteReview ? "対応" : "対象外"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 p-3.5 font-semibold">
                  管理専用ユーザー
                </td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5">
                    {p.adminOnlyUserLabel}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 p-3.5 font-semibold">
                  提供ステータス
                </td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5">
                    {p.availableNow ? "受付中" : "準備中"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 p-3.5 font-semibold">
                  サポート体制
                </td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5 text-slate-500">
                    FAQ / 自動操作マニュアル
                  </td>
                ))}
              </tr>

              {/* Option Add-on Fees inside same fixed 5-column grid (cols 1+2 merged) */}
              <tr
                data-testid="pricing-options-header-row"
                className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800"
              >
                <td
                  colSpan={2}
                  className="sticky left-0 z-10 bg-slate-100 dark:bg-slate-800 border-r border-slate-200 dark:border-slate-700 p-3.5 font-bold"
                >
                  オプション追加費用
                  <span className="ml-2 text-[10px] font-normal text-slate-600 dark:text-slate-300">
                    Trialは対象外
                  </span>
                </td>
                {PAID_SHOWCASE_PLANS.map((p) => (
                  <td key={`opt-hdr-${p.id}`} className="p-3.5 font-bold text-slate-700 dark:text-slate-200">
                    {p.name}
                  </td>
                ))}
              </tr>
              {OPTION_ROWS.map((opt) => (
                <tr key={opt.key} data-testid={`pricing-option-row-${opt.key}`}>
                  <td
                    colSpan={2}
                    className="sticky left-0 z-10 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 p-3.5"
                  >
                    <div className="font-semibold">{opt.label}</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {opt.note}
                    </div>
                  </td>
                  {PAID_SHOWCASE_PLANS.map((p) => (
                    <td key={`${opt.key}-${p.id}`} className="p-3.5">
                      {opt.getValue(p)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile (<=767px): Stacked Plan Cards + Options Card */}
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
                  <div className="text-[10px] text-slate-500">{p.kana}</div>
                </div>
                <div className="text-right">
                  <div
                    className={`font-bold text-sm ${
                      p.availableNow ? "text-blue-600 dark:text-blue-400" : "text-slate-500"
                    }`}
                  >
                    {p.priceDisplay}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {p.availableNow ? "受付中" : "準備中"}
                  </div>
                </div>
              </div>
              <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                <div className="flex justify-between gap-3 py-1.5">
                  <dt className="text-slate-500">初期ユーザー数</dt>
                  <dd className="font-semibold text-right">{p.initialUsersLabel}</dd>
                </div>
                <div className="flex justify-between gap-3 py-1.5">
                  <dt className="text-slate-500">図面/容量</dt>
                  <dd className="font-semibold text-right">{p.drawingsAndStorageLabel}</dd>
                </div>
                <div className="flex justify-between gap-3 py-1.5">
                  <dt className="text-slate-500">プロジェクト数（作業用除く）</dt>
                  <dd className="font-semibold text-right">{p.projectLimitLabel}</dd>
                </div>
                <div className="flex justify-between gap-3 py-1.5">
                  <dt className="text-slate-500">広告表示</dt>
                  <dd className="font-semibold text-right">{p.adsLabel}</dd>
                </div>
                <div className="flex justify-between gap-3 py-1.5">
                  <dt className="text-slate-500">DXF形式とJWW形式の入出力 / PDF出力</dt>
                  <dd className="font-semibold text-right">標準対応</dd>
                </div>
                <div className="flex justify-between gap-3 py-1.5">
                  <dt className="text-slate-500">QR図面共有とピンコメント</dt>
                  <dd className="font-semibold text-right">標準対応</dd>
                </div>
                <div className="flex justify-between gap-3 py-1.5">
                  <dt className="text-slate-500">タスク管理（現場での絞り込み）</dt>
                  <dd className="font-semibold text-right">
                    {p.supportsMultiSiteReview ? "対応" : "対象外"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 py-1.5">
                  <dt className="text-slate-500">管理専用ユーザー</dt>
                  <dd className="font-semibold text-right">{p.adminOnlyUserLabel}</dd>
                </div>
                <div className="flex justify-between gap-3 py-1.5">
                  <dt className="text-slate-500">サポート体制</dt>
                  <dd className="text-right text-slate-600 dark:text-slate-300">
                    FAQ / 自動操作マニュアル
                  </dd>
                </div>
              </dl>
            </div>
          ))}

          <div
            data-testid="pricing-mobile-options-card"
            className="rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-4 space-y-3"
          >
            <h3 className="font-bold text-sm">
              オプション追加費用（Trial対象外）
            </h3>
            <div className="space-y-2.5 text-xs">
              {OPTION_ROWS.map((opt) => (
                <div
                  key={`m-${opt.key}`}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3 space-y-2"
                >
                  <div className="font-bold">{opt.label}</div>
                  <div className="grid grid-cols-3 gap-2 text-[11px]">
                    {PAID_SHOWCASE_PLANS.map((p) => (
                      <div key={`m-${opt.key}-${p.id}`} className="rounded bg-slate-50 dark:bg-slate-900 p-2">
                        <div className="text-[10px] font-bold text-slate-500">
                          {p.name}
                        </div>
                        <div className="font-semibold mt-0.5">{opt.getValue(p)}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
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
