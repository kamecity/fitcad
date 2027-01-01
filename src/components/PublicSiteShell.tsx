"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LanguageThemeControls } from "@/components/AppPreferencesProvider";
import { PublicGa4Tag } from "@/components/PublicGa4Tag";
import { LEGAL_INFO } from "@/lib/legal";

const NAV_LINKS = [
  { href: "/", label: "サービス概要" },
  { href: "/pricing", label: "料金プラン" },
  { href: "/faq", label: "よくある質問" },
  { href: "/legal", label: "特定商取引法に基づく表記" },
  { href: "/contact", label: "お問い合わせ" },
];

export function PublicSiteShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen flex flex-col overflow-x-clip bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <PublicGa4Tag />
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur">
        <div className="mx-auto w-full max-w-screen-2xl px-3 sm:px-4 lg:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-3 min-w-0">
          <div className="flex items-center gap-3 xl:gap-6 min-w-0">
            <Link href="/" className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              <span className="inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-blue-600 text-white font-bold text-sm sm:text-base shadow-sm shrink-0">
                FC
              </span>
              <div className="whitespace-nowrap">
                <div className="font-bold text-base sm:text-lg leading-tight">FitCAD</div>
                <div className="hidden sm:block text-xs text-slate-500 dark:text-slate-400">
                  建築現場での実務特化CAD
                </div>
              </div>
            </Link>

            <nav
              aria-label="公開ナビゲーション"
              className="hidden lg:flex items-center gap-1 text-xs xl:text-sm min-w-0"
            >
              {NAV_LINKS.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 font-medium transition ${
                      active
                        ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                        : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:flex items-center gap-2">
              <LanguageThemeControls />
            </div>
            <Link
              href="/login"
              className="inline-flex items-center justify-center min-h-[36px] whitespace-nowrap shrink-0 rounded-lg bg-blue-600 hover:bg-blue-700 px-3 sm:px-3.5 py-1.5 sm:py-2 text-xs sm:text-sm font-bold text-white shadow-sm transition"
            >
              <span className="sm:hidden">ログイン</span>
              <span className="hidden sm:inline">ログイン / 無料開始</span>
            </Link>
          </div>
        </div>

        <div className="lg:hidden border-t border-slate-100 dark:border-slate-800 px-3 sm:px-4 py-2 space-y-2">
          <nav
            aria-label="モバイル公開ナビゲーション"
            className="flex flex-wrap items-center gap-1.5 text-xs"
          >
            {NAV_LINKS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center min-h-[34px] shrink-0 whitespace-nowrap rounded-md px-2.5 py-1.5 font-medium ${
                    active
                      ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                      : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="md:hidden flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800">
            <LanguageThemeControls />
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto max-w-7xl px-4 py-10 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-base">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-blue-600 text-white text-xs">
                  FC
                </span>
                <span>FitCAD（fitcad.app）</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl">
                ブラウザ完結の 2D 作図、3Dモデル、座標ピン連携、QR 図面共有を備えた建築現場での実務特化クラウド CAD サービスです。
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <Link href="/" className="hover:text-blue-600 transition">
                トップ
              </Link>
              <Link href="/pricing" className="hover:text-blue-600 transition">
                料金プラン
              </Link>
              <Link href="/faq" className="hover:text-blue-600 transition">
                よくある質問
              </Link>
              <Link href="/terms" className="hover:text-blue-600 transition">
                利用規約
              </Link>
              <Link href="/privacy" className="hover:text-blue-600 transition">
                プライバシーポリシー
              </Link>
              <Link href="/legal" className="hover:text-blue-600 transition">
                特定商取引法に基づく表記
              </Link>
              <Link href="/contact" className="hover:text-blue-600 transition">
                お問い合わせ
              </Link>
              <Link href="/login" className="hover:text-blue-600 transition">
                ログイン
              </Link>
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800 pt-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>運営: {LEGAL_INFO.sellerName}</span>
            <span>© 2026 FitCAD ({LEGAL_INFO.publicUrl})</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
