import type {
  ArcSubMode,
  ArraySubMode,
  CircleSubMode,
  RectSubMode,
} from "./operations";

export type CadTool =
  | "select"
  | "line"
  | "polyline"
  | "rect"
  | "circle"
  | "arc"
  | "polygon"
  | "gridAxis"
  | "move"
  | "copy"
  | "offset"
  | "trim"
  | "extend"
  | "fillet"
  | "chamfer"
  | "mirror"
  | "array"
  | "explode"
  | "join"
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
  aliases: readonly string[];
  guideIdle: string;
  guideStep1?: string;
  guideStep2?: string;
  manualSummary: string;
}

export interface CadCommandAliasEntry {
  alias: string;
  label: string;
  target: Exclude<CadTool, "pasteBase"> | "ZOOM_FIT";
  description: string;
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
    aliases: ["V", "SEL"],
    guideIdle:
      "選択 [V]: 左クリックで選択（文字はダブルクリックまたはF2で編集） / 左→右ドラッグ=窓選択(青) / 右→左ドラッグ=交差選択(緑破線) / F3:スナップ F8:直交",
    manualSummary:
      "図形を左クリックして選択します。空領域を左から右へドラッグすると枠内の図形のみ（窓選択）、右から左へドラッグすると枠に触れた図形も含めて（交差選択）選択します。文字はダブルクリックまたはF2キーで編集します。",
  },
  {
    id: "line",
    label: "線分",
    shortLabel: "線分",
    category: "基本作図",
    shortcut: "L",
    aliases: ["L", "LINE"],
    guideIdle:
      "線分 [L]: 始点を左クリック → 終点を左クリック（F3:スナップ / F8またはShift:直交 / 右クリックかEscで終了）",
    guideStep1:
      "線分 [始点確定済]: 終点を左クリック または 距離(mm)/角度(°)を入力し Tab:距離⇄角度切替 → Enterで確定 / Escか右クリックでキャンセル",
    manualSummary:
      "始点と終点を順にクリックして線分を作図します。始点指定後はカーソル横に距離(mm)と角度(度)の入力欄が表示され、Tabキーで切替と固定ができます。作図後は選択モードに戻り、Enterキーで直前のコマンドを再実行します。",
  },
  {
    id: "polyline",
    label: "ポリライン",
    shortLabel: "ポリライン",
    category: "基本作図",
    shortcut: "PL",
    aliases: ["PL", "P"],
    guideIdle:
      "ポリライン [PL]: 頂点を順に左クリックして連続線を作図（F3:スナップ / F8:直交 / 右クリックかEscで終了）",
    guideStep1:
      "ポリライン [作図中]: 次の頂点を左クリック（Tab:距離/角度切替 → Enterで頂点確定 / 2点以上で右クリックかEscを押すと完了）",
    manualSummary:
      "頂点を順にクリックして連続する折れ線を作図します。2点以上指定したあとに右クリック、Enterキー、またはEscキーで確定します。",
  },
  {
    id: "rect",
    label: "矩形",
    shortLabel: "矩形",
    category: "基本作図",
    shortcut: "REC",
    aliases: ["REC", "R"],
    guideIdle:
      "矩形 [REC]: 下部バーで「2点指定」または「回転矩形」を選択し、1点目を左クリック（F3:スナップ / 右クリックかEscで終了）",
    guideStep1:
      "矩形 [始点確定済]: 対角点を左クリック（回転矩形の場合は底辺終点 → 高さ方向を指定） / Escか右クリックでキャンセル",
    guideStep2:
      "矩形 [回転矩形 底辺確定済]: 底辺に直交する高さ位置を左クリックして確定 / Escか右クリックでキャンセル",
    manualSummary:
      "下部バーで2点指定または回転矩形を選び、頂点を順にクリックして矩形を作図します。",
  },
  {
    id: "circle",
    label: "円",
    shortLabel: "円",
    category: "基本作図",
    shortcut: "C",
    aliases: ["C", "CI"],
    guideIdle:
      "円 [C]: 下部バーで作図方式（中心と半径 / 中心と直径 / 2点直径 / 3点通過 / 2接線と半径 / 3接線）を選択して作図",
    guideStep1:
      "円 [基準確定済]: 半径(mm)や円周点を指定して確定（3点通過は2点目 → 3点目をクリック） / Escか右クリックでキャンセル",
    guideStep2:
      "円 [2点確定済]: 3点目の通過位置を左クリックして外接円を確定 / Escか右クリックでキャンセル",
    manualSummary:
      "下部バーで6方式（中心と半径、中心と直径、2点直径、3点通過、2接線と半径、3接線）を選び、画面上で点または線分を指定して円を作図します。",
  },
  {
    id: "arc",
    label: "円弧",
    shortLabel: "円弧",
    category: "基本作図",
    shortcut: "A",
    aliases: ["A", "ARC"],
    guideIdle:
      "円弧 [A]: 下部バーで作図方式（3点通過 / 始点と中心と終点 / 始点と終点と半径）を選択し、1点目を左クリック",
    guideStep1:
      "円弧 [1点目確定]: 2点目（通過点 / 中心点 / 終点）を左クリック / Escでキャンセル",
    guideStep2:
      "円弧 [2点目確定]: 3点目（終点または膨らみ方向）を左クリックして円弧を確定 / Escか右クリックでキャンセル",
    manualSummary:
      "下部バーで3方式（3点通過、始点と中心と終点、始点と終点と半径）を選び、3点を順にクリックして円弧を作図します。",
  },
  {
    id: "polygon",
    label: "多角形",
    shortLabel: "多角形",
    category: "基本作図",
    shortcut: "G",
    aliases: ["G", "POL"],
    guideIdle:
      "多角形 [G]: 下部バーで角数と内接/外接を指定し、中心点を左クリック → 半径位置を左クリック",
    guideStep1:
      "多角形 [中心確定済]: 半径(mm)を入力してEnter または クリック（Tab:距離/角度切替） / Escでキャンセル",
    manualSummary:
      "下部バーで角数（3から24）と内接または外接を指定し、中心点と半径位置をクリックして正多角形を作図します。",
  },
  {
    id: "gridAxis",
    label: "通り芯",
    shortLabel: "通り芯",
    category: "基本作図",
    shortcut: "X",
    aliases: ["X", "AX"],
    guideIdle:
      "通り芯 [X]: 下部バーで記号(X1/Y1等)を確認し、記号側の始点を左クリック → 終点を左クリック",
    guideStep1:
      "通り芯 [始点確定済]: 終点を左クリック（F8またはShift:直交 / Tab:距離/角度切替 → Enter可） / Escでキャンセル",
    manualSummary:
      "下部バーで通り芯記号を指定し、始点と終点をクリックして一点鎖線の通り芯と丸ラベルを配置します。",
  },
  {
    id: "move",
    label: "移動",
    shortLabel: "移動",
    category: "編集加工",
    shortcut: "M",
    aliases: ["M", "MOVE"],
    guideIdle:
      "移動 [M]: 選択図形の移動基準点を左クリック（未選択時は図形をクリックまたは窓/交差ドラッグで選択）",
    guideStep1:
      "移動 [基準点確定済]: 移動先を左クリック または 距離(mm)/角度(°)を入力（Tab:距離⇄角度切替 → Enterで確定） / Escでキャンセル",
    manualSummary:
      "図形を選択し、基準点と移動先をクリックして図形を移動します。基準点指定後は距離(mm)と角度(度)の数値入力にも対応します。",
  },
  {
    id: "copy",
    label: "複写",
    shortLabel: "複写",
    category: "編集加工",
    shortcut: "CO",
    aliases: ["CO", "CP"],
    guideIdle:
      "複写 [CO]: 選択図形の複写基準点を左クリック（未選択時は図形をクリックまたは窓/交差ドラッグで選択）",
    guideStep1:
      "複写 [基準点確定済]: 複写先を左クリック（または Tab:距離/角度切替 → Enter）で確定し選択へ復帰 / Escでキャンセル",
    manualSummary:
      "図形を選択し、基準点と複写先をクリックして図形を複製します。完了後は選択モードに戻り、Enterキーで再実行します。",
  },
  {
    id: "offset",
    label: "オフセット",
    shortLabel: "オフセット",
    category: "編集加工",
    shortcut: "O",
    aliases: ["O", "OFF"],
    guideIdle:
      "オフセット [O]: 下部バーで距離(mm)を指定し、元の図形（線分 / ポリライン / 矩形 / 円 / 円弧）を左クリック",
    guideStep1:
      "オフセット [元図形選択済]: 平行複写する側（内側/外側/左右）を左クリックまたは距離を入力してEnter / Escでキャンセル",
    manualSummary:
      "下部バーで距離(mm)を指定し、元図形と複写方向をクリックして線分、ポリライン、矩形、円、円弧の平行複写を作成します。",
  },
  {
    id: "trim",
    label: "トリム",
    shortLabel: "トリム",
    category: "編集加工",
    shortcut: "TR",
    aliases: ["TR", "T"],
    guideIdle:
      "トリム [TR]: 交差している線分の「切り取りたい区間」を左クリック（選択図形がある場合は選択図形を境界として使用）",
    manualSummary:
      "交差している線分の不要区間をクリックして切断します。事前に図形を選択しておくと、選択図形を境界として使用します。",
  },
  {
    id: "extend",
    label: "延長",
    shortLabel: "延長",
    category: "編集加工",
    shortcut: "EX",
    aliases: ["EX", "EXT"],
    guideIdle:
      "延長 [EX]: 延長したい線分の端点近くを左クリック（選択図形がある場合は選択図形を境界として使用） / 右クリックかEscで終了",
    manualSummary:
      "延長したい線分の端点近くをクリックして手前の交点まで延長します。事前に図形を選択しておくと、選択図形を境界として使用します。",
  },
  {
    id: "fillet",
    label: "フィレット",
    shortLabel: "フィレット",
    category: "編集加工",
    shortcut: "FL",
    aliases: ["FL", "FIL"],
    guideIdle:
      "フィレット [FL]: 下部バーで半径R(mm)を指定（R=0で角結び）し、1本目の線分を左クリック",
    guideStep1:
      "フィレット [1本目選択済]: 接続する2本目の線分を左クリック / Escか右クリックでキャンセル",
    manualSummary:
      "下部バーで半径R(mm)を指定し、2本の線分を順にクリックして円弧で接続します。R=0を指定するとコーナーで角結びします。",
  },
  {
    id: "chamfer",
    label: "面取り",
    shortLabel: "面取り",
    category: "編集加工",
    shortcut: "CHA",
    aliases: ["CHA", "CH"],
    guideIdle:
      "面取り [CHA]: 下部バーで面取り距離C1とC2(mm)を指定し、1本目の線分を左クリック",
    guideStep1:
      "面取り [1本目選択済]: 接続する2本目の線分を左クリック / Escか右クリックでキャンセル",
    manualSummary:
      "下部バーで面取り距離C1とC2(mm)を指定し、2本の線分を順にクリックして斜線で接続します。距離0の場合は角結びします。",
  },
  {
    id: "mirror",
    label: "ミラー",
    shortLabel: "ミラー",
    category: "編集加工",
    shortcut: "MI",
    aliases: ["MI", "MIR"],
    guideIdle:
      "ミラー [MI]: 対称軸の1点目を左クリック → 2点目を左クリックして選択図形を鏡像反転（下部バーで元図形を残す切替可）",
    guideStep1:
      "ミラー [軸1点目確定]: 対称軸の2点目を左クリックして鏡像を確定（F8またはShiftで水平垂直軸固定） / Escでキャンセル",
    manualSummary:
      "図形を選択し、対称軸の2点をクリックして鏡像反転します。下部バーで元図形を残すかどうかを切り替えられます。",
  },
  {
    id: "array",
    label: "配列複写",
    shortLabel: "配列",
    category: "編集加工",
    shortcut: "AR",
    aliases: ["AR", "ARR"],
    guideIdle:
      "配列複写 [AR]: 下部バーで矩形配列（行数/列数/間隔）または円形配列（個数/角度 → 中心点クリック）を指定して複写",
    manualSummary:
      "図形を選択し、下部バーで矩形配列（行数、列数、間隔）または円形配列（個数、角度、中心点）を指定して複写します。",
  },
  {
    id: "explode",
    label: "分解",
    shortLabel: "分解",
    category: "編集加工",
    shortcut: "XP",
    aliases: ["XP", "EXP"],
    guideIdle:
      "分解 [XP]: 分解したい矩形やポリラインや正多角形を左クリック（選択済みの状態で起動すると分解）",
    manualSummary:
      "矩形、ポリライン、正多角形をクリックして個別の線分要素へ分解します。",
  },
  {
    id: "join",
    label: "結合",
    shortLabel: "結合",
    category: "編集加工",
    shortcut: "J",
    aliases: ["J", "JOIN"],
    guideIdle:
      "結合 [J]: 端点が一致する複数の線分を選択し、下部バーの「結合実行」を押すか線分を追加クリック（選択済み起動で結合）",
    manualSummary:
      "端点が一致する複数の線分や開いたポリラインを選択し、結合実行ボタンまたは追加クリックで1つのポリラインに連結します。",
  },
  {
    id: "envelope",
    label: "包絡処理",
    shortLabel: "包絡",
    category: "編集加工",
    shortcut: "E",
    aliases: ["E", "ENV"],
    guideIdle:
      "包絡処理 [E]: 交差する平行壁線（4本以上）を選択してから包絡ボタンまたはキャンバスを左クリック",
    manualSummary:
      "交差する平行壁線（4本以上）を選択し、包絡実行またはキャンバスクリックで内部の交差線を中抜きします。",
  },
  {
    id: "dimension",
    label: "寸法線",
    shortLabel: "寸法線",
    category: "寸法と注記",
    shortcut: "D",
    aliases: ["D", "DIM"],
    guideIdle:
      "寸法線 [D]: 下部バーで種別（水平/垂直/平行）を選び、①計測始点 → ②計測終点 → ③引き出し位置を左クリック",
    guideStep1:
      "寸法線 [1/2 始点確定]: 計測終点を左クリック（Tab:距離/角度切替可） / Escか右クリックでキャンセル",
    guideStep2:
      "寸法線 [2/2 終点確定]: 寸法線の引き出し位置を左クリックして確定",
    manualSummary:
      "下部バーで種別（水平、垂直、平行）を選び、始点、終点、引き出し位置の3点をクリックして寸法線を配置します。",
  },
  {
    id: "leader",
    label: "引出線",
    shortLabel: "引出線",
    category: "寸法と注記",
    shortcut: "K",
    aliases: ["K", "LE"],
    guideIdle:
      "引出線 [K]: 下部バーで注記文字を入力し、①矢印先端 → ②折れ点 → ③文字終端を左クリック",
    guideStep1:
      "引出線 [1/2 矢印先端確定]: 折れ点位置を左クリック / Escか右クリックでキャンセル",
    guideStep2:
      "引出線 [2/2 折れ点確定]: 水平棚線の終端を左クリックして注記を確定",
    manualSummary:
      "下部バーで注記文字を入力し、矢印先端、折れ点、棚線終端の3点をクリックして引出線を配置します。",
  },
  {
    id: "cloud",
    label: "雲マーク",
    shortLabel: "雲マーク",
    category: "寸法と注記",
    shortcut: "U",
    aliases: ["U", "REV"],
    guideIdle:
      "雲マーク [U]: 囲みたい範囲の始点角を左クリック → 対角を左クリック / 右クリックかEscで終了",
    guideStep1:
      "雲マーク [始点確定済]: 対角位置を左クリック（Tab:距離/角度切替可） / Escか右クリックでキャンセル",
    manualSummary:
      "始点角と対角の2点をクリックして連続円弧の雲マークを作図します。",
  },
  {
    id: "hatch",
    label: "ハッチング",
    shortLabel: "ハッチ",
    category: "寸法と注記",
    shortcut: "H",
    aliases: ["H", "BH"],
    guideIdle:
      "ハッチング [H]: 下部バーでパターンを選択し、領域の始点角を左クリック → 対角を左クリック",
    guideStep1:
      "ハッチング [始点確定済]: 対角位置を左クリック（Tab:距離/角度切替可） / Escか右クリックでキャンセル",
    manualSummary:
      "下部バーでパターンを選び、始点角と対角の2点をクリックして矩形領域へハッチングを配置します。",
  },
  {
    id: "text",
    label: "文字配置",
    shortLabel: "文字",
    category: "寸法と注記",
    shortcut: "TX",
    aliases: ["TX", "MT", "TEXT"],
    guideIdle:
      "文字配置 [TX]: キャンバス上の配置位置を左クリックして直接文字を入力（既存文字のクリックで再編集 / Enterで確定 / Shift+Enterで改行）",
    manualSummary:
      "キャンバス上の配置位置をクリックして文字を入力します。書式バーでフォント、文字高さ、色、太字、斜体、下線、取消線、位置揃え、回転角度を設定できます。",
  },
  {
    id: "measure",
    label: "距離計測",
    shortLabel: "計測",
    category: "選択と計測",
    shortcut: "Q",
    aliases: ["Q", "DI"],
    guideIdle:
      "距離計測 [Q]: 1点目を左クリック → 2点目を左クリック（直線距離とΔXとΔYを表示 / 右クリックかEscでクリア）",
    guideStep1:
      "距離計測 [1点目確定]: 2点目を左クリックして距離とΔX/ΔYを計測",
    manualSummary:
      "2点を順にクリックして直線距離(mm)、ΔX、ΔYを計測します。図面データは変更されません。",
  },
] as const;

