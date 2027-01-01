import React from "react";
import Link from "next/link";
import {
  Box,
  FileCheck2,
  MapPin,
  QrCode,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  PUBLIC_SHOWCASE_PLANS,
  SELF_SERVICE_SUPPORT_POLICY_TEXT,
} from "@/lib/plans";

const FEATURE_CARDS = [
  {
    icon: FileCheck2,
    title: "ブラウザ完結の 2D 施工図 CAD（DXF形式 / JWW形式入出力）",
    desc: "専用ソフトのインストール不要で、PCでは高精度なマウス作図とダイナミック数値入力、タブレットやスマートフォンでは現場閲覧モードへ自動最適化。DXF形式およびJWW形式の入出力とPDF出力に標準対応しています。",
  },
  {
    icon: Box,
    title: "ブラウザ完結の高速3Dモデルと干渉チェック",
    desc: "意匠、構造、電気、機械、地盤基礎の2D図面から階高や基準高さ（FL/GL）をもとに立体モデルをブラウザ内で即座に構築。梁とダクト、杭と地下埋設物などの空間干渉を自動抽出します。",
  },
  {
    icon: MapPin,
    title: "ティアドロップ型ピンによる座標連動コメントとタスク管理",
    desc: "2D図面および3D空間上の正確な座標にピンを配置して質疑や是正指示を記録。依頼中・回答あり・クローズの3ステータスで複数図面を横断してタスクを一元管理できます。",
  },
  {
    icon: QrCode,
    title: "非会員の現場職人とも即座につながる QR 図面共有",
    desc: "図面枠の右下やタブレット画面にQRコードを表示し、協力会社や現場職人がアカウント登録なしで最新図面や立体プレビューを閲覧してピン返信できます。有効期限やコメント可否も柔軟に制御可能です。",
  },
];

