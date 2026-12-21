"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  FolderKanban,
  Keyboard,
  MousePointerClick,
  Printer,
  Search,
  Settings,
} from "lucide-react";
import { MemberHeader, type NavUserSummary } from "@/components/MemberHeader";
import { CadToolIcon } from "@/components/CadToolIcon";
import type { CadToolDefinition } from "@/lib/cad/tools-catalog";
import type manualJson from "@/generated/manual-data.json";

type ManualPayload = typeof manualJson;

export function ManualClient({
  navUser,
  manual,
}: {
  navUser: NavUserSummary;
  manual: ManualPayload;
}) {
  const [query, setQuery] = useState("");

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return manual.tools;
    return manual.tools.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.shortcut.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.guideIdle.toLowerCase().includes(q) ||
        item.manualSummary.toLowerCase().includes(q)
    );
  }, [manual.tools, query]);

  const filteredGlobalShortcuts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return manual.globalShortcuts;
    return manual.globalShortcuts.filter(
      (s) =>
        s.keys.toLowerCase().includes(q) ||
        s.scope.toLowerCase().includes(q) ||
        s.action.toLowerCase().includes(q)
    );
  }, [manual.globalShortcuts, query]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <MemberHeader user={navUser} activeRoute="manual" />

      <main className="mx-auto max-w-6xl px-4 py-6 space-y-6 text-xs">
        {/* Header & Quick Section Anchors */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 dark:bg-blue-950 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 dark:text-blue-300">
                <BookOpen className="h-3.5 w-3.5" />
                <span>{manual.editionNote}</span>
              </div>
              <h1 className="text-xl font-bold">
                {manual.productName} 操作マニュアル
              </h1>
              <p className="text-slate-500 dark:text-slate-400">
                システム内のコマンド定義・ショートカット定義・用紙設定・クォータ定義から自動生成された最新の操作リファレンスです（定義署名:{" "}
                <code className="font-mono font-semibold">
                  {manual.sourceSignature}
                </code>
                ）。
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Link
                href="/projects"
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                図面管理へ戻る
              </Link>
              <Link
                href="/settings"
                className="rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-1.5 font-bold text-white"
              >
                個人設定を開く
              </Link>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 pt-3">
            <nav className="flex flex-wrap gap-1.5 font-semibold">
              <a
                href="#sec-setup"
                className="rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950 px-2.5 py-1"
              >
                1. 画面構成と初期設定
              </a>
              <a
                href="#sec-projects"
                className="rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950 px-2.5 py-1"
              >
                2. 図面管理とJWW/DXF互換
              </a>
              <a
                href="#sec-cad"
                className="rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950 px-2.5 py-1"
              >
                3. 2D CAD基本操作と作図コマンド
              </a>
              <a
                href="#sec-print-qr"
                className="rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950 px-2.5 py-1"
              >
                4. 印刷/PDF出力とQR共有
              </a>
              <a
                href="#sec-shortcuts"
                className="rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950 px-2.5 py-1"
              >
                5. ショートカットと多言語
              </a>
            </nav>

            <div className="relative w-full sm:w-64">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="コマンド名やキーで絞り込み..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-2.5 py-1 text-xs"
              />
            </div>
          </div>
        </section>

        {/* Section 1: Screen Structure, Personal Settings & Dynamic Frame */}
        <section
          id="sec-setup"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-blue-600" />
            <h2 className="text-base font-bold">
              1. 画面構成と初期設定（個人設定・動的フレーム連動）
            </h2>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-2">
              <div className="font-bold text-sm">
                個人設定の集約（上部バーの簡素化）
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                作業領域を広く保つため、表示言語（9言語）・カラーテーマ（システム連動 / ライト / ダーク）・CAD入力モード既定値（自動判別 / PC / タブレット）・作成者表示名はすべて{" "}
                <Link
                  href="/settings"
                  className="text-blue-600 dark:text-blue-400 font-bold underline"
                >
                  契約設定（/settings）内の「個人設定」
                </Link>{" "}
                に集約されています。変更すると図面管理・CADエディタ・マニュアルへ即座に反映されます。
              </p>
              <p className="text-slate-500">
                ダークモード選択時はCADキャンバスの背景および黒系線色が自動反転して視認性を確保しつつ、印刷・PDF・JWW/DXF出力の実データ色はそのまま保持されます。
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-2">
              <div className="font-bold text-sm">
                下端帯状フレームと動的データ連動
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                図面枠は作図面積を圧迫しない「全体を囲う外枠四角 ＋ 下端いっぱいに伸びる1行帯状の表題欄」で構成されます。表題欄の文字は図形として固定焼き込みされず、後から設定画面で会社名・規定工事名・表示名を変更すると、既存図面の表示・印刷・PDF・JWW/DXF出力すべてに最新値が自動反映されます。
              </p>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-slate-600 dark:text-slate-300 pt-1">
                {manual.dynamicFrameFields.map((item) => (
                  <li key={item} className="truncate">
                    • {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Section 2: Drawing Management & JWW/DXF */}
        <section
          id="sec-projects"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <FolderKanban className="h-4 w-4 text-blue-600" />
            <h2 className="text-base font-bold">
              2. 図面管理と JWW / DXF / ZIP 入出力
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1.5">
              <div className="font-bold text-sm">
                新規作成（自動採番・白紙 / 図面枠あり）と初期1レイヤー
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                新規作成時の初期名称は<code>新規図面</code>（重複時は<code>新規図面 1</code>, <code>新規図面 2</code>...）、初期図面番号は連番（<code>D-001</code>, <code>D-002</code>... / 空欄時は<code>-</code>）が自動提案されます。「白紙」「図面枠あり」とも初期{" "}
                <b>
                  {manual.initialLayers.length}レイヤー（
                  <code>{manual.initialLayers[0]?.name || "0"}</code>）
                </b>{" "}
                のみで起動します。
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1.5">
              <div className="font-bold text-sm">
                名称変更・複製・個別削除・一括削除・版履歴
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                図面一覧の「名称変更」で図面名称と図面番号を変更すると下端表題欄へ即時反映されます。各行の「削除」およびチェックボックス選択時の「選択図面を削除（N件）」で確認ダイアログ後に削除でき、登録図面数・DB使用容量クォータが即座に更新されます。
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1.5">
              <div className="font-bold text-sm">
                プラン別初期クォータと法人3ロール
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                初期無料枠は個人無料が{" "}
                <b>
                  図面{manual.quotas.personalFreeMaxDrawings.toLocaleString()}枚 / DB{" "}
                  {manual.quotas.personalFreeMaxDbMb.toLocaleString()}MB
                </b>
                、法人無料が{" "}
                <b>
                  図面{manual.quotas.corporateFreeMaxDrawings.toLocaleString()}枚 / DB{" "}
                  {manual.quotas.corporateFreeMaxDbMb.toLocaleString()}MB
                </b>{" "}
                です。法人ロールのうち課金シート対象はCAD利用権を持つロール（
                {manual.corporateRoles
                  .filter((r) => r.billable)
                  .map((r) => r.label)
                  .join(" / ")}
                ）のみで、管理専用ロールは課金対象外です。
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                  <th className="py-2 px-3 w-24">形式</th>
                  <th className="py-2 px-3">対応仕様と互換性</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {manual.exportFormats.map((fmt) => (
                  <tr key={fmt.ext}>
                    <td className="py-2 px-3 font-mono font-bold text-blue-700 dark:text-blue-300">
                      {fmt.ext}
                    </td>
                    <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                      {fmt.spec}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 3: 2D CAD Operations & All 18 Commands */}
        <section
          id="sec-cad"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <MousePointerClick className="h-4 w-4 text-blue-600" />
            <h2 className="text-base font-bold">
              3. 2D CAD基本操作と作図・編集コマンド一覧（全{manual.tools.length}種）
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-3">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3.5 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="font-bold">自動「選択」復帰・Enter再実行・ダイナミック入力</div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                各作図・編集コマンドは1回完了（ポリラインは右クリック・Enter・Esc確定）ごとに自動で<b>「選択」</b>モードへ戻り、そのまま待機中に<b>Enter</b>（または<b>Space</b>）を押すと直前コマンドを即座に再実行できます。作図中はカーソル横の<b>距離（mm）</b>と<b>角度（°）</b>を<b>Tab</b>で切替・数値ロック可能です。
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3.5 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="font-bold">窓選択 / 交差選択と F3 / F8 補助</div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                空領域から<b>左→右ドラッグで窓選択</b>（青色実線・完全包含のみ）、<b>右→左ドラッグで交差選択</b>（緑色破線・接触図形を含む）が動作します。<b>F3</b>でスナップ（端□・中△・交×・心○・垂∟・近◇）、<b>F8</b>で直交固定、<b>ホイールダブルクリック</b>で全体表示を実行します。
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3.5 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="font-bold">描画領域最大化とタブレット限定ズーム</div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                全{manual.tools.length}種の作図・編集ツールをヘッダー直下の横1列アイコンバーへ集約し、横幅100%を描画領域として利用できます。タブレットの2本指ピンチズームは<b>図面キャンバス内のみ</b>に作用し、UIは常に等倍で固定されます。
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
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
                {filteredTools.map((tool) => (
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
        </section>

        {/* Section 4: Print, PDF & QR Sharing */}
        <section
          id="sec-print-qr"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Printer className="h-4 w-4 text-blue-600" />
            <h2 className="text-base font-bold">
              4. 印刷・PDF出力（独立用紙設定）と QR図面共有（最新版追従 / 版固定）
            </h2>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <div className="font-bold text-sm">
                実寸座標と分離された用紙サイズ・向き・縮尺出力
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                図面データの実寸座標（mm）を変更することなく、エディタ上部の「印刷 / PDF」モーダルから出力時ごとに用紙・向き（横 / 縦）・縮尺を独立指定できます。普段の確認はA4、現場掲示用はA3やA1に拡大出力する運用が同一図面から行えます。
              </p>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1 pt-1">
                <div>
                  <b>対応用紙:</b>{" "}
                  {manual.supportedPapers
                    .map((p) => `${p.size} (${p.landscapeMm})`)
                    .join(" / ")}
                </div>
                <div>
                  <b>対応縮尺:</b> {manual.supportedScales.join(" / ")}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <div className="font-bold text-sm">
                QRコード共有（最新版追従 / 版固定）と版固定PDF
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                協力会社向けの閲覧専用リンク（<code>/v/[トークン]</code>）を発行する際、図面更新に自動連動する<b>「最新版に自動追従」</b>と、承認時点のスナップショットを保持する<b>「この版（Rev）で固定」</b>を選択できます。有効期限・パスコード保護・即時無効化にも対応し、図面一覧や共有モーダルからQR埋め込み済みの<b>「版固定PDF」</b>をワンクリックで保管できます。
              </p>
            </div>
          </div>
        </section>

        {/* Section 5: Global Shortcuts & 9 Languages */}
        <section
          id="sec-shortcuts"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-blue-600" />
            <h2 className="text-base font-bold">
              5. 共通ショートカット一覧・コマンドエイリアスと9言語対応
            </h2>
          </div>

          <p className="text-slate-600 dark:text-slate-300">
            OSやブラウザの予約ショートカット（<code>Ctrl+W</code>,{" "}
            <code>Ctrl+T</code>, <code>Ctrl+N</code>, <code>Ctrl+Tab</code>{" "}
            等）とは競合しない設計を採用しています。キャンバス操作中にそのまま英字を入力して{" "}
            <code>Enter</code>（または <code>/</code> で下端コマンド欄へフォーカス）を押すと、短いエイリアスで素早くコマンドを起動できます。
          </p>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
            <div className="font-bold">
              基本コマンドエイリアス一覧（英字入力 → Enter / Space）
            </div>
            <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-2">
              {manual.commandAliases.map((item) => (
                <div
                  key={item.alias}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 space-y-0.5"
                >
                  <div className="flex items-center gap-1.5">
                    <kbd className="rounded border border-blue-500/40 bg-blue-600 text-white px-1.5 py-0.5 font-mono text-[11px] font-bold">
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
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                  <th className="py-2 px-3 whitespace-nowrap">操作 / キー</th>
                  <th className="py-2 px-3 whitespace-nowrap">対象</th>
                  <th className="py-2 px-3">動作内容</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredGlobalShortcuts.map((sc) => (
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

          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5 space-y-1.5">
            <div className="font-bold">
              対応9言語（個人設定およびテナント規定言語で切替可能）
            </div>
            <div className="flex flex-wrap gap-1.5">
              {manual.supportedLanguages.map((lang) => (
                <span
                  key={lang.code}
                  className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1 font-medium"
                >
                  {lang.label}{" "}
                  <span className="font-mono text-[10px] text-slate-400">
                    ({lang.code})
                  </span>
                </span>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
