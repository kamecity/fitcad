import React from "react";
import Link from "next/link";
import {
  Box,
  FileCheck2,
  MapPin,
  QrCode,
  ShieldCheck,
} from "lucide-react";
import {
  FeatureThumb2dCad,
  FeatureThumb3dClash,
  FeatureThumbPinComments,
  FeatureThumbQrShare,
} from "@/components/LandingFeatureVisuals";
import {
  PUBLIC_SHOWCASE_PLANS,
  SELF_SERVICE_SUPPORT_POLICY_TEXT,
} from "@/lib/plans";

const FEATURE_CARDS = [
  {
    icon: FileCheck2,
    thumbnail: FeatureThumb2dCad,
    title: "ブラウザ完結の 2D 施工図 CAD（DXF形式 / JWW形式入出力）",
    desc: "専用ソフトのインストール不要で、PCでは高精度なマウス作図とダイナミック数値入力、タブレットやスマートフォンでは現場閲覧モードへ自動最適化。DXF形式およびJWW形式の入出力とPDF出力に標準対応しています。",
  },
  {
    icon: Box,
    thumbnail: FeatureThumb3dClash,
    title: "ブラウザ完結の高速3Dモデルと干渉チェック",
    desc: "意匠、構造、電気、機械、地盤基礎の2D図面から階高や基準高さ（FL/GL）をもとに立体モデルをブラウザ内で即座に構築。梁とダクト、杭と地下埋設物などの空間干渉を自動抽出します。",
  },
  {
    icon: MapPin,
    thumbnail: FeatureThumbPinComments,
    title: "ティアドロップ型ピンによる座標連動コメントとタスク管理",
    desc: "2D図面および3D空間上の正確な座標にピンを配置して質疑や是正指示を記録。依頼中、回答あり、クローズの3ステータスで複数図面を横断してタスクを一元管理できます。",
  },
  {
    icon: QrCode,
    thumbnail: FeatureThumbQrShare,
    title: "非会員の現場職人とも即座につながる QR 図面共有",
    desc: "図面枠の右下やタブレット画面にQRコードを表示し、協力会社や現場職人がアカウント登録なしで最新図面や立体プレビューを閲覧してピン返信できます。有効期限やコメント可否も柔軟に制御可能です。",
  },
];

export default function PublicLandingPage() {
  return (
    <div className="overflow-x-clip">
      {/* Hero */}
      <section className="mx-auto max-w-7xl px-4 py-8 sm:py-14 lg:py-20 grid lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        <div className="lg:col-span-6 space-y-5 sm:space-y-6 min-w-0">
          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight">
            現場の納まり検討、3Dモデル確認、QR図面共有をブラウザひとつに集約
          </h1>

          <p className="text-sm sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
            FitCAD は、プラン図や施工図の作成から通り芯基準の3Dモデルと干渉チェック、ピン留め質疑応答、協力会社へのQRコード図面共有までをシームレスにつなぐ建設実務向けクラウド CAD です。個人の Google アカウントですぐに無料プランから始められます。
          </p>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-2">
            <Link
              href="/login"
              className="w-full sm:w-auto text-center whitespace-nowrap rounded-xl bg-blue-600 hover:bg-blue-700 px-6 py-3.5 text-sm sm:text-base font-bold text-white shadow-md transition"
            >
              無料で始める
            </Link>
            <Link
              href="/pricing"
              className="w-full sm:w-auto text-center whitespace-nowrap rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 px-6 py-3.5 text-sm sm:text-base font-bold transition"
            >
              プラン詳細を見る
            </Link>
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400">
            クレジットカード登録不要で無料プランをご利用いただけます。有料プランは現在準備中です。
          </div>
        </div>

        {/* Photorealistic Main Visual (Site Tablet & Office PC Drafting) */}
        <div className="lg:col-span-6 min-w-0">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/lp-hero-site.jpg"
              alt="PCでの図面作図と建築現場でのタブレット図面共有のイメージ"
              width={1200}
              height={800}
              data-testid="lp-hero-image"
              className="block w-full h-auto aspect-[3/2] object-cover"
            />
            <div className="border-t border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
              PCでの図面作図から現場タブレットでの図面提示まで、ブラウザひとつで連携
            </div>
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
              const Thumbnail = f.thumbnail;
              return (
                <div
                  key={f.title}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-5 sm:p-6 space-y-4"
                >
                  <Thumbnail />
                  <div className="space-y-2">
                    <div className="flex items-center gap-2.5">
                      <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400">
                        <Icon className="h-5 w-5" />
                      </div>
                      <h3 className="font-bold text-base sm:text-lg leading-snug">
                        {f.title}
                      </h3>
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {f.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Workspace Google Auth & Member Management */}
      <section className="mx-auto max-w-7xl px-4 py-14">
        <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/60 dark:bg-indigo-950/30 p-6 sm:p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-3xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300">
              <ShieldCheck className="h-4 w-4" />
              <span>Google認証とワークスペース共有</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold">
              Googleアカウントでかんたん参加、柔軟なメンバー管理と権限設定
            </h2>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              個人またはGoogle Workspaceのアカウントのままワークスペースへ参加でき、複数環境の切り替えにも対応しています。データの管理権限はワークスペース側に集約されているため、メンバー構成が変わっても図面や履歴はそのまま引き継がれます。外部共有もアカウント不要で手軽に行え、公開設定も必要に応じて柔軟に切り替えられます。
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
                <div className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {plan.cardUsersLabel}
                  </div>
                  <div className="leading-relaxed">
                    {plan.cardFilesLabel}
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed pt-0.5">
                    {plan.cardUseCaseLabel}
                  </p>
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