export default function PublicLandingPage() {
  return (
    <div className="overflow-x-clip">
      {/* Hero */}
      <section className="mx-auto max-w-7xl px-4 py-8 sm:py-14 lg:py-20 grid lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        <div className="lg:col-span-7 space-y-5 sm:space-y-6 min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 px-3 sm:px-3.5 py-1 text-xs font-bold text-blue-700 dark:text-blue-300">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>建築現場での実務に特化したクラウド 2D CAD</span>
          </span>

          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight">
            現場の納まり検討、3Dモデル確認、QR図面共有をブラウザひとつに集約
          </h1>

          <p className="text-sm sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
            FitCAD は、プラン図や施工図の作成から通り芯基準の3Dモデルと干渉チェック、ピン留め質疑応答、協力会社へのQRコード図面共有までをシームレスにつなぐ建設実務向けクラウド CAD です。個人の Google アカウントですぐに無料プラン（Free）から始められます。
          </p>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-2">
            <Link
              href="/login"
              className="w-full sm:w-auto text-center whitespace-nowrap rounded-xl bg-blue-600 hover:bg-blue-700 px-6 py-3.5 text-sm sm:text-base font-bold text-white shadow-md transition"
            >
              無料で始める（Free）
            </Link>
            <Link
              href="/pricing"
              className="w-full sm:w-auto text-center whitespace-nowrap rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 px-6 py-3.5 text-sm sm:text-base font-bold transition"
            >
              プラン詳細を見る
            </Link>
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400">
            クレジットカード登録不要で無料プラン（Free）をご利用いただけます（有料プランは現在準備中です）。
          </div>
        </div>

        {/* Schematic CAD + Clash Illustration */}
        <div className="lg:col-span-5 min-w-0">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-900 p-3.5 sm:p-4 shadow-xl text-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-800 pb-2.5 mb-3 text-xs">
              <span className="font-mono text-blue-400 min-w-0 truncate">
                S-101 | 1階 躯体納まり施工図 (1:50)
              </span>
              <span className="rounded bg-emerald-500/20 text-emerald-300 px-2 py-0.5 font-semibold whitespace-nowrap shrink-0">
                自動干渉検出
              </span>
            </div>
            <svg
              viewBox="0 0 420 260"
              className="w-full h-auto aspect-[420/260] max-h-60 rounded-lg bg-slate-950 border border-slate-800"
              role="img"
              aria-label="FitCAD 施工図および干渉検出プレビュー"
            >
              <line
                x1="60"
                y1="20"
                x2="60"
                y2="240"
                stroke="#ef4444"
                strokeDasharray="8 4 2 4"
                strokeWidth="1"
              />
              <line
                x1="340"
                y1="20"
                x2="340"
                y2="240"
                stroke="#ef4444"
                strokeDasharray="8 4 2 4"
                strokeWidth="1"
              />
              <line
                x1="20"
                y1="60"
                x2="400"
                y2="60"
                stroke="#ef4444"
                strokeDasharray="8 4 2 4"
                strokeWidth="1"
              />
              <line
                x1="20"
                y1="200"
                x2="400"
                y2="200"
                stroke="#ef4444"
                strokeDasharray="8 4 2 4"
                strokeWidth="1"
              />
              <circle cx="60" cy="20" r="10" fill="none" stroke="#ef4444" />
              <text x="54" y="24" fill="#ef4444" fontSize="9">
                X1
              </text>
              <circle cx="340" cy="20" r="10" fill="none" stroke="#ef4444" />
              <text x="334" y="24" fill="#ef4444" fontSize="9">
                X2
              </text>
              <rect
                x="44"
                y="44"
                width="32"
                height="32"
                fill="#1e293b"
                stroke="#e2e8f0"
                strokeWidth="2"
              />
              <rect
                x="324"
                y="44"
                width="32"
                height="32"
                fill="#1e293b"
                stroke="#e2e8f0"
                strokeWidth="2"
              />
              <rect
                x="44"
                y="184"
                width="32"
                height="32"
                fill="#1e293b"
                stroke="#e2e8f0"
                strokeWidth="2"
              />
              <rect
                x="324"
                y="184"
                width="32"
                height="32"
                fill="#1e293b"
                stroke="#e2e8f0"
                strokeWidth="2"
              />
              <line
                x1="76"
                y1="54"
                x2="324"
                y2="54"
                stroke="#e2e8f0"
                strokeWidth="2"
              />
              <line
                x1="76"
                y1="66"
                x2="324"
                y2="66"
                stroke="#e2e8f0"
                strokeWidth="2"
              />
              <line
                x1="200"
                y1="25"
                x2="200"
                y2="175"
                stroke="#22c55e"
                strokeDasharray="5 3"
                strokeWidth="2.2"
              />
              <circle
                cx="200"
                cy="60"
                r="15"
                fill="rgba(249,115,22,0.28)"
                stroke="#f97316"
                strokeWidth="2"
              />
              <path
                d="M200 60 C193 48 190 42 190 37 A10 10 0 1 1 210 37 C210 42 207 48 200 60 Z"
                fill="#ef4444"
                stroke="#ffffff"
                strokeWidth="1.2"
              />
              <text
                x="200"
                y="40"
                textAnchor="middle"
                fill="#ffffff"
                fontSize="8"
                fontWeight="bold"
              >
                #1
              </text>
              <text x="220" y="52" fill="#fb923c" fontSize="10">
                梁スリーブ干渉検知 ⌀250
              </text>
              <line
                x1="60"
                y1="228"
                x2="340"
                y2="228"
                stroke="#a78bfa"
                strokeWidth="1.2"
              />
              <text x="182" y="223" fill="#c4b5fd" fontSize="10">
                7,200
              </text>
            </svg>
          </div>
        </div>
      </section>

      {/* Core Features */}
      <section className="bg-white dark:bg-slate-900 border-y border-slate-200 dark:border-slate-800 py-16">
        <div className="mx-auto max-w-7xl px-4 space-y-10">
          <div className="max-w-3xl space-y-2">
            <h2 className="text-2xl sm:text-3xl font-bold">
              施工管理の現場課題を解決する主な機能
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              図面作成から3Dモデル確認と干渉チェック、現場指示の記録、協力会社との図面共有まで、外注や高額専用ライセンスに頼らず一気通貫で運用できます。
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            {FEATURE_CARDS.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-6 space-y-3"
                >
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-bold text-lg">{f.title}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {f.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Multi-tenant Security & Flow */}
      <section className="mx-auto max-w-7xl px-4 py-14">
        <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/60 dark:bg-indigo-950/30 p-6 sm:p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-3xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300">
              <ShieldCheck className="h-4 w-4" />
              <span>個人Google認証 × チーム共有設計</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold">
              個人の Google アカウントのままメンバーを招待、契約終了時はワンクリックでアクセス停止
            </h2>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              社員や協力会社パートナーの個人 Google アカウント（@gmail.com 等）で招待リンクからワークスペースへ参加でき、上部ヘッダーから複数のワークスペースを切り替えられます。契約終了時は管理画面からアクセス権のみを即座に無効化でき、作成済みの図面とコメント履歴は契約者側に安全に保全されます。
            </p>
          </div>
          <Link
            href="/faq"
            className="w-full sm:w-auto text-center rounded-xl bg-indigo-600 hover:bg-indigo-700 px-5 py-3 text-sm font-bold text-white whitespace-nowrap transition"
          >
            よくある質問を見る
          </Link>
        </div>
      </section>

      {/* Pricing Summary */}
      <section className="mx-auto max-w-7xl px-4 pb-16 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold">プラン概要</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
              現在は Free（フリー）のみ受け付けております。Personal、Basic、Team、Pro は準備中です。
            </p>
          </div>
          <Link
            href="/pricing"
            className="text-sm font-bold text-blue-600 dark:text-blue-400 hover:underline"
          >
            5プランの詳細比較を見る →
          </Link>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {PUBLIC_SHOWCASE_PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 bg-white dark:bg-slate-900 ${
                plan.availableNow
                  ? "border-blue-600 ring-1 ring-blue-600"
                  : "border-slate-200 dark:border-slate-800"
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-base leading-tight">{plan.name}</h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {plan.kana}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      plan.availableNow
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                        : "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                    }`}
                  >
                    {plan.availableNow ? "受付中" : "準備中"}
                  </span>
                </div>
                <div
                  className={`text-xl font-extrabold ${
                    plan.availableNow
                      ? "text-blue-600 dark:text-blue-400"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {plan.priceDisplay}
                </div>
                <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300 pt-1 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      初期編集:
                    </span>{" "}
                    {plan.initialEditorsLabel}
                  </div>
                  <div>
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      初期合計枠:
                    </span>{" "}
                    {plan.initialTenantTotalLabel}
                  </div>
                  <div>
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      管理専用:
                    </span>{" "}
                    {plan.adminOnlyUserLabel}
                  </div>
                  <p className="leading-relaxed pt-0.5">{plan.useCase}</p>
                </div>
              </div>
              {plan.availableNow ? (
                <Link
                  href="/login"
                  className="block text-center rounded-lg bg-blue-600 hover:bg-blue-700 text-white py-2 text-xs font-bold transition"
                >
                  無料で始める
                </Link>
              ) : (
                <span className="block text-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 py-2 text-xs font-bold cursor-not-allowed">
                  準備中
                </span>
              )}
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          {SELF_SERVICE_SUPPORT_POLICY_TEXT}
        </div>
      </section>
    </div>
  );
}
