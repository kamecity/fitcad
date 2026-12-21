export type CadTool =
  | "select"
  | "line"
  | "polyline"
  | "rect"
  | "circle"
  | "arc"
  | "polygon"
  | "gridAxis"
  | "offset"
  | "trim"
  | "fillet"
  | "envelope"
  | "dimension"
  | "leader"
  | "cloud"
  | "hatch"
  | "text"
  | "measure"
  | "pasteBase";

export type CadToolCategory =
  | "選択と計測"
  | "基本作図"
  | "編集加工"
  | "寸法と注記";

export interface CadToolDefinition {
  id: Exclude<CadTool, "pasteBase">;
  label: string;
  shortLabel: string;
  category: CadToolCategory;
  shortcut: string;
  guideIdle: string;
  guideStep1?: string;
  guideStep2?: string;
  manualSummary: string;
}

export function formatToolTooltip(def: CadToolDefinition): string {
  return `${def.label} [${def.shortcut}]\n${def.guideIdle}`;
}

export const CAD_SUPPORTED_SCALES = [
  "1:10",
  "1:20",
  "1:30",
  "1:50",
  "1:100",
  "1:200",
  "1:500",
] as const;

export const CAD_TOOL_DEFINITIONS: readonly CadToolDefinition[] = [
  {
    id: "select",
    label: "選択",
    shortLabel: "選択",
    category: "選択と計測",
    shortcut: "V",
    guideIdle:
      "選択: 図形を左クリックで選択（Shift+左クリックで複数選択 / Deleteで削除 / 右クリックまたはEscで選択解除）",
    manualSummary:
      "図形をクリックして選択します。Shiftを押しながらクリックすると複数要素を追加選択でき、右パネルから整列・数値移動・回転・別レイヤーコピーを実行できます。",
  },
  {
    id: "line",
    label: "線分",
    shortLabel: "線分",
    category: "基本作図",
    shortcut: "L",
    guideIdle:
      "線分: 始点を左クリック → 終点を左クリック（Shiftで直交ロック / 右クリックまたはEscで終了）",
    guideStep1:
      "線分 [始点確定済]: 終点を左クリック（または距離数値+Enter / Shiftで直交ロック / 右クリックまたはEscでキャンセル）",
    manualSummary:
      "左クリックで始点、次の左クリックで終点を指定して線分を作図します。始点指定後に距離（例: 3600）または相対座標（例: @1200,0）を入力してEnterでも確定できます。",
  },
  {
    id: "polyline",
    label: "ポリライン",
    shortLabel: "ポリライン",
    category: "基本作図",
    shortcut: "P",
    guideIdle:
      "ポリライン: 頂点を順に左クリックして連続線を作図 / 右クリック・Enter・Escで確定終了",
    guideStep1:
      "ポリライン [作図中]: 次の頂点を左クリック（2点以上で右クリック・Enter・Escを押すと確定）",
    manualSummary:
      "複数の頂点を連続クリックして折れ線（ポリライン）を作図します。2点以上指定した状態で右クリック、Enter、Esc、または上部「ポリライン確定」ボタンで確定します。",
  },
  {
    id: "rect",
    label: "矩形",
    shortLabel: "矩形",
    category: "基本作図",
    shortcut: "R",
    guideIdle:
      "矩形: 1つ目の角を左クリック → 対角の角を左クリック / 右クリックまたはEscで終了",
    guideStep1:
      "矩形 [始点確定済]: 対角点を左クリック（または @幅,高さ + Enter） / 右クリックまたはEscでキャンセル",
    manualSummary:
      "対角の2点を左クリックして柱や開口などの矩形を作図します。始点クリック後に @700,700 のように相対寸法を入力してEnterでも作図できます。",
  },
  {
    id: "circle",
    label: "円",
    shortLabel: "円",
    category: "基本作図",
    shortcut: "C",
    guideIdle:
      "円: 中心点を左クリック → 円周上の点（半径）を左クリック / 右クリックまたはEscで終了",
    guideStep1:
      "円 [中心確定済]: 半径位置を左クリック（または半径数値+Enter） / 右クリックまたはEscでキャンセル",
    manualSummary:
      "中心点をクリックした後、半径位置をクリック（または数値入力欄に半径mmを入力してEnter）してスリーブや丸穴などの円を作図します。",
  },
  {
    id: "arc",
    label: "円弧",
    shortLabel: "円弧",
    category: "基本作図",
    shortcut: "A",
    guideIdle:
      "円弧: ①中心点を左クリック → ②始点を左クリック → ③終点方向を左クリック / 右クリックまたはEscで終了",
    guideStep1:
      "円弧 [1/2 中心確定]: 円弧の始点（半径位置）を左クリック / 右クリックまたはEscでキャンセル",
    guideStep2:
      "円弧 [2/2 始点確定]: 円弧の終点方向を左クリックして確定 / 右クリックまたはEscでキャンセル",
    manualSummary:
      "中心点 → 始点 → 終点方向の3点クリックで建具軌跡などの円弧を作図します。",
  },
  {
    id: "polygon",
    label: "多角形",
    shortLabel: "多角形",
    category: "基本作図",
    shortcut: "G",
    guideIdle:
      "多角形: 上部バーで角数を指定し、中心点を左クリック → 外接半径位置を左クリック / 右クリックまたはEscで終了",
    guideStep1:
      "多角形 [中心確定済]: 外接円の半径位置を左クリック / 右クリックまたはEscでキャンセル",
    manualSummary:
      "上部パラメータ欄で角数（3〜24角形）を指定し、中心点と半径位置の2点クリックで正多角形を作図します。",
  },
  {
    id: "gridAxis",
    label: "通り芯",
    shortLabel: "通り芯",
    category: "基本作図",
    shortcut: "X",
    guideIdle:
      "通り芯: 上部バーで記号(X1/Y1等)を確認し、記号側の始点を左クリック → 終点を左クリック",
    guideStep1:
      "通り芯 [始点確定済]: 通り芯の終点を左クリック（Shiftで水平/垂直ロック） / 右クリックまたはEscでキャンセル",
    manualSummary:
      "一点鎖線の基準通り芯と丸番号ラベルを一括配置します。交点は自動的に通り芯スナップ対象になります。",
  },
  {
    id: "offset",
    label: "オフセット",
    shortLabel: "オフセット",
    category: "編集加工",
    shortcut: "O",
    guideIdle:
      "オフセット: 上部バーで距離(mm)を指定し、元の図形（線分・矩形・円）を左クリック",
    guideStep1:
      "オフセット [元図形選択済]: 平行複写する側（内側/外側/左右）を左クリック / 右クリックまたはEscでキャンセル",
    manualSummary:
      "指定した距離（mm）だけ離れた位置に線分・矩形・円の平行複写を生成します。壁厚や逃げ墨の作成に最適です。",
  },
  {
    id: "trim",
    label: "トリム",
    shortLabel: "トリム",
    category: "編集加工",
    shortcut: "T",
    guideIdle:
      "トリム: 他の線と交差している線分の「切り取りたい区間」を左クリック / 右クリックまたはEscで終了",
    manualSummary:
      "交差線分を境界として、クリックした側の不要区間を自動切断します。",
  },
  {
    id: "fillet",
    label: "フィレット",
    shortLabel: "フィレット",
    category: "編集加工",
    shortcut: "F",
    guideIdle:
      "フィレット: 上部バーで半径R(mm)を指定（R=0で角結び）し、1本目の線分を左クリック",
    guideStep1:
      "フィレット [1本目選択済]: 接続する2本目の線分を左クリック / 右クリックまたはEscでキャンセル",
    manualSummary:
      "2本の線分の交差角を指定半径Rで丸めます。半径R=0を指定するとコーナー伸縮（角結び）として動作します。",
  },
  {
    id: "envelope",
    label: "包絡処理",
    shortLabel: "包絡",
    category: "編集加工",
    shortcut: "E",
    guideIdle:
      "包絡処理: 選択ツールで交差する平行壁線（4本以上）を選択してから包絡ボタンまたはキャンバスを左クリック",
    manualSummary:
      "十字やT字に交差する躯体壁線の内部交差線を一括で中抜き整理します。",
  },
  {
    id: "dimension",
    label: "寸法線",
    shortLabel: "寸法線",
    category: "寸法と注記",
    shortcut: "D",
    guideIdle:
      "寸法線: 上部バーで種別（水平/垂直/平行）を選び、①計測始点 → ②計測終点 → ③引き出し位置を左クリック",
    guideStep1:
      "寸法線 [1/2 始点確定]: 計測終点を左クリック / 右クリックまたはEscでキャンセル",
    guideStep2:
      "寸法線 [2/2 終点確定]: 寸法線の引き出し位置を左クリックして確定",
    manualSummary:
      "2点間の実寸距離（mm）を自動計測し、補助線と寸法値付きの寸法線（JWW出力時はCDataSunpou）を配置します。",
  },
  {
    id: "leader",
    label: "引出線",
    shortLabel: "引出線",
    category: "寸法と注記",
    shortcut: "K",
    guideIdle:
      "引出線: 上部バーで注記文字を入力し、①矢印先端 → ②折れ点 → ③文字終端を左クリック",
    guideStep1:
      "引出線 [1/2 矢印先端確定]: 折れ点位置を左クリック / 右クリックまたはEscでキャンセル",
    guideStep2:
      "引出線 [2/2 折れ点確定]: 水平棚線の終端を左クリックして注記を確定",
    manualSummary:
      "矢印先端・折れ点・棚線終端の3点クリックで施工注記の引き出し線を配置します。",
  },
  {
    id: "cloud",
    label: "雲マーク",
    shortLabel: "雲マーク",
    category: "寸法と注記",
    shortcut: "U",
    guideIdle:
      "雲マーク: 囲みたい範囲の始点角を左クリック → 対角を左クリック / 右クリックまたはEscで終了",
    guideStep1:
      "雲マーク [始点確定済]: 対角位置を左クリックして雲マークを確定 / 右クリックまたはEscでキャンセル",
    manualSummary:
      "設計変更箇所や現場実測確認箇所を目立たせる連続円弧の雲マークを作図します。",
  },
  {
    id: "hatch",
    label: "ハッチング",
    shortLabel: "ハッチ",
    category: "寸法と注記",
    shortcut: "H",
    guideIdle:
      "ハッチング: 上部バーでパターンを選択し、領域の始点角を左クリック → 対角を左クリック",
    guideStep1:
      "ハッチング [始点確定済]: 対角位置を左クリックしてハッチングを確定 / 右クリックまたはEscでキャンセル",
    manualSummary:
      "斜線・クロス・RC躯体パターンの矩形ハッチング領域を作図します。",
  },
  {
    id: "text",
    label: "文字配置",
    shortLabel: "文字",
    category: "寸法と注記",
    shortcut: "M",
    guideIdle:
      "文字配置: 上部バーで文字列とサイズ(mm)を入力し、配置位置を左クリック / 右クリックまたはEscで終了",
    manualSummary:
      "多言語テキストや建築特殊記号（⌀ / ± / ㎡）を含む文字要素をクリック位置に配置します。",
  },
  {
    id: "measure",
    label: "距離計測",
    shortLabel: "計測",
    category: "選択と計測",
    shortcut: "Q",
    guideIdle:
      "距離計測: 1点目を左クリック → 2点目を左クリック（直線距離・ΔX・ΔYを表示 / 右クリックまたはEscでクリア）",
    guideStep1:
      "距離計測 [1点目確定]: 2点目を左クリックして距離とΔX/ΔYを計測",
    manualSummary:
      "図面データを変更せずに2点間の実寸距離（mm）およびΔX・ΔYをスナップ付きで計測します。",
  },
] as const;

