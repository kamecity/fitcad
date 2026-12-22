import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  CAD_COMMAND_ALIASES,
  CAD_GLOBAL_SHORTCUTS,
  CAD_SUPPORTED_SCALES,
  CAD_TOOL_DEFINITIONS,
} from "../src/lib/cad/tools-catalog";
import { createBaseLayers, PAPER_DIMENSIONS_MM } from "../src/lib/cad/types";
import {
  LINE_WIDTH_MODE_CONFIG,
  type LineWidthDisplayMode,
} from "../src/lib/cad/line-width-mode";
import { PRINT_COLOR_MODE_OPTIONS } from "../src/lib/cad/print-color";
import { LANGUAGE_LABELS, SUPPORTED_LANGUAGES } from "../src/i18n/dictionaries";

function extractQuotaDefaultsFromSchema(schemaText: string) {
  const matchInt = (field: string, fallback: number): number => {
    const re = new RegExp(`${field}\\s+Int\\s+@default\\((\\d+)\\)`);
    const m = schemaText.match(re);
    return m ? Number(m[1]) : fallback;
  };
  const matchBigIntMb = (field: string, fallbackMb: number): number => {
    const re = new RegExp(`${field}\\s+BigInt\\s+@default\\((\\d+)\\)`);
    const m = schemaText.match(re);
    return m ? Math.round(Number(m[1]) / (1024 * 1024)) : fallbackMb;
  };

  return {
    personalFreeMaxDrawings: matchInt("personalFreeMaxDrawings", 100),
    personalFreeMaxDbMb: matchBigIntMb("personalFreeMaxDbBytes", 100),
    corporateFreeMaxDrawings: matchInt("corporateFreeMaxDrawings", 1000),
    corporateFreeMaxDbMb: matchBigIntMb("corporateFreeMaxDbBytes", 1000),
    personalPaidMaxDrawings: matchInt("personalPaidMaxDrawings", 5000),
    personalPaidMaxDbMb: matchBigIntMb("personalPaidMaxDbBytes", 10240),
    corporatePaidMaxDrawings: matchInt("corporatePaidMaxDrawings", 50000),
    corporatePaidMaxDbMb: matchBigIntMb("corporatePaidMaxDbBytes", 102400),
  };
}

