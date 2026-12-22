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
      "選択 [V]: 左クリックで選択 / 左→右ドラッグ=窓選択(青) / 右→左ドラッグ=交差選択(緑破線) / Shift=追加解除 / F3:スナップ F8:直交",
    manualSummary:
      "図形のクリック選択に加え、空領域から左→右ドラッグで窓選択（青色実線枠・完全包含のみ）、右→左ドラッグで交差選択（緑色破線枠・接触図形を含む）を行えます。Shift併用で選択追加・解除が可能です。",
  },
  {
    id: "line",
    label: "線分",
    shortLabel: "線分",
    category: "基本作図",
    shortcut: "L",
    aliases: ["L", "LINE"],
    guideIdle:
      "線分 [L]: 始点を左クリック → 終点を左クリック（F3:スナップ / F8・Shift:直交 / 右クリック・Escで終了）",
    guideStep1:
      "線分 [始点確定済]: 終点を左クリック または 距離(mm)/角度(°)を入力し Tab:距離⇄角度切替 → Enterで確定 / Esc・右クリックでキャンセル",
    manualSummary:
      "始点確定後、カーソル横に距離（mm）と角度（°）のダイナミック入力が表示されます。Tabキーで距離と角度を切り替えてロックでき、1本作図完了後は自動的に「選択」モードへ復帰します（待機時のEnterで即再実行）。",
  },
  {
    id: "polyline",
    label: "ポリライン",
    shortLabel: "ポリライン",
    category: "基本作図",
    shortcut: "PL",
    aliases: ["PL", "P"],
    guideIdle:
      "ポリライン [PL]: 頂点を順に左クリックして連続線を作図（F3:スナップ / F8:直交 / 右クリック・Escで終了）",
    guideStep1:
      "ポリライン [作図中]: 次の頂点を左クリック（Tab:距離/角度切替 → Enterで頂点確定 / 2点以上で右クリック・Escを押すと完了）",
    manualSummary:
      "複数の頂点を連続指定して折れ線を作図します。2点以上指定後に右クリック・Enter・Escで確定すると、自動的に「選択」モードへ復帰します。",
  },
  {
    id: "rect",
    label: "矩形",
    shortLabel: "矩形",
    category: "基本作図",
    shortcut: "REC",
    aliases: ["REC", "R"],
    guideIdle:
      "矩形 [REC]: 1つ目の角を左クリック → 対角の角を左クリック（F3:スナップ / 右クリック・Escで終了）",
    guideStep1:
      "矩形 [始点確定済]: 対角点を左クリック（Tab:対角距離/角度切替 または @幅,高 + Enter） / Esc・右クリックでキャンセル",
    manualSummary:
      "対角の2点を指定して矩形を作図します。ダイナミック入力（対角距離・角度）または @幅,高さ 形式の相対座標入力に対応しています。",
  },
  {
    id: "circle",
    label: "円",
    shortLabel: "円",
    category: "基本作図",
    shortcut: "C",
    aliases: ["C", "CI"],
    guideIdle:
      "円 [C]: 中心点を左クリック → 半径位置を左クリック（F3:スナップ / 右クリック・Escで終了）",
    guideStep1:
      "円 [中心確定済]: 半径(mm)を入力してEnter または 円周位置を左クリック（Tab:半径/角度切替） / Esc・右クリックでキャンセル",
    manualSummary:
      "中心点指定後、ダイナミック入力欄に半径（mm）を入力してEnter、または円周位置を左クリックして円を作図します。",
  },
  {
    id: "arc",
    label: "円弧",
    shortLabel: "円弧",
    category: "基本作図",
    shortcut: "A",
    aliases: ["A", "ARC"],
    guideIdle:
      "円弧 [A]: ①中心点を左クリック → ②始点を左クリック → ③終点方向を左クリック / 右クリック・Escで終了",
    guideStep1:
      "円弧 [1/2 中心確定]: 円弧の始点（半径位置）を左クリック（Tab:距離/角度切替 → Enter可） / Escでキャンセル",
    guideStep2:
      "円弧 [2/2 始点確定]: 円弧の終点方向を左クリックして確定 / Esc・右クリックでキャンセル",
    manualSummary:
      "中心点 → 始点 → 終点方向の3点指定で建具軌跡などの円弧を作図します。",
  },
  {
    id: "polygon",
    label: "多角形",
    shortLabel: "多角形",
    category: "基本作図",
    shortcut: "G",
    aliases: ["G", "POL"],
    guideIdle:
      "多角形 [G]: 上部バーで角数を指定し、中心点を左クリック → 外接半径位置を左クリック",
    guideStep1:
      "多角形 [中心確定済]: 外接半径(mm)を入力してEnter または クリック（Tab:距離/角度切替） / Escでキャンセル",
    manualSummary:
      "角数（3〜24角形）を指定し、中心点と外接円半径の2点指定で正多角形を作図します。",
  },
  {
    id: "gridAxis",
    label: "通り芯",
    shortLabel: "通り芯",
    category: "基本作図",
    shortcut: "X",
    aliases: ["X", "AX"],
    guideIdle:
      "通り芯 [X]: 上部バーで記号(X1/Y1等)を確認し、記号側の始点を左クリック → 終点を左クリック",
    guideStep1:
      "通り芯 [始点確定済]: 終点を左クリック（F8・Shift:直交 / Tab:距離/角度切替 → Enter可） / Escでキャンセル",
    manualSummary:
      "一点鎖線の基準通り芯と丸番号ラベルを一括配置します。通り芯同士の交点は優先スナップ対象になります。",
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
      "選択した図形を基準点から目的点へ移動します。基準点指定後はダイナミック入力（距離・角度・Tab切替）で正確な数値移動が行えます。",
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
      "選択した図形を基準点から指定位置へ複写し、完了後は「選択」モードへ戻ります（待機時のEnterで連続再実行可能）。",
  },
  {
    id: "offset",
    label: "オフセット",
    shortLabel: "オフセット",
    category: "編集加工",
    shortcut: "O",
    aliases: ["O", "OFF"],
    guideIdle:
      "オフセット [O]: 上部バーで距離(mm)を指定し、元の図形（線分・矩形・円）を左クリック",
    guideStep1:
      "オフセット [元図形選択済]: 平行複写する側（内側/外側/左右）を左クリック / Esc・右クリックでキャンセル",
    manualSummary:
      "指定した距離（mm）だけ離れた位置に線分・矩形・円の平行複写を生成します。壁厚や逃げ墨の作成に最適です。",
  },
  {
    id: "trim",
    label: "トリム",
    shortLabel: "トリム",
    category: "編集加工",
    shortcut: "TR",
    aliases: ["TR", "T"],
    guideIdle:
      "トリム [TR]: 他の線と交差している線分の「切り取りたい区間」を左クリック / 右クリック・Escで終了",
    manualSummary:
      "交差線分を境界として、クリックした側の不要区間を自動切断します。",
  },
  {
    id: "fillet",
    label: "フィレット",
    shortLabel: "フィレット",
    category: "編集加工",
    shortcut: "FL",
    aliases: ["FL", "FIL"],
    guideIdle:
      "フィレット [FL]: 上部バーで半径R(mm)を指定（R=0で角結び）し、1本目の線分を左クリック",
    guideStep1:
      "フィレット [1本目選択済]: 接続する2本目の線分を左クリック / Esc・右クリックでキャンセル",
    manualSummary:
      "2本の線分の交差角を指定半径Rで丸めます。半径R=0を指定するとコーナー伸縮（角結び）として動作します。",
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
      "十字やT字に交差する躯体壁線の内部交差線を一括で中抜き整理します。",
  },
  {
    id: "dimension",
    label: "寸法線",
    shortLabel: "寸法線",
    category: "寸法と注記",
    shortcut: "D",
    aliases: ["D", "DIM"],
    guideIdle:
      "寸法線 [D]: 上部バーで種別（水平/垂直/平行）を選び、①計測始点 → ②計測終点 → ③引き出し位置を左クリック",
    guideStep1:
      "寸法線 [1/2 始点確定]: 計測終点を左クリック（Tab:距離/角度切替可） / Esc・右クリックでキャンセル",
    guideStep2:
      "寸法線 [2/2 終点確定]: 寸法線の引き出し位置を左クリックして確定",
    manualSummary:
      "2点間の実寸距離（mm）を自動計測し、補助線と寸法値付きの寸法線（JWW形式出力時は寸法図形レコードとして保存）を配置します。",
  },
  {
    id: "leader",
    label: "引出線",
    shortLabel: "引出線",
    category: "寸法と注記",
    shortcut: "K",
    aliases: ["K", "LE"],
    guideIdle:
      "引出線 [K]: 上部バーで注記文字を入力し、①矢印先端 → ②折れ点 → ③文字終端を左クリック",
    guideStep1:
      "引出線 [1/2 矢印先端確定]: 折れ点位置を左クリック / Esc・右クリックでキャンセル",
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
    aliases: ["U", "REV"],
    guideIdle:
      "雲マーク [U]: 囲みたい範囲の始点角を左クリック → 対角を左クリック / 右クリック・Escで終了",
    guideStep1:
      "雲マーク [始点確定済]: 対角位置を左クリック（Tab:距離/角度切替可） / Esc・右クリックでキャンセル",
    manualSummary:
      "設計変更箇所や現場実測確認箇所を目立たせる連続円弧の雲マークを作図します。",
  },
  {
    id: "hatch",
    label: "ハッチング",
    shortLabel: "ハッチ",
    category: "寸法と注記",
    shortcut: "H",
    aliases: ["H", "BH"],
    guideIdle:
      "ハッチング [H]: 上部バーでパターンを選択し、領域の始点角を左クリック → 対角を左クリック",
    guideStep1:
      "ハッチング [始点確定済]: 対角位置を左クリック（Tab:距離/角度切替可） / Esc・右クリックでキャンセル",
    manualSummary:
      "斜線・クロス・RC躯体パターンの矩形ハッチング領域を作図します。",
  },
  {
    id: "text",
    label: "文字配置",
    shortLabel: "文字",
    category: "寸法と注記",
    shortcut: "TX",
    aliases: ["TX", "MT"],
    guideIdle:
      "文字配置 [TX]: 上部バーで文字列とサイズ(mm)を入力し、配置位置を左クリック / 右クリック・Escで終了",
    manualSummary:
      "多言語テキストや建築特殊記号（⌀ / ± / ㎡）を含む文字要素をクリック位置に配置します。",
  },
  {
    id: "measure",
    label: "距離計測",
    shortLabel: "計測",
    category: "選択と計測",
    shortcut: "Q",
    aliases: ["Q", "DI"],
    guideIdle:
      "距離計測 [Q]: 1点目を左クリック → 2点目を左クリック（直線距離・ΔX・ΔYを表示 / 右クリック・Escでクリア）",
    guideStep1:
      "距離計測 [1点目確定]: 2点目を左クリックして距離とΔX/ΔYを計測",
    manualSummary:
      "図面データを変更せずに2点間の実寸距離（mm）およびΔX・ΔYをスナップ付きで計測します。",
  },
] as const;

