"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Check,
  Monitor,
  RotateCcw,
  Smartphone,
  Tablet,
} from "lucide-react";
import { MemberHeader, type NavUserSummary } from "@/components/MemberHeader";
import { useAppPreferences } from "@/components/AppPreferencesProvider";
import {
  applyDeviceSettingChange,
  applyDeviceSettingLinkToggle,
  createDefaultDeviceSettings,
  DEVICE_KIND_LABELS,
  DEVICE_KINDS,
  type DeviceInputMode,
  type DeviceKind,
  type DeviceSettingKey,
  type DeviceThemeMode,
  type SingleDeviceSettings,
  type UserDeviceSettingsMatrix,
} from "@/lib/device-settings";
import type { LineWidthDisplayMode } from "@/lib/cad/line-width-mode";
import type { CadOperationMode } from "@/lib/editor-layout";

interface SettingRowSpec {
  key: DeviceSettingKey;
  label: string;
  description: string;
  kind: "select" | "toggle";
  options?: { value: string; label: string }[];
}

const SETTING_ROWS: SettingRowSpec[] = [
  {
    key: "theme",
    label: "カラーテーマ",
    description: "システム連動 / ライト / ダーク",
    kind: "select",
    options: [
      { value: "system", label: "システム連動" },
      { value: "light", label: "ライト" },
      { value: "dark", label: "ダーク" },
    ],
  },
  {
    key: "lineWidthMode",
    label: "線の表示太さ",
    description: "画面表示のみ適用（印刷とPDF出力・DXF/JWW出力線幅には非影響）",
    kind: "select",
    options: [
      { value: "thin", label: "細線" },
      { value: "standard", label: "標準" },
      { value: "bold", label: "太め" },
    ],
  },
  {
    key: "showGrid",
    label: "背景グリッド表示",
    description: "エディタ背景の補助グリッド（既定OFF）",
    kind: "toggle",
  },
  {
    key: "shortcutsEnabled",
    label: "キーボードショートカット",
    description: "文字入力欄フォーカス中は自動一時停止",
    kind: "toggle",
  },
  {
    key: "showUndoRedoButtons",
    label: "Undo / Redo ボタン表示",
    description: "既定値: PC=OFF / タブレット・スマホ=ON（OFF時も Ctrl+Z / Ctrl+Y は動作）",
    kind: "toggle",
  },
  {
    key: "inputMode",
    label: "CAD入力モード既定値",
    description: "自動判別 / マウス / タッチ",
    kind: "select",
    options: [
      { value: "auto", label: "自動判別" },
      { value: "pc", label: "マウス" },
      { value: "tablet", label: "タッチ" },
    ],
  },
  {
    key: "operationMode",
    label: "CAD操作モード",
    description: "標準 / JWWスタイル（上部コントロールバー、右クリック読取点取得、両ボタンドラッグ）",
    kind: "select",
    options: [
      { value: "standard", label: "標準" },
      { value: "jww_style", label: "JWWスタイル" },
    ],
  },
];

function DeviceIcon({ kind }: { kind: DeviceKind }) {
  if (kind === "pc") return <Monitor className="h-4 w-4" />;
  if (kind === "tablet") return <Tablet className="h-4 w-4" />;
  return <Smartphone className="h-4 w-4" />;
}