export const CAD_GLOBAL_SHORTCUTS = [
  {
    keys: "左クリック",
    scope: "PCマウス",
    action: "作図点の確定（始点→終点） / 図形の選択",
  },
  {
    keys: "右クリック / Esc",
    scope: "共通",
    action: "現在の作図ステップ終了・ポリライン確定・選択解除・選択ツールへの復帰",
  },
  {
    keys: "マウスホイール",
    scope: "キャンバス限定",
    action: "カーソル位置を中心にした拡大・縮小（ツールバー等は等倍固定）",
  },
  {
    keys: "中ボタンドラッグ / Space + 左ドラッグ",
    scope: "PCマウス",
    action: "キャンバスのパン（平行移動）",
  },
  {
    keys: "Shift 押下中",
    scope: "作図・選択",
    action: "水平・垂直の直交ロック（選択ツール時は複数追加選択）",
  },
  {
    keys: "数値キー + Enter",
    scope: "作図中",
    action: "距離ダイレクト指定（例: 3600）または相対座標指定（例: @1200,0）",
  },
  {
    keys: "Ctrl + Z / Ctrl + Y",
    scope: "編集履歴",
    action: "元に戻す（Undo） / やり直す（Redo）",
  },
  {
    keys: "Delete / Backspace",
    scope: "選択中",
    action: "選択中の図形要素を削除",
  },
  {
    keys: "2本指ピンチ / 2本指ドラッグ",
    scope: "タブレット（キャンバス限定）",
    action: "2本指の中心点を基準にしたズーム・パン（ページ全体ズームは抑止）",
  },
  {
    keys: "2本指タップ",
    scope: "タブレット",
    action: "直前の操作を元に戻す（クイック Undo）",
  },
] as const;

