export interface Point2D {
  x: number;
  y: number;
}

export type LineStyle = "solid" | "dashed" | "center" | "dotted";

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
  | "text";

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

export interface PolygonEntity extends CadEntityBase {
  type: "polygon";
  center: Point2D;
  radius: number;
  sides: number;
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

export interface TextEntity extends CadEntityBase {
  type: "text";
  position: Point2D;
  text: string;
  fontSize: number;
  lang?: string;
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
  | TextEntity;

export interface TitleBlockParamRow {
  key: string;
  label: string;
  value: string;
}

export interface TitleBlockFrame {
  enabled: boolean;
  paperSize: "A1" | "A2" | "A3" | "A4";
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
  interference: InterferenceConfig;
}

export function createDefaultCadDocument(title = "1階 躯体納まり施工図", drawingNumber = "S-101"): CadDocument {
  return {
    schemaVersion: 1,
    unit: "mm",
    gridStepMm: 100,
    originOffset: { x: 0, y: 0 },
    activeLayerId: "layer-wall",
    layers: [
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
        name: "02_躯体壁・柱",
        color: "#0f172a",
        lineStyle: "solid",
        lineWidth: 2,
        visible: true,
        locked: false,
      },
      {
        id: "layer-finish",
        name: "03_建具・仕上げ",
        color: "#2563eb",
        lineStyle: "solid",
        lineWidth: 1.4,
        visible: true,
        locked: false,
      },
      {
        id: "layer-mep",
        name: "04_設備スリーブ・配管",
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
        name: "05_寸法・注記",
        color: "#7c3aed",
        lineStyle: "solid",
        lineWidth: 1,
        visible: true,
        locked: false,
      },
    ],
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
        { key: "floorHeight", label: "階高 / FL基準", value: "3,450mm / 1FL±0" },
      ],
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
