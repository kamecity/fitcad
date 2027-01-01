export interface Point2D {
  x: number;
  y: number;
}

export type LineStyle = "solid" | "dashed" | "center" | "dotted";

export type PaperSize = "A1" | "A2" | "A3" | "A4";
export type PaperOrientation = "landscape" | "portrait";

export interface CadLayer {
  id: string;
  name: string;
  color: string; // Hex color, e.g. "#2563eb" or "#111827"
  lineStyle: LineStyle;
  lineWidth: number;
  visible: boolean;
  locked: boolean;
  isInterferenceOverlay?: boolean;
  overlayOpacity?: number;
}

export type CadEntityType =
  | "line"
  | "polyline"
  | "rect"
  | "circle"
  | "arc"
  | "polygon"
  | "gridAxis"
  | "dimension"
  | "leader"
  | "cloud"
  | "hatch"
  | "text"
  | "image";

export interface CadEntityBase {
  id: string;
  type: CadEntityType;
  layerId: string;
  color: string; // "BYLAYER" or hex color
  lineStyle: "BYLAYER" | LineStyle;
  lineWidth: number; // 0 means BYLAYER
  rotation?: number; // degrees
}

export interface LineEntity extends CadEntityBase {
  type: "line";
  p1: Point2D;
  p2: Point2D;
}

export interface PolylineEntity extends CadEntityBase {
  type: "polyline";
  points: Point2D[];
  closed?: boolean;
}

