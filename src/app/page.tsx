"use client";

import React from "react";
import Link from "next/link";
import {
  LanguageThemeControls,
  useAppPreferences,
} from "@/components/AppPreferencesProvider";

export default function LandingPage() {
  const { t } = useAppPreferences();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white font-bold">
              FC
            </span>
            <div>
              <div className="font-bold text-lg leading-tight">
                {t("app.title")}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {t("app.subtitle")}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <LanguageThemeControls />
            <Link
              href="/login"
              className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition"
            >
              {t("nav.login")}
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="mx-auto max-w-7xl px-4 py-16 lg:py-20 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <span className="inline-block rounded-full bg-blue-100 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 px-3.5 py-1 text-xs font-semibold text-blue-700 dark:text-blue-300">
              {t("lp.heroBadge")}
            </span>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight">
              {t("lp.heroTitle")}
            </h1>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
              {t("lp.heroDesc")}
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                href="/login"
                className="rounded-xl bg-blue-600 hover:bg-blue-700 px-6 py-3.5 text-base font-bold text-white shadow-md transition"
              >
                {t("lp.ctaStart")}
              </Link>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                個人無料枠: 図面100枚 / DB 100MB ・ 法人無料枠: 図面1,000枚 / DB 1,000MB
              </div>
            </div>
          </div>

          {/* Schematic CAD Preview Illustration */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-900 p-4 shadow-xl text-slate-100">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5 mb-3 text-xs">
                <span className="font-mono text-blue-400">
                  S-101 | 1階 躯体納まり施工図 (1:50)
                </span>
                <span className="rounded bg-emerald-500/20 text-emerald-300 px-2 py-0.5">
                  干渉チェック稼働中
                </span>
              </div>
              <svg
                viewBox="0 0 420 260"
                className="w-full h-56 rounded-lg bg-slate-950 border border-slate-800"
              >
                {/* Grid Axes */}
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
                {/* RC Columns & Walls */}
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
                {/* MEP Pipe & Clash Highlight */}
                <line
                  x1="200"
                  y1="25"
                  x2="200"
                  y2="165"
                  stroke="#22c55e"
                  strokeDasharray="5 3"
                  strokeWidth="2"
                />
                <circle
                  cx="200"
                  cy="60"
                  r="14"
                  fill="rgba(249,115,22,0.25)"
                  stroke="#f97316"
                  strokeWidth="2"
                />
                <text x="218" y="50" fill="#fb923c" fontSize="10">
                  スリーブ干渉検知 ⌀250
                </text>
                {/* Dimension */}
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

        {/* Features */}
        <section className="bg-white dark:bg-slate-900 border-y border-slate-200 dark:border-slate-800 py-14">
          <div className="mx-auto max-w-7xl px-4 grid md:grid-cols-3 gap-8">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-6 bg-slate-50 dark:bg-slate-950">
              <h2 className="font-bold text-lg mb-2">{t("lp.feature1Title")}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {t("lp.feature1Desc")}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-6 bg-slate-50 dark:bg-slate-950">
              <h2 className="font-bold text-lg mb-2">{t("lp.feature2Title")}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {t("lp.feature2Desc")}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-6 bg-slate-50 dark:bg-slate-950">
              <h2 className="font-bold text-lg mb-2">{t("lp.feature3Title")}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {t("lp.feature3Desc")}
              </p>
            </div>
          </div>
        </section>

        {/* Plans */}
        <section className="mx-auto max-w-7xl px-4 py-14">
          <h2 className="text-2xl font-bold mb-6">{t("lp.planTitle")}</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                code: "PERSONAL_FREE",
                title: "個人無料プラン",
                quota: "図面 100枚 / DB 100MB",
                ads: "広告枠あり",
                exe: "Web版のみ",
              },
              {
                code: "PERSONAL_PAID",
                title: "個人有料プラン",
                quota: "図面 5,000枚 / DB 10GB",
                ads: "広告なし",
                exe: "オフライン .exe 対応",
              },
              {
                code: "CORPORATE_FREE",
                title: "法人無料プラン",
                quota: "図面 1,000枚 / DB 1,000MB",
                ads: "広告枠あり",
                exe: "Web版 + 法人3ロール管理",
              },
              {
                code: "CORPORATE_PAID",
                title: "法人有料プラン",
                quota: "図面 50,000枚 / DB 100GB",
                ads: "広告なし",
                exe: "オフライン .exe + ユーザー別上限配分",
              },
            ].map((p) => (
              <div
                key={p.code}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2"
              >
                <div className="text-xs font-mono text-blue-600 dark:text-blue-400">
                  {p.code}
                </div>
                <div className="font-bold text-base">{p.title}</div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  上限: {p.quota}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {p.ads} / {p.exe}
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
        © 2026 FitCAD (fitcadapp.com)
      </footer>
    </div>
  );
}