function main() {
  const rootDir = path.resolve(__dirname, "..");
  const schemaPath = path.join(rootDir, "prisma", "schema.prisma");
  const toolsCatalogPath = path.join(
    rootDir,
    "src",
    "lib",
    "cad",
    "tools-catalog.ts"
  );
  const paperScaleCalcPath = path.join(
    rootDir,
    "src",
    "lib",
    "cad",
    "paper-scale-calc.ts"
  );
  const typesPath = path.join(rootDir, "src", "lib", "cad", "types.ts");
  const lineWidthPath = path.join(
    rootDir,
    "src",
    "lib",
    "cad",
    "line-width-mode.ts"
  );
  const printColorPath = path.join(
    rootDir,
    "src",
    "lib",
    "cad",
    "print-color.ts"
  );
  const dictPath = path.join(rootDir, "src", "i18n", "dictionaries.ts");

  const schemaText = fs.readFileSync(schemaPath, "utf8");
  const sourceHash = crypto
    .createHash("sha256")
    .update(schemaText)
    .update(fs.readFileSync(toolsCatalogPath, "utf8"))
    .update(fs.readFileSync(paperScaleCalcPath, "utf8"))
    .update(fs.readFileSync(typesPath, "utf8"))
    .update(fs.readFileSync(lineWidthPath, "utf8"))
    .update(fs.readFileSync(printColorPath, "utf8"))
    .update(fs.readFileSync(dictPath, "utf8"))
    .digest("hex")
    .slice(0, 12);

  const quotas = extractQuotaDefaultsFromSchema(schemaText);
  const baseLayers = createBaseLayers();

  const manualPayload = {
    productName: "FitCAD",
    editionNote: "自動生成マニュアル（常に最新の単一版を表示・版管理なし）",
    sourceSignature: sourceHash,
    initialLayers: baseLayers.map((l) => ({
      id: l.id,
      name: l.name,
      lineStyle: l.lineStyle,
    })),
    supportedPapers: (
      Object.entries(PAPER_DIMENSIONS_MM) as Array<
        [string, { longMm: number; shortMm: number }]
      >
    ).map(([size, dim]) => ({
      size,
      landscapeMm: `${dim.longMm} × ${dim.shortMm} mm`,
      portraitMm: `${dim.shortMm} × ${dim.longMm} mm`,
    })),
    supportedScales: [...CAD_SUPPORTED_SCALES, "FIT（用紙に自動フィット）"],
    exportFormats: [
      {
        ext: ".dxf",
        spec: "DXF形式（AC1009 / CP932 仕様 / 建築特殊記号 φ・±・° 実文字出力 / 業界標準メイン形式）",
      },
      {
        ext: ".jww",
        spec: "JWW形式（Ver.600 バイナリ仕様 / CP932 / 16×16レイヤグループ互換 / 日本実務向け互換サブ形式・出力ダイアログで用紙サイズと縮尺を都度指定可能）",
      },
      {
        ext: ".pdf",
        spec: "A4〜A1（横/縦指定・用紙にフィット既定）・用紙⇔縮尺双方向逆算・カラーモード3択・出力用紙右下QR埋め込み対応",
      },
      {
        ext: ".zip",
        spec: "選択図面・プロジェクト・階層フォルダ単位の DXF形式 + JWW形式 一括アーカイブ出力",
      },
    ],
    supportedLanguages: SUPPORTED_LANGUAGES.map((code) => ({
      code,
      label: LANGUAGE_LABELS[code],
    })),
    lineWidthModes: (
      ["thin", "standard", "bold"] as LineWidthDisplayMode[]
    ).map((mode) => ({
      mode,
      label: LINE_WIDTH_MODE_CONFIG[mode].label,
      scale: LINE_WIDTH_MODE_CONFIG[mode].scale,
      minPx: LINE_WIDTH_MODE_CONFIG[mode].minPx,
      maxPx: LINE_WIDTH_MODE_CONFIG[mode].maxPx,
      note:
        mode === "thin"
          ? "PC幅（1024px以上）の自動初期値・密集図面向けシャープ表示"
          : mode === "standard"
            ? "タブレットとスマホ幅（1024px未満）の自動初期値・屋外視認性向け"
            : "標準より一段太め（視認性重視の端末上書きオプション）",
    })),
    printColorModes: PRINT_COLOR_MODE_OPTIONS.map((opt) => ({
      value: opt.value,
      label: opt.label,
      description: opt.description,
      recommended: Boolean(opt.recommended),
    })),
    quotas,
    corporateRoles: [
      {
        role: "ADMIN_AND_USER",
        label: "管理者兼務ユーザ",
        permissions: "テナント管理設定 ＋ CAD作図利用権あり",
        billable: true,
      },
      {
        role: "CAD_USER",
        label: "利用ユーザ",
        permissions: "CAD作図利用権のみ",
        billable: true,
      },
      {
        role: "ADMIN_ONLY",
        label: "管理者ユーザ",
        permissions: "テナント管理・閲覧出力のみ（CAD利用権なし）",
        billable: false,
      },
    ],
    tools: CAD_TOOL_DEFINITIONS.map((t) => ({
      id: t.id,
      label: t.label,
      shortLabel: t.shortLabel,
      category: t.category,
      shortcut: t.shortcut,
      aliases: [...t.aliases],
      guideIdle: t.guideIdle,
      manualSummary: t.manualSummary,
    })),
    commandAliases: [...CAD_COMMAND_ALIASES],
    globalShortcuts: [...CAD_GLOBAL_SHORTCUTS],
    dynamicFrameFields: [
      "工事名（所属プロジェクト名を常に直接参照。プロジェクト名変更や別プロジェクト移動時も自動反映）",
      "図面番号（図面一覧の編集モーダルおよびエディタ上部バーと動的連動）",
      "図面名称（表題欄専用タイトル。空欄の場合はファイル名をフォールバック表示）",
      "縮尺（A系基準用紙サイズと出力縮尺を表示）",
      "会社名（設定画面の会社名 / テナント名称と動的連動）",
      "作成者（設定画面の表示名と動的連動）",
      "作成/更新日（最終保存日と自動連動）",
      "QRコード（有効時のみ下端帯の右端セルまたは指定位置に格納）",
    ],
    drawingManagementOps: [
      "2階層固定構成とアイコン統一（1階層目＝プロジェクト［ブリーフケースアイコン］、2階層目＝フォルダ［フォルダアイコン］。フォルダ内へのサブフォルダ作成や移動は不可。既定プロジェクト「作業用」は削除および名称変更不可で、未指定図面の格納先・他プロジェクト削除時の安全退避先）",
      "左ツリーの件数バッジ整合と操作簡素化（「すべての図面」は全合計、プロジェクト行は直下図面数のみ、フォルダ行はフォルダ内図面数を表示。プロジェクト行は「+」とペンアイコン、フォルダ行はペンアイコンのみで編集・削除モーダルを開く）",
      "現在地パンくず表示とプロジェクト直下配置（一覧直上のパンくずからプロジェクト名クリックで直下へ復帰。プロジェクト行およびフォルダ行へのD&Dで移動、Ctrl/Alt+D&Dで複製）",
      "一覧行の1行表示・ソート機能・DXF優先操作列（重複する格納先表記を省き「ファイル名」1行表示とし、「図面番号」「ファイル名」「更新日」の列見出しクリックで昇順/降順ソート可能［初期値は更新日降順・番号と名称は自然順］。操作列は「開く」「共有」「編集」「DXF」「JWW」に整理し、PC幅では共有・編集ボタンをアイコン＋ラベル、タブレット・スマホ幅ではアイコンのみで表示）",
      "ファイル名と図面名称（表題欄用）の分離、および日本時間（Asia/Tokyo）基準の更新日表示（当日 HH:mm、当年 MM/DD HH:mm、昨年以前 YYYY/MM/DD、ホバー時フル日時表示）",
      "所有者列の4区分（オーナー / 参照 / 同期 / 複製）と容量確認付き操作（「参照」は元更新に追従・元削除で非表示・コメント同期・DB容量消費なし。「同期」は同一行のまま保持して元削除でも残りコメント同期・DB容量消費あり。「複製」は別行で独立コピーし固定版として編集可・コメント非同期・DB容量消費あり）",
      "保存一本化と保護（ロック）運用（版管理UIを廃止し「保存」1ボタンへ統一。節目の確定版は「複製」して「保護」をONにすることで上書き保存・移動・削除をロックし、閲覧・コメント・共有・複製のみを許可する安全運用が可能）",
    ],
    collaborationAndViewportFeatures: [
      "契約設定（/settings）と法人管理画面（/admin）と端末設定（/device-settings）の分離（個人Google認証×多対多Membership基盤により、ログイン直後に個人枠［最大10図面/10MB］と所属法人枠を選択でき、/login?tenant=[6桁番号]では指定法人を直接起動。作業中もヘッダーから個人枠と複数法人枠を即座に切替可能。/settingsでは表示名に加え、個人枠用と所属法人ごとのコメント表示用肩書を個別設定可能。法人OWNER/ADMINは上部メニュー「管理画面」でシート数変更・招待リンク発行・退職/外注終了時の即時遮断（REVOKED）を管理し、外部回線からもIP制限なしで利用可能）",
      "エディタ上部ヘッダー2行化と下端ステータスバー統合（1行目はメイン操作、2行目は編集時のみ作図ツールバーで閲覧時は1行。「スナップ」「直交」「図面枠」「基準点コピー」「数値ダイレクト入力」を下端の1行ステータスバーへ移動し、保護操作と図面名変更は図面一覧 /projects へ集約）",
      "編集 / 閲覧モード切替（PCアクセス時は「編集モード」、タブレット・スマホアクセス時は「閲覧モード」で自動起動し、上部トグルでいつでも切替可能。保護中の図面は閲覧モードで固定）",
      "ピン留めコメント吹き出しと3ステータス運用（編集モードと閲覧モードどちらでもコメント一覧サブ画面の「コメント追加」から図面上へティアドロップ型ピンを配置可能。ピンの先端は実座標に一致し、ドラッグで位置を微調整してDB保存可能。表示切替は「表示なし / ピン表示 / 吹き出し表示」の3段階、4タブフィルタは「すべて」「依頼中」「回答あり」「クローズ」を厳密抽出。新規投稿は「依頼中」、返信送信で「回答あり（確認待ち）」へ自動遷移し、作成者または図面オーナーが「クローズ」へ完了管理可能）",
      "2.5Dモデル化と干渉チェック（/clash-check）（物理フォルダ構成を保ったままフォルダ単位または複数図面でモデルセットを作成可能。各図面に図面種別、分野区分、階ラベル、基準高さ FL/GL（負値も許容）、押出し高さ、通り芯基準点 X/Y を設定してDB保存し、意匠 / 構造 / 電気 / 機械 / 地盤基礎ごとの表示ON/OFF切替と自動回転表示に対応。異区分間でX/Y平面およびZ高さが重複する干渉箇所（梁とダクト、杭と地下埋設物等）を半透明ボックスで自動強調表示）",
      "2.5DモデルのQR共有と3D空間コメント（/v/model/[token]）（モデルセット単位で保護ロックとQR共有リンクを発行可能。公開ビューでも回転とズーム、区分ON/OFF、干渉ハイライト閲覧、空間コメント確認に対応。モデル上または干渉箇所をクリックすると空間座標(X,Y,Z)とカメラ視点（角度と距離と注視点）を同時保存し、一覧選択で保存した視点へ自動復元）",
      "図面横断タスク一覧（/tasks）（閲覧可能な全プロジェクトおよび共有図面のピンコメントを集計し、4ステータスフィルタと6列ソートに対応。行クリックで該当図面のピン座標へ直接フォーカス）",
      "アカウント不要のゲスト共有と端末記憶（/v/[token] で初回投稿時のみお名前をHTTPOnly Cookieに端末記憶し、/guest ポータルで共有図面と自分のタスクを確認可能。後日アカウント登録またはログインすると履歴とコメントを自動統合）",
      "編集・閲覧モード両対応の「共有」モーダル（QRコード・リンクコピー・コメント投稿許可設定に加え、印刷・PDF・DXF・JWWの4出力ボタンを並列配置）",
      "印刷・PDF出力の簡素化とQR右下固定（用紙の向きは「横 / 縦」、既定値は「用紙にフィット」。QR埋め込みON時は出力用紙の右下に白背景・余白・細枠付きで自動配置）",
      "エディタ内での図面即時切替（上部バーの図面ドロップダウンから同じプロジェクト内の図面を優先表示し、インクリメンタル検索で別図面へ即切替。未保存変更時は保存/破棄/キャンセルを確認しモードとパネル状態を引き継ぎ）",
      "自動ズームフィットと画面枠の自動整列（図面読込直後にIQR外れ値除外で有効図形本体へ自動フィットし、A系図面枠も本体中心に合わせて整列表示。[F]キーでいつでも全体復帰）",
    ],
  };

  const outDir = path.join(rootDir, "src", "generated");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "manual-data.json");
  const serialized = JSON.stringify(manualPayload, null, 2) + "\n";

  const existing = fs.existsSync(outPath)
    ? fs.readFileSync(outPath, "utf8")
    : "";
  if (existing !== serialized) {
    fs.writeFileSync(outPath, serialized, "utf8");
    console.log(
      `[generate:manual] Updated src/generated/manual-data.json (sig=${sourceHash}, tools=${manualPayload.tools.length}, langs=${manualPayload.supportedLanguages.length})`
    );
  } else {
    console.log(
      `[generate:manual] Up-to-date (sig=${sourceHash}, tools=${manualPayload.tools.length}, langs=${manualPayload.supportedLanguages.length})`
    );
  }
}

main();
