"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Box,
  CheckSquare,
  FolderKanban,
  Keyboard,
  PenTool,
  Printer,
  Search,
  Settings,
  X,
} from "lucide-react";
import { MemberHeader, type NavUserSummary } from "@/components/MemberHeader";
import { CadToolIcon } from "@/components/CadToolIcon";
import type { CadToolDefinition } from "@/lib/cad/tools-catalog";

export type ManualTabId = "cad" | "drawings" | "tasks" | "model3d" | "settings";

export interface ManualTabMeta {
  id: string;
  label: string;
  description: string;
}

export interface ManualGuideCard {
  id: string;
  title: string;
  summary: string;
  points: string[];
}

export interface ManualPayload {
  productName: string;
  editionNote: string;
  sourceSignature: string;
  tabs: ManualTabMeta[];
  cadGuides: ManualGuideCard[];
  drawingManagementItems: ManualGuideCard[];
  taskManagementItems: ManualGuideCard[];
  model3dItems: ManualGuideCard[];
  settingsItems: ManualGuideCard[];
  supportedPapers: Array<{
    size: string;
    landscapeMm: string;
    portraitMm: string;
  }>;
  supportedScales: string[];
  exportFormats: Array<{
    ext: string;
    spec: string;
  }>;
  supportedLanguages: Array<{
    code: string;
    label: string;
  }>;
  lineWidthModes: Array<{
    mode: string;
    label: string;
    scale: number;
    minPx: number;
    maxPx: number;
    note: string;
  }>;
  printColorModes: Array<{
    value: string;
    label: string;
    description: string;
    recommended: boolean;
  }>;
  quotas: {
    personalFreeMaxDrawings: number;
    personalFreeMaxDbMb: number;
    corporateFreeMaxDrawings: number;
    corporateFreeMaxDbMb: number;
    personalPaidMaxDrawings: number;
    personalPaidMaxDbMb: number;
    corporatePaidMaxDrawings: number;
    corporatePaidMaxDbMb: number;
  };
  corporateRoles: Array<{
    role: string;
    label: string;
    permissions: string;
    billable: boolean;
  }>;
  tools: Array<{
    id: string;
    label: string;
    shortLabel: string;
    category: string;
    shortcut: string;
    aliases: string[];
    guideIdle: string;
    manualSummary: string;
  }>;
  commandAliases: Array<{
    alias: string;
    label: string;
    description: string;
  }>;
  globalShortcuts: Array<{
    keys: string;
    scope: string;
    action: string;
  }>;
  dynamicFrameFields: string[];
}

const TAB_ICONS: Record<ManualTabId, React.ComponentType<{ className?: string }>> = {
  cad: PenTool,
  drawings: FolderKanban,
  tasks: CheckSquare,
  model3d: Box,
  settings: Settings,
};

function matchesQuery(q: string, values: Array<string | undefined>): boolean {
  if (!q) return true;
  return values.some((v) => (v ?? "").toLowerCase().includes(q));
}

function filterCards(cards: ManualGuideCard[], q: string): ManualGuideCard[] {
  if (!q) return cards;
  return cards.filter((c) =>
    matchesQuery(q, [c.title, c.summary, ...c.points])
  );
}

