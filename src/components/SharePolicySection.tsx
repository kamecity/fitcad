"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Lock, Shield, Unlock } from "lucide-react";
import type { ExternalSharePolicy } from "@/lib/share-policy";

export function SharePolicySection({
  allowed,
}: {
  allowed: boolean;
}) {
  const [policy, setPolicy] = useState<ExternalSharePolicy | null>(null);
  const [planMaxDays, setPlanMaxDays] = useState<number>(90);
  const [loading, setLoading] = useState<boolean>(allowed);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadPolicy = useCallback(async () => {
    if (!allowed) return;
    setLoading(true);
    try {
      const res = await fetch("/api/admin/share-policy", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as {
        allowed: boolean;
        planMaxExpiresDays: number;
        policy: ExternalSharePolicy;
      };
      setPlanMaxDays(json.planMaxExpiresDays || 90);
      setPolicy(json.policy);
    } finally {
      setLoading(false);
    }
  }, [allowed]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadPolicy();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadPolicy]);

  const handleSave = async () => {
    if (!policy || saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/share-policy", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ policy }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        policy?: ExternalSharePolicy;
        error?: string;
      };
      if (!res.ok) {
        setNotice(json.error || "保存に失敗しました。");
        return;
      }
      if (json.policy) setPolicy(json.policy);
      setNotice("外部共有の既定ポリシーを保存しました。");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      data-testid="admin-share-policy-section"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold flex items-center gap-2">
          <Shield className="h-4 w-4 text-blue-600" />
          <span>外部共有の既定ポリシー</span>
        </h2>
        {!allowed && (
          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-500">
            Team以上限定
          </span>
        )}
      </div>

      {!allowed ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-4 text-xs text-slate-500">
          外部共有の既定ポリシー（ダウンロード禁止、複製禁止、再共有禁止、有効期限上限と強制ロック設定）はTeam以上のプランでご利用いただけます。
        </div>
      ) : loading || !policy ? (
        <div className="text-xs text-slate-500 py-4">読み込み中...</div>
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            各項目について「デフォルト値として適用（メンバーが発行時に変更可）」または「強制ロック（メンバーは変更不可）」を指定できます。
          </p>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
            {(
              [
                {
                  key: "disableDownload",
                  title: "ダウンロード禁止",
                  desc: "共有ビュー画面からの DXF / JWW / PDF 出力を無効化します。",
                },
                {
                  key: "disableCopy",
                  title: "複製禁止",
                  desc: "受け手が自分のワークスペースへ取り込む操作を無効化します。",
                },
                {
                  key: "disableReshare",
                  title: "再共有禁止",
                  desc: "受け手による共有リンクやQRの再発行を無効化します。",
                },
              ] as const
            ).map((item) => {
              const rule = policy[item.key];
              return (
                <div
                  key={item.key}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">{item.title}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{item.desc}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                      <input
                        type="checkbox"
                        checked={rule.value}
                        onChange={(e) =>
                          setPolicy({
                            ...policy,
                            [item.key]: { ...rule, value: e.target.checked },
                          })
                        }
                      />
                      <span>{rule.value ? "禁止する" : "許可する"}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setPolicy({
                          ...policy,
                          [item.key]: { ...rule, locked: !rule.locked },
                        })
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-semibold transition-colors ${
                        rule.locked
                          ? "border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300"
                          : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {rule.locked ? (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          <span>強制ロック（変更不可）</span>
                        </>
                      ) : (
                        <>
                          <Unlock className="h-3.5 w-3.5" />
                          <span>デフォルト値として適用</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}

            <div className="p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold">共有有効期限の上限設定</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  未ログインのゲスト閲覧は最大7日間固定です。アカウントログイン後の閲覧期限の上限（プラン上限 {planMaxDays} 日）を指定します。
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
                <label className="inline-flex items-center gap-1">
                  <span>既定</span>
                  <input
                    type="number"
                    min={1}
                    max={policy.maxExpiresDays.maxDays}
                    value={policy.maxExpiresDays.defaultDays}
                    onChange={(e) => {
                      const val = Math.max(
                        1,
                        Math.min(policy.maxExpiresDays.maxDays, Number(e.target.value) || 7)
                      );
                      setPolicy({
                        ...policy,
                        maxExpiresDays: { ...policy.maxExpiresDays, defaultDays: val },
                      });
                    }}
                    className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-right"
                  />
                  <span>日</span>
                </label>
                <label className="inline-flex items-center gap-1">
                  <span>最大</span>
                  <input
                    type="number"
                    min={1}
                    max={planMaxDays}
                    value={policy.maxExpiresDays.maxDays}
                    onChange={(e) => {
                      const maxVal = Math.max(
                        1,
                        Math.min(planMaxDays, Number(e.target.value) || planMaxDays)
                      );
                      setPolicy({
                        ...policy,
                        maxExpiresDays: {
                          ...policy.maxExpiresDays,
                          maxDays: maxVal,
                          defaultDays: Math.min(policy.maxExpiresDays.defaultDays, maxVal),
                        },
                      });
                    }}
                    className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-right"
                  />
                  <span>日</span>
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setPolicy({
                      ...policy,
                      maxExpiresDays: {
                        ...policy.maxExpiresDays,
                        locked: !policy.maxExpiresDays.locked,
                      },
                    })
                  }
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-semibold transition-colors ${
                    policy.maxExpiresDays.locked
                      ? "border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300"
                      : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {policy.maxExpiresDays.locked ? (
                    <>
                      <Lock className="h-3.5 w-3.5" />
                      <span>強制ロック（変更不可）</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="h-3.5 w-3.5" />
                      <span>デフォルト値として適用</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            ご注意：ブラウザの仕様上、スクリーンショットや画面録画までは完全に防止できません。
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-xs font-bold disabled:opacity-60"
            >
              {saving ? "保存中..." : "ポリシーを保存"}
            </button>
            {notice && (
              <span className="text-xs text-emerald-700 dark:text-emerald-400">
                {notice}
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