export const CAD_COMMAND_ALIASES: readonly CadCommandAliasEntry[] = [
  { alias: "L", label: "線分", target: "line", description: "2点指定または距離・角度ダイナミック入力による線分作図" },
  { alias: "PL", label: "ポリライン", target: "polyline", description: "複数頂点の連続線（折れ線）作図" },
  { alias: "REC", label: "矩形", target: "rect", description: "対角2点指定による矩形作図" },
  { alias: "C", label: "円", target: "circle", description: "中心と半径指定による円作図" },
  { alias: "A", label: "円弧", target: "arc", description: "中心・始点・終点方向の3点円弧作図" },
  { alias: "O", label: "オフセット", target: "offset", description: "指定距離（mm）の平行複写作成" },
  { alias: "TR", label: "トリム", target: "trim", description: "交差線分を境界とした不要区間切断" },
  { alias: "FL", label: "フィレット", target: "fillet", description: "2線分のコーナー丸め（R=0で角結び）" },
  { alias: "M", label: "移動", target: "move", description: "選択図形の基準点→目的点移動（距離・角度指定可）" },
  { alias: "CO", label: "複写", target: "copy", description: "選択図形の基準点→目的点連続複写" },
  { alias: "F", label: "全体表示", target: "ZOOM_FIT", description: "Fキー（または Z → Enter）で図面全体の外接矩形を画面に余白付きでズームフィット" },
  { alias: "Z", label: "全体表示", target: "ZOOM_FIT", description: "Z → Enter で図面枠または全図形を画面全体にフィット表示" },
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
    action: "オブジェクトスナップ（端点□・中点△・交点×・中心○・垂線∟・最近接◇）の ON / OFF 切替",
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
    action: "全体表示（ズームフィット：図面全体の外接矩形が画面に余白付きで収まる倍率へ即時復帰）",
  },
  {
    keys: "Enter / Space（選択モード待機時）",
    scope: "コマンド再実行",
    action: "各作図・編集は1回完了ごとに自動で「選択」モードへ戻り、待機時に Enter（または Space）を押すと直前コマンド（lastTool）を即座に再実行",
  },
  {
    keys: "右クリック / Esc",
    scope: "共通",
    action: "ダイナミック入力ロックと始点のキャンセル / ポリライン確定 / 選択解除 / 選択モード復帰",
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
    action: "下端コマンド欄でのエイリアス実行（L, PL, REC, C, A, O, TR, F, M, CO, Z）",
  },
  {
    keys: "2本指ピンチ / 2本指ドラッグ / 2本指タップ",
    scope: "タブレット（キャンバス限定）",
    action: "2本指中心基準のズーム・パン（UI等倍維持）およびクイック Undo",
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
    selectedCount?: number;
    lastTool?: Exclude<CadTool, "select" | "pasteBase"> | null;
  }
): string {
  if (state.placingCustomQrPos) {
    return "QR位置指定: キャンバス上でQRコードを配置する基準点を左クリック / 右クリック・Escでキャンセル";
  }
  if (state.awaitingCopyBasePoint) {
    return "基準点コピー: 選択要素のコピー基準点を左クリック / 右クリック・Escでキャンセル";
  }
  if (tool === "pasteBase") {
    return "基準点貼付: 貼り付け先の座標を左クリック / 右クリック・Escでキャンセル";
  }

  const def = CAD_TOOL_DEFINITIONS.find((d) => d.id === tool);
  if (!def) return "";

  if (tool === "select" && state.lastTool) {
    const lastDef = CAD_TOOL_DEFINITIONS.find((d) => d.id === state.lastTool);
    if (lastDef) {
      return `選択 [V]: Enter: 直前コマンドを再実行（${lastDef.label} [${lastDef.shortcut}]） / 左クリック選択 / 左→右=窓選択(青) / 右→左=交差選択(緑破線)`;
    }
  }

  if ((tool === "move" || tool === "copy") && (state.selectedCount ?? 0) === 0) {
    return `${def.label} [${def.shortcut}]: 対象図形を左クリックまたはドラッグ（左→右:窓 / 右→左:交差）で選択してください / Escで終了`;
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
