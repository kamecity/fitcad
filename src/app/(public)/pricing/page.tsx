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
          機能確認や1対1の図面共有から、広告なしの実務使い切り運用、複数現場レビュー管理、管理専用ユーザーを含む組織運用まで4つのプランを用意しています。現在は Trial（トライアル）のみ新規受付中であり、Mini、Basic、Pro の料金は準備中です。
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

      {/* 4-Plan Comparison Table */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold">4プラン比較表</h2>
        <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <table className="w-full text-xs border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-left">
                <th className="p-3.5 font-bold w-44">比較項目</th>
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
                <td className="p-3.5 font-semibold">料金</td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5 font-semibold">
                    {p.priceDisplay}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3.5 font-semibold">初期ユーザー数</td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5">
                    {p.initialUsersLabel}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3.5 font-semibold">広告表示</td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5">
                    {p.adsLabel}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3.5 font-semibold">想定利用シーン</td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5 leading-relaxed">
                    {p.useCase}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3.5 font-semibold">
                  DXF形式とJWW形式の入出力 / PDF出力
                </td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5">
                    標準対応
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3.5 font-semibold">
                  QR図面共有とピンコメント
                </td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5">
                    標準対応
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3.5 font-semibold">複数現場レビュー管理</td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5">
                    {p.supportsMultiSiteReview ? "対応" : "対象外"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3.5 font-semibold">管理専用ユーザー</td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5">
                    {p.adminOnlyUserLabel}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3.5 font-semibold">提供ステータス</td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5">
                    {p.availableNow ? "受付中" : "準備中"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3.5 font-semibold">サポート体制</td>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <td key={p.id} className="p-3.5 text-slate-500">
                    FAQ / 自動操作マニュアル
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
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
        </div>
      </div>
    </div>
  );
}