function GuideCardGrid({ cards }: { cards: ManualGuideCard[] }) {
  return (
    <div className="grid md:grid-cols-2 gap-4">
      {cards.map((card) => (
        <article
          key={card.id}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-5 space-y-2.5"
        >
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {card.title}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {card.summary}
          </p>
          <ul className="space-y-1.5 pt-1 text-xs text-slate-700 dark:text-slate-300">
            {card.points.map((pt) => (
              <li key={pt} className="flex items-start gap-2 leading-relaxed">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-blue-500 shrink-0" />
                <span>{pt}</span>
              </li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}

export function ManualClient({
  navUser,
  manual,
}: {
  navUser: NavUserSummary;
  manual: ManualPayload;
}) {
  const [activeTab, setActiveTab] = useState<ManualTabId>("cad");
  const [query, setQuery] = useState("");

  const q = query.trim().toLowerCase();
  const isSearching = q.length > 0;

  const filtered = useMemo(() => {
    const cadGuides = filterCards(manual.cadGuides, q);
    const tools = !q
      ? manual.tools
      : manual.tools.filter((item) =>
          matchesQuery(q, [
            item.label,
            item.shortLabel,
            item.shortcut,
            item.category,
            item.guideIdle,
            item.manualSummary,
            ...item.aliases,
          ])
        );
    const dynamicFrameFields = !q
      ? manual.dynamicFrameFields
      : manual.dynamicFrameFields.filter((f) => matchesQuery(q, [f]));
    const exportFormats = !q
      ? manual.exportFormats
      : manual.exportFormats.filter((fmt) =>
          matchesQuery(q, [fmt.ext, fmt.spec])
        );
    const commandAliases = !q
      ? manual.commandAliases
      : manual.commandAliases.filter((a) =>
          matchesQuery(q, [a.alias, a.label, a.description])
        );
    const globalShortcuts = !q
      ? manual.globalShortcuts
      : manual.globalShortcuts.filter((s) =>
          matchesQuery(q, [s.keys, s.scope, s.action])
        );

    const drawingManagementItems = filterCards(manual.drawingManagementItems, q);
    const taskManagementItems = filterCards(manual.taskManagementItems, q);
    const model3dItems = filterCards(manual.model3dItems, q);
    const settingsItems = filterCards(manual.settingsItems, q);
    const lineWidthModes = !q
      ? manual.lineWidthModes
      : manual.lineWidthModes.filter((m) =>
          matchesQuery(q, [m.mode, m.label, m.note])
        );
    const supportedLanguages = !q
      ? manual.supportedLanguages
      : manual.supportedLanguages.filter((l) =>
          matchesQuery(q, [l.code, l.label])
        );
    const corporateRoles = !q
      ? manual.corporateRoles
      : manual.corporateRoles.filter((r) =>
          matchesQuery(q, [r.role, r.label, r.permissions])
        );
    const printColorModes = !q
      ? manual.printColorModes
      : manual.printColorModes.filter((c) =>
          matchesQuery(q, [c.label, c.description])
        );

    const tabMatchCounts: Record<ManualTabId, number> = {
      cad:
        cadGuides.length +
        tools.length +
        dynamicFrameFields.length +
        exportFormats.length +
        commandAliases.length +
        globalShortcuts.length +
        printColorModes.length,
      drawings: drawingManagementItems.length,
      tasks: taskManagementItems.length,
      model3d: model3dItems.length,
      settings:
        settingsItems.length +
        lineWidthModes.length +
        supportedLanguages.length +
        corporateRoles.length,
    };

    const totalMatches =
      tabMatchCounts.cad +
      tabMatchCounts.drawings +
      tabMatchCounts.tasks +
      tabMatchCounts.model3d +
      tabMatchCounts.settings;

    return {
      cadGuides,
      tools,
      dynamicFrameFields,
      exportFormats,
      commandAliases,
      globalShortcuts,
      printColorModes,
      drawingManagementItems,
      taskManagementItems,
      model3dItems,
      settingsItems,
      lineWidthModes,
      supportedLanguages,
      corporateRoles,
      tabMatchCounts,
      totalMatches,
    };
  }, [manual, q]);

  const activeTabMeta =
    manual.tabs.find((t) => t.id === activeTab) ?? manual.tabs[0];

  const handleJumpToTab = (tabId: ManualTabId) => {
    setActiveTab(tabId);
    setQuery("");
  };

  return (
    <div className="min-h-[100dvh] bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <MemberHeader user={navUser} activeRoute="manual" />

      <main className="mx-auto max-w-6xl px-4 py-6 space-y-5 text-xs">
        {/* Header & 5 Internal Tabs */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 dark:bg-blue-950 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 dark:text-blue-300">
                <BookOpen className="h-3.5 w-3.5" />
                <span>{manual.editionNote}</span>
              </div>
              <h1 className="text-xl font-bold">
                {manual.productName} 操作マニュアル
              </h1>
              <p className="text-slate-500 dark:text-slate-400">
                コマンド定義、ショートカット、用紙設定、クオータ定義から自動生成された最新の操作リファレンスです（定義署名:{" "}
                <code className="font-mono font-semibold">
                  {manual.sourceSignature}
                </code>
                ）。
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/projects"
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                図面管理へ戻る
              </Link>
              <Link
                href="/settings"
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                契約設定を開く
              </Link>
              <Link
                href="/device-settings"
                className="rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-1.5 font-bold text-white"
              >
                端末設定を開く
              </Link>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 pt-4">
            <div
              role="tablist"
              aria-label="マニュアルカテゴリ"
              className="flex flex-wrap items-center gap-2"
            >
              {manual.tabs.map((tab) => {
                const tabId = tab.id as ManualTabId;
                const Icon = TAB_ICONS[tabId] ?? BookOpen;
                const selected = !isSearching && activeTab === tabId;
                const hitCount = filtered.tabMatchCounts[tabId] ?? 0;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    data-testid={`manual-tab-${tab.id}`}
                    onClick={() => {
                      setActiveTab(tabId);
                      if (isSearching && hitCount > 0) {
                        const targetEl = document.getElementById(
                          `search-group-${tab.id}`
                        );
                        targetEl?.scrollIntoView({ behavior: "smooth", block: "start" });
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition border ${
                      selected
                        ? "bg-blue-600 border-blue-600 text-white shadow-xs"
                        : isSearching && hitCount > 0
                          ? "bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950"
                          : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{tab.label}</span>
                    {isSearching && (
                      <span
                        className={`ml-0.5 rounded-full px-1.5 py-0.2 text-[10px] font-mono ${
                          hitCount > 0
                            ? "bg-blue-600 text-white"
                            : "bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {hitCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="search"
                data-testid="manual-search-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="全タブ横断で検索（機能名やキー）..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-8 py-1.5 text-xs"
              />
              {isSearching && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  title="検索をクリア"
                  className="absolute right-2 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Cross-tab Search Results Mode */}
        {isSearching ? (
          <section
            data-testid="manual-cross-tab-results"
            className="space-y-5"
          >
            <div className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="font-bold text-sm text-blue-900 dark:text-blue-200">
                  全5タブ横断検索：{filtered.totalMatches}件ヒット
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-blue-800 dark:text-blue-300">
                  {manual.tabs.map((tab) => {
                    const tabId = tab.id as ManualTabId;
                    const count = filtered.tabMatchCounts[tabId] ?? 0;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => handleJumpToTab(tabId)}
                        className={`rounded-full px-2.5 py-0.5 border transition ${
                          count > 0
                            ? "border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 font-bold hover:bg-blue-100"
                            : "border-transparent bg-white/50 dark:bg-slate-900/40 text-slate-400"
                        }`}
                      >
                        {tab.label}: {count}件
                      </button>
                    );
                  })}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQuery("")}
                className="rounded-lg border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50"
              >
                検索をクリア
              </button>
            </div>

            {filtered.totalMatches === 0 && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-2 text-slate-500">
                <div className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  該当する項目が見つかりませんでした
                </div>
                <p>別のキーワードや短い語句でお試しください。</p>
              </div>
            )}

            {filtered.tabMatchCounts.cad > 0 && (
              <section
                id="search-group-cad"
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold flex items-center gap-2">
                    <PenTool className="h-4 w-4 text-blue-600" />
                    <span>CAD機能（{filtered.tabMatchCounts.cad}件）</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => handleJumpToTab("cad")}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    CAD機能タブを開く
                  </button>
                </div>
                {filtered.cadGuides.length > 0 && (
                  <GuideCardGrid cards={filtered.cadGuides} />
                )}
                {filtered.tools.length > 0 && (
                  <div className="overflow-x-auto fitcad-table-scroll rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                          <th className="py-2 px-3 whitespace-nowrap">分類</th>
                          <th className="py-2 px-3 whitespace-nowrap">コマンド</th>
                          <th className="py-2 px-3 whitespace-nowrap">キー</th>
                          <th className="py-2 px-3">操作手順と機能概要</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {filtered.tools.map((tool) => (
                          <tr key={tool.id}>
                            <td className="py-2 px-3 whitespace-nowrap text-slate-500">
                              {tool.category}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap font-bold">
                              <span className="inline-flex items-center gap-1.5">
                                <CadToolIcon
                                  tool={tool.id as CadToolDefinition["id"]}
                                  className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0"
                                />
                                <span>{tool.label}</span>
                              </span>
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              <kbd className="rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono font-bold">
                                {tool.shortcut}
                              </kbd>
                            </td>
                            <td className="py-2 px-3 space-y-0.5">
                              <div className="font-medium text-slate-800 dark:text-slate-100">
                                {tool.guideIdle}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {tool.manualSummary}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {filtered.dynamicFrameFields.length > 0 && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                    <div className="font-bold">動的フレーム連動項目</div>
                    <ul className="grid md:grid-cols-2 gap-1.5 text-slate-600 dark:text-slate-300">
                      {filtered.dynamicFrameFields.map((f) => (
                        <li key={f}>• {f}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {filtered.exportFormats.length > 0 && (
                  <div className="grid sm:grid-cols-2 gap-3">
                    {filtered.exportFormats.map((fmt) => (
                      <div
                        key={fmt.ext}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1"
                      >
                        <div className="font-mono font-bold text-blue-700 dark:text-blue-300">
                          {fmt.ext}
                        </div>
                        <div className="text-slate-600 dark:text-slate-300">
                          {fmt.spec}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {filtered.commandAliases.length > 0 && (
                  <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-2">
                    {filtered.commandAliases.map((item) => (
                      <div
                        key={item.alias}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 space-y-0.5"
                      >
                        <div className="flex items-center gap-1.5">
                          <kbd className="rounded bg-blue-600 text-white px-1.5 py-0.5 font-mono text-[11px] font-bold">
                            {item.alias}
                          </kbd>
                          <span className="font-bold">{item.label}</span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.description}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {filtered.globalShortcuts.length > 0 && (
                  <div className="overflow-x-auto fitcad-table-scroll rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left border-collapse">
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {filtered.globalShortcuts.map((sc) => (
                          <tr key={sc.keys}>
                            <td className="py-2 px-3 whitespace-nowrap font-mono font-bold w-40">
                              {sc.keys}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap text-slate-500 w-36">
                              {sc.scope}
                            </td>
                            <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                              {sc.action}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {filtered.tabMatchCounts.drawings > 0 && (
              <section
                id="search-group-drawings"
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold flex items-center gap-2">
                    <FolderKanban className="h-4 w-4 text-blue-600" />
                    <span>図面管理（{filtered.tabMatchCounts.drawings}件）</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => handleJumpToTab("drawings")}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    図面管理タブを開く
                  </button>
                </div>
                <GuideCardGrid cards={filtered.drawingManagementItems} />
              </section>
            )}

            {filtered.tabMatchCounts.tasks > 0 && (
              <section
                id="search-group-tasks"
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold flex items-center gap-2">
                    <CheckSquare className="h-4 w-4 text-blue-600" />
                    <span>タスク管理（{filtered.tabMatchCounts.tasks}件）</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => handleJumpToTab("tasks")}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    タスク管理タブを開く
                  </button>
                </div>
                <GuideCardGrid cards={filtered.taskManagementItems} />
              </section>
            )}

            {filtered.tabMatchCounts.model3d > 0 && (
              <section
                id="search-group-model3d"
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold flex items-center gap-2">
                    <Box className="h-4 w-4 text-blue-600" />
                    <span>3Dモデル（{filtered.tabMatchCounts.model3d}件）</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => handleJumpToTab("model3d")}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    3Dモデルタブを開く
                  </button>
                </div>
                <GuideCardGrid cards={filtered.model3dItems} />
              </section>
            )}

            {filtered.tabMatchCounts.settings > 0 && (
              <section
                id="search-group-settings"
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold flex items-center gap-2">
                    <Settings className="h-4 w-4 text-blue-600" />
                    <span>設定（{filtered.tabMatchCounts.settings}件）</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => handleJumpToTab("settings")}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    設定タブを開く
                  </button>
                </div>
                {filtered.settingsItems.length > 0 && (
                  <GuideCardGrid cards={filtered.settingsItems} />
                )}
                {filtered.lineWidthModes.length > 0 && (
                  <div className="grid sm:grid-cols-3 gap-3">
                    {filtered.lineWidthModes.map((m) => (
                      <div
                        key={m.mode}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-1"
                      >
                        <div className="font-bold">{m.label}</div>
                        <div className="text-[11px] text-slate-500">
                          {m.note}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {filtered.corporateRoles.length > 0 && (
                  <div className="grid sm:grid-cols-3 gap-3">
                    {filtered.corporateRoles.map((r) => (
                      <div
                        key={r.role}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-1"
                      >
                        <div className="font-bold">{r.label}</div>
                        <div className="text-[11px] text-slate-500">
                          {r.permissions}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {filtered.supportedLanguages.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {filtered.supportedLanguages.map((lang) => (
                      <span
                        key={lang.code}
                        className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 font-medium"
                      >
                        {lang.label}{" "}
                        <span className="font-mono text-[10px] text-slate-400">
                          ({lang.code})
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </section>
            )}
          </section>
        ) : (
          /* Single Active Tab Panel */
          <section
            role="tabpanel"
            data-testid={`manual-panel-${activeTab}`}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6"
          >
            <div className="border-b border-slate-200 dark:border-slate-800 pb-3 space-y-1">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {activeTabMeta?.label}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activeTabMeta?.description}
              </p>
            </div>

            {activeTab === "cad" && (
              <div className="space-y-6">
                <GuideCardGrid cards={manual.cadGuides} />

                <div className="space-y-3">
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <PenTool className="h-4 w-4 text-blue-600" />
                    <span>作図と編集コマンド一覧（全{manual.tools.length}種）</span>
                  </h3>
                  <div className="overflow-x-auto fitcad-table-scroll rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                          <th className="py-2.5 px-3 whitespace-nowrap">分類</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">コマンド</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">キー</th>
                          <th className="py-2.5 px-3">操作手順と機能概要</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {manual.tools.map((tool) => (
                          <tr key={tool.id}>
                            <td className="py-2.5 px-3 whitespace-nowrap text-slate-500">
                              {tool.category}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap font-bold">
                              <span className="inline-flex items-center gap-1.5">
                                <CadToolIcon
                                  tool={tool.id as CadToolDefinition["id"]}
                                  className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0"
                                />
                                <span>{tool.label}</span>
                              </span>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <kbd className="rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono font-bold">
                                {tool.shortcut}
                              </kbd>
                            </td>
                            <td className="py-2.5 px-3 space-y-0.5">
                              <div className="font-medium text-slate-800 dark:text-slate-100">
                                {tool.guideIdle}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {tool.manualSummary}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                    <h3 className="text-sm font-bold">動的フレーム連動項目</h3>
                    <ul className="space-y-1.5 text-slate-600 dark:text-slate-300">
                      {manual.dynamicFrameFields.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-blue-500 shrink-0" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                    <h3 className="text-sm font-bold flex items-center gap-1.5">
                      <Printer className="h-4 w-4 text-blue-600" />
                      <span>印刷とPDFと出力仕様</span>
                    </h3>
                    <div className="space-y-2 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                      <div>
                        <b>対応用紙:</b>{" "}
                        {manual.supportedPapers
                          .map((p) => `${p.size} (${p.landscapeMm})`)
                          .join(" / ")}
                      </div>
                      <div>
                        <b>対応縮尺:</b> {manual.supportedScales.join(" / ")}
                      </div>
                      <div>
                        <b>印刷カラーモード:</b>{" "}
                        {manual.printColorModes
                          .map((m) =>
                            m.recommended ? `${m.label}（推奨）` : m.label
                          )
                          .join(" / ")}
                      </div>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2 pt-1">
                      {manual.exportFormats.map((fmt) => (
                        <div
                          key={fmt.ext}
                          className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 space-y-0.5"
                        >
                          <div className="font-mono font-bold text-blue-700 dark:text-blue-300">
                            {fmt.ext}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {fmt.spec}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <Keyboard className="h-4 w-4 text-blue-600" />
                    <span>共通ショートカットとコマンドエイリアス</span>
                  </h3>
                  <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-2">
                    {manual.commandAliases.map((item) => (
                      <div
                        key={item.alias}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 space-y-0.5"
                      >
                        <div className="flex items-center gap-1.5">
                          <kbd className="rounded bg-blue-600 text-white px-1.5 py-0.5 font-mono text-[11px] font-bold">
                            {item.alias}
                          </kbd>
                          <span className="font-bold">{item.label}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.description}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="overflow-x-auto fitcad-table-scroll rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                          <th className="py-2 px-3 whitespace-nowrap">操作 / キー</th>
                          <th className="py-2 px-3 whitespace-nowrap">対象</th>
                          <th className="py-2 px-3">動作内容</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {manual.globalShortcuts.map((sc) => (
                          <tr key={sc.keys}>
                            <td className="py-2 px-3 whitespace-nowrap font-mono font-bold">
                              {sc.keys}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap text-slate-500">
                              {sc.scope}
                            </td>
                            <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                              {sc.action}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "drawings" && (
              <div className="space-y-6">
                <GuideCardGrid cards={manual.drawingManagementItems} />
                <div className="overflow-x-auto fitcad-table-scroll rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                        <th className="py-2.5 px-3 w-24">形式</th>
                        <th className="py-2.5 px-3">対応仕様と互換性</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {manual.exportFormats.map((fmt) => (
                        <tr key={fmt.ext}>
                          <td className="py-2.5 px-3 font-mono font-bold text-blue-700 dark:text-blue-300">
                            {fmt.ext}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                            {fmt.spec}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === "tasks" && (
              <GuideCardGrid cards={manual.taskManagementItems} />
            )}

            {activeTab === "model3d" && (
              <GuideCardGrid cards={manual.model3dItems} />
            )}

            {activeTab === "settings" && (
              <div className="space-y-6">
                <GuideCardGrid cards={manual.settingsItems} />

                <div className="grid md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                    <h3 className="text-sm font-bold">線幅表示モード（端末保存）</h3>
                    <div className="space-y-2">
                      {manual.lineWidthModes.map((m) => (
                        <div
                          key={m.mode}
                          className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-0.5"
                        >
                          <div className="font-bold">
                            {m.label}（倍率 {m.scale} / {m.minPx}px〜{m.maxPx}px）
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {m.note}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                    <h3 className="text-sm font-bold">法人3ロールと課金対象</h3>
                    <div className="space-y-2">
                      {manual.corporateRoles.map((r) => (
                        <div
                          key={r.role}
                          className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2"
                        >
                          <div className="space-y-0.5">
                            <div className="font-bold">{r.label}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {r.permissions}
                            </div>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                              r.billable
                                ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                                : "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                            }`}
                          >
                            {r.billable ? "課金対象" : "対象外"}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                  <h3 className="text-sm font-bold">
                    対応9言語（契約設定およびテナント規定言語で切替可能）
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {manual.supportedLanguages.map((lang) => (
                      <span
                        key={lang.code}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 font-medium"
                      >
                        {lang.label}{" "}
                        <span className="font-mono text-[10px] text-slate-400">
                          ({lang.code})
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
