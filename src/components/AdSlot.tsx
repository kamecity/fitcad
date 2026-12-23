"use client";

import React from "react";

export type AdSlotPlacement = "projects-bottom" | "projects-sidebar" | "editor-side";

export function isAdPlanEligible(planType?: string | null, showsAds?: boolean): boolean {
  if (showsAds === false) return false;
  if (
    planType === "PERSONAL_PAID" ||
    planType === "CORPORATE_PAID" ||
    planType === "PERSONAL_ADFREE" ||
    planType === "PERSONAL_MINI" ||
    planType === "PERSONAL_BASIC" ||
    planType === "PERSONAL_PRO" ||
    planType === "PERSONAL_MAX" ||
    planType === "CORP_MINI" ||
    planType === "CORP_BASIC" ||
    planType === "CORP_PRO" ||
    planType === "CORP_STANDARD"
  ) {
    return false;
  }
  if (typeof showsAds === "boolean") return showsAds;
  return (
    planType === "PERSONAL_FREE" ||
    planType === "CORPORATE_FREE" ||
    planType === "CORP_FREE"
  );
}

export function resolveExternalAdSlotConfig(
  placement: AdSlotPlacement,
  explicitSlotId?: string
): { enabled: boolean; clientId: string; slotId: string } {
  const flagEnabled = process.env.NEXT_PUBLIC_ENABLE_ADS === "true";
  const clientId = (process.env.NEXT_PUBLIC_AD_CLIENT_ID || "").trim();
  const envSlotId =
    placement === "projects-sidebar"
      ? (process.env.NEXT_PUBLIC_AD_SLOT_PROJECTS_SIDEBAR || "").trim()
      : (process.env.NEXT_PUBLIC_AD_SLOT_PROJECTS_BOTTOM || "").trim();
  const slotId = (explicitSlotId || envSlotId).trim();

  return {
    enabled: Boolean(flagEnabled && clientId && slotId),
    clientId,
    slotId,
  };
}

/**
 * 将来の本番リリース時のみ外部一般広告ユニットを差し込むための非侵襲広告スロット構造。
 * - 開発・検証環境（NEXT_PUBLIC_ENABLE_ADS !== "true" または広告ユニットID未設定時）は完全に null を返し余白を一切残さない。
 * - 有料プラン（PERSONAL_PAID / CORPORATE_PAID）ではフラグ有効時でも常に null を返す。
 * - CADエディタ内には配置せず、図面管理画面下部などの作業非干渉領域のみで利用する。
 */
export function AdSlot({
  placement,
  planType,
  showsAds,
  slotId,
  className = "",
}: {
  placement: AdSlotPlacement;
  planType?: string | null;
  showsAds?: boolean;
  slotId?: string;
  className?: string;
}) {
  if (!isAdPlanEligible(planType, showsAds)) {
    return null;
  }

  const cfg = resolveExternalAdSlotConfig(placement, slotId);
  if (!cfg.enabled) {
    return null;
  }

  return (
    <aside
      aria-label="スポンサー広告枠"
      data-ad-placement={placement}
      className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 ${className}`.trim()}
    >
      <ins
        className="adsbygoogle block"
        data-ad-client={cfg.clientId}
        data-ad-slot={cfg.slotId}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </aside>
  );
}

/**
 * 無料プラン向け PC ワイド画面（1440px 以上）専用の独立サイド広告カラム。
 * - サブツール配置とは反対側の外端に配置し、ツールバーやパネルに重ねない。
 * - 1440px 未満（ノートPC、タブレット、スマホ）では自動で非表示にする。
 * - 広告非表示プラン（Mini / Basic / Pro 等）では一切描画せず余白も残さない。
 */
export function EditorWideSideAdColumn({
  side,
  planType,
  showsAds,
}: {
  side: "left" | "right";
  planType?: string | null;
  showsAds?: boolean;
}) {
  if (!isAdPlanEligible(planType, showsAds)) {
    return null;
  }

  const cfg = resolveExternalAdSlotConfig("editor-side");

  return (
    <aside
      aria-label="広告枠"
      data-testid="editor-wide-side-ad"
      data-ad-side={side}
      className={`hidden min-[1440px]:flex w-[180px] shrink-0 flex-col bg-slate-50 dark:bg-slate-950 p-2.5 gap-2 ${
        side === "left"
          ? "border-r border-slate-200 dark:border-slate-800"
          : "border-l border-slate-200 dark:border-slate-800"
      }`}
    >
      <div className="text-[10px] font-bold tracking-wider text-slate-400 uppercase text-center">
        AD
      </div>
      {cfg.enabled ? (
        <ins
          className="adsbygoogle block flex-1"
          data-ad-client={cfg.clientId}
          data-ad-slot={cfg.slotId}
          data-ad-format="vertical"
          data-full-width-responsive="false"
        />
      ) : (
        <div className="flex-1 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 p-3 flex flex-col items-center justify-center text-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="font-bold text-slate-600 dark:text-slate-300">
            スポンサー広告枠
          </div>
          <div className="text-[10px] leading-relaxed">
            ワイドPC画面でのみ外端に表示されます
          </div>
        </div>
      )}
    </aside>
  );
}
