import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Check, HelpCircle } from "lucide-react";
import {
  getPublicPlanPriceDisplay,
  isPubliclyAvailablePlan,
  PAID_PLANS_COMING_SOON,
  PLAN_DEFINITIONS,
  SELF_SERVICE_SUPPORT_POLICY_TEXT,
  type PlanDefinition,
} from "@/lib/plans";

export const metadata: Metadata = {
  title: "プラン一覧 | FitCAD",
  description:
    "FitCADの個人無料プラン（10図面 / 10MB）および準備中の上位・法人プランの利用上限比較一覧",
};

const PERSONAL_PLANS: PlanDefinition[] = [
  PLAN_DEFINITIONS.PERSONAL_FREE,
  PLAN_DEFINITIONS.PERSONAL_ADFREE,
  PLAN_DEFINITIONS.PERSONAL_PRO,
  PLAN_DEFINITIONS.PERSONAL_MAX,
].filter((p) => p.isPublic && !p.hiddenFromTenantAdmin);

const CORP_PLANS: PlanDefinition[] = [
  PLAN_DEFINITIONS.CORP_FREE,
  PLAN_DEFINITIONS.CORP_STANDARD,
].filter((p) => p.isPublic && !p.hiddenFromTenantAdmin);

const ALL_PLANS: PlanDefinition[] = [...PERSONAL_PLANS, ...CORP_PLANS];