export const CAD_COMMAND_ALIASES: readonly CadCommandAliasEntry[] = [
  { alias: "L", label: "線分", target: "line", description: "2点指定または距離と角度ダイナミック入力による線分作図" },
  { alias: "PL", label: "ポリライン", target: "polyline", description: "複数頂点の連続線（折れ線）作図" },
  { alias: "REC", label: "矩形", target: "rect", description: "対角2点指定または回転矩形の作図" },
  { alias: "C", label: "円", target: "circle", description: "中心と半径/直径/2点/3点/2接線と半径/3接線による円作図" },
  { alias: "A", label: "円弧", target: "arc", description: "3点通過/始点と中心と終点/始点と終点と半径による円弧作図" },
  { alias: "G", label: "多角形", target: "polygon", description: "角数と内接/外接を指定する正多角形作図" },
  { alias: "O", label: "オフセット", target: "offset", description: "指定距離（mm）の平行複写（複線）作成" },
  { alias: "TR", label: "トリム", target: "trim", description: "交差図形を境界とした不要区間切断" },
  { alias: "EX", label: "延長", target: "extend", description: "境界図形までの線分端点延長" },
  { alias: "FL", label: "フィレット", target: "fillet", description: "2線分のコーナー丸め（R=0で角結び）" },
  { alias: "CHA", label: "面取り", target: "chamfer", description: "2線分のコーナー直線面取り（C付け）" },
  { alias: "MI", label: "ミラー", target: "mirror", description: "2点対称軸による選択図形の鏡像反転" },
  { alias: "AR", label: "配列複写", target: "array", description: "矩形配列または円形配列による一括複写" },
  { alias: "XP", label: "分解", target: "explode", description: "矩形やポリラインや多角形を個別線分へ分解" },
  { alias: "J", label: "結合", target: "join", description: "接続する複数線分をポリラインへ結合" },
  { alias: "TX", label: "文字配置", target: "text", description: "キャンバス上でのインライン文字入力と書式編集" },
  { alias: "M", label: "移動", target: "move", description: "選択図形の基準点→目的点移動（距離と角度指定可）" },
  { alias: "CO", label: "複写", target: "copy", description: "選択図形の基準点→目的点複写" },
  { alias: "F", label: "全体表示", target: "ZOOM_FIT", description: "Fキー（またはZ→Enter）で図面全体を画面に収めます" },
  { alias: "Z", label: "全体表示", target: "ZOOM_FIT", description: "Z→Enterで図面枠または全図形を画面に収めます" },
] as const;

