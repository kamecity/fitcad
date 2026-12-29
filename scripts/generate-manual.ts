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

interface ManualTabMeta {
  id: "cad" | "drawings" | "tasks" | "model3d" | "settings";
  label: string;
  description: string;
}

interface ManualGuideCard {
  id: string;
  title: string;
  summary: string;
  points: string[];
}

function stripMiddleDots(text: string): string {
  return text.replace(/・/g, "、");
}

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
  const selfPath = path.join(rootDir, "scripts", "generate-manual.ts");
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
    .update(fs.readFileSync(selfPath, "utf8"))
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

  const tabs: ManualTabMeta[] = [
    {
      id: "cad",
      label: "CAD機能",
      description:
        "2D作図と編集、カテゴリー別ツールバー、動的フレーム、ショートカット、印刷とQR共有",
    },
    {
      id: "drawings",
      label: "図面管理",
      description:
        "2階層ツリー整理、一覧ソート、共有リンク、保護ロック、DXF形式とJWW形式入出力、複製運用",
    },
    {
      id: "tasks",
      label: "タスク管理",
      description:
        "図面横断のタスク一覧、座標ピン登録、進捗ステータス、担当者割当とスレッド返信",
    },
    {
      id: "model3d",
      label: "3Dモデル",
      description:
        "図面別モデルパーツ管理、通り芯選別、フラット選択と配置組立、3D表示と干渉チェック実行",
    },
    {
      id: "settings",
      label: "設定",
      description:
        "契約設定、表示言語、既定用紙と縮尺、クオータと法人3ロール、端末別3デバイス連動",
    },
  ];

  const cadGuides: ManualGuideCard[] = [
    {
      id: "cad-toolbar",
      title: "カテゴリー別ツールバーと描画操作",
      summary:
        "選択、作図、編集、文字と注記、計測、表示を用途別カテゴリーに整理し、画面幅に収まる構成で快適に操作できます。",
      points: [
        "不要な横スクロールを抑えたカテゴリー別メニューを上部へ配置",
        "2層キャンバス分離と空間インデックスで大規模図面も滑らかに作図",
        "コマンド完了後は自動で選択モードへ復帰し、EnterまたはSpaceで直前コマンドを再実行",
        "作図中はカーソル横の距離(mm)と角度(度)をTabで切替およびロック可能",
      ],
    },
    {
      id: "cad-text-edit",
      title: "文字インライン編集と書式バー",
      summary:
        "図面上の文字をその場で編集でき、書式バーから文字高、角度、色、配置を手早く整えられます。",
      points: [
        "配置済み文字をダブルクリックしてインライン編集",
        "複数要素の移動、回転コピー、フィレット、面取りなど2D編集ツールを完備",
        "新規作図はByLayer（レイヤー色参照）を基本とし、選択要素は個別色で上書き可能",
        "図面読込直後の自動ズームフィットとFキーによる全体表示復帰に対応",
      ],
    },
    {
      id: "cad-frame",
      title: "動的フレームと表題欄連動",
      summary:
        "A系横長の図面枠と下端1行帯状の表題欄をワンクリックで切替でき、管理データと常に自動連動します。",
      points: [
        "工事名は所属プロジェクト名を直接参照し、名称変更や移動も即時反映",
        "管理用のファイル名と表題欄用の図面名称を分離管理（空欄時はファイル名を自動表示）",
        "会社名、作成者、縮尺、最終更新日を表示とPDFおよびDXF/JWW出力へ反映",
        "エディタ下端ステータスバーでスナップ、直交、図面枠、基準点コピーを操作",
      ],
    },
    {
      id: "cad-print-qr",
      title: "印刷とPDF出力とQR共有",
      summary:
        "編集モードと閲覧モードのどちらからでも共有モーダルを開き、出力とリンク発行を1画面で行えます。",
      points: [
        "用紙の向きは横または縦、拡大縮小は用紙にフィットを既定として提供",
        "カラー、グレースケール、白黒の3色モードを出力時のみ適用（画面色は不変）",
        "QRコード埋め込み有効時は出力用紙の右下に白背景と細枠付きで配置",
        "閲覧専用リンクに有効期限、パスコード、コメント投稿許可を設定可能",
      ],
    },
  ];

  const drawingManagementItems: ManualGuideCard[] = [
    {
      id: "drawings-tree",
      title: "2階層プロジェクトツリー",
      summary:
        "1階層目はプロジェクト、2階層目はフォルダに固定した整理しやすい階層構造を採用しています。",
      points: [
        "既定プロジェクト「作業用」は削除や名称変更不可で、未指定図面の格納先として機能",
        "左ツリーからプロジェクトとフォルダを新規作成し、各行のペンアイコンで編集と削除を実行",
        "件数バッジはすべての図面が全合計、プロジェクト行が直下件数、フォルダ行が配下件数を表示",
        "現在地パンくずからプロジェクト直下へ即復帰でき、ドラッグ移動と複製にも対応",
      ],
    },
    {
      id: "drawings-sort",
      title: "一覧ソートと絞り込み",
      summary:
        "図面一覧は1行表示で見通しよく整理され、列見出しクリックで素早く並び替えられます。",
      points: [
        "ファイル名、図面番号、更新日の見出しクリックで昇順と降順を切替（初期値は更新日降順）",
        "図面番号とファイル名は自然順比較で現場番号を正しく整列",
        "更新日は日本時間基準で当日、当年、昨年以前の表示形式を自動切替",
        "PC幅では共有と編集をアイコンとラベルで表示し、狭い画面ではアイコンのみで省スペース化",
      ],
    },
    {
      id: "drawings-share-lock",
      title: "共有リンクと保護ロック",
      summary:
        "版管理を廃して保存に一本化し、確定版は複製と保護ロックで安全に保管します。",
      points: [
        "保護ロック有効時は上書き保存、移動、削除を制限し、閲覧と共有と複製のみ許可",
        "図面単位でQRコードと共有リンクを発行し、パスワードや有効期限を制御",
        "アカウント不要の共有ビューから閲覧と距離計測、任意コメント投稿が可能",
        "受け手側は共有ビューから自身のワークスペースへ図面を取り込み可能",
      ],
    },
    {
      id: "drawings-io",
      title: "DXF形式とJWW形式の入出力",
      summary:
        "業界標準のDXF形式を主軸とし、日本実務で広く使われるJWW形式の互換入出力とZIP一括出力に対応しています。",
      points: [
        "図面取込ダイアログから複数のDXF形式およびJWW形式ファイルをまとめて選択取込",
        "選択図面やフォルダ単位でDXF形式とJWW形式をZIPファイルへ一括アーカイブ出力",
        "CP932文字コード変換と直径や公差などの建築特殊記号正規化を自動実行",
        "JWW形式ダウンロード時は用紙サイズと縮尺を出力都度に調整可能",
      ],
    },
    {
      id: "drawings-ownership",
      title: "複製運用と所有区分",
      summary:
        "所有者列の4区分により、共有された図面の参照関係と容量消費を明確に把握できます。",
      points: [
        "オーナー：自身または自ワークスペースが作成した原本図面",
        "参照：元の更新に追従しコメント同期、元削除時は非表示、保存容量消費なし",
        "同期：元削除時も手元に残しコメント同期、保存容量消費あり",
        "複製：別行で独立コピーした固定版として自由に編集可能、コメント非同期",
      ],
    },
  ];

  const taskManagementItems: ManualGuideCard[] = [
    {
      id: "tasks-list",
      title: "全図面横断のタスク一覧",
      summary:
        "閲覧可能な全プロジェクトおよび共有図面の指摘事項を1画面に集約して確認できます。",
      points: [
        "すべて、依頼中、回答あり、クローズの4タブで厳密にフィルタリング",
        "案件名、図面番号、図面名、投稿者、更新日、状態の6列ソートと検索に対応",
        "タスク行をクリックすると対象図面が開き、該当ピン座標へ自動で移動",
        "所有区分バッジで自図面か共有図面かをひと目で判別",
      ],
    },
    {
      id: "tasks-pin",
      title: "座標ピン登録とドラッグ移動",
      summary:
        "図面上の正確な位置にティアドロップ型ピンを配置し、現場指示や確認点を共有できます。",
      points: [
        "編集モードと閲覧モードのどちらでもコメント一覧のコメント追加から新規配置",
        "ピンの先端が実座標に一致し、ドラッグ操作で位置を微調整して保存可能",
        "ピンはCAD本体レイヤーと分離され、DXF形式やJWW形式や印刷データへ混入なし",
        "共有ビュー上でも座標ピンの確認と新規投稿に対応（設定で許可時）",
      ],
    },
    {
      id: "tasks-status",
      title: "進捗ステータスと表示切替",
      summary:
        "指摘の発生から回答と完了までの進捗をシンプルな3ステータスで管理します。",
      points: [
        "新規投稿時は依頼中となり、返信の送信で回答ありへ自動遷移",
        "作成者または図面オーナーが内容確認後にクローズへ完了管理",
        "図面上の表示は表示なし、ピン表示、吹き出し表示の3段階から切替",
        "依頼中および回答ありフィルタ時はクローズ済み項目を自動で除外",
      ],
    },
    {
      id: "tasks-assignee",
      title: "担当者表示とスレッド返信",
      summary:
        "会員と非会員ゲストのどちらでも迷わずやり取りできる表示ルールと返信スレッドを備えています。",
      points: [
        "契約設定で登録した表示名と法人ごとの肩書をコメント投稿者欄へ自動反映",
        "未ログインゲストは初回入力した表示名を端末に記憶し、任意で空欄投稿も可能",
        "一覧とピンが双方向に連動し、ピン選択で該当スレッドを即時表示",
        "後日ログインするとゲスト時のコメント履歴も統合して継続管理可能",
      ],
    },
  ];

  const model3dItems: ManualGuideCard[] = [
    {
      id: "model3d-parts",
      title: "モデルパーツ管理の図面別グループ化",
      summary:
        "1枚の図面に複数図種が混在していても、元の図面データを壊さずにパーツ単位で切り出して管理できます。",
      points: [
        "左ペインのモデルパーツ一覧を図面ごとに折りたたみグループ表示",
        "同一図面から基礎伏図や断面図など複数パーツを繰り返し切り出し可能",
        "パーツカード内で名称、図面種別、基準高さなどをインライン編集して確定",
        "再編集ボタンから完了済みパーツの選別画面へ戻り、該当範囲へ自動フォーカス",
      ],
    },
    {
      id: "model3d-grid",
      title: "通り芯と設計実線の選別",
      summary:
        "切り出したパーツを拡大表示し、通り芯タブと設計実線タブの2タブ構成で必要要素を的確に選別します。",
      points: [
        "通り芯は初回読込時のみ自動抽出し、漏れはポップアップから手動で新規作成可能",
        "星マークのトグルで本命の通り芯を上寄せソートし、一覧とキャンバスを双方向強調",
        "除外済み3状態トグル（表示、薄く表示、消す）と文字の独立3状態表示に対応",
        "断面図ではGL=0基準線を水平線または任意位置のクリックで指定可能",
      ],
    },
    {
      id: "model3d-builder",
      title: "新規モデル作成時のフラット選択と配置組立",
      summary:
        "必ず切り出したモデルパーツから3Dモデルを構築する流れに統一し、自由な配置と通り芯接続で整合を取ります。",
      points: [
        "新規モデル作成モーダルでは利用可能な全パーツから対象をフラットに選択",
        "自由配置キャンバスへパーツをドラッグ配置し、位置や並び順を自在に調整",
        "通り芯同士の接続で縮尺と回転方向を自動計算し、不整合は接続線の色で可視化",
        "平面図(上階)は簡易高さ設定により3D空間へ半透明で立ち上げ可能",
      ],
    },
    {
      id: "model3d-view",
      title: "3D表示操作と構造認識",
      summary:
        "作業領域を広く確保した画面構成で、立体構造と2D図面シートを重ねて直感的に確認できます。",
      points: [
        "通り芯交点付近の柱と独立基礎を認識し、地中梁の統合と重複整理を実行",
        "2D図面シートの表示切替とオービット回転およびズーム操作に対応",
        "左右ペインの開閉ボタンを上部バーへ一本化し、スリムな幅で3D領域を最大化",
        "モデル編集画面への遷移やモデル一覧への復帰はブラウザの戻る操作にも連動",
      ],
    },
    {
      id: "model3d-clash",
      title: "干渉チェック実行と空間コメント",
      summary:
        "ブラウザ内の非同期処理で干渉箇所を検出し、立体座標とカメラ視点を記録して共有できます。",
      points: [
        "上部バーの干渉チェック実行ボタンからサーバー負荷ゼロで検査を実施し結果を保存",
        "干渉ハイライト切替と干渉件数タブから検出箇所を一覧確認して対象へ移動",
        "モデル上または干渉箇所をクリックすると空間座標とカメラ視点を同時保存",
        "3Dモデル単位で保護ロックとQR共有リンクを発行し、外部確認にも活用可能",
      ],
    },
  ];

  const settingsItems: ManualGuideCard[] = [
    {
      id: "settings-contract",
      title: "契約設定と法人ユーザー管理",
      summary:
        "アカウント単位の基本設定と、法人オーナーおよび管理者向けのメンバー統制を整理しています。",
      points: [
        "表示名、コメント表示用肩書、会社名などの図面枠連動情報を契約設定で編集",
        "ワークスペース切替メニューから個人枠と所属法人枠をいつでも移動可能",
        "法人管理画面からメンバー追加、ロール変更、利用停止による即時制限を実行",
        "新規法人ワークスペース開設時に既存個人データの引き継ぎまたは分離を選択",
      ],
    },
    {
      id: "settings-lang-font",
      title: "表示言語と既定用紙と文字サイズ",
      summary:
        "多国籍現場でも使いやすい9言語対応と、読みやすい文字サイズ調整を提供します。",
      points: [
        "日本語を含む9言語を切替可能（多言語辞書キーは全言語で自動同期）",
        "印刷やPDFやJWW出力時の既定用紙サイズと既定縮尺をアカウント単位で保存",
        "ヘッダーの個人設定から画面文字サイズを5段階（100%から135%）で調整",
        "設定変更はプレビュー枠で即時確認でき、各画面の視認性を向上",
      ],
    },
    {
      id: "settings-quota",
      title: "クオータと法人3ロール",
      summary:
        "図面数、保管容量、月間干渉チェック実行回数の上限と課金対象ロールを明確に確認できます。",
      points: [
        "無料トライアルは10図面、10MB、月5回の干渉チェック実行上限（毎月1日自動リセット）",
        "課金対象ユーザー数はCAD作図利用権を持つロールのみカウント",
        "管理者ユーザーは管理と閲覧出力に特化し、ユーザー数課金の対象外",
        "契約変更および上位プランは準備中として順次提供予定",
      ],
    },
    {
      id: "settings-device",
      title: "端末設定と3デバイス連動",
      summary:
        "PC、タブレット、スマホの3列マトリクスで表示と操作を個別に最適化し、必要に応じて一括連動できます。",
      points: [
        "カラーテーマ、線幅表示モード、背景グリッド表示を端末ごとに設定",
        "UndoとRedoボタン表示は既定でPCがOFF、タブレットとスマホがON（ショートカットは常時有効）",
        "ショートカット有効切替、入力モード、ツールバー配置を端末単位で記憶",
        "項目別の全端末連動チェックを有効化すると1回の変更で3端末すべてへ反映",
      ],
    },
  ];

  const manualPayload = {
    productName: "FitCAD",
    editionNote: "自動生成マニュアル（常に最新の単一版を表示）",
    sourceSignature: sourceHash,
    tabs,
    cadGuides,
    drawingManagementItems,
    taskManagementItems,
    model3dItems,
    settingsItems,
    initialLayers: baseLayers.map((l) => ({
      id: l.id,
      name: stripMiddleDots(l.name),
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
        spec: "DXF形式（AC1009、CP932仕様、建築特殊記号の実文字出力、業界標準メイン形式）",
      },
      {
        ext: ".jww",
        spec: "JWW形式（Ver.600バイナリ仕様、CP932、16×16レイヤグループ互換、出力都度に用紙と縮尺を指定可能）",
      },
      {
        ext: ".pdf",
        spec: "A4からA1（横または縦指定、用紙にフィット既定）、用紙と縮尺の双方向逆算、カラー3択、右下QR埋め込み",
      },
      {
        ext: ".zip",
        spec: "選択図面やプロジェクトや階層フォルダ単位のDXF形式とJWW形式の一括アーカイブ出力",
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
      label: stripMiddleDots(LINE_WIDTH_MODE_CONFIG[mode].label),
      scale: LINE_WIDTH_MODE_CONFIG[mode].scale,
      minPx: LINE_WIDTH_MODE_CONFIG[mode].minPx,
      maxPx: LINE_WIDTH_MODE_CONFIG[mode].maxPx,
      note:
        mode === "thin"
          ? "PC幅（1024px以上）の自動初期値、密集図面向けシャープ表示"
          : mode === "standard"
            ? "タブレットとスマホ幅（1024px未満）の自動初期値、屋外視認性向け"
            : "標準より一段太め、視認性重視の端末上書きオプション",
    })),
    printColorModes: PRINT_COLOR_MODE_OPTIONS.map((opt) => ({
      value: opt.value,
      label: stripMiddleDots(opt.label),
      description: stripMiddleDots(opt.description),
      recommended: Boolean(opt.recommended),
    })),
    quotas,
    corporateRoles: [
      {
        role: "ADMIN_AND_USER",
        label: "管理者兼務ユーザ",
        permissions: "テナント管理設定とCAD作図利用権あり",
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
        permissions: "テナント管理と閲覧出力のみ（CAD利用権なし）",
        billable: false,
      },
    ],
    tools: CAD_TOOL_DEFINITIONS.map((t) => ({
      id: t.id,
      label: stripMiddleDots(t.label),
      shortLabel: stripMiddleDots(t.shortLabel),
      category: stripMiddleDots(t.category),
      shortcut: t.shortcut,
      aliases: [...t.aliases],
      guideIdle: stripMiddleDots(t.guideIdle),
      manualSummary: stripMiddleDots(t.manualSummary),
    })),
    commandAliases: CAD_COMMAND_ALIASES.map((a) => ({
      ...a,
      label: stripMiddleDots(a.label),
      description: stripMiddleDots(a.description),
    })),
    globalShortcuts: CAD_GLOBAL_SHORTCUTS.map((s) => ({
      ...s,
      scope: stripMiddleDots(s.scope),
      action: stripMiddleDots(s.action),
    })),
    dynamicFrameFields: [
      "工事名（所属プロジェクト名を常に直接参照し、名称変更や移動も自動反映）",
      "図面番号（図面一覧の編集モーダルおよびエディタ上部バーと動的連動）",
      "図面名称（表題欄専用タイトル。空欄時はファイル名をフォールバック表示）",
      "縮尺（A系基準用紙サイズと出力縮尺を表示）",
      "会社名（設定画面の会社名およびテナント名称と動的連動）",
      "作成者（設定画面の表示名と動的連動）",
      "作成と更新日（最終保存日と自動連動）",
      "QRコード（有効時のみ下端帯の右端セルまたは指定位置に格納）",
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
      `[generate:manual] Updated src/generated/manual-data.json (sig=${sourceHash}, tabs=${manualPayload.tabs.length}, tools=${manualPayload.tools.length}, langs=${manualPayload.supportedLanguages.length})`
    );
  } else {
    console.log(
      `[generate:manual] Up-to-date (sig=${sourceHash}, tabs=${manualPayload.tabs.length}, tools=${manualPayload.tools.length}, langs=${manualPayload.supportedLanguages.length})`
    );
  }
}

main();