export interface RectEntity extends CadEntityBase {
  type: "rect";
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CircleEntity extends CadEntityBase {
  type: "circle";
  center: Point2D;
  radius: number;
}

export interface ArcEntity extends CadEntityBase {
  type: "arc";
  center: Point2D;
  radius: number;
  startAngle: number; // radians
  endAngle: number; // radians
}

export type PolygonRadiusMode = "inscribed" | "circumscribed";

export interface PolygonEntity extends CadEntityBase {
  type: "polygon";
  center: Point2D;
  radius: number;
  sides: number;
  polygonMode?: PolygonRadiusMode;
}

export interface GridAxisEntity extends CadEntityBase {
  type: "gridAxis";
  p1: Point2D;
  p2: Point2D;
  label: string; // e.g., "X1", "Y1"
}

export interface DimensionEntity extends CadEntityBase {
  type: "dimension";
  dimMode: "aligned" | "horizontal" | "vertical";
  p1: Point2D;
  p2: Point2D;
  offset: number;
  overrideText?: string;
}

export interface LeaderEntity extends CadEntityBase {
  type: "leader";
  arrowTip: Point2D;
  elbow: Point2D;
  landing: Point2D;
  text: string;
}

export interface CloudEntity extends CadEntityBase {
  type: "cloud";
  x: number;
  y: number;
  width: number;
  height: number;
  note?: string;
}

export interface HatchEntity extends CadEntityBase {
  type: "hatch";
  x: number;
  y: number;
  width: number;
  height: number;
  pattern: "diagonal" | "cross" | "concrete";
  pitch: number;
}

export type TextFontFamily = "sans" | "serif" | "mono";
export type TextAlignH = "left" | "center" | "right";
export type TextAlignV = "top" | "middle" | "bottom";

export interface TextEntity extends CadEntityBase {
  type: "text";
  position: Point2D;
  text: string;
  fontSize: number;
  fontFamily?: TextFontFamily;
  lang?: string;
  italic?: boolean;
  bold?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  alignH?: TextAlignH;
  alignV?: TextAlignV;
}

export interface ImageEntity extends CadEntityBase {
  type: "image";
  x: number;
  y: number;
  width: number;
  height: number;
  dataUrl: string;
  fileName?: string;
}

export function cadDocumentHasImageEntities(doc: unknown): boolean {
  if (!doc || typeof doc !== "object") return false;
  const entities = (doc as { entities?: unknown }).entities;
  if (!Array.isArray(entities)) return false;
  return entities.some(
    (e) =>
      Boolean(e) &&
      typeof e === "object" &&
      (e as { type?: unknown }).type === "image"
  );
}

export type CadEntity =
  | LineEntity
  | PolylineEntity
  | RectEntity
  | CircleEntity
  | ArcEntity
  | PolygonEntity
  | GridAxisEntity
  | DimensionEntity
  | LeaderEntity
  | CloudEntity
  | HatchEntity
  | TextEntity
  | ImageEntity;

export interface TitleBlockParamRow {
  key: string;
  label: string;
  value: string;
}

export type QrEmbedPlacement = "titleBlock" | "topRight" | "bottomLeft" | "custom";

export interface QrEmbedConfig {
  enabled: boolean;
  shareToken: string;
  mode: "latest" | "pinned";
  pinnedRevisionNo?: number | null;
  placement: QrEmbedPlacement;
  customPosMm?: Point2D;
  sizeMm: number; // Paper mm size when printed (e.g. 22 mm)
}

export type PrintColorMode = "monochrome" | "color_adjusted" | "original";

export interface PrintConfig {
  paperSize: PaperSize;
  orientation: PaperOrientation;
  scaleMode: "fixed" | "fit";
  scale: string; // "1:20" | "1:50" | "1:100" | "1:200" | "1:500"
  includeTitleFrame: boolean;
  includeQrCode: boolean;
  colorMode?: PrintColorMode;
}

export interface TitleBlockFrame {
  enabled: boolean;
  paperSize: PaperSize;
  orientation?: PaperOrientation;
  scale: string; // e.g. "1:50", "1:100"
  projectName: string;
  drawingTitle: string;
  drawingNumber: string;
  companyName: string;
  authorName: string;
  checkedBy: string;
  issueDate: string;
  siteBenchmarkNote: string;
  parameters: TitleBlockParamRow[];
  qrEmbed?: QrEmbedConfig;
}

export interface InterferenceConfig {
  enabled: boolean;
  primaryLayerId: string;
  secondaryLayerId: string;
  highlightCollisions: boolean;
  toleranceMm: number;
}

export interface CadDocument {
  schemaVersion: 1;
  unit: "mm";
  gridStepMm: number;
  originOffset: Point2D;
  layers: CadLayer[];
  activeLayerId: string;
  entities: CadEntity[];
  titleBlock: TitleBlockFrame;
  printConfig?: PrintConfig;
  interference: InterferenceConfig;
}

export type NewDrawingInitialState = "blank" | "framed" | "sample";

export const PAPER_DIMENSIONS_MM: Record<PaperSize, { longMm: number; shortMm: number }> = {
  A1: { longMm: 841, shortMm: 594 },
  A2: { longMm: 594, shortMm: 420 },
  A3: { longMm: 420, shortMm: 297 },
  A4: { longMm: 297, shortMm: 210 },
};

export function getPaperSheetMm(
  paperSize: PaperSize,
  orientation: PaperOrientation = "landscape"
): { widthMm: number; heightMm: number } {
  const spec = PAPER_DIMENSIONS_MM[paperSize] || PAPER_DIMENSIONS_MM.A3;
  return orientation === "landscape"
    ? { widthMm: spec.longMm, heightMm: spec.shortMm }
    : { widthMm: spec.shortMm, heightMm: spec.longMm };
}

export interface DynamicFrameMetadataInput {
  fileName?: string | null;
  drawingTitle?: string | null;
  drawingNumber?: string | null;
  scale?: string | null;
  paperSize?: PaperSize | null;
  companyName?: string | null;
  projectName?: string | null;
  authorName?: string | null;
  updatedAt?: Date | string | null;
}

export function resolveEffectiveDrawingTitle(
  fileName?: string | null,
  drawingTitle?: string | null
): string {
  const explicit = (drawingTitle ?? "").trim();
  if (explicit) return explicit;
  return (fileName ?? "").trim();
}

export function formatCadDateYmd(input?: Date | string | null): string {
  if (!input) return new Date().toISOString().slice(0, 10);
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) {
    return typeof input === "string" && input.length >= 10
      ? input.slice(0, 10)
      : new Date().toISOString().slice(0, 10);
  }
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * テナント設定（/settings）、所属プロジェクト（Project.name）、および図面メタデータの最新値を、
 * 図面枠（下端帯状表題欄）へ動的反映する。
 * - 工事名（projectName）は常に所属する Project.name を直接参照する（プロジェクト名変更・移動時に自動反映）。
 * - 図面名称（drawingTitle）が空欄の場合はファイル名（fileName）をフォールバック表示する。
 */
export function applyDynamicFrameMetadata(
  doc: CadDocument,
  meta: DynamicFrameMetadataInput
): CadDocument {
  const tb = doc.titleBlock || ({} as TitleBlockFrame);
  const resolvedProjectName =
    meta.projectName !== undefined && meta.projectName !== null
      ? meta.projectName.trim()
      : (tb.projectName || "").trim();

  const resolvedDrawingTitle =
    meta.drawingTitle !== undefined || meta.fileName !== undefined
      ? resolveEffectiveDrawingTitle(meta.fileName, meta.drawingTitle)
      : (tb.drawingTitle ?? "").trim();

  return {
    ...doc,
    titleBlock: {
      ...tb,
      projectName: resolvedProjectName,
      drawingTitle: resolvedDrawingTitle,
      drawingNumber: (meta.drawingNumber ?? tb.drawingNumber ?? "").trim(),
      scale: meta.scale || tb.scale || "1:50",
      paperSize: meta.paperSize || tb.paperSize || "A3",
      companyName:
        meta.companyName !== undefined && meta.companyName !== null
          ? meta.companyName
          : tb.companyName || "",
      authorName:
        meta.authorName !== undefined && meta.authorName !== null
          ? meta.authorName
          : tb.authorName || "",
      issueDate: meta.updatedAt
        ? formatCadDateYmd(meta.updatedAt)
        : tb.issueDate || formatCadDateYmd(),
    },
  };
}

/**
 * 新規図面作成時（白紙／図面枠あり共通）の最小構成デフォルトレイヤー（1レイヤーのみ）
 */
export function createBaseLayers(): CadLayer[] {
  return [
    {
      id: "layer-0",
      name: "0",
      color: "#0f172a",
      lineStyle: "solid",
      lineWidth: 1.5,
      visible: true,
      locked: false,
    },
  ];
}

/**
 * シード図面およびJWW/DXF多要素互換テスト用の5レイヤーサンプル構成
 */
export function createSampleLayers(): CadLayer[] {
  return [
    {
      id: "layer-axis",
      name: "01_通り芯",
      color: "#dc2626",
      lineStyle: "center",
      lineWidth: 1,
      visible: true,
      locked: false,
    },
    {
      id: "layer-wall",
      name: "02_躯体壁柱",
      color: "#0f172a",
      lineStyle: "solid",
      lineWidth: 2,
      visible: true,
      locked: false,
    },
    {
      id: "layer-finish",
      name: "03_建具仕上げ",
      color: "#2563eb",
      lineStyle: "solid",
      lineWidth: 1.4,
      visible: true,
      locked: false,
    },
    {
      id: "layer-mep",
      name: "04_設備配管",
      color: "#16a34a",
      lineStyle: "dashed",
      lineWidth: 1.5,
      visible: true,
      locked: false,
      isInterferenceOverlay: true,
      overlayOpacity: 0.85,
    },
    {
      id: "layer-dim",
      name: "05_寸法注記",
      color: "#7c3aed",
      lineStyle: "solid",
      lineWidth: 1,
      visible: true,
      locked: false,
    },
  ];
}

export function createInitialCadDocument(options: {
  title?: string;
  drawingNumber?: string;
  paperSize?: PaperSize;
  orientation?: PaperOrientation;
  scale?: string;
  initialState?: NewDrawingInitialState;
  companyName?: string;
  authorName?: string;
  projectName?: string;
}): CadDocument {
  const title = options.title || "新規施工図";
  const drawingNumber = options.drawingNumber || "A-01";
  const paperSize = options.paperSize || "A3";
  const orientation = options.orientation || "landscape";
  const scale = options.scale || "1:50";
  const initialState = options.initialState || "framed";

  if (initialState === "sample") {
    const sample = createDefaultCadDocument(title, drawingNumber);
    sample.titleBlock.paperSize = paperSize;
    sample.titleBlock.orientation = orientation;
    sample.titleBlock.scale = scale;
    if (options.companyName) sample.titleBlock.companyName = options.companyName;
    if (options.authorName) sample.titleBlock.authorName = options.authorName;
    if (options.projectName) sample.titleBlock.projectName = options.projectName;
    return sample;
  }

  const baseLayers = createBaseLayers();
  const firstLayerId = baseLayers[0].id;

  return {
    schemaVersion: 1,
    unit: "mm",
    gridStepMm: 100,
    originOffset: { x: 0, y: 0 },
    activeLayerId: firstLayerId,
    layers: baseLayers,
    // 白紙および図面枠ありの双方ともサンプル図形は一切入れず、初期1レイヤー（0）のみで起動
    entities: [],
    titleBlock: {
      // 白紙は外枠・下端表題欄フレーム非表示、図面枠ありは外枠＋下端帯状フレームのみ表示
      enabled: initialState === "framed",
      paperSize,
      orientation,
      scale,
      projectName: options.projectName || "",
      drawingTitle: title,
      drawingNumber,
      companyName: options.companyName || "",
      authorName: options.authorName || "",
      checkedBy: "",
      issueDate: formatCadDateYmd(),
      siteBenchmarkNote: "",
      parameters: [
        { key: "concreteStrength", label: "設計基準強度", value: "" },
        { key: "wallThickness", label: "壁厚", value: "" },
        { key: "columnSize", label: "柱断面", value: "" },
        { key: "floorHeight", label: "階高基準", value: "" },
      ],
      qrEmbed: {
        enabled: false,
        shareToken: "",
        mode: "latest",
        placement: "titleBlock",
        sizeMm: 14,
      },
    },
    printConfig: {
      paperSize,
      orientation,
      scaleMode: "fit",
      scale,
      includeTitleFrame: initialState === "framed",
      includeQrCode: true,
      colorMode: "color_adjusted",
    },
    interference: {
      enabled: false,
      primaryLayerId: firstLayerId,
      secondaryLayerId: firstLayerId,
      highlightCollisions: true,
      toleranceMm: 10,
    },
  };
}

export function createDefaultCadDocument(
  title = "1階 躯体納まり施工図",
  drawingNumber = "S-101"
): CadDocument {
  return {
    schemaVersion: 1,
    unit: "mm",
    gridStepMm: 100,
    originOffset: { x: 0, y: 0 },
    activeLayerId: "layer-wall",
    layers: createSampleLayers(),
    entities: [
      {
        id: "ent-axis-x1",
        type: "gridAxis",
        layerId: "layer-axis",
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        p1: { x: 0, y: -800 },
        p2: { x: 0, y: 5800 },
        label: "X1",
      },
      {
        id: "ent-axis-x2",
        type: "gridAxis",
        layerId: "layer-axis",
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        p1: { x: 7200, y: -800 },
        p2: { x: 7200, y: 5800 },
        label: "X2",
      },
      {
        id: "ent-axis-y1",
        type: "gridAxis",
        layerId: "layer-axis",
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        p1: { x: -800, y: 0 },
        p2: { x: 8200, y: 0 },
        label: "Y1",
      },
      {
        id: "ent-axis-y2",
        type: "gridAxis",
        layerId: "layer-axis",
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        p1: { x: -800, y: 4800 },
        p2: { x: 8200, y: 4800 },
        label: "Y2",
      },
      {
        id: "ent-col-1",
        type: "rect",
        layerId: "layer-wall",
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        x: -350,
        y: -350,
        width: 700,
        height: 700,
      },
      {
        id: "ent-col-2",
        type: "rect",
        layerId: "layer-wall",
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        x: 6850,
        y: -350,
        width: 700,
        height: 700,
      },
      {
        id: "ent-col-3",
        type: "rect",
        layerId: "layer-wall",
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        x: -350,
        y: 4450,
        width: 700,
        height: 700,
      },
      {
        id: "ent-col-4",
        type: "rect",
        layerId: "layer-wall",
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        x: 6850,
        y: 4450,
        width: 700,
        height: 700,
      },
      {
        id: "ent-wall-bottom-out",
        type: "line",
        layerId: "layer-wall",
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        p1: { x: 350, y: -125 },
        p2: { x: 6850, y: -125 },
      },
      {
        id: "ent-wall-bottom-in",
        type: "line",
        layerId: "layer-wall",
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        p1: { x: 350, y: 125 },
        p2: { x: 6850, y: 125 },
      },
      {
        id: "ent-wall-top-out",
        type: "line",
        layerId: "layer-wall",
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        p1: { x: 350, y: 4675 },
        p2: { x: 6850, y: 4675 },
      },
      {
        id: "ent-wall-top-in",
        type: "line",
        layerId: "layer-wall",
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        p1: { x: 350, y: 4925 },
        p2: { x: 6850, y: 4925 },
      },
      {
        id: "ent-hatch-slab",
        type: "hatch",
        layerId: "layer-finish",
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        x: 1200,
        y: 1200,
        width: 2200,
        height: 1600,
        pattern: "diagonal",
        pitch: 200,
      },
      {
        id: "ent-sleeve-1",
        type: "circle",
        layerId: "layer-mep",
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        center: { x: 3600, y: 0 },
        radius: 125,
      },
      {
        id: "ent-pipe-1",
        type: "line",
        layerId: "layer-mep",
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        p1: { x: 3600, y: -600 },
        p2: { x: 3600, y: 2400 },
      },
      {
        id: "ent-dim-span-x",
        type: "dimension",
        layerId: "layer-dim",
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        dimMode: "horizontal",
        p1: { x: 0, y: 0 },
        p2: { x: 7200, y: 0 },
        offset: -550,
      },
      {
        id: "ent-dim-span-y",
        type: "dimension",
        layerId: "layer-dim",
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        dimMode: "vertical",
        p1: { x: 0, y: 0 },
        p2: { x: 0, y: 4800 },
        offset: -550,
      },
      {
        id: "ent-leader-1",
        type: "leader",
        layerId: "layer-dim",
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        arrowTip: { x: 3600, y: 125 },
        elbow: { x: 4200, y: 750 },
        landing: { x: 5400, y: 750 },
        text: "貫通スリーブ ⌀250 (補強筋要確認)",
      },
      {
        id: "ent-cloud-1",
        type: "cloud",
        layerId: "layer-dim",
        color: "#ea580c",
        lineStyle: "solid",
        lineWidth: 1.5,
        x: 3250,
        y: -320,
        width: 700,
        height: 640,
        note: "実測確認",
      },
    ],
    titleBlock: {
      enabled: true,
      paperSize: "A3",
      orientation: "landscape",
      scale: "1:50",
      projectName: "大井町RC5階建 新築工事",
      drawingTitle: title,
      drawingNumber,
      companyName: "施工管理株式会社",
      authorName: "施工太郎",
      checkedBy: "現場主任",
      issueDate: "2026-12-17",
      siteBenchmarkNote: "基準墨 FL+1000 / 通り芯実測補正 ±0mm",
      parameters: [
        { key: "concreteStrength", label: "設計基準強度", value: "Fc=27N/mm2" },
        { key: "wallThickness", label: "外壁厚", value: "250mm" },
        { key: "columnSize", label: "柱断面", value: "700×700" },
        { key: "floorHeight", label: "階高基準", value: "3,450mm / 1FL±0" },
      ],
      qrEmbed: {
        enabled: true,
        shareToken: "demo-site-qr-s101-token",
        mode: "latest",
        placement: "titleBlock",
        sizeMm: 22,
      },
    },
    printConfig: {
      paperSize: "A3",
      orientation: "landscape",
      scaleMode: "fit",
      scale: "1:50",
      includeTitleFrame: true,
      includeQrCode: true,
      colorMode: "color_adjusted",
    },
    interference: {
      enabled: true,
      primaryLayerId: "layer-wall",
      secondaryLayerId: "layer-mep",
      highlightCollisions: true,
      toleranceMm: 10,
    },
  };
}