export function resolveCommandAlias(
  rawInput: string
): Exclude<CadTool, "pasteBase"> | "ZOOM_FIT" | null {
  const cleaned = rawInput.trim().toUpperCase();
  if (!cleaned) return null;
  if (cleaned === "F" || cleaned === "Z" || cleaned === "ZE" || cleaned === "ZOOM") {
    return "ZOOM_FIT";
  }
  const primary = CAD_COMMAND_ALIASES.find((a) => a.alias === cleaned);
  if (primary) return primary.target;

  for (const def of CAD_TOOL_DEFINITIONS) {
    if (def.shortcut.toUpperCase() === cleaned || def.aliases.includes(cleaned)) {
      return def.id;
    }
  }
  return null;
}

export const CAD_GLOBAL_SHORTCUTS = [
  {
    keys: "左クリック",
    scope: "PCマウス",
    action: "作図点の確定（始点→終点） / 図形の単体選択",
  },
  {
    keys: "文字のダブルクリック / F2",
    scope: "文字編集",
    action: "既存の文字要素をその場でインライン再編集（書式バー表示）",
  },
  {
    keys: "空領域ドラッグ（左 → 右）",
    scope: "選択モード",
    action: "窓選択（青色実線枠：枠内に完全に含まれる図形のみ選択）",
  },
  {
    keys: "空領域ドラッグ（右 → 左）",
    scope: "選択モード",
    action: "交差選択（緑色破線枠：枠内に含まれるか枠線に触れている図形を選択）",
  },
  {
    keys: "Shift + 左クリック",
    scope: "選択モード",
    action: "選択対象への追加 / 選択済み図形の個別解除",
  },
  {
    keys: "Tab（作図中）",
    scope: "ダイナミック入力",
    action: "カーソル横の「距離（mm）」⇄「角度（°）」入力欄のフォーカス切替と数値ロック",
  },
  {
    keys: "F3",
    scope: "作図補助",
    action: "オブジェクトスナップ（端点□ / 中点△ / 交点× / 中心○ / 垂線∟ / 最近接◇）の ON / OFF 切替",
  },
  {
    keys: "F8（または Shift 押下中）",
    scope: "作図補助",
    action: "直交モード（0° / 90° / 180° / 270° 固定）の ON / OFF トグル（Shiftは一時直交）",
  },
  {
    keys: "マウスホイール上下",
    scope: "キャンバス限定",
    action: "カーソル位置を中心にしたズームイン / ズームアウト",
  },
  {
    keys: "ホイール押し込みドラッグ",
    scope: "PCマウス",
    action: "キャンバスのパン（画面平行移動 / Space + 左ドラッグも可）",
  },
  {
    keys: "F（またはホイールダブルクリック / Z → Enter）",
    scope: "全体表示",
    action: "図面全体を画面に収める倍率へ変更",
  },
  {
    keys: "Enter / Space（選択モード待機時）",
    scope: "コマンド再実行",
    action: "選択モード待機時にEnterまたはSpaceを押すと、直前に使用したコマンドを再実行します。",
  },
  {
    keys: "右クリック / Esc",
    scope: "共通",
    action: "ダイナミック入力ロックと始点のキャンセル / ポリライン確定 / 選択解除 / 選択モード復帰",
  },
  {
    keys: "右ドラッグ（12px以上）",
    scope: "モード切替",
    action: "8方向メニューを表示して全体表示、複写、移動、消去、線分、計測、選択、トリムへ切り替え（中心10px未満に戻して離すとキャンセル）",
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
    keys: "/ または英字キー入力 + Enter",
    scope: "コマンド入力",
    action: "下端コマンド欄でのエイリアス実行（L, PL, REC, C, A, G, O, TR, EX, FL, CHA, MI, AR, XP, J, TX, M, CO, Z）",
  },
  {
    keys: "2本指ピンチ / 2本指ドラッグ / 2本指タップ",
    scope: "タブレット（キャンバス限定）",
    action: "2本指中心基準のズームとパン（UI等倍維持）およびクイック Undo",
  },
] as const;

