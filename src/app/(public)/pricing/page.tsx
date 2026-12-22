import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Check, HelpCircle } from "lucide-react";
import {
  PLAN_DEFINITIONS,
  SELF_SERVICE_SUPPORT_POLICY_TEXT,
  type PlanDefinition,
} from "@/lib/plans";

export const metadata: Metadata = {
  title: "料金プラン詳細 | FitCAD",
  description:
    "FitCADの個人向け4プラン・法人向け2プランの料金と利用上限（図面枚数、容量、2.5D干渉チェック回数）の比較一覧",
};

const PERSONAL_PLANS: PlanDefinition[] = [
  PLAN_DEFINITIONS.PERSONAL_FREE,
  PLAN_DEFINITIONS.PERSONAL_ADFREE,
  PLAN_DEFINITIONS.PERSONAL_PRO,
  PLAN_DEFINITIONS.PERSONAL_MAX,
];

const CORP_PLANS: PlanDefinition[] = [
  PLAN_DEFINITIONS.CORP_FREE,
  PLAN_DEFINITIONS.CORP_STANDARD,
];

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
          全6プラン（税込表記）
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
          料金プラン詳細
        </h1>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
          個人での図面作成から法人現場チームでの複数名運用まで、用途に合わせていつでもプラン変更やシート増減が可能です。有料プランを解約した場合も現在の契約期間満了日までそのまま利用でき、満了後は図面データを維持したまま自動で無料プランへ移行します。
        </p>
      </div>

      {/* Self-service support policy */}
      <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-xs sm:text-sm font-medium text-amber-900 dark:text-amber-200">
        {SELF_SERVICE_SUPPORT_POLICY_TEXT}
      </div>

      {/* Personal 4 Plans */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold">個人向けプラン（1名固定）</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            クレジットカード決済（Stripe）に対応しています。ログイン後の「契約設定」画面からいつでも変更可能です。
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {PERSONAL_PLANS.map((plan) => (
            <div
              key={plan.code}
              className={`rounded-2xl border p-5 flex flex-col justify-between gap-5 bg-white dark:bg-slate-900 ${
                plan.code === "PERSONAL_PRO"
                  ? "border-blue-600 ring-1 ring-blue-600"
                  : "border-slate-200 dark:border-slate-800"
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-bold text-base">{plan.name}</h3>
                  {plan.code === "PERSONAL_PRO" && (
                    <span className="rounded-full bg-blue-600 text-white px-2.5 py-0.5 text-[10px] font-bold">
                      推奨
                    </span>
                  )}
                </div>
                <div className="text-2xl font-extrabold text-blue-600 dark:text-blue-400">
                  {plan.priceLabel}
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

              <Link
                href="/login"
                className="block text-center rounded-xl bg-blue-600 hover:bg-blue-700 text-white py-2.5 text-xs font-bold transition"
              >
                {plan.isPaid ? "ログインして選択" : "無料で始める"}
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* Corporate 2 Plans */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold">法人向けプラン（チーム共有と招待リンク管理）</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            社員や外注パートナー個人の Google アカウントを招待リンクで追加でき、退職や外注終了時は管理画面（/admin）から即座にアクセス遮断が可能です。
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-5">
          {CORP_PLANS.map((plan) => (
            <div
              key={plan.code}
              className={`rounded-2xl border p-6 flex flex-col justify-between gap-5 bg-white dark:bg-slate-900 ${
                plan.code === "CORP_STANDARD"
                  ? "border-indigo-600 ring-1 ring-indigo-600"
                  : "border-slate-200 dark:border-slate-800"
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-bold text-lg">{plan.name}</h3>
                  {plan.code === "CORP_STANDARD" && (
                    <span className="rounded-full bg-indigo-600 text-white px-2.5 py-0.5 text-[10px] font-bold">
                      法人本番向け
                    </span>
                  )}
                </div>
                <div className="text-2xl font-extrabold text-indigo-600 dark:text-indigo-400">
                  {plan.priceLabel}
                </div>
                {plan.annualPriceYen && (
                  <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    年額プラン: 1シート 年額 {plan.annualPriceYen.toLocaleString()}円（税込） / クレジットカードおよび銀行振込（バーチャル口座）対応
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
                        : "1名〜任意増減（自動日割り精算）"}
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

              <Link
                href="/login"
                className="block text-center rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 text-xs font-bold transition"
              >
                ログインして法人ワークスペースを開設
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* Full 6-Plan Comparison Table */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold">全6プラン機能比較表</h2>
        <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <table className="w-full text-xs border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-left">
                <th className="p-3.5 font-bold">比較項目</th>
                {ALL_PLANS.map((p) => (
                  <th key={p.code} className="p-3.5 font-bold">
                    <div>{p.name}</div>
                    <div className="text-[11px] font-mono text-blue-600 dark:text-blue-400 mt-0.5">
                      {p.priceLabel}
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
                <td className="p-3.5 font-semibold">お支払い方法</td>
                {ALL_PLANS.map((p) => (
                  <td key={p.code} className="p-3.5">
                    {!p.isPaid
                      ? "無料（決済不要）"
                      : p.allowsBankTransferAnnual
                        ? "クレジットカード / 年額銀行振込"
                        : "クレジットカード"}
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
