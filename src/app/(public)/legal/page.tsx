import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { getLegalNoticeConfig } from "@/lib/legal-server";
import { PAID_PLANS_COMING_SOON } from "@/lib/plans";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "特定商取引法に基づく表記 | FitCAD",
  description: "FitCAD（大井企画）の特定商取引法に基づく表記",
};

export default async function LegalNoticePage() {
  const legal = await getLegalNoticeConfig();

  const rows: { label: string; content: React.ReactNode }[] = [
    {
      label: "販売事業者名",
      content: legal.sellerName,
    },
    {
      label: "運営統括責任者",
      content: legal.representativeName,
    },
    {
      label: "所在地",
      content: `${legal.postalCode} ${legal.address}`,
    },
    {
      label: "電話番号",
      content: (
        <div className="space-y-1">
          <div>{legal.contactPhone}</div>
          <div className="text-xs text-slate-500 whitespace-pre-line">
            {legal.businessHours}
          </div>
        </div>
      ),
    },
    {
      label: "連絡先",
      content: (
        <p>
          「
          <Link href="/contact" className="text-blue-600 hover:underline font-semibold">
            お問い合わせフォーム
          </Link>
          」よりご連絡ください。
        </p>
      ),
    },
    {
      label: "サービス名および販売URL",
      content: (
        <div>
          {legal.serviceName}（{" "}
          <Link href="/" className="text-blue-600 hover:underline">
            {legal.publicUrl}
          </Link>{" "}
          ）
        </div>
      ),
    },
    {
      label: "販売価格",
      content: (
        <div className="space-y-1.5">
          <p>
            各プランの「
            <Link href="/pricing" className="text-blue-600 hover:underline font-semibold">
              料金ページ
            </Link>
            」に表示された価格（税込）に準じます。
          </p>
          {PAID_PLANS_COMING_SOON && (
            <p className="text-xs text-slate-500">
              現在は無料プランのみ受付中です。有料プランは提供開始時に料金ページへ掲載いたします。
            </p>
          )}
        </div>
      ),
    },
    {
      label: "商品代金以外の必要料金",
      content: <div className="whitespace-pre-line">{legal.additionalFees}</div>,
    },
    {
      label: "支払方法",
      content: <div className="whitespace-pre-line">{legal.paymentMethods}</div>,
    },
    {
      label: "支払時期",
      content: <div className="whitespace-pre-line">{legal.paymentTiming}</div>,
    },
    {
      label: "役務または商品の引渡時期",
      content: <div className="whitespace-pre-line">{legal.deliveryTiming}</div>,
    },
    {
      label: "解約および返品と返金に関する条件",
      content: <div className="whitespace-pre-line">{legal.cancellationPolicy}</div>,
    },
    {
      label: "サポート体制",
      content: <div className="whitespace-pre-line">{legal.supportPolicy}</div>,
    },
    {
      label: "動作環境",
      content: (
        <div className="whitespace-pre-line">{legal.operatingEnvironment}</div>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold">
          特定商取引法に基づく表記
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          最終更新日: {legal.effectiveDate}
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
