"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MemberHeader, type NavUserSummary } from "@/components/MemberHeader";
import {
  useAppPreferences,
  type InputModePreference,
  type LineWidthDisplayMode,
  type ThemePreference,
} from "@/components/AppPreferencesProvider";
import { LINE_WIDTH_MODE_CONFIG } from "@/lib/cad/line-width-mode";
import {
  LANGUAGE_LABELS,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from "@/i18n/dictionaries";
import type { EffectiveQuotaSummary } from "@/lib/quota";

interface CorpUserRow {
  id: string;
  email: string;
  displayName: string;
  tenantRole: "ADMIN_AND_USER" | "CAD_USER" | "ADMIN_ONLY";
  isBillableSeat: boolean;
  isActive: boolean;
  allocatedMaxDrawings: number | null;
  allocatedMaxDbMb: number | null;
  usedDrawingCount: number;
  usedDbMb: number;
}

const ROLE_LABELS: Record<CorpUserRow["tenantRole"], string> = {
  ADMIN_AND_USER: "管理者兼務ユーザ（管理＋CAD利用 / 課金対象）",
  CAD_USER: "利用ユーザ（CAD利用のみ / 課金対象）",
  ADMIN_ONLY: "管理者ユーザ（管理設定のみ / 課金対象外）",
};

const OUTPUT_PAPER_OPTIONS = ["A4", "A3", "A2", "A1"] as const;
const OUTPUT_SCALE_OPTIONS = [
  "1:10",
  "1:20",
  "1:30",
  "1:50",
  "1:100",
  "1:200",
  "1:500",
] as const;

export function SettingsClient({
  navUser,
  profile,
  tenant,
  quota,
  initialCorpUsers,
}: {
  navUser: NavUserSummary;
  profile: {
    id: string;
    displayName: string;
    email: string;
    tenantRole: "ADMIN_AND_USER" | "CAD_USER" | "ADMIN_ONLY";
    preferredLanguage: string;
    preferredTheme: string;
    showCanvasGrid: boolean;
    defaultOutputPaperSize: string;
    defaultOutputScale: string;
  };
  tenant: {
    id: string;
    tenantCode: string;
    appCode: string;
    tenantNumber: string;
    name: string;
    tenantType: "PERSONAL" | "CORPORATE";
    planType: string;
    defaultLanguage: string;
    allowsDesktopExe: boolean;
    showsAds: boolean;
    isTenantAdmin: boolean;
    featureFlags: Record<string, unknown>;
    brandSettings: Record<string, unknown>;
    externalIntegration: Record<string, unknown>;
  };
  quota: EffectiveQuotaSummary;
  initialCorpUsers: CorpUserRow[];
}) {
  const {
    t,
    language,
    theme,
    inputMode,
    setLanguage,
    setTheme,
    setShowGrid,
    shortcutsEnabled,
    setShortcutsEnabled,
    setInputMode,
    lineWidthMode,
    lineWidthOverride,
    detectedLineWidthMode,
    setLineWidthOverride,
  } = useAppPreferences();
  const router = useRouter();

  const [displayName, setDisplayName] = useState(profile.displayName);
  const [prefLang, setPrefLang] = useState<SupportedLanguage>(
    (profile.preferredLanguage as SupportedLanguage) || language || "ja"
  );
  const [prefTheme, setPrefTheme] = useState<ThemePreference>(
    (profile.preferredTheme as ThemePreference) || theme || "system"
  );
  const [prefShowGrid, setPrefShowGrid] = useState<boolean>(
    Boolean(profile.showCanvasGrid)
  );

  useEffect(() => {
    setShowGrid(Boolean(profile.showCanvasGrid));
  }, [profile.showCanvasGrid, setShowGrid]);
  const [defaultOutputPaperSize, setDefaultOutputPaperSize] = useState(
    profile.defaultOutputPaperSize || "A3"
  );
  const [defaultOutputScale, setDefaultOutputScale] = useState(
    profile.defaultOutputScale || "1:100"
  );

  const [tenantName, setTenantName] = useState(tenant.name);
  const [tenantLang, setTenantLang] = useState(tenant.defaultLanguage);

  const [corpUsers, setCorpUsers] = useState<CorpUserRow[]>(initialCorpUsers);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRole, setInviteRole] =
    useState<CorpUserRow["tenantRole"]>("CAD_USER");
  const [inviteMaxDrawings, setInviteMaxDrawings] = useState("");
  const [inviteMaxDbMb, setInviteMaxDbMb] = useState("");

  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const saveProfile = async () => {
    setStatusMsg(null);
    const res = await fetch("/api/settings/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        displayName,
        preferredLanguage: prefLang,
        preferredTheme: prefTheme,
        showCanvasGrid: prefShowGrid,
        defaultOutputPaperSize,
        defaultOutputScale,
      }),
    });
    if (res.ok) {
      setLanguage(prefLang);
      setTheme(prefTheme);
      setShowGrid(prefShowGrid);
      setStatusMsg(
        `個人設定・背景グリッド（${prefShowGrid ? "ON" : "OFF"}）・出力既定値（${defaultOutputPaperSize} / ${defaultOutputScale}）を保存し、全画面へ反映しました。`
      );
      router.refresh();
    }
  };

  const handleToggleGrid = async () => {
    const next = !prefShowGrid;
    setPrefShowGrid(next);
    setShowGrid(next);
    const res = await fetch("/api/settings/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ showCanvasGrid: next }),
    });
    if (res.ok) {
      setStatusMsg(
        `背景グリッド表示を ${next ? "ON（表示）" : "OFF（非表示）"} に更新しました。`
      );
      router.refresh();
    }
  };

  const saveTenantSettings = async () => {
    setStatusMsg(null);
    const res = await fetch("/api/settings/tenant", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: tenantName,
        defaultLanguage: tenantLang,
      }),
    });
    if (res.ok) {
      setStatusMsg("ワークスペース基本設定を保存しました。");
      router.refresh();
    }
  };

  const handleInviteUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    const res = await fetch("/api/settings/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: inviteEmail,
        displayName: inviteName,
        tenantRole: inviteRole,
        allocatedMaxDrawings: inviteMaxDrawings
          ? Number(inviteMaxDrawings)
          : null,
        allocatedMaxDbMb: inviteMaxDbMb ? Number(inviteMaxDbMb) : null,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setStatusMsg(data.error || "招待登録に失敗しました");
      return;
    }
    setInviteEmail("");
    setInviteName("");
    setInviteMaxDrawings("");
    setInviteMaxDbMb("");
    setStatusMsg("法人メンバーを追加しました。");
    const listRes = await fetch("/api/settings/users");
    if (listRes.ok) {
      const listData = (await listRes.json()) as {
        users: Array<{
          id: string;
          email: string;
          displayName: string;
          tenantRole: CorpUserRow["tenantRole"];
          isBillableSeat: boolean;
          isActive: boolean;
          allocatedMaxDrawings: number | null;
          allocatedMaxDbMb: number | null;
          usedDrawingCount: number;
          usedDbBytes: number;
        }>;
      };
      setCorpUsers(
        listData.users.map((u) => ({
          ...u,
          usedDbMb: Number((u.usedDbBytes / (1024 * 1024)).toFixed(2)),
        }))
      );
    }
    router.refresh();
  };

  const handleUpdateCorpUser = async (
    userId: string,
    patch: {
      tenantRole?: CorpUserRow["tenantRole"];
      isActive?: boolean;
      allocatedMaxDrawings?: number | null;
      allocatedMaxDbMb?: number | null;
    }
  ) => {
    setStatusMsg(null);
    const res = await fetch(`/api/settings/users/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setStatusMsg(data.error || "更新に失敗しました");
      return;
    }
    setStatusMsg("ユーザー権限および上限配分を更新しました。");
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <MemberHeader user={navUser} activeRoute="settings" />

      <main className="mx-auto max-w-6xl px-4 py-8 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">{t("settings.title")}</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              8桁テナントコード:{" "}
              <span className="font-mono font-bold">{tenant.tenantCode}</span>
              （アプリ番号 {tenant.appCode} + テナント番号 {tenant.tenantNumber}）
            </p>
          </div>
          {statusMsg && (
            <div className="rounded-lg bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 px-3.5 py-2 text-xs font-medium text-blue-800 dark:text-blue-200">
              {statusMsg}
            </div>
          )}
        </div>

        {/* 3-Layer Quota Overview */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h2 className="font-bold text-base">
            契約プランおよび3層クォータ管理状況
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3.5 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">契約プラン種別</div>
              <div className="font-bold text-sm mt-1">{tenant.planType}</div>
              <div className="mt-1 text-slate-500">
                デスクトップ(.exe):{" "}
                {tenant.allowsDesktopExe
                  ? "利用可（差分同期対応）"
                  : "対象外（有料プラン限定）"}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3.5 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">課金対象CAD利用シート数</div>
              <div className="font-bold text-sm mt-1">
                {quota.billableSeatCount} / {quota.maxBillableSeats} ID
              </div>
              <div className="mt-1 text-slate-500">
                ※管理設定専用ロールは課金対象外
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3.5 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">テナント登録図面数</div>
              <div className="font-bold text-sm mt-1">
                {quota.tenantUsedDrawings} /{" "}
                {quota.tenantMaxDrawings.toLocaleString()} 枚
              </div>
              <div className="mt-1 text-slate-500">
                あなたの有効上限:{" "}
                {quota.userEffectiveMaxDrawings.toLocaleString()} 枚
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3.5 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">DB使用容量</div>
              <div className="font-bold text-sm mt-1">
                {(quota.tenantUsedDbBytes / (1024 * 1024)).toFixed(2)} MB /{" "}
                {Math.round(
                  quota.tenantMaxDbBytes / (1024 * 1024)
                ).toLocaleString()}{" "}
                MB
              </div>
              <div className="mt-1 text-slate-500">
                あなたの有効上限:{" "}
                {Math.round(
                  quota.userEffectiveMaxDbBytes / (1024 * 1024)
                ).toLocaleString()}{" "}
                MB
              </div>
            </div>
          </div>
        </section>

        {/* Personal Profile & Default Output Paper / Scale Settings */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div>
            <h2 className="font-bold text-base">{t("settings.profileTab")}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              表示言語（9言語）・カラーテーマ・CAD入力モード既定値・出力時の既定用紙サイズと既定縮尺を一括管理します。作図は常に1:1実寸座標で行い、JWW形式ダウンロードや印刷PDF出力時にこの既定値が初期選択されます。
            </p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">
                表示名（図面枠の作成者欄に動的連動）
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                表示言語（9言語）
              </label>
              <select
                value={prefLang}
                onChange={(e) => {
                  const next = e.target.value as SupportedLanguage;
                  setPrefLang(next);
                  setLanguage(next);
                }}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              >
                {SUPPORTED_LANGUAGES.map((code) => (
                  <option key={code} value={code}>
                    {LANGUAGE_LABELS[code]} ({code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                カラーテーマ設定
              </label>
              <select
                value={prefTheme}
                onChange={(e) => {
                  const next = e.target.value as ThemePreference;
                  setPrefTheme(next);
                  setTheme(next);
                }}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              >
                <option value="system">システム連動</option>
                <option value="light">ライトモード</option>
                <option value="dark">ダークモード</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                背景グリッド表示（エディタ既定OFF）
              </label>
              <button
                type="button"
                role="switch"
                aria-checked={prefShowGrid}
                data-testid="toggle-show-grid"
                onClick={() => void handleToggleGrid()}
                className={`w-full flex items-center justify-between rounded-lg border px-3 py-2 text-sm font-semibold transition ${
                  prefShowGrid
                    ? "border-blue-500 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300"
                    : "border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                }`}
              >
                <span>{prefShowGrid ? "ON（表示）" : "OFF（非表示）"}</span>
                <span
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition ${
                    prefShowGrid ? "bg-blue-600" : "bg-slate-300 dark:bg-slate-600"
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${
                      prefShowGrid ? "translate-x-4.5" : "translate-x-1"
                    }`}
                  />
                </span>
              </button>
            </div>
            <div data-testid="line-width-mode-section">
              <label className="block text-xs font-medium mb-1">
                線の表示太さ（この端末）
              </label>
              <div className="grid grid-cols-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5 text-xs font-semibold">
                {(["thin", "standard", "bold"] as LineWidthDisplayMode[]).map(
                  (mode) => {
                    const active = lineWidthMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        data-testid={`line-width-opt-${mode}`}
                        aria-pressed={active}
                        onClick={() => setLineWidthOverride(mode)}
                        className={`rounded-md py-1.5 transition ${
                          active
                            ? "bg-blue-600 text-white shadow-xs"
                            : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        {LINE_WIDTH_MODE_CONFIG[mode].label}
                      </button>
                    );
                  }
                )}
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span data-testid="line-width-status">
                  {lineWidthOverride === null
                    ? `自動（端末既定: ${LINE_WIDTH_MODE_CONFIG[detectedLineWidthMode].label}）`
                    : "この端末で上書き中"}
                </span>
                {lineWidthOverride !== null && (
                  <button
                    type="button"
                    data-testid="line-width-reset-btn"
                    onClick={() => setLineWidthOverride(null)}
                    className="font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                  >
                    端末既定に戻す
                  </button>
                )}
              </div>
              <p className="mt-0.5 text-[10px] text-slate-400">
                画面表示のみ適用（印刷とPDF出力およびDXF/JWW出力線幅には非影響）
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                キーボードショートカット（この端末）
              </label>
              <button
                type="button"
                role="switch"
                aria-checked={shortcutsEnabled}
                data-testid="toggle-shortcuts-enabled"
                onClick={() => {
                  const next = !shortcutsEnabled;
                  setShortcutsEnabled(next);
                  setStatusMsg(
                    `キーボードショートカット（この端末）を ${next ? "ON（有効）" : "OFF（無効）"} に切り替えました。`
                  );
                }}
                className={`w-full flex items-center justify-between rounded-lg border px-3 py-2 text-sm font-semibold transition ${
                  shortcutsEnabled
                    ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                    : "border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                }`}
              >
                <span>{shortcutsEnabled ? "ON（有効）" : "OFF（無効）"}</span>
                <span
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition ${
                    shortcutsEnabled
                      ? "bg-emerald-600"
                      : "bg-slate-300 dark:bg-slate-600"
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${
                      shortcutsEnabled ? "translate-x-4.5" : "translate-x-1"
                    }`}
                  />
                </span>
              </button>
              <p className="mt-0.5 text-[10px] text-slate-400">
                端末ごとにブラウザへ保存されます（文字入力欄フォーカス中は自動一時停止）
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                CAD入力モード既定値
              </label>
              <select
                value={inputMode}
                onChange={(e) => {
                  const next = e.target.value as InputModePreference;
                  setInputMode(next);
                }}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              >
                <option value="auto">{t("editor.autoMode")}</option>
                <option value="pc">{t("editor.pcMode")}（マウスとキーボード）</option>
                <option value="tablet">
                  {t("editor.tabletMode")}（タッチとルーペ）
                </option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                出力時の既定用紙サイズ（A系横）
              </label>
              <select
                value={defaultOutputPaperSize}
                onChange={(e) => setDefaultOutputPaperSize(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              >
                {OUTPUT_PAPER_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}（A系 √2:1）
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                出力時の既定縮尺
              </label>
              <select
                value={defaultOutputScale}
                onChange={(e) => setDefaultOutputScale(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              >
                {OUTPUT_SCALE_OPTIONS.map((sc) => (
                  <option key={sc} value={sc}>
                    {sc}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={saveProfile}
              className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-bold text-white"
            >
              {t("settings.save")}
            </button>
          </div>
        </section>

        {/* Workspace Basic Settings & Dynamic Frame Sync (OEM / ooicp managed exclusively in /sysadmin) */}
        {tenant.isTenantAdmin && (
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div>
              <h2 className="font-bold text-base">
                ワークスペース基本設定・図面枠連動
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                会社名を変更すると、既存図面の下端表題欄（キャンバス・印刷・PDF・DXF形式/JWW形式出力）へ自動的に最新反映されます（表題欄の工事名は所属プロジェクト名が直接参照されます）。
              </p>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">
                  会社名 / テナント名称（図面枠連動）
                </label>
                <input
                  type="text"
                  value={tenantName}
                  onChange={(e) => setTenantName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  テナント規定言語
                </label>
                <select
                  value={tenantLang}
                  onChange={(e) => setTenantLang(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                >
                  {SUPPORTED_LANGUAGES.map((code) => (
                    <option key={code} value={code}>
                      {LANGUAGE_LABELS[code]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={saveTenantSettings}
                className="rounded-lg bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 px-4 py-2 text-xs font-bold text-white"
              >
                テナント設定を保存
              </button>
            </div>
          </section>
        )}

        {/* Corporate Only: User Invitation, 3 Roles, Layer 3 Quota Allocation */}
        {tenant.tenantType === "CORPORATE" && tenant.isTenantAdmin && (
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div>
              <h2 className="font-bold text-base">
                法人メンバー招待・3種ロール管理・ユーザー別上限配分（第3層クォータ）
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                法人契約限定機能です。「管理者兼務ユーザ」と「利用ユーザ」のみが課金ID数にカウントされ、「管理者ユーザ（管理設定のみ）」は課金対象外です。
              </p>
            </div>

            <form
              onSubmit={handleInviteUser}
              className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3 rounded-lg bg-slate-50 dark:bg-slate-950 p-4 border border-slate-200 dark:border-slate-800"
            >
              <input
                type="email"
                required
                placeholder="メールアドレス"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                required
                placeholder="氏名"
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
              />
              <select
                value={inviteRole}
                onChange={(e) =>
                  setInviteRole(e.target.value as CorpUserRow["tenantRole"])
                }
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
              >
                <option value="CAD_USER">利用ユーザ（課金対象）</option>
                <option value="ADMIN_AND_USER">管理者兼務ユーザ（課金対象）</option>
                <option value="ADMIN_ONLY">管理者ユーザ（課金対象外）</option>
              </select>
              <input
                type="number"
                min={1}
                placeholder="図面上限枚数(任意)"
                value={inviteMaxDrawings}
                onChange={(e) => setInviteMaxDrawings(e.target.value)}
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
              />
              <input
                type="number"
                min={1}
                placeholder="容量上限MB(任意)"
                value={inviteMaxDbMb}
                onChange={(e) => setInviteMaxDbMb(e.target.value)}
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="rounded-md bg-blue-600 hover:bg-blue-700 px-3 py-1.5 text-xs font-bold text-white"
              >
                ユーザー追加
              </button>
            </form>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3">氏名 / メール</th>
                    <th className="py-2 pr-3">法人ロール</th>
                    <th className="py-2 pr-3">課金カウント</th>
                    <th className="py-2 pr-3">図面配分上限(枚)</th>
                    <th className="py-2 pr-3">容量配分上限(MB)</th>
                    <th className="py-2 pr-3">利用実績</th>
                    <th className="py-2">状態</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {corpUsers.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold">{u.displayName}</div>
                        <div className="text-slate-500">{u.email}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <select
                          value={u.tenantRole}
                          onChange={(e) => {
                            const nextRole = e.target
                              .value as CorpUserRow["tenantRole"];
                            setCorpUsers((prev) =>
                              prev.map((item) =>
                                item.id === u.id
                                  ? {
                                      ...item,
                                      tenantRole: nextRole,
                                      isBillableSeat:
                                        item.isActive &&
                                        nextRole !== "ADMIN_ONLY",
                                    }
                                  : item
                              )
                            );
                            void handleUpdateCorpUser(u.id, {
                              tenantRole: nextRole,
                            });
                          }}
                          className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
                        >
                          <option value="ADMIN_AND_USER">
                            {ROLE_LABELS.ADMIN_AND_USER}
                          </option>
                          <option value="CAD_USER">{ROLE_LABELS.CAD_USER}</option>
                          <option value="ADMIN_ONLY">
                            {ROLE_LABELS.ADMIN_ONLY}
                          </option>
                        </select>
                      </td>
                      <td className="py-2.5 pr-3">
                        {u.isBillableSeat ? (
                          <span className="rounded bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 px-2 py-0.5 font-semibold">
                            課金対象 (1 ID)
                          </span>
                        ) : (
                          <span className="rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2 py-0.5">
                            対象外 (0 ID)
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        <input
                          type="number"
                          min={0}
                          placeholder="テナント上限継承"
                          defaultValue={u.allocatedMaxDrawings ?? ""}
                          onBlur={(e) => {
                            const val = e.target.value
                              ? Number(e.target.value)
                              : null;
                            void handleUpdateCorpUser(u.id, {
                              allocatedMaxDrawings: val,
                            });
                          }}
                          className="w-28 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="py-2.5 pr-3">
                        <input
                          type="number"
                          min={0}
                          placeholder="テナント上限継承"
                          defaultValue={u.allocatedMaxDbMb ?? ""}
                          onBlur={(e) => {
                            const val = e.target.value
                              ? Number(e.target.value)
                              : null;
                            void handleUpdateCorpUser(u.id, {
                              allocatedMaxDbMb: val,
                            });
                          }}
                          className="w-28 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="py-2.5 pr-3 text-slate-500">
                        {u.usedDrawingCount} 枚 / {u.usedDbMb} MB
                      </td>
                      <td className="py-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            const next = !u.isActive;
                            setCorpUsers((prev) =>
                              prev.map((item) =>
                                item.id === u.id
                                  ? {
                                      ...item,
                                      isActive: next,
                                      isBillableSeat:
                                        next &&
                                        item.tenantRole !== "ADMIN_ONLY",
                                    }
                                  : item
                              )
                            );
                            void handleUpdateCorpUser(u.id, { isActive: next });
                          }}
                          className={`rounded px-2.5 py-1 font-semibold ${
                            u.isActive
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                              : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
                          }`}
                        >
                          {u.isActive ? "有効" : "停止中"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
