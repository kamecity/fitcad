"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, Check, Globe, RefreshCw, Save, TrendingUp, Users } from "lucide-react";

interface Ga4ConfigState {
  ga4Enabled: boolean;
  ga4MeasurementId: string;
  updatedAt: string | null;
}

interface DailyPoint {
  dateKey: string;
  pv: number;
  uu: number;
  publicPv: number;
  appPv: number;
}

interface RankingRow {
  key: string;
  label: string;
  scope?: string;
  pv: number;
  uu: number;
}

interface AnalyticsSummary {
  days: 7 | 30 | 90;
  totalPv: number;
  publicPv: number;
  appPv: number;
  uniqueUsers: number;
  loggedInUu: number;
  activeUserCount: number;
  totalRegisteredUsers: number;
  activeRatePct: number;
  loginRatePct: number;
  dailySeries: DailyPoint[];
  topPages: RankingRow[];
  topActions: RankingRow[];
}

interface Props {
  onNotice: (message: string) => void;
}

export function SysadminAnalyticsPanel({ onNotice }: Props) {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [loading, setLoading] = useState(true);
  const [savingGa4, setSavingGa4] = useState(false);
  const [ga4Enabled, setGa4Enabled] = useState(false);
  const [ga4MeasurementId, setGa4MeasurementId] = useState("");
  const [ga4UpdatedAt, setGa4UpdatedAt] = useState<string | null>(null);
  const [ga4Error, setGa4Error] = useState<string | null>(null);
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);

  const loadAnalytics = useCallback(async (targetDays: 7 | 30 | 90) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/sysadmin/analytics?days=${targetDays}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        ga4Config: Ga4ConfigState;
        summary: AnalyticsSummary;
      };
      setGa4Enabled(json.ga4Config.ga4Enabled);
      setGa4MeasurementId(json.ga4Config.ga4MeasurementId);
      setGa4UpdatedAt(json.ga4Config.updatedAt);
      setSummary(json.summary);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAnalytics(days);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [days, loadAnalytics]);

  const handleSaveGa4 = async (e: React.FormEvent) => {
    e.preventDefault();
    setGa4Error(null);
    setSavingGa4(true);
    try {
      const res = await fetch("/api/sysadmin/analytics", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ga4Enabled,
          ga4MeasurementId,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        ga4Config?: Ga4ConfigState;
      };
      if (!res.ok || !json.ok || !json.ga4Config) {
        setGa4Error(json.error || "保存に失敗しました");
        return;
      }
      setGa4Enabled(json.ga4Config.ga4Enabled);
      setGa4MeasurementId(json.ga4Config.ga4MeasurementId);
      setGa4UpdatedAt(json.ga4Config.updatedAt);
      onNotice("GA4アナリティクス設定を保存しました");
    } finally {
      setSavingGa4(false);
    }
  };

  const maxDailyPv = useMemo(() => {
    if (!summary) return 1;
    return Math.max(1, ...summary.dailySeries.map((d) => d.pv));
  }, [summary]);

  return (
    <div className="space-y-6">
      {/* GA4 動的設定セクション（公開ページ限定） */}
      <form
        onSubmit={handleSaveGa4}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2 text-slate-900 dark:text-white">
              <Globe className="h-4 w-4 text-purple-600" />
              <span>アナリティクス設定（GA4）</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              公開および販売用ページ（/ や /pricing 等）のみで動的にGA4タグを読み込みます。無効または未設定時、ならびにログイン後画面では読み込みません。
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${
              ga4Enabled && ga4MeasurementId
                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
            }`}
          >
            {ga4Enabled && ga4MeasurementId ? (
              <>
                <Check className="h-3.5 w-3.5" />
                公開ページで有効
              </>
            ) : (
              "無効（非読込）"
            )}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              GA4タグ有効化
            </span>
            <label className="inline-flex items-center gap-2.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={ga4Enabled}
                onChange={(e) => setGa4Enabled(e.target.checked)}
                className="h-4 w-4 rounded accent-purple-600"
              />
              <span>{ga4Enabled ? "有効にする" : "無効にする"}</span>
            </label>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              GA4 測定ID
            </label>
            <input
              type="text"
              value={ga4MeasurementId}
              onChange={(e) => setGa4MeasurementId(e.target.value)}
              placeholder="G-XXXXXXXXXX"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={savingGa4}
              className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-50 px-4 py-2 text-xs font-bold text-white transition"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{savingGa4 ? "保存中..." : "設定を保存"}</span>
            </button>
            {ga4UpdatedAt && (
              <span className="text-xs text-slate-500">
                更新: {ga4UpdatedAt.slice(0, 16).replace("T", " ")}
              </span>
            )}
          </div>
        </div>

        {ga4Error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/60 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
            {ga4Error}
          </div>
        )}
      </form>

      {/* 独自ログ集計セクション */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2 text-slate-900 dark:text-white">
              <BarChart3 className="h-4 w-4 text-blue-600" />
              <span>独自ログ集計（アクセス利用状況）</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              外部へ送信せずPostgreSQLに保存した軽量イベントを集計しています（JST基準）。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 text-xs font-bold">
              {([7, 30, 90] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(d)}
                  className={`rounded-md px-3 py-1.5 transition ${
                    days === d
                      ? "bg-purple-600 text-white"
                      : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  {d}日
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void loadAnalytics(days)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>更新</span>
            </button>
          </div>
        </div>

        {!summary ? (
          <div className="py-8 text-center text-xs text-slate-500">
            集計データを読み込み中...
          </div>
        ) : (
          <>
            {/* 基本KPIカード */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4">
                <div className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
                  <TrendingUp className="h-3.5 w-3.5 text-blue-600" />
                  <span>総PV（直近{summary.days}日）</span>
                </div>
                <div className="mt-1 text-2xl font-extrabold font-mono text-slate-900 dark:text-white">
                  {summary.totalPv.toLocaleString()}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  公開 {summary.publicPv.toLocaleString()} / ログイン後 {summary.appPv.toLocaleString()}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4">
                <div className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-emerald-600" />
                  <span>UU（ユニーク利用者）</span>
                </div>
                <div className="mt-1 text-2xl font-extrabold font-mono text-slate-900 dark:text-white">
                  {summary.uniqueUsers.toLocaleString()}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  うちログイン済み {summary.loggedInUu.toLocaleString()} 名
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4">
                <div className="text-xs font-bold text-slate-500">アクティブ率</div>
                <div className="mt-1 text-2xl font-extrabold font-mono text-purple-600 dark:text-purple-400">
                  {summary.activeRatePct.toFixed(1)}%
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {summary.activeUserCount} / 登録有効 {summary.totalRegisteredUsers} 名
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4">
                <div className="text-xs font-bold text-slate-500">ログイン率</div>
                <div className="mt-1 text-2xl font-extrabold font-mono text-sky-600 dark:text-sky-400">
                  {summary.loginRatePct.toFixed(1)}%
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  ログイン済みUU / 全体UU
                </div>
              </div>
            </div>

            {/* 日別推移バーチャート */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  日別PV推移（直近{summary.days}日）
                </h3>
                <span className="text-xs text-slate-500">
                  最大 {maxDailyPv.toLocaleString()} PV/日
                </span>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
                <div className="flex items-end gap-1 h-32">
                  {summary.dailySeries.map((pt) => {
                    const heightPct = Math.max(
                      pt.pv > 0 ? 6 : 2,
                      Math.round((pt.pv / maxDailyPv) * 100)
                    );
                    return (
                      <div
                        key={pt.dateKey}
                        className="flex-1 flex flex-col items-center justify-end h-full group"
                        title={`${pt.dateKey}: PV ${pt.pv} / UU ${pt.uu}（公開 ${pt.publicPv} / ログイン後 ${pt.appPv}）`}
                      >
                        <div
                          className={`w-full rounded-t transition-all ${
                            pt.pv > 0
                              ? "bg-purple-500 group-hover:bg-purple-400"
                              : "bg-slate-200 dark:bg-slate-800"
                          }`}
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="mt-1.5 flex items-center justify-between text-xs font-mono text-slate-500">
                  <span>{summary.dailySeries[0]?.dateKey}</span>
                  <span>
                    {summary.dailySeries[Math.floor(summary.dailySeries.length / 2)]?.dateKey}
                  </span>
                  <span>{summary.dailySeries[summary.dailySeries.length - 1]?.dateKey}</span>
                </div>
              </div>
            </div>

            {/* ランキング2カラム */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="bg-slate-50 dark:bg-slate-950 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-bold">
                  人気ページランキング
                </div>
                <div className="fitcad-table-scroll">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50/60 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <tr>
                        <th className="py-2 px-3">順位</th>
                        <th className="py-2 px-3">ページ</th>
                        <th className="py-2 px-3 text-right">PV</th>
                        <th className="py-2 px-3 text-right">UU</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {summary.topPages.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-slate-500">
                            対象期間の記録はまだありません
                          </td>
                        </tr>
                      ) : (
                        summary.topPages.map((row, idx) => (
                          <tr key={row.key}>
                            <td className="py-2 px-3 font-mono font-bold text-slate-500">
                              {idx + 1}
                            </td>
                            <td className="py-2 px-3">
                              <div className="font-bold text-slate-900 dark:text-slate-100">
                                {row.label}
                              </div>
                              <div className="font-mono text-xs text-slate-500">{row.key}</div>
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-bold">
                              {row.pv.toLocaleString()}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-slate-500">
                              {row.uu.toLocaleString()}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="bg-slate-50 dark:bg-slate-950 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-bold">
                  人気機能アクションランキング
                </div>
                <div className="fitcad-table-scroll">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50/60 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <tr>
                        <th className="py-2 px-3">順位</th>
                        <th className="py-2 px-3">アクション</th>
                        <th className="py-2 px-3 text-right">回数</th>
                        <th className="py-2 px-3 text-right">UU</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {summary.topActions.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-slate-500">
                            対象期間の記録はまだありません
                          </td>
                        </tr>
                      ) : (
                        summary.topActions.map((row, idx) => (
                          <tr key={row.key}>
                            <td className="py-2 px-3 font-mono font-bold text-slate-500">
                              {idx + 1}
                            </td>
                            <td className="py-2 px-3">
                              <div className="font-bold text-slate-900 dark:text-slate-100">
                                {row.label}
                              </div>
                              <div className="font-mono text-xs text-slate-500">{row.key}</div>
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-bold">
                              {row.pv.toLocaleString()}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-slate-500">
                              {row.uu.toLocaleString()}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
