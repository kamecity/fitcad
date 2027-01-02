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
        "2D作図と編集、ツールバー操作、図面枠、印刷とQR共有、ショートカット",
    },
    {
      id: "drawings",
      label: "図面管理",
      description:
        "プロジェクトとフォルダ管理、一覧ソート、共有と保護ロック、ファイル入出力、複製",
    },
    {
      id: "tasks",
      label: "タスク管理",
      description:
        "タスク一覧、座標ピン登録と移動、ステータス管理、スレッド返信",
    },
    {
      id: "model3d",
      label: "3Dモデル",
      description:
        "図面別モデルパーツ管理、通り芯選別、パーツ選択と配置、3D表示、干渉チェック実行",
    },
    {
      id: "settings",
      label: "設定",
      description:
        "契約設定、表示言語と文字サイズ、利用上限と法人ロール、端末設定",
    },
  ];

  const cadGuides: ManualGuideCard[] = [
    {
      id: "cad-toolbar",
      title: "ツールバーと基本操作",
      summary:
        "上部ツールバーから選択、作図、編集、注釈、計測の各ツールを選びます。",
      points: [
        "カテゴリーボタンをクリックして使用ツールを切り替えます。",
        "コマンド完了後は選択モードに戻り、EnterキーまたはSpaceキーで直前のコマンドを再実行します。",
        "作図中にTabキーを押して、カーソル横の距離(mm)と角度(度)の入力欄を切り替えと固定します。",
        "Fキーで図面全体を画面に収めます。",
      ],
    },
    {
      id: "cad-text-edit",
      title: "文字の編集と図形の加工",
      summary:
        "配置済みの文字をダブルクリックして編集します。書式バーで文字高、角度、色、配置を変更できます。",
      points: [
        "文字ツールでキャンバスをクリックし、直接入力とEnterキーで確定します。",
        "編集カテゴリーから移動、複写、オフセット、トリム、延長、フィレット、面取り、ミラー、配列複写を実行します。",
        "新規図形はレイヤー色で作図され、選択後にプロパティ欄で個別色へ変更できます。",
        "Ctrl+Zで元に戻す、Ctrl+Yでやり直すを実行します。",
      ],
    },
    {
      id: "cad-frame",
      title: "図面枠と表題欄",
      summary:
        "下端ステータスバーの図面枠ボタンで、A系横長の図面枠と下端表題欄の表示を切り替えます。",
      points: [
        "工事名は所属プロジェクト名を参照し、プロジェクト名変更や移動に連動します。",
        "図面名称が空欄の場合はファイル名を表題欄に表示します。",
        "会社名、作成者、縮尺、最終更新日を画面表示および印刷とPDFとファイル出力へ反映します。",
        "下端ステータスバーでスナップ、直交、図面枠、基準点コピーを切り替えます。",
      ],
    },
    {
      id: "cad-print-qr",
      title: "印刷とPDF出力とQR共有",
      summary:
        "上部バーの共有ボタンから共有モーダルを開き、リンク発行、印刷、PDF、DXF、JWWの各出力を行います。",
      points: [
        "用紙の向き（横または縦）と拡大縮小（用紙にフィットまたは指定縮尺）を選んで印刷またはPDF出力します。",
        "印刷カラーモード（カラー補正、モノクロ、元の色）を選んで出力時の配色を切り替えます。",
        "QRコード埋め込みをONにすると、出力用紙の右下にQRコードを配置します。",
        "閲覧専用リンクに有効期限、パスコード、コメント投稿許可を設定します。",
      ],
    },
    {
      id: "cad-radial-menu",
      title: "右ドラッグメニュー",
      summary:
        "キャンバス上で右ボタンを押しながらドラッグすると、8方向のメニューを表示してモードを切り替えます。",
      points: [
        "右ボタンを押したまま12px以上ドラッグすると、開始位置を中心に円形ガイドラインと8方向の項目を表示します。",
        "右ボタンを離すと、強調表示中の方向（上:全体表示、右上:複写、右:移動、右下:消去、下:線分、左下:計測、左:選択、左上:トリム）を実行します。",
        "開始位置の中心付近（10px未満）へ戻して離すと、モードを切り替えずにキャンセルします。",
        "12px未満の右クリックは、従来のキャンセルまたは選択モード復帰を実行します。",
      ],
    },
  ];

  const drawingManagementItems: ManualGuideCard[] = [
    {
      id: "drawings-tree",
      title: "プロジェクトとフォルダ管理",
      summary:
        "左ペインの2階層ツリー（1階層目プロジェクト、2階層目フォルダ）で図面を分類します。",
      points: [
        "見出しの追加ボタンからプロジェクトを作成し、各プロジェクト行の追加ボタンからフォルダを作成します。",
        "各行のペンアイコンをクリックして、名称変更と削除を行います。",
        "未指定の図面やプロジェクト削除時の残存図面は、既定プロジェクト「作業用」に格納されます。",
        "図面行を左ツリーのプロジェクトまたはフォルダへドラッグして移動します。",
      ],
    },
    {
      id: "drawings-sort",
      title: "一覧の並び替えと検索",
      summary:
        "右ペインのファイル一覧で列見出しをクリックして並び替え、検索欄で絞り込みます。",
      points: [
        "図面番号、ファイル名、更新日の列見出しをクリックして昇順と降順を切り替えます。",
        "パンくずのプロジェクト名をクリックしてプロジェクト直下の一覧へ戻ります。",
        "更新日は日本時間で当日、当年、昨年以前の形式に切り替えて表示し、ホバーで日時全文を表示します。",
      ],
    },
    {
      id: "drawings-share-lock",
      title: "共有と保護ロック",
      summary:
        "編集完了後の図面は保存ボタンで更新し、確定版は複製して保護ロックを設定します。",
      points: [
        "保護ロックをONにすると、上書き保存、移動、削除が無効になり、閲覧、コメント、共有、複製のみ行えます。",
        "共有ボタンからQRコードと共有リンクを発行し、有効期限とパスコードを設定します。",
        "共有ビューから受け手側のアカウントへ図面を取り込めます。",
      ],
    },
    {
      id: "drawings-io",
      title: "DXF形式とJWW形式の入出力",
      summary:
        "ファイル一覧の上部ボタンと各行の出力ボタンから、DXF形式、JWW形式、ZIP形式を入出力します。",
      points: [
        "図面取込ボタンまたは一覧エリアへのドラッグで、複数のDXF形式とJWW形式ファイルを取り込みます。",
        "図面を選択して図面出力を押すと、DXF形式とJWW形式をまとめたZIPファイルを出力します。",
        "各行のDXFボタンまたはJWWボタンから個別ダウンロードします。JWW出力時は用紙サイズと縮尺を指定します。",
      ],
    },
    {
      id: "drawings-schedule",
      title: "工程メモの作成と共有",
      summary:
        "ファイル一覧の新規工程メモボタンから作成し、左ペインの日付入力と右ペインのバー操作を双方向に連動させます。",
      points: [
        "工事名称は編集画面上部で編集し、作成者はログインユーザー名を自動設定します。",
        "全体期間の開始日と終了日で右側タイムラインの表示範囲を変更します。",
        "左ペインで作業内容、着手日、完了日、バー色、並び順、行削除を操作します。",
        "右ペインでは空白マスのタップやドラッグで新規配置、バー中央ドラッグで移動、左右端ドラッグで期間変更を行います。",
        "QR共有ボタンから有効期限付きの閲覧専用リンクとQRコードを発行します。",
      ],
    },
    {
      id: "drawings-ownership",
      title: "所有区分と複製",
      summary:
        "一覧の所有者列で、図面の所有区分（オーナー、参照、同期、複製）を確認します。",
      points: [
        "オーナー：自ワークスペースで作成した原本図面。",
        "参照：元図面の更新に追従しコメントを連動。元図面削除時は非表示、保存容量を消費しません。",
        "同期：元図面削除後も一覧に残りコメントを連動。保存容量を消費します。",
        "複製：独立した別行コピーとして編集可能。コメントは元図面と連動しません。",
      ],
    },
  ];

  const taskManagementItems: ManualGuideCard[] = [
    {
      id: "tasks-list",
      title: "タスク一覧と絞り込み",
      summary:
        "上部ナビのタスク画面で、閲覧可能な全図面のコメントピンを一覧表示します。",
      points: [
        "すべて、依頼中、回答あり、クローズのタブで状態別に絞り込みます。",
        "案件名、図面番号、図面名、投稿者、更新日、状態の列見出しクリックで並び替えます。",
        "タスク行をクリックすると対象図面が開き、該当ピンの位置へ移動します。",
      ],
    },
    {
      id: "tasks-pin",
      title: "座標ピンの登録と移動",
      summary:
        "図面の編集モードと閲覧モードのどちらでも、コメント一覧のコメント追加から図面上へピンを配置します。",
      points: [
        "コメント追加ボタンを押して図面上の対象位置をクリックし、本文を入力して登録します。",
        "配置済みピンをドラッグして位置を調整します。",
        "ピンは印刷、PDF、DXF、JWW出力には含まれません。",
      ],
    },
    {
      id: "tasks-status",
      title: "進捗ステータスと表示切替",
      summary:
        "各コメントの状態を依頼中、回答あり、クローズの3段階で管理します。",
      points: [
        "新規投稿時は依頼中となり、返信を送信すると回答ありへ変わります。",
        "作成者または図面オーナーがクローズボタンで完了に変更します。",
        "図面上のピン表示は、表示なし、ピン表示、吹き出し表示の3段階から切り替えます。",
      ],
    },
    {
      id: "tasks-assignee",
      title: "投稿者表示と返信スレッド",
      summary:
        "ピンまたは一覧行をクリックして返信スレッドを開き、やり取りを記録します。",
      points: [
        "契約設定で登録した表示名と肩書を投稿者欄に表示します。",
        "未ログインの共有閲覧者は表示名を任意入力して投稿できます（空欄時はゲスト表示）。",
        "共有リンクで入力した表示名は端末に保存され、ログイン後に履歴と統合されます。",
      ],
    },
  ];

  const model3dItems: ManualGuideCard[] = [
    {
      id: "model3d-parts",
      title: "モデルパーツの図面別管理",
      summary:
        "3Dモデル編集からパーツ管理画面を開き、図面から必要な範囲をパーツとして切り出します。",
      points: [
        "左ペインにパーツを元図面別のグループで表示します。見出しクリックで開閉します。",
        "各図面グループの追加ボタンから、同じ図面に対して複数パーツを繰り返し切り出します。",
        "パーツカード内で名称、図面種別、基準高さを編集して確定します。",
        "編集ボタンを押すと完了済みパーツの再選別画面を開き、該当範囲へフォーカスします。",
      ],
    },
    {
      id: "model3d-grid",
      title: "通り芯と設計実線の選別",
      summary:
        "右ペインの通り芯タブと設計実線タブで、3D化に使う線分を選別します。",
      points: [
        "初回読込時に抽出した通り芯を確認し、不足する線は図面クリックのポップアップから通り芯として追加します。",
        "通り芯一覧の星マークを押して対象の通り芯を上部に並べ、一覧と図面で該当線を連動表示します。",
        "除外済みの表示（表示、薄く表示、消す）と文字の表示（はっきり、薄く、消す）を切り替えます。",
        "断面図ではGL=0基準線ボタンを押し、図面上の水平線または任意位置をクリックして基準高さを指定します。",
      ],
    },
    {
      id: "model3d-builder",
      title: "新規モデル作成とパーツ配置",
      summary:
        "モデル一覧の新規ボタンからモデルを作成し、モデル編集画面でパーツを配置して通り芯を接続します。",
      points: [
        "新規モデル作成モーダルで対象図面と取り込むパーツをチェックして作成します。",
        "モデル編集画面の左ペインからキャンバスへパーツをドラッグして配置します。",
        "異なるパーツの同じ通り芯同士をドラッグまたは2クリックで接続し、縮尺と向きを合わせます。",
        "平面図(上階)を設定すると、下端高さと壁高さで3D空間へ半透明壁を立ち上げます。",
      ],
    },
    {
      id: "model3d-view",
      title: "3D表示操作",
      summary:
        "モデル一覧からモデルを選択し、中央ビューポートで立体形状と2D図面シートを確認します。",
      points: [
        "左ドラッグで回転、右ドラッグまたはShift+左ドラッグで平行移動、ホイールでズームします。",
        "上部バーから鳥瞰、平面、正面、側面、全体の視点へ切り替えます。",
        "上部バーの2D図面シートボタンと図面切替メニューで、断面図や平面図シートの表示を切り替えます。",
        "上部バー左端と右端のボタンで、モデル一覧ペインと干渉コメントペインを開閉します。",
      ],
    },
    {
      id: "model3d-clash",
      title: "干渉チェック実行と空間コメント",
      summary:
        "上部バーの干渉チェック実行ボタンで干渉箇所を検出し、モデル上に空間コメントを登録します。",
      points: [
        "干渉チェック実行ボタンを押すと干渉候補を検出し、右ペインの干渉タブへ一覧表示します。",
        "干渉ハイライトボタンで3D上の干渉箇所表示を切り替え、一覧項目クリックで該当位置へ移動します。",
        "モデル上または干渉箇所をクリックして空間座標とカメラ視点を保存し、一覧選択で同じ視点を復元します。",
        "共有ボタンから3Dモデルの保護ロックとQR共有リンクを発行します（Personal以上のプランで利用可能）。",
      ],
    },
  ];

  const settingsItems: ManualGuideCard[] = [
    {
      id: "settings-contract",
      title: "契約設定と法人ユーザー管理",
      summary:
        "契約設定画面で表示名、肩書、会社名などの基本情報を編集します。法人管理者はメンバー管理も行えます。",
      points: [
        "ヘッダーのワークスペース切替から、個人ワークスペースと所属法人ワークスペースを切り替えます。",
        "法人オーナーと管理者は管理画面からメンバー追加、ロール変更、利用停止を行います。",
        "新規法人ワークスペース開設時に、個人データの引き継ぎまたは分離を選択します。",
      ],
    },
    {
      id: "settings-lang-font",
      title: "表示言語と既定用紙と文字サイズ",
      summary:
        "契約設定で表示言語と出力の既定値を設定し、ヘッダーのユーザー名から画面文字サイズを変更します。",
      points: [
        "表示言語を日本語を含む9言語から選択します。",
        "印刷、PDF、JWW出力時の既定用紙サイズと既定縮尺を保存します。",
        "ヘッダーのユーザー名をクリックし、文字サイズを5段階（100%から135%）から選択します。",
      ],
    },
    {
      id: "settings-shares",
      title: "共有管理（Team以上）",
      summary:
        "上部メニューの共有管理画面で、ワークスペース内の全共有リンク（2D図面、3Dモデル、工程メモ）を一元管理します。",
      points: [
        "種別（2D図面、3Dモデル、工程メモ）、公開ステータス（有効、期限切れ、無効）、キーワードで絞り込みます。",
        "ワンクリックで公開停止と再有効化を切り替え、有効期限とコメント権限を変更できます。",
        "共有管理上での公開停止、有効期限変更、アクセス権変更は監査ログへ記録されます。",
      ],
    },
    {
      id: "settings-quota",
      title: "利用上限と法人ロール",
      summary:
        "契約設定と管理画面で、ファイル上限（2D図面と3Dモデル合算）やロール別の利用状況を確認します。",
      points: [
        "初期ユーザーは全員編集ユーザーです。編集ユーザーの人数に応じてワークスペース全体の保存上限が増えます。",
        "Basicプランは作成者消費型です。どのプロジェクトにファイルを作成しても作成者本人の個人枠を消費し、作成者本人の個人別上限またはワークスペース全体上限のいずれか厳しい方に達した時点で新規作成を停止します。",
        "Team以上のプランでは、個人別上限、プロジェクト別上限、ワークスペース全体上限のうち最も厳しい上限で新規作成を停止します。",
        "閲覧ユーザーと管理ユーザーはファイル上限枠を増やしません。",
      ],
    },
    {
      id: "settings-auth",
      title: "Google認証とMicrosoft認証（Entra ID）",
      summary:
        "FitCADのログイン認証方式と、組織向けMicrosoft認証（Entra ID）の対応要件です。",
      points: [
        "Google認証は全プランで利用できます。個人のGoogleアカウントで招待リンクから各ワークスペースへ参加できます。",
        "Microsoft認証（Entra ID）はTeam以上のプランを対象に対応します。導入時は組織側のEntra IDテナント設定とログイン連携の有効化が必要です。",
        "ログイン後はヘッダーのワークスペース切替から、利用権限のあるワークスペースを選択できます。",
      ],
    },
    {
      id: "settings-device",
      title: "端末設定と3端末連動",
      summary:
        "端末設定画面の3列マトリクス（PC、タブレット、スマホ）で、端末ごとの表示と操作を設定します。",
      points: [
        "カラーテーマ、線幅表示モード、背景グリッド、入力モード、ショートカット有効切替を設定します。",
        "UndoとRedoボタン表示は既定でPCがOFF、タブレットとスマホがONです（Ctrl+ZとCtrl+Yは常時有効）。",
        "各項目の全端末連動チェックをONにすると、変更内容が3端末すべてに反映されます。",
      ],
    },
  ];

  const manualPayload = {
    productName: "FitCAD",
    editionNote: "操作ガイド",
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
    supportedScales: [...CAD_SUPPORTED_SCALES, "FIT（用紙にフィット）"],
    exportFormats: [
      {
        ext: ".dxf",
        spec: "DXF形式の図面データを入出力します。",
      },
      {
        ext: ".jww",
        spec: "JWW形式の図面データを入出力します。出力時に用紙サイズと縮尺を指定できます。",
      },
      {
        ext: ".pdf",
        spec: "A4からA1の横または縦でPDF出力します。用紙にフィット、指定縮尺、カラー3モード、右下QR埋め込みを指定できます。",
      },
      {
        ext: ".zip",
        spec: "選択した図面、プロジェクト、またはフォルダをDXF形式とJWW形式でまとめてZIP出力します。",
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
          ? "画面幅1024px以上の既定値。線幅を細く表示します。"
          : mode === "standard"
            ? "画面幅1024px未満の既定値。標準の線幅で表示します。"
            : "標準より太い線幅で表示します。",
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
      "工事名：所属プロジェクト名を表示",
      "図面番号：ファイル一覧の編集内容を表示",
      "図面名称：表題欄タイトル（空欄時はファイル名を表示）",
      "縮尺：A系基準用紙サイズと出力縮尺を表示",
      "会社名：契約設定の会社名またはテナント名を表示",
      "作成者：契約設定の表示名を表示",
      "作成日と更新日：最終保存日を表示",
      "QRコード：埋め込み有効時に右端へ配置",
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
