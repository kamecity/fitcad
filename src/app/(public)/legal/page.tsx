import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL_INFO } from "@/lib/legal";
import {
  getPublicPlanPriceDisplay,
  PAID_PLANS_COMING_SOON,
  PLAN_DEFINITIONS,
  SELF_SERVICE_SUPPORT_POLICY_TEXT,
} from "@/lib/plans";

export const metadata: Metadata = {
  title: "特定商取引法に基づく表記 | FitCAD",
  description: "FitCAD（大井企画）の特定商取引法に基づく表記",
};

export default function LegalNoticePage() {
  const rows: { label: string; content: React.ReactNode }[] = [
    {
      label: "販売事業者名",
      content: LEGAL_INFO.sellerName,
    },
    {
      label: "運営統括責任者",
      content: LEGAL_INFO.representativeName,
    },
    {
      label: "所在地",
      content: `${LEGAL_INFO.postalCode} ${LEGAL_INFO.address}`,
    },
    {
      label: "電話番号",
      content: (
        <div className="space-y-1">
          <div>{LEGAL_INFO.contactPhone}</div>
          <div className="text-xs text-slate-500">{LEGAL_INFO.businessHours}</div>
        </div>
      ),
    },
    {
      label: "メールアドレス",
      content: LEGAL_INFO.contactEmail,
    },
    {
      label: "サービス名および販売URL",
      content: (
        <div>
          {LEGAL_INFO.serviceName}（{" "}
          <Link href="/" className="text-blue-600 hover:underline">
            {LEGAL_INFO.publicUrl}
          </Link>{" "}
          ）
        </div>
      ),
    },
    {
      label: "販売価格",
      content: PAID_PLANS_COMING_SOON ? (
        <div className="space-y-1.5">
          <p>
            現在は「{PLAN_DEFINITIONS.PERSONAL_FREE.name}（無料 / 10図面・10MB）」のみ提供しております。
          </p>
          <p className="text-xs text-slate-500">
            有料プランおよび法人プランは現在準備中（近日公開）です。提供開始時に販売価格を本ページおよび{" "}
            <Link href="/pricing" className="text-blue-600 hover:underline">
              プラン詳細ページ
            </Link>{" "}
            に掲載いたします。
          </p>
        </div>
      ) : (
        <ul className="list-disc pl-5 space-y-1">
          <li>
            {PLAN_DEFINITIONS.PERSONAL_FREE.name}:{" "}
            {getPublicPlanPriceDisplay(PLAN_DEFINITIONS.PERSONAL_FREE)}
          </li>
          <li>
            {PLAN_DEFINITIONS.PERSONAL_ADFREE.name}:{" "}
            {getPublicPlanPriceDisplay(PLAN_DEFINITIONS.PERSONAL_ADFREE)}
          </li>
          <li>
            {PLAN_DEFINITIONS.PERSONAL_PRO.name}:{" "}
            {getPublicPlanPriceDisplay(PLAN_DEFINITIONS.PERSONAL_PRO)}
          </li>
          <li>
            {PLAN_DEFINITIONS.PERSONAL_MAX.name}:{" "}
            {getPublicPlanPriceDisplay(PLAN_DEFINITIONS.PERSONAL_MAX)}
          </li>
          <li>
            {PLAN_DEFINITIONS.CORP_FREE.name}:{" "}
            {getPublicPlanPriceDisplay(PLAN_DEFINITIONS.CORP_FREE)}
          </li>
          <li>
            {PLAN_DEFINITIONS.CORP_STANDARD.name}:{" "}
            {getPublicPlanPriceDisplay(PLAN_DEFINITIONS.CORP_STANDARD)}
          </li>
        </ul>
      ),
    },
    {
      label: "商品代金以外の必要料金",
      content:
        "本サービスの閲覧および利用に伴うインターネット接続料金・通信費用はお客様のご負担となります。法人年額プランで銀行振込を選択された場合の振込手数料はお客様のご負担となります。",
    },
    {
      label: "支払方法および支払時期",
      content: (
        <ul className="list-disc pl-5 space-y-1">
          <li>
            クレジットカード決済（決済代行: Stripe, Inc.）: 有料プラン申込時に初回決済が行われ、以降は契約周期（毎月または毎年）の更新日に自動決済されます。法人スタンダードプランで契約期間中にシート数を増減した場合は Stripe により自動で日割り精算されます。
          </li>
          <li>
            銀行振込（法人年額契約のみ / Stripe バーチャル口座）: お申込時に発行される専用振込先口座へ指定期日までにお振込みください（前払い）。入金確認後に自動消込されます。
          </li>
        </ul>
      ),
    },
    {
      label: "役務または商品の引渡時期",
      content:
        "クレジットカード決済完了後（銀行振込の場合は入金消込完了後）、直ちに対象ワークスペースへ契約プランの機能および利用上限が反映されご利用いただけます。",
    },
    {
      label: "解約および返品と返金に関する条件",
      content: (
        <div className="space-y-1.5">
          <p>
            クラウドサービス（SaaS）の性質上、決済完了後のキャンセルおよび既に経過・決済済みの契約期間に対する日割り返金・返品はお受けしておりません。
          </p>
          <p>
            解約手続きは、ログイン後の「契約設定」（個人契約）または「管理画面」（法人契約）からいつでも実行できます。解約手続きを行った場合でも現在の契約期間満了日まで有料プランの機能を継続してご利用いただけ、次回更新日以降の請求は発生せず自動的に無料プランへ移行します。
          </p>
        </div>
      ),
    },
    {
      label: "サポート体制",
      content: SELF_SERVICE_SUPPORT_POLICY_TEXT,
    },
    {
      label: "動作環境",
      content:
        "最新版の Google Chrome、Microsoft Edge、Safari（Windows / macOS / iPadOS / Android / iOS、Canvas 2D および Web Worker が有効なブラウザ環境、ならびに Google アカウント認証が利用可能なネットワーク環境）",
    },
  ];

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold">
          特定商取引法に基づく表記
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          最終更新日: {LEGAL_INFO.effectiveDate}
        </p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <dl className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
          {rows.map((row) => (
            <div
              key={row.label}
              className="grid sm:grid-cols-12 gap-2 sm:gap-4 p-4 sm:p-5"
            >
              <dt className="sm:col-span-4 font-bold text-slate-700 dark:text-slate-200">
                {row.label}
              </dt>
              <dd className="sm:col-span-8 text-slate-600 dark:text-slate-300 leading-relaxed">
                {row.content}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