export function DeviceSettingsClient({
  navUser,
  initialDeviceSettings,
}: {
  navUser: NavUserSummary;
  initialDeviceSettings: UserDeviceSettingsMatrix;
}) {
  const { currentDeviceKind, setDeviceSettings } = useAppPreferences();
  const [matrix, setMatrix] = useState<UserDeviceSettingsMatrix>(
    initialDeviceSettings
  );
  const [saveState, setSaveState] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    setDeviceSettings(initialDeviceSettings);
  }, [initialDeviceSettings, setDeviceSettings]);

  const persistMatrix = async (
    next: UserDeviceSettingsMatrix,
    notice: string
  ) => {
    setMatrix(next);
    setDeviceSettings(next);
    setSaveState("saving");
    setStatusMsg(null);
    try {
      const res = await fetch("/api/settings/device", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceSettings: next }),
      });
      if (!res.ok) {
        setSaveState("error");
        setStatusMsg("端末設定の保存に失敗しました。");
        return;
      }
      const out = (await res.json()) as {
        deviceSettings?: UserDeviceSettingsMatrix;
      };
      if (out.deviceSettings) {
        setMatrix(out.deviceSettings);
        setDeviceSettings(out.deviceSettings);
      }
      setSaveState("saved");
      setStatusMsg(notice);
    } catch {
      setSaveState("error");
      setStatusMsg("通信エラーにより保存できませんでした。");
    }
  };

  const handleChangeValue = <K extends DeviceSettingKey>(
    device: DeviceKind,
    key: K,
    value: SingleDeviceSettings[K],
    label: string
  ) => {
    const next = applyDeviceSettingChange(matrix, device, key, value);
    const scope = matrix.linked[key]
      ? "全端末（連動中）"
      : DEVICE_KIND_LABELS[device];
    void persistMatrix(next, `${scope} の「${label}」を保存しました。`);
  };

  const handleToggleLink = (
    key: DeviceSettingKey,
    nextLinked: boolean,
    label: string
  ) => {
    const next = applyDeviceSettingLinkToggle(
      matrix,
      key,
      nextLinked,
      currentDeviceKind
    );
    void persistMatrix(
      next,
      nextLinked
        ? `「${label}」を全端末連動ONにし、${DEVICE_KIND_LABELS[currentDeviceKind]}の設定を3端末へ反映しました。`
        : `「${label}」の全端末連動を解除しました（端末ごとに個別設定できます）。`
    );
  };

  const handleResetDefaults = () => {
    const defaults = createDefaultDeviceSettings();
    void persistMatrix(defaults, "全端末の設定を既定値へ戻しました。");
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <MemberHeader user={navUser} activeRoute="device-settings" />

      <main className="mx-auto max-w-6xl px-4 py-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold">端末設定</h1>
              <span
                data-testid="current-device-badge"
                className="inline-flex items-center gap-1 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-200 border border-blue-300 dark:border-blue-800 px-2.5 py-0.5 text-xs font-bold"
              >
                <DeviceIcon kind={currentDeviceKind} />
                <span>現在の端末: {DEVICE_KIND_LABELS[currentDeviceKind]}</span>
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              PC / タブレット / スマホごとの表示・操作設定をアカウント単位でDB保存します。「全端末連動」をONにすると、1か所の変更が3端末すべてに即時反映されます。
            </p>
          </div>

          <div className="flex items-center gap-2">
            {saveState === "saved" && statusMsg && (
              <span
                data-testid="device-settings-saved-notice"
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200"
              >
                <Check className="h-3.5 w-3.5" />
                <span>{statusMsg}</span>
              </span>
            )}
            {saveState === "saving" && (
              <span className="rounded-lg bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300">
                保存中...
              </span>
            )}
            {saveState === "error" && statusMsg && (
              <span className="rounded-lg bg-rose-50 dark:bg-rose-950 border border-rose-200 dark:border-rose-800 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                {statusMsg}
              </span>
            )}
            <button
              type="button"
              data-testid="device-settings-reset-btn"
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>既定値に戻す</span>
            </button>
            <Link
              href="/settings"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold"
            >
              契約設定へ
            </Link>
          </div>
        </div>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          <div className="overflow-x-auto fitcad-table-scroll">
            <table
              data-testid="device-settings-matrix"
              className="w-full text-left border-collapse text-xs"
            >
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                  <th className="py-3.5 px-4 font-bold text-slate-700 dark:text-slate-200 min-w-[230px]">
                    設定項目
                  </th>
                  <th className="py-3.5 px-3 font-bold text-center text-slate-700 dark:text-slate-200 whitespace-nowrap w-28">
                    全端末連動
                  </th>
                  {DEVICE_KINDS.map((kind) => {
                    const isCurrent = currentDeviceKind === kind;
                    return (
                      <th
                        key={kind}
                        data-testid={`device-col-header-${kind}`}
                        className={`py-3.5 px-4 text-center whitespace-nowrap min-w-[170px] border-l border-slate-200 dark:border-slate-800 ${
                          isCurrent
                            ? "bg-blue-50/90 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200"
                            : "text-slate-700 dark:text-slate-200"
                        }`}
                      >
                        <div className="inline-flex items-center justify-center gap-1.5 font-bold text-sm">
                          <DeviceIcon kind={kind} />
                          <span>{DEVICE_KIND_LABELS[kind]}</span>
                          {isCurrent && (
                            <span className="rounded-full bg-blue-600 text-white px-2 py-0.5 text-[10px] font-bold">
                              使用中
                            </span>
                          )}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {SETTING_ROWS.map((row) => {
                  const isLinked = matrix.linked[row.key];
                  return (
                    <tr
                      key={row.key}
                      data-testid={`setting-row-${row.key}`}
                      className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition"
                    >
                      <td className="py-3.5 px-4 align-middle">
                        <div className="font-bold text-sm text-slate-900 dark:text-slate-100">
                          {row.label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {row.description}
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-center align-middle">
                        <label className="inline-flex flex-col items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            data-testid={`link-all-${row.key}`}
                            checked={isLinked}
                            onChange={(e) =>
                              handleToggleLink(
                                row.key,
                                e.target.checked,
                                row.label
                              )
                            }
                            className="h-4 w-4 rounded border-slate-300 accent-blue-600 cursor-pointer"
                          />
                          <span
                            className={`text-[10px] font-bold ${
                              isLinked
                                ? "text-blue-700 dark:text-blue-300"
                                : "text-slate-400"
                            }`}
                          >
                            {isLinked ? "連動中" : "個別"}
                          </span>
                        </label>
                      </td>

                      {DEVICE_KINDS.map((kind) => {
                        const isCurrent = currentDeviceKind === kind;
                        const val = matrix.profiles[kind][row.key];
                        return (
                          <td
                            key={kind}
                            className={`py-3.5 px-4 text-center align-middle border-l border-slate-200 dark:border-slate-800 ${
                              isCurrent
                                ? "bg-blue-50/40 dark:bg-blue-950/25"
                                : ""
                            }`}
                          >
                            {row.kind === "select" ? (
                              <select
                                data-testid={`setting-${row.key}-${kind}`}
                                value={String(val)}
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  if (row.key === "theme") {
                                    handleChangeValue(
                                      kind,
                                      "theme",
                                      nextVal as DeviceThemeMode,
                                      row.label
                                    );
                                  } else if (row.key === "lineWidthMode") {
                                    handleChangeValue(
                                      kind,
                                      "lineWidthMode",
                                      nextVal as LineWidthDisplayMode,
                                      row.label
                                    );
                                  } else if (row.key === "inputMode") {
                                    handleChangeValue(
                                      kind,
                                      "inputMode",
                                      nextVal as DeviceInputMode,
                                      row.label
                                    );
                                  } else if (row.key === "operationMode") {
                                    handleChangeValue(
                                      kind,
                                      "operationMode",
                                      nextVal as CadOperationMode,
                                      row.label
                                    );
                                  }
                                }}
                                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
                              >
                                {(row.options || []).map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <button
                                type="button"
                                role="switch"
                                data-testid={`setting-${row.key}-${kind}`}
                                aria-checked={Boolean(val)}
                                onClick={() => {
                                  const nextBool = !Boolean(val);
                                  if (row.key === "showGrid") {
                                    handleChangeValue(
                                      kind,
                                      "showGrid",
                                      nextBool,
                                      row.label
                                    );
                                  } else if (row.key === "shortcutsEnabled") {
                                    handleChangeValue(
                                      kind,
                                      "shortcutsEnabled",
                                      nextBool,
                                      row.label
                                    );
                                  } else if (
                                    row.key === "showUndoRedoButtons"
                                  ) {
                                    handleChangeValue(
                                      kind,
                                      "showUndoRedoButtons",
                                      nextBool,
                                      row.label
                                    );
                                  }
                                }}
                                className={`w-full inline-flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-bold transition ${
                                  val
                                    ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                                    : "border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                                }`}
                              >
                                <span>{val ? "ON" : "OFF"}</span>
                                <span
                                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition ${
                                    val
                                      ? "bg-emerald-600"
                                      : "bg-slate-300 dark:bg-slate-600"
                                  }`}
                                >
                                  <span
                                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${
                                      val ? "translate-x-4.5" : "translate-x-1"
                                    }`}
                                  />
                                </span>
                              </button>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          ※どの端末から開いても PC / タブレット / スマホの全3枠を編集・保存できます。表示言語や出力時の既定用紙サイズ・縮尺は「契約設定」画面で管理します。
        </p>
      </main>
    </div>
  );
}