function formatStorage(mb: number): string {
  if (mb >= 1024) {
    const gb = mb / 1024;
    return `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GB`;
  }
  return `${mb.toLocaleString()} MB`;
}

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-12 space-y-12">
      <div className="space-y-3 max-w-3xl">
        <span className="inline-block rounded-full bg-blue-100 dark:bg-blue-950 px-3 py-1 text-xs font-bold text-blue-700 dark:text-blue-300">
          {PAID_PLANS_COMING_SOON
            ? "現在は個人無料プランのみ受付中（有料プラン・法人プランは準備中）"
            : "全6プラン"}
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
          プラン詳細
        </h1>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
          {PAID_PLANS_COMING_SOON
            ? "現在、FitCAD は個人無料プラン（登録図面10枚 / 保管容量10MB / 2.5D干渉チェック月5回）のみ新規登録を受け付けております。個人向け有料プラン（広告非表示・上位容量）および法人向けプランは準備中（近日公開）です。"
            : "個人での図面作成から法人現場チームでの複数名運用まで、用途に合わせてプランを選択できます。"}
        </p>
      </div>

      {PAID_PLANS_COMING_SOON && (
        <div
          data-testid="pricing-coming-soon-banner"
          className="rounded-xl border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 p-4 text-xs sm:text-sm font-semibold text-blue-900 dark:text-blue-200"
        >
          現在お申し込み可能なのは「個人無料（Free）（10図面 / 10MB）」のみです。有料プランおよび法人プランは準備中（近日公開）のため、新規お申し込みを停止しております。
        </div>
      )}

      {/* Self-service support policy */}
      <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-xs sm:text-sm font-medium text-amber-900 dark:text-amber-200">
        {SELF_SERVICE_SUPPORT_POLICY_TEXT}
      </div>

      {/* Personal 4 Plans */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold">個人向けプラン（1名固定）</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {PAID_PLANS_COMING_SOON
              ? "現在は「個人無料（Free）」のみご利用いただけます。上位プランは準備中です。"
              : "ログイン後の「契約設定」画面からいつでも変更可能です。"}
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {PERSONAL_PLANS.map((plan) => {
            const available = isPubliclyAvailablePlan(plan.code);
            return (
              <div
                key={plan.code}
                className={`rounded-2xl border p-5 flex flex-col justify-between gap-5 bg-white dark:bg-slate-900 ${
                  available
                    ? "border-blue-600 ring-1 ring-blue-600"
                    : "border-slate-200 dark:border-slate-800 opacity-85"
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-base">{plan.name}</h3>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold shrink-0 ${
                        available
                          ? "bg-blue-600 text-white"
                          : "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                      }`}
                    >
                      {available ? "受付中" : "準備中"}
                    </span>
                  </div>
                  <div
                    className={`text-2xl font-extrabold ${
                      available
                        ? "text-blue-600 dark:text-blue-400"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {getPublicPlanPriceDisplay(plan)}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {plan.summary}
                  </p>
                  <ul className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
                    <li className="flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>広告表示: {plan.isAdHidden ? "なし（非表示）" : "あり"}</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>
                        2.5D干渉チェック:{" "}
                        {plan.clashCheckMonthlyLimit === null
                          ? "無制限"
                          : `月 ${plan.clashCheckMonthlyLimit} 回まで`}
                      </span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>登録図面数: 最大 {plan.defaultMaxDrawings.toLocaleString()} 枚</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>保管容量: {formatStorage(plan.defaultStorageLimitMb)}</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>2.5Dモデルセット: 最大 {plan.defaultModelLimit} 件</span>
                    </li>
                  </ul>
                </div>

                {available ? (
                  <Link
                    href="/login"
                    data-testid="pricing-start-free-btn"
                    className="block text-center rounded-xl bg-blue-600 hover:bg-blue-700 text-white py-2.5 text-xs font-bold transition"
                  >
                    無料で始める（10図面 / 10MB）
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled
                    data-testid={`pricing-coming-soon-${plan.code}`}
                    className="w-full rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 py-2.5 text-xs font-bold cursor-not-allowed"
                  >
                    準備中（近日公開）
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Corporate 2 Plans */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold">法人向けプラン（準備中・近日公開）</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            社員や外注パートナー個人の Google アカウントを招待リンクで追加し、管理画面（/admin）からアクセス制御を行える法人チーム向けプランは現在準備中です。
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-5">
          {CORP_PLANS.map((plan) => {
            const available = isPubliclyAvailablePlan(plan.code);
            return (
              <div
                key={plan.code}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between gap-5 bg-white dark:bg-slate-900 opacity-85"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-lg">{plan.name}</h3>
                    <span className="rounded-full bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400 px-2.5 py-0.5 text-[10px] font-bold">
                      準備中
                    </span>
                  </div>
                  <div className="text-2xl font-extrabold text-slate-500 dark:text-slate-400">
                    {getPublicPlanPriceDisplay(plan)}
                  </div>
                  {!PAID_PLANS_COMING_SOON && plan.annualPriceYen && (
                    <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      年額プラン対応
                    </div>
                  )}
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {plan.summary}
                  </p>
                  <ul className="grid sm:grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
                    <li className="flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>
                        シート数:{" "}
                        {plan.code === "CORP_FREE"
                          ? "最大 3 名まで"
                          : "1名〜任意増減"}
                      </span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>広告表示: {plan.isAdHidden ? "なし（非表示）" : "あり"}</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>
                        2.5D干渉チェック:{" "}
                        {plan.clashCheckMonthlyLimit === null
                          ? "無制限"
                          : `月 ${plan.clashCheckMonthlyLimit} 回まで`}
                      </span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>登録図面数: 最大 {plan.defaultMaxDrawings.toLocaleString()} 枚</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>保管容量: {formatStorage(plan.defaultStorageLimitMb)}</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>招待リンクと退職者即時遮断（REVOKED）</span>
                    </li>
                  </ul>
                </div>

                {available ? (
                  <Link
                    href="/login"
                    className="block text-center rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 text-xs font-bold transition"
                  >
                    ログインして法人ワークスペースを開設
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled
                    data-testid={`pricing-coming-soon-${plan.code}`}
                    className="w-full rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 py-2.5 text-xs font-bold cursor-not-allowed"
                  >
                    準備中（近日公開）
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Full 6-Plan Comparison Table */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold">全6プラン仕様比較表</h2>
        <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <table className="w-full text-xs border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-left">
                <th className="p-3.5 font-bold">比較項目</th>
                {ALL_PLANS.map((p) => (
                  <th key={p.code} className="p-3.5 font-bold">
                    <div>{p.name}</div>
                    <div
                      className={`text-[11px] font-mono mt-0.5 ${
                        isPubliclyAvailablePlan(p.code)
                          ? "text-blue-600 dark:text-blue-400"
                          : "text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      {getPublicPlanPriceDisplay(p)}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              <tr>
                <td className="p-3.5 font-semibold">契約区分</td>
                {ALL_PLANS.map((p) => (
                  <td key={p.code} className="p-3.5">
                    {p.tenantType === "CORPORATE" ? "法人" : "個人"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3.5 font-semibold">利用メンバー数</td>
                {ALL_PLANS.map((p) => (
                  <td key={p.code} className="p-3.5">
                    {p.tenantType === "PERSONAL"
                      ? "1名固定"
                      : p.code === "CORP_FREE"
                        ? "最大 3名"
                        : "契約シート数（日割り増減可）"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3.5 font-semibold">広告表示</td>
                {ALL_PLANS.map((p) => (
                  <td key={p.code} className="p-3.5">
                    {p.isAdHidden ? "非表示" : "広告あり"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3.5 font-semibold">2.5D干渉チェック回数</td>
                {ALL_PLANS.map((p) => (
                  <td key={p.code} className="p-3.5 font-semibold">
                    {p.clashCheckMonthlyLimit === null
                      ? "無制限"
                      : `月 ${p.clashCheckMonthlyLimit} 回`}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3.5 font-semibold">登録図面数上限</td>
                {ALL_PLANS.map((p) => (
                  <td key={p.code} className="p-3.5">
                    {p.defaultMaxDrawings.toLocaleString()} 枚
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3.5 font-semibold">保管容量上限</td>
                {ALL_PLANS.map((p) => (
                  <td key={p.code} className="p-3.5">
                    {formatStorage(p.defaultStorageLimitMb)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3.5 font-semibold">2.5Dモデルセット上限</td>
                {ALL_PLANS.map((p) => (
                  <td key={p.code} className="p-3.5">
                    {p.defaultModelLimit} 件
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3.5 font-semibold">DXF形式 / JWW形式 / PDF出力</td>
                {ALL_PLANS.map((p) => (
                  <td key={p.code} className="p-3.5">
                    標準対応
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3.5 font-semibold">QR図面共有とピンコメント</td>
                {ALL_PLANS.map((p) => (
                  <td key={p.code} className="p-3.5">
                    標準対応
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3.5 font-semibold">提供ステータス</td>
                {ALL_PLANS.map((p) => (
                  <td key={p.code} className="p-3.5">
                    {isPubliclyAvailablePlan(p.code)
                      ? "無料（現在受付中）"
                      : "準備中（近日公開）"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3.5 font-semibold">サポート体制</td>
                {ALL_PLANS.map((p) => (
                  <td key={p.code} className="p-3.5 text-slate-500">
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