export function resolveToolStatusGuide(
  tool: CadTool,
  state: {
    draftPointCount: number;
    hasOffsetSource: boolean;
    hasFilletFirst: boolean;
    hasChamferFirst?: boolean;
    awaitingCopyBasePoint: boolean;
    placingCustomQrPos: boolean;
    measurePointCount: number;
    selectedCount?: number;
    lastTool?: Exclude<CadTool, "select" | "pasteBase"> | null;
    circleSubMode?: CircleSubMode;
    arcSubMode?: ArcSubMode;
    rectSubMode?: RectSubMode;
    arraySubMode?: ArraySubMode;
    tangentPickCount?: number;
    inlineTextEditing?: boolean;
  }
): string {
  if (state.inlineTextEditing) {
    return "文字編集: 直接文字を入力し Enter（または✓ボタンや枠外クリック）で確定 / Shift+Enter:改行 / Escでキャンセル";
  }
  if (state.placingCustomQrPos) {
    return "QR位置指定: キャンバス上でQRコードを配置する基準点を左クリック / 右クリックかEscでキャンセル";
  }
  if (state.awaitingCopyBasePoint) {
    return "基準点コピー: 選択要素のコピー基準点を左クリック / 右クリックかEscでキャンセル";
  }
  if (tool === "pasteBase") {
    return "基準点貼付: 貼り付け先の座標を左クリック / 右クリックかEscでキャンセル";
  }

  const def = CAD_TOOL_DEFINITIONS.find((d) => d.id === tool);
  if (!def) return "";

  if (tool === "select" && state.lastTool) {
    const lastDef = CAD_TOOL_DEFINITIONS.find((d) => d.id === state.lastTool);
    if (lastDef) {
      return `選択 [V]: Enterで直前コマンド再実行（${lastDef.label} [${lastDef.shortcut}]） / 文字ダブルクリックで再編集 / 左→右=窓選択 / 右→左=交差選択`;
    }
  }

  if (
    (tool === "move" ||
      tool === "copy" ||
      tool === "mirror" ||
      tool === "array") &&
    (state.selectedCount ?? 0) === 0
  ) {
    return `${def.label} [${def.shortcut}]: 対象図形を左クリックまたはドラッグ（左→右:窓 / 右→左:交差）で選択してください / Escで終了`;
  }

  if (tool === "circle" && state.circleSubMode) {
    const tCount = state.tangentPickCount ?? 0;
    if (state.circleSubMode === "ttr") {
      return tCount === 0
        ? "円 [2接線と半径]: 下部バーで半径R(mm)を指定し、接する1本目の線分を左クリック"
        : "円 [2接線と半径 1本目選択済]: 接する2本目の線分（円を置きたい側）を左クリック / Escでキャンセル";
    }
    if (state.circleSubMode === "ttt") {
      if (tCount === 0) {
        return "円 [3接線]: 接する1本目の線分を左クリック";
      }
      if (tCount === 1) {
        return "円 [3接線 1/3選択済]: 接する2本目の線分を左クリック / Escでキャンセル";
      }
      return "円 [3接線 2/3選択済]: 接する3本目の線分を左クリックして確定 / Escでキャンセル";
    }
    if (state.circleSubMode === "center_diameter") {
      return state.draftPointCount === 0
        ? "円 [中心と直径]: 中心点を左クリック"
        : "円 [中心確定済]: 直径(mm)を入力してEnter または 半径位置を左クリック";
    }
    if (state.circleSubMode === "two_point") {
      return state.draftPointCount === 0
        ? "円 [2点直径]: 直径の1端点を左クリック"
        : "円 [1点目確定済]: 直径の反対側の端点を左クリック";
    }
    if (state.circleSubMode === "three_point") {
      if (state.draftPointCount === 0) return "円 [3点通過]: 円周上の1点目を左クリック";
      if (state.draftPointCount === 1) return "円 [3点通過 1/3]: 円周上の2点目を左クリック";
      return "円 [3点通過 2/3]: 円周上の3点目を左クリックして確定";
    }
  }

  if (tool === "arc" && state.arcSubMode) {
    if (state.arcSubMode === "three_point") {
      if (state.draftPointCount === 0) return "円弧 [3点通過]: 始点を左クリック";
      if (state.draftPointCount === 1) return "円弧 [3点通過 1/3]: 円弧上の通過点を左クリック";
      return "円弧 [3点通過 2/3]: 終点を左クリックして確定";
    }
    if (state.arcSubMode === "start_center_end") {
      if (state.draftPointCount === 0) return "円弧 [始点と中心と終点]: 円弧の始点を左クリック";
      if (state.draftPointCount === 1) return "円弧 [始点確定]: 中心点を左クリック";
      return "円弧 [中心確定]: 反時計回りの終点方向を左クリックして確定";
    }
    if (state.arcSubMode === "start_end_radius") {
      if (state.draftPointCount === 0) return "円弧 [始点と終点と半径]: 下部バーで半径R(mm)を確認し、始点を左クリック";
      if (state.draftPointCount === 1) return "円弧 [始点確定]: 終点を左クリック";
      return "円弧 [弦確定]: 円弧を膨らませる側を左クリックして確定";
    }
  }

  if (tool === "rect" && state.rectSubMode === "rotated") {
    if (state.draftPointCount === 0) return "矩形 [回転矩形]: 底辺の始点を左クリック";
    if (state.draftPointCount === 1) return "矩形 [回転矩形 1/3]: 底辺の終点を左クリック（角度と幅を決定）";
    return "矩形 [回転矩形 2/3]: 底辺に直交する高さ位置を左クリックして確定";
  }

  if (tool === "array" && state.arraySubMode === "polar") {
    return "配列複写 [円形配列]: 下部バーで個数と角度を指定し、回転の中心点をキャンバス上で左クリック";
  }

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
  if (tool === "chamfer") {
    return state.hasChamferFirst && def.guideStep1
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

export type CadToolbarCategoryId = "draw" | "edit" | "annotate";

export interface CadToolbarCategoryGroup {
  id: CadToolbarCategoryId;
  label: string;
  defaultTool: Exclude<CadTool, "pasteBase">;
  tools: readonly Exclude<CadTool, "pasteBase">[];
}

export const CAD_TOOLBAR_CATEGORY_GROUPS: readonly CadToolbarCategoryGroup[] = [
  {
    id: "draw",
    label: "作図",
    defaultTool: "line",
    tools: ["line", "polyline", "rect", "circle", "arc", "polygon", "gridAxis"],
  },
  {
    id: "edit",
    label: "編集",
    defaultTool: "move",
    tools: [
      "move",
      "copy",
      "offset",
      "trim",
      "extend",
      "fillet",
      "chamfer",
      "mirror",
      "array",
      "explode",
      "join",
      "envelope",
    ],
  },
  {
    id: "annotate",
    label: "注釈",
    defaultTool: "text",
    tools: ["text", "dimension", "leader", "cloud", "hatch"],
  },
] as const;

export function getToolbarCategoryForTool(
  tool: CadTool
): CadToolbarCategoryId | null {
  for (const group of CAD_TOOLBAR_CATEGORY_GROUPS) {
    if (group.tools.includes(tool as Exclude<CadTool, "pasteBase">)) {
      return group.id;
    }
  }
  return null;
}