export function resolveToolStatusGuide(
  tool: CadTool,
  state: {
    draftPointCount: number;
    hasOffsetSource: boolean;
    hasFilletFirst: boolean;
    awaitingCopyBasePoint: boolean;
    placingCustomQrPos: boolean;
    measurePointCount: number;
  }
): string {
  if (state.placingCustomQrPos) {
    return "QR位置指定: キャンバス上でQRコードを配置する基準点を左クリック / 右クリックまたはEscでキャンセル";
  }
  if (state.awaitingCopyBasePoint) {
    return "基準点コピー: 選択要素のコピー基準点を左クリック / 右クリックまたはEscでキャンセル";
  }
  if (tool === "pasteBase") {
    return "基準点貼付: 貼り付け先の座標を左クリック（連続貼付可） / 右クリックまたはEscで終了";
  }

  const def = CAD_TOOL_DEFINITIONS.find((d) => d.id === tool);
  if (!def) return "";

  if (tool === "offset") {
    return state.hasOffsetSource && def.guideStep1
      ? def.guideStep1
      : def.guideIdle;
  }
  if (tool === "fillet") {
    return state.hasFilletFirst && def.guideStep1
      ? def.guideStep1
      : def.guideIdle;
  }
  if (tool === "measure") {
    return state.measurePointCount === 1 && def.guideStep1
      ? def.guideStep1
      : def.guideIdle;
  }

  if (state.draftPointCount >= 2 && def.guideStep2) {
    return def.guideStep2;
  }
  if (state.draftPointCount >= 1 && def.guideStep1) {
    return def.guideStep1;
  }
  return def.guideIdle;
}
