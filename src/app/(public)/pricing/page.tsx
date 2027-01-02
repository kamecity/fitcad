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

interface ComparisonCellValue {
  main: string;
  sub?: string;
}

interface ComparisonRow {
  key: string;
  label: string;
  subLabel?: string;
  getValue: (plan: (typeof PUBLIC_SHOWCASE_PLANS)[number]) => ComparisonCellValue;
}

interface ComparisonCategory {
  id: string;
  title: string;
  rows: ComparisonRow[];
}

function splitParenthetical(value: string): ComparisonCellValue {
  const m = value.match(/^([^（]+)（(.+)）$/);
  if (m) {
    return { main: m[1].trim(), sub: m[2].trim() };
  }
  return { main: value };
}

const COMPARISON_CATEGORIES: ComparisonCategory[] = [
  {
    id: "pricing-capacity",
    title: "料金、ユーザー数、ファイル上限",
    rows: [
      {
        key: "monthly-price",
        label: "月額料金",
        getValue: (p) => ({ main: p.priceDisplay }),
      },
      {
        key: "annual-price",
        label: "年額料金",
        getValue: (p) => ({ main: p.annualPriceDisplay }),
      },
      {
        key: "payment-method",
        label: "お支払い方法",
        getValue: (p) => ({
          main: p.paymentMethodMainLabel,
          sub: p.paymentMethodSubLabel,
        }),
      },
      {
        key: "initial-users",
        label: "初期ユーザー数",
        getValue: (p) => ({ main: p.initialEditorsLabel }),
      },
      {
        key: "editor-users",
        label: "編集ユーザー追加",
        getValue: (p) => ({ main: p.editorAddLabel }),
      },
      {
        key: "viewer-users",
        label: "閲覧ユーザー追加",
        getValue: (p) => ({ main: p.viewerAddLabel }),
      },
      {
        key: "admin-only-users",
        label: "管理ユーザー追加",
        getValue: (p) => ({ main: p.adminOnlyUserLabel }),
      },
      {
        key: "file-limit",
        label: "ファイル上限",
        getValue: (p) => ({
          main: p.fileLimitMainLabel,
          sub: p.fileLimitSubLabel,
        }),
      },
      {
        key: "pool-management",
        label: "ファイル枠の共有",
        getValue: (p) => ({ main: p.poolManagementLabel }),
      },
      {
        key: "per-user-limit-alloc",
        label: "個人別上限の割当",
        getValue: (p) => ({ main: p.perUserLimitAllocLabel }),
      },
      {
        key: "per-project-limit-alloc",
        label: "プロジェクト別上限の割当",
        getValue: (p) => ({ main: p.perProjectLimitAllocLabel }),
      },
      {
        key: "extra-quota-option",
        label: "ファイル枠の追加オプション",
        getValue: (p) => splitParenthetical(p.extraQuotaOptionLabel),
      },
    ],
  },
  {
    id: "cad-design-share",
    title: "作図、設計、共有",
    rows: [
      {
        key: "cad-2d",
        label: "2D施工図CAD",
        subLabel: "DXF / JWW / PDF入出力",
        getValue: () => ({ main: "〇" }),
      },
      {
        key: "model-3d-clash",
        label: "3Dモデルと干渉チェック",
        getValue: () => ({ main: "〇" }),
      },
      {
        key: "schedule-memo",
        label: "工程メモ",
        subLabel: "簡易スケジュール",
        getValue: () => ({ main: "〇" }),
      },
      {
        key: "pin-comments",
        label: "ピン留めコメント",
        getValue: () => ({ main: "〇" }),
      },
      {
        key: "drawing-share",
        label: "QR図面共有",
        getValue: () => ({ main: "〇" }),
      },
      {
        key: "model-share",
        label: "モデル共有",
        getValue: (p) => ({ main: p.modelShareLabel }),
      },
      {
        key: "image-insert",
        label: "画像挿入",
        getValue: (p) => ({ main: p.imageInsertLabel }),
      },
      {
        key: "bulk-export",
        label: "一括エクスポート",
        getValue: () => ({ main: "〇" }),
      },
    ],
  },
  {
    id: "workspace-operations",
    title: "ワークスペース、運用管理",
    rows: [
      {
        key: "folder-project",
        label: "フォルダとプロジェクト管理",
        getValue: (p) => ({ main: p.folderManagementLabel }),
      },
      {
        key: "share-management",
        label: "共有管理",
        subLabel: "一覧、公開停止、アクセス制御",
        getValue: (p) => ({ main: p.shareManagementLabel }),
      },
      {
        key: "member-manage",
        label: "メンバー管理",
        subLabel: "追加、引き継ぎ",
        getValue: (p) => ({ main: p.memberManageLabel }),
      },
      {
        key: "session-suspend",
        label: "セッション管理、一時停止",
        getValue: (p) => ({ main: p.forceLogoutFreezeLabel }),
      },
    ],
  },
  {
    id: "auth-security",
    title: "認証、セキュリティ",
    rows: [
      {
        key: "google-auth",
        label: "Google認証",
        getValue: (p) => ({ main: p.googleAuthLabel }),
      },
      {
        key: "microsoft-auth",
        label: "Microsoft認証",
        getValue: (p) => ({ main: p.microsoftAuthLabel }),
      },
      {
        key: "transit-encryption",
        label: "通信暗号化",
        getValue: () => ({ main: "〇" }),
      },
      {
        key: "storage-encryption",
        label: "保存データ暗号化",
        getValue: () => ({ main: "〇" }),
      },
      {
        key: "audit-log",
        label: "監査ログ",
        getValue: (p) =>
          p.auditLogLabel === "〇"
            ? { main: "〇", sub: "長期保持とCSV/JSON出力" }
            : { main: p.auditLogLabel },
      },
    ],
  },
  {
    id: "basic-support",
    title: "基本仕様、サポート",
    rows: [
      {
        key: "multi-language",
        label: "多言語対応",
        subLabel: "9言語",
        getValue: () => ({ main: "〇" }),
      },
      {
        key: "ads",
        label: "広告表示",
        getValue: (p) => ({ main: p.adsLabel }),
      },
      {
        key: "support",
        label: "サポート体制",
        getValue: () => ({ main: "FAQ / 自動操作マニュアル" }),
      },
    ],
  },
];

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-7xl overflow-x-clip px-3 sm:px-4 py-8 sm:py-12 space-y-8 sm:space-y-12">
      <div className="space-y-3 max-w-3xl">
        <span className="inline-block rounded-full bg-blue-100 dark:bg-blue-950 px-3 py-1 text-xs font-bold text-blue-700 dark:text-blue-300">
          Free（フリー）受付中（有料プランは準備中）
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
          プランと機能比較
        </h1>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
          単体利用の Free から、個人向けの Personal、チーム共有の Basic、個別上限や端末統制を備えた Team、監査ログ対応の Pro まで5つのプランを用意しています。現在は Free のみ新規受付中で、有料プランの料金は準備中です。
        </p>
      </div>

      <div
        data-testid="pricing-coming-soon-banner"
        className="rounded-xl border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 p-4 text-sm font-semibold text-blue-900 dark:text-blue-200"
      >
        現在お申し込み可能なのは Free（無料）のみです。Personal、Basic、Team、Pro は公開準備中です（お支払い方法や年額一括の請求書払い対象範囲は公開時に別途ご案内します）。
      </div>

      {/* Self-service support policy */}
      <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-sm font-medium text-amber-900 dark:text-amber-200">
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
                      お支払い方法: 準備中
                      <div>年額一括の請求書払いに対応予定</div>
                    </div>
                  )}
                </div>

                <ul className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300">
                  <li className="flex items-start gap-1.5">
                    <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {plan.cardUsersLabel}
                    </span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">
                      ファイル数 {plan.fileLimitMainLabel}
                      {plan.fileLimitSubLabel && (
                        <span className="block text-xs text-slate-500 dark:text-slate-400">
                          {plan.fileLimitSubLabel}
                        </span>
                      )}
                    </span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span className="leading-relaxed text-slate-600 dark:text-slate-400">
                      {plan.cardUseCaseLabel}
                    </span>
                  </li>
                </ul>
              </div>

              {plan.availableNow ? (
                <Link
                  href="/login"
                  data-testid="pricing-start-free-btn"
                  className="block text-center rounded-xl bg-blue-600 hover:bg-blue-700 text-white py-2.5 text-sm font-bold transition"
                >
                  無料で始める
                </Link>
              ) : (
                <button
                  type="button"
                  disabled
                  data-testid={`pricing-coming-soon-${plan.id}`}
                  className="w-full rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 py-2.5 text-sm font-bold cursor-not-allowed"
                >
                  準備中
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* User Role Explanation */}
      <section
        data-testid="pricing-user-roles"
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-4 sm:p-5 space-y-3"
      >
        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          ユーザー種別について
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-1">
            <div className="font-bold text-blue-700 dark:text-blue-400">
              編集ユーザー
            </div>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              図面と3Dモデルの作成、編集、管理が可能
              <span className="block text-slate-500 dark:text-slate-400">
                人数に応じて上限枠が増える
              </span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-1">
            <div className="font-bold text-emerald-700 dark:text-emerald-400">
              閲覧ユーザー
            </div>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              閲覧、コメント、操作のみ
              <span className="block text-slate-500 dark:text-slate-400">
                編集不可、上限枠は増えない
              </span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-1">
            <div className="font-bold text-slate-800 dark:text-slate-200">
              管理ユーザー
            </div>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              契約、権限、メンバー管理のみ
              <span className="block text-slate-500 dark:text-slate-400">
                図面と3Dモデルの閲覧は不可
              </span>
            </p>
          </div>
        </div>
      </section>

      {/* 5-Plan Comparison Table */}
      <section className="space-y-4">
        <div className="space-y-1.5">
          <h2 className="text-xl font-bold">5プラン機能比較表</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            初期ユーザーは全員「編集ユーザー」です。編集ユーザーの人数に応じて、ファイルの保存上限が増えます。
          </p>
        </div>

        <p className="md:hidden text-xs font-medium text-slate-500 dark:text-slate-400">
          横スクロールで5プランを比較できます（比較項目列は左端に固定）。
        </p>

        {/* Unified scrollable comparison table (14px text-sm, sticky col 1) */}
        <div
          data-testid="pricing-table-wrapper"
          className="overflow-x-auto fitcad-table-scroll rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
        >
          <table className="table-fixed w-full min-w-[680px] md:min-w-[920px] text-sm border-collapse">
            <colgroup>
              <col className="w-[180px] sm:w-[220px] md:w-[26%]" />
              <col className="md:w-[14.8%]" />
              <col className="md:w-[14.8%]" />
              <col className="md:w-[14.8%]" />
              <col className="md:w-[14.8%]" />
              <col className="md:w-[14.8%]" />
            </colgroup>
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-left">
                <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 p-3 md:p-3.5 text-sm font-bold whitespace-nowrap">
                  比較項目
                </th>
                {PUBLIC_SHOWCASE_PLANS.map((p) => (
                  <th key={p.id} className="p-3 md:p-3.5 text-sm font-bold min-w-[100px] whitespace-nowrap">
                    <div className="leading-tight">{p.name}</div>
                    <div className="text-sm font-normal text-slate-500 dark:text-slate-400">
                      {p.kana}
                    </div>
                    <div
                      className={`text-sm font-semibold mt-1 whitespace-nowrap ${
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
              {COMPARISON_CATEGORIES.map((category) => (
                <React.Fragment key={category.id}>
                  <tr
                    data-testid={`pricing-category-${category.id}`}
                    className="bg-slate-100 dark:bg-slate-800/80"
                  >
                    <th
                      scope="colgroup"
                      colSpan={6}
                      className="border-y border-slate-200 dark:border-slate-700 px-3 py-2.5 text-left text-sm font-bold text-slate-900 dark:text-slate-100"
                    >
                      <span className="sticky left-3 inline-block">
                        {category.title}
                      </span>
                    </th>
                  </tr>
                  {category.rows.map((row) => (
                    <tr key={row.key} data-testid={`pricing-row-${row.key}`}>
                      <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 p-3 text-sm font-semibold leading-snug">
                        <div>{row.label}</div>
                        {row.subLabel && (
                          <div className="font-normal text-slate-500 dark:text-slate-400">
                            {row.subLabel}
                          </div>
                        )}
                      </td>
                      {PUBLIC_SHOWCASE_PLANS.map((p) => {
                        const cell = row.getValue(p);
                        const isCircle = cell.main.startsWith("〇");
                        const isDash = cell.main === "—";
                        const isSupportText = row.key === "support";
                        return (
                          <td
                            key={`${row.key}-${p.id}`}
                            className={`p-3 text-sm leading-snug min-w-[100px] ${
                              isCircle
                                ? "font-bold text-emerald-700 dark:text-emerald-400"
                                : isDash
                                  ? "text-slate-400"
                                  : isSupportText
                                    ? "text-slate-500 dark:text-slate-400"
                                    : "font-medium"
                            }`}
                          >
                            <div>{cell.main}</div>
                            {cell.sub && (
                              <div className="font-normal text-slate-500 dark:text-slate-400">
                                {cell.sub}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm">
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
