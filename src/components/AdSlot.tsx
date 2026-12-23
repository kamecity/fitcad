"use client";

import React from "react";

export type AdSlotPlacement = "projects-bottom" | "projects-sidebar";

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
