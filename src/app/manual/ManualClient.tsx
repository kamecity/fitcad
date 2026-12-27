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
                2. 図面管理とDXF/JWW互換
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
                「契約設定」と「端末設定」の2画面分離（PC / タブレット / スマホ連動マトリクス）
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                アカウント単位の契約・出力既定値（表示言語9言語・表示名・出力時の既定用紙サイズと既定縮尺）は{" "}
                <Link
                  href="/settings"
                  className="text-blue-600 dark:text-blue-400 font-bold underline"
                >
                  契約設定
                </Link>
                、端末別の表示・操作設定（カラーテーマ・<b>線の表示太さ</b>・<b>背景グリッド表示</b>・<b>キーボードショートカット</b>・<b>Undo / Redo ボタン表示</b>・CAD入力モード）は{" "}
                <Link
                  href="/device-settings"
                  className="text-blue-600 dark:text-blue-400 font-bold underline"
                >
                  端末設定
                </Link>{" "}
                に分離されています。<code>PC / タブレット / スマホ</code> の3列マトリクスでどの端末からでも全端末分を編集してDB保存でき、項目別の<b>「全端末連動」</b>チェックをONにすると1か所の変更が3端末すべてに即時反映されます。新規作図は<b>ByLayer（レイヤー色参照）</b>を基本とし、選択要素は個別色で上書き可能です。
              </p>
              <p className="text-slate-500">
                <b>Undo / Redo ボタン表示</b>は既定で PC=OFF、タブレット・スマホ=ON です（OFF時も <code>Ctrl+Z</code> / <code>Ctrl+Y</code> ショートカットは動作）。エディタ上部ヘッダーは<b>編集時2行・閲覧時1行</b>に整理され、<code>スナップ</code>・<code>直交</code>・<code>図面枠</code>・<code>基準点コピー</code>・<code>数値ダイレクト入力</code>はキャンバス下端のステータスバーに配置されています。<b>線の表示太さ</b>は画面表示のみ適用され、印刷・PDF・DXF/JWW出力の実寸線幅には影響しません。
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-2">
              <div className="font-bold text-sm">
                A系（横長 √2:1）下端帯状フレームと動的データ連動
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                図面枠はB系を排除して<b>A系（横長 √2:1）</b>の縦横比に統一され、エディタ上でワンクリックで表示/非表示を切り替えられます。下端1行帯状の表題欄は図形として固定焼き込みされず、表題欄の<b>工事名は常に所属プロジェクト名を直接参照</b>します。また管理用の<b>ファイル名</b>と表題欄用の<b>図面名称</b>を分離管理でき（図面名称が空欄の場合はファイル名を自動表示）、会社名・プロジェクト名・表示名を変更すると表示・印刷・PDF・DXF形式/JWW形式出力すべてに最新値が自動反映されます。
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
              2. 図面管理と DXF / JWW / ZIP 入出力
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1.5">
              <div className="font-bold text-sm">
                2階層固定・アイコン統一・件数バッジ整合
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                左ツリーは「1階層目＝プロジェクト（ブリーフケースアイコン）」「2階層目＝フォルダ（フォルダアイコン）」の2階層固定構成です（フォルダ配下へのサブフォルダ作成は不可）。既定プロジェクト<code>作業用</code>（<code>既定</code>バッジ付き・編集および削除不可）は未指定図面の格納先および他プロジェクト削除時の残存図面退避先として自動用意されます。<code>すべての図面</code>は全合計、プロジェクト行は直下図面数のみ、フォルダ行はフォルダ内図面数を表示します。見出し右の<code>+ プロジェクト</code>から案件作成し、各行のペンアイコンから編集・削除モーダル（フォルダ削除時は配下図面を親プロジェクト直下へ安全退避）を開けます。
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1.5">
              <div className="font-bold text-sm">
                「共有」「編集（ペンアイコン）」モーダル集約と更新日表示
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                一覧は<code>ファイル名</code>の1行表示で、<code>図面番号</code>・<code>ファイル名</code>・<code>更新日</code>の見出しクリックにより昇順（▲）/降順（▼）ソートが可能です（初期値は更新日降順、図面番号とファイル名は自然順比較）。版管理UIを廃止して<b>「保存」一本化</b>とし、節目の確定版は<code>複製</code>＋<code>保護（ロック）</code>（上書き保存・移動・削除を禁止し、閲覧・コメント・共有・複製のみ許可）で安全に残せます。操作列は<code>開く</code>・<code>共有</code>・<code>保護</code>・<code>編集</code>・<code>DXF</code>・<code>JWW</code>のDXF優先配置で、PC幅では共有・編集ボタンにアイコンとラベル、タブレット・スマホ幅ではアイコンのみを表示します。更新日は日本時間基準で当日<code>HH:mm</code>、当年<code>MM/DD HH:mm</code>、昨年以前<code>YYYY/MM/DD</code>で表示され、ホバー時にフル日時を確認できます。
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

          <div className="overflow-x-auto fitcad-table-scroll rounded-xl border border-slate-200 dark:border-slate-800">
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
              <div className="font-bold">編集 / 閲覧モード切替とピン留めコメント連動</div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                PCアクセス時は<b>「編集モード」</b>、タブレット・スマホアクセス時は<b>「閲覧モード」</b>で自動起動し、上部バーでワンタップ切替できます。<b>編集・閲覧どちらのモードでも</b>、コメント一覧サブ画面内の<b>「コメント追加」</b>から図面上に番号付きピンを配置でき、表示は<b>「表示なし / ピン表示 / 吹き出し表示」</b>の3段階で切替可能です。フィルタは<code>依頼中</code>/<code>回答あり</code>ではクローズ済みを除外し、一覧クリックで該当ピンへ自動パン、ピンクリックで該当スレッドを開く双方向ジャンプに対応します（DXF形式/JWW形式や印刷には混入しません）。
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3.5 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="font-bold">自動「選択」復帰・Enter再実行・ダイナミック入力</div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                各作図・編集コマンドは1回完了ごとに自動で<b>「選択」</b>モードへ戻り、待機中に<b>Enter</b>（または<b>Space</b>）で直前コマンドを即再実行できます。作図中はカーソル横の<b>距離（mm）</b>と<b>角度（°）</b>を<b>Tab</b>で切替・ロック可能です。また上部ドロップダウンから同プロジェクト優先で図面を即時切替できます。
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3.5 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="font-bold">自動ズームフィット・動的ズーム下限と [F] 全体表示</div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                図面を開いた直後やファイル読込直後に外接矩形全体が余白付きで自動ズームフィットします。最小ズーム倍率は「図面外接矩形が画面の2〜3割に収まる倍率」として動的に計算されるためA2/1:100等の大型図面も余裕をもって全体把握でき、<b>Fキー</b>（または全体表示ボタン）でいつでも全体復帰できます。
              </p>
            </div>
          </div>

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
              4. 印刷・PDF出力（独立用紙設定）と QR図面共有・出力統合モーダル
            </h2>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <div className="font-bold text-sm">
                用紙サイズ ⇔ 縮尺の双方向連動逆算とJWW出力設定
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                「共有」モーダル内の「印刷」「PDF」から開く出力設定では、<b>用紙サイズを選ぶと図面全体が収まる推奨縮尺</b>を自動計算し、<b>実寸縮尺を選ぶと必要なA系用紙サイズとはみ出し有無</b>（例: <code>A3だと収まらないため A2推奨</code>）を即時表示します。またJWW形式ダウンロード時にも個人設定の既定値を初期表示し、その場限りで用紙・縮尺を変更して出力できます。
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
                <div>
                  <b>カラーモード（印刷とPDF出力専用・画面表示色には非影響）:</b>{" "}
                  {manual.printColorModes
                    .map((m) =>
                      m.recommended ? `${m.label}（推奨）` : m.label
                    )
                    .join(" / ")}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <div className="font-bold text-sm">
                QRコード共有（編集/閲覧から1タップ）と所有区分（参照 / 同期 / 複製）
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                エディタの編集/閲覧どちらのモードでも上部バーの<b>「共有」</b>ボタンから「QR / リンク共有」と「出力（印刷 / PDF / DXF / JWW 並列）」を1つのモーダルで利用できます。印刷・PDF出力ではQRコードは<b>出力用紙の右下</b>に白背景・細枠付きで固定配置されます。共有された図面は一覧の<b>「所有者」</b>列で<b>参照</b>（容量消費なし・元削除で非表示）／<b>同期</b>（同一行保持・元削除でも残る・コメント同期）／<b>複製</b>（別行コピー・固定版・編集可）として管理できます。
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
