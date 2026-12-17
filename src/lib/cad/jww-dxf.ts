import iconv from "iconv-lite";
import {
  createInitialCadDocument,
  type CadDocument,
  type CadEntity,
  type CadLayer,
  type LineStyle,
  type PaperOrientation,
  type PaperSize,
  type Point2D,
} from "./types";
import {
  computeBottomTitleStripWorldLayout,
  getTitleFrameWorldRect,
} from "./renderer";

/**
 * CP932（Windows-31J）およびDXF/JWW特殊建築記号の双方向正規化
 */
export function normalizeArchitecturalSymbolsToUnicode(text: string): string {
  return text
    .replace(/%%[cC]/g, "⌀")
    .replace(/%%[pP]/g, "±")
    .replace(/%%[dD]/g, "°")
    .replace(/φ|Φ|マル/g, "⌀")
    .replace(/m\^2|M2/g, "㎡")
    .replace(/m\^3|M3/g, "㎥");
}

export function normalizeUnicodeToCp932Safe(text: string): string {
  // CP932で表現可能な建築記号（φ, ±, °, ㎡=0x8792 等はWindows-31Jに含まれるが、安全互換のため⌀->φへ正規化）
  const pre = text
    .replace(/⌀/g, "φ")
    .replace(/㎡/g, "m2")
    .replace(/㎥/g, "m3");
  const encoded = iconv.encode(pre, "cp932");
  return iconv.decode(encoded, "cp932");
}

export function normalizeUnicodeToDxfText(text: string): string {
  return text
    .replace(/⌀/g, "%%C")
    .replace(/±/g, "%%P")
    .replace(/°/g, "%%D");
}

function decodeAutoCp932OrUtf8(buffer: Buffer): string {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xef &&
    buffer[1] === 0xbb &&
    buffer[2] === 0xbf
  ) {
    return buffer.subarray(3).toString("utf8");
  }
  const utf8Str = buffer.toString("utf8");
  if (!utf8Str.includes("\ufffd")) {
    return utf8Str;
  }
  return iconv.decode(buffer, "cp932");
}

// ============================================================================
// 正規 MFC CArchive バイナリシリアライザ & デシリアライザ（Jw_cad Ver 6.00 / 7.00 準拠）
// ============================================================================

const JWW_EXPORT_VERSION = 600; // Ver.6.00〜最新Ver.10.x系の全Jw_cadでCP932文字列として開ける最も互換性の高いバージョン
const NEW_CLASS_TAG = 0xffff;
const CLASS_TAG = 0x8000;
const BIG_OBJECT_TAG = 0x7fff;
const BIG_CLASS_TAG = 0x80000000;

// Jw_cad 標準ペンカラー・線種・SXF拡張テーブル既定値
const JWW_PEN_COLORS: readonly number[] = [
  0xffffff, 0xc0c000, 0x000000, 0x00c000, 0x00c0c0,
  0xc000c0, 0xff0000, 0x808000, 0x8000ff, 0xc0c0c0,
];

const JWW_PRINTER_PENS: ReadonlyArray<readonly [number, number, number]> = [
  [0xffffff, 1, 1.0],
  [0xffff00, 1, 0.2],
  [0x000000, 2, 0.3],
  [0x00ff00, 3, 0.4],
  [0x00ffff, 4, 0.5],
  [0xff00ff, 5, 0.5],
  [0xff0000, 6, 0.5],
  [0x808000, 7, 0.5],
  [0x0000ff, 8, 0.5],
  [0xc0c0c0, 1, 1.0],
];

const JWW_LINE_TYPES: ReadonlyArray<readonly [number, number]> = [
  [0x99999999, 4],  // 2: 点線1
  [0xc3c3c3c3, 8],  // 3: 点線2
  [0xe7e7e7e7, 8],  // 4: 点線3
  [0xf99ff99f, 16], // 5: 一点鎖線1
  [0xfff99fff, 32], // 6: 一点鎖線2
  [0xf24ff24f, 16], // 7: 二点鎖線1
  [0xfff24fff, 32], // 8: 二点鎖線2
  [0x22222222, 4],  // 9: 補助線種
];

const JWW_LONG_LINE_TYPES: ReadonlyArray<readonly [number, number, number]> = [
  [0xfff99fff, 2, 20],
  [0xfff24fff, 2, 20],
  [0xfffe7fff, 2, 20],
  [0xfffe7fff, 4, 40],
];

const JWW_RANDOM_LINES: ReadonlyArray<readonly [number, number, number, number]> = [
  [1, 3, 1, 5],
  [1, 4, 1, 10],
  [2, 5, 2, 15],
  [2, 6, 2, 20],
  [2, 7, 2, 25],
];
const JWW_RANDOM_PATTERN = 0xccb2b32a;

const SXF_COLORS_RGB: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0, 0],
  [255, 0, 0],
  [0, 255, 0],
  [0, 0, 255],
  [255, 255, 0],
  [255, 0, 255],
  [0, 255, 255],
  [255, 255, 255],
  [192, 0, 128],
  [192, 128, 64],
  [255, 128, 0],
  [128, 192, 128],
  [0, 128, 255],
  [128, 64, 255],
  [192, 192, 192],
  [128, 128, 128],
];

const SXF_COLOR_NAMES = [
  "black", "red", "green", "blue", "yellow", "magenta", "cyan", "white",
  "deeppink", "brown", "orange", "lightgreen", "lightblue", "lavender", "lightgray", "darkgray",
];

const SXF_LINE_TYPES_DEF: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0, 0],
  [0xffffffff, 32, 10],
  [0xfe3ffe3f, 16, 15],
  [0xf00ff00f, 16, 24],
  [0xfffbbfff, 32, 15],
  [0xffeeefff, 32, 17],
  [0xffbbbbff, 32, 19],
  [0x10101010, 8, 7],
  [0xfffdbfff, 32, 19],
  [0xfff6dfff, 32, 24],
  [0xffe083ff, 32, 9],
  [0xfc7ff11f, 32, 17],
  [0xff8421ff, 32, 11],
  [0xf8ff888f, 32, 19],
  [0xfe10843f, 32, 13],
  [0xf9ff249f, 32, 20],
  [0xffffffff, 32, 10],
];

const SXF_SPARE_UNITS = [32, 16, 16, 32, 32, 32, 8, 32, 32, 32, 32, 32, 32, 32, 32, 32];

const SXF_LINE_TYPE_NAMES = [
  "continuous",
  "dashed",
  "dashed spaced",
  "long dashed dotted",
  "long dashed double-dotted",
  "long dashed triplicate-dotted",
  "dotted",
  "chain",
  "chain double dash",
  "dashed dotted",
  "double-dashed dotted",
  "dashed double-dotted",
  "double-dashed double-dotted",
  "dashed triplicate-dotted",
  "double-dashed triplicate-dotted",
];

const SXF_LINE_PITCHES: ReadonlyArray<readonly number[]> = [
  [],
  [6.0, 1.5],
  [6.0, 6.0],
  [12.0, 1.5, 0.25, 1.5],
  [12.0, 1.5, 0.25, 1.5, 0.25, 1.5],
  [12.0, 1.5, 0.25, 1.5, 0.25, 1.5, 0.25, 1.5],
  [0.25, 1.5],
  [12.0, 1.5, 3.5, 1.5],
  [12.0, 1.5, 3.5, 1.5, 3.5, 1.5],
  [6.0, 1.5, 0.25, 1.5],
  [6.0, 1.5, 6.0, 1.5, 0.25, 1.5],
  [6.0, 1.5, 0.25, 1.5, 0.25, 1.5],
  [6.0, 1.5, 6.0, 1.5, 0.25, 1.5, 0.25, 1.5],
  [6.0, 1.5, 0.25, 1.5, 0.25, 1.5, 0.25, 1.5],
  [6.0, 1.5, 6.0, 1.5, 0.25, 1.5, 0.25, 1.5, 0.25, 1.5],
];

const JWW_TEXT_STYLES: ReadonlyArray<readonly [number, number, number, number]> = [
  [2.0, 2.0, 0.0, 1],
  [2.5, 2.5, 0.0, 1],
  [3.0, 3.0, 0.5, 2],
  [4.0, 4.0, 0.5, 2],
  [5.0, 5.0, 0.5, 3],
  [6.0, 6.0, 0.5, 3],
  [7.0, 7.0, 1.0, 4],
  [8.0, 8.0, 1.0, 4],
  [9.0, 9.0, 1.0, 5],
  [10.0, 10.0, 1.0, 5],
];

class MfcArchiveWriter {
  private chunks: Buffer[] = [];
  private classMap = new Map<string, number>();
  private nextPid = 1;

  raw(buf: Buffer): void {
    this.chunks.push(buf);
  }

  u8(val: number): void {
    const b = Buffer.allocUnsafe(1);
    b.writeUInt8(val & 0xff, 0);
    this.chunks.push(b);
  }

  u16(val: number): void {
    const b = Buffer.allocUnsafe(2);
    b.writeUInt16LE(val & 0xffff, 0);
    this.chunks.push(b);
  }

  u32(val: number): void {
    const b = Buffer.allocUnsafe(4);
    b.writeUInt32LE(val >>> 0, 0);
    this.chunks.push(b);
  }

  i32(val: number): void {
    const b = Buffer.allocUnsafe(4);
    b.writeInt32LE(val | 0, 0);
    this.chunks.push(b);
  }

  f64(val: number): void {
    const b = Buffer.allocUnsafe(8);
    b.writeDoubleLE(Number.isFinite(val) ? val : 0.0, 0);
    this.chunks.push(b);
  }

  // MFC CString (CP932 / Shift_JIS) using AfxWriteStringLength
  cstringCp932(text: string): void {
    const safe = normalizeUnicodeToCp932Safe(text);
    const body = iconv.encode(safe, "cp932");
    const len = body.length;
    if (len < 0xff) {
      this.u8(len);
    } else if (len < 0xfffe) {
      this.u8(0xff);
      this.u16(len);
    } else {
      this.u8(0xff);
      this.u16(0xffff);
      this.u32(len);
    }
    if (len > 0) {
      this.raw(body);
    }
  }

  // CObList::Serialize WriteCount
  writeCount(count: number): void {
    if (count < 0xffff) {
      this.u16(count);
    } else {
      this.u16(0xffff);
      this.u32(count);
    }
  }

  // CArchive::WriteObject + WriteClass (TN002 Persistent Object Format)
  writeObjectTag(className: string, schema: number): void {
    const knownIndex = this.classMap.get(className);
    if (knownIndex !== undefined) {
      if (knownIndex < BIG_OBJECT_TAG) {
        this.u16(CLASS_TAG | knownIndex);
      } else {
        this.u16(BIG_OBJECT_TAG);
        this.u32((BIG_CLASS_TAG | knownIndex) >>> 0);
      }
    } else {
      this.u16(NEW_CLASS_TAG);
      this.u16(schema);
      const ascii = Buffer.from(className, "ascii");
      this.u16(ascii.length);
      this.raw(ascii);
      this.classMap.set(className, this.nextPid);
      this.nextPid++;
    }
    // Allocate PID for this object instance
    this.nextPid++;
  }

  toBuffer(): Buffer {
    return Buffer.concat(this.chunks);
  }
}

interface JwwEntityBaseProps {
  group?: number;
  penStyle: number; // 1:実線, 2:点線, 5:一点鎖線
  penColor: number; // 1..9 (2=黒, 6=赤, 3=緑, 4=水色, 8=青/紫)
  penWidth?: number;
  layer: number; // 0..15
  layerGroup: number; // 0..15
  flag?: number;
}

function writeJwwBase(w: MfcArchiveWriter, base: JwwEntityBaseProps, version: number) {
  w.u32(base.group ?? 0);
  w.u8(base.penStyle);
  w.u16(base.penColor);
  if (version >= 351) {
    w.u16(base.penWidth ?? 0);
  }
  w.u16(base.layer & 0x0f);
  w.u16(base.layerGroup & 0x0f);
  w.u16(base.flag ?? 0);
}

function mapHexToJwwPenColor(hex: string): number {
  const clean = hex.replace("#", "").toLowerCase();
  if (clean.length !== 6) return 2; // 2 = Black in Jw_cad default palette
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);

  if (r > 180 && g < 90 && b < 90) return 6; // Red (#dc2626, #ef4444)
  if (g > 130 && r < 100 && b < 100) return 3; // Green (#16a34a)
  if (b > 180 && r < 100 && g > 130) return 4; // Cyan
  if (b > 170 && r > 90) return 5; // Magenta / Purple (#7c3aed)
  if (b > 170) return 8; // Blue (#2563eb)
  if (r > 180 && g > 100 && b < 80) return 7; // Orange / Ochre
  if (r > 140 && g > 140 && b > 140) return 9; // Gray
  return 2; // Black (#0f172a)
}

function mapLineStyleToJwwPenStyle(style: LineStyle): number {
  switch (style) {
    case "dashed":
      return 3; // 破線/点線2
    case "center":
      return 5; // 一点鎖線1
    case "dotted":
      return 2; // 点線1
    default:
      return 1; // 実線
  }
}

function mapPaperSizeToJwwCode(paper: PaperSize): number {
  switch (paper) {
    case "A1":
      return 1;
    case "A2":
      return 2;
    case "A3":
      return 3;
    case "A4":
      return 4;
    default:
      return 3;
  }
}

interface JwwLowLevelRecord {
  kind: "sen" | "enko" | "moji" | "sunpou";
  base: JwwEntityBaseProps;
  // Coordinates in Jw_cad paper-mm space (worldMm / scaleDenominator)
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  // Enko
  cx?: number;
  cy?: number;
  radius?: number;
  startRad?: number;
  sweepRad?: number;
  fullCircle?: boolean;
  // Moji
  sizeX?: number;
  sizeY?: number;
  spacing?: number;
  angleDeg?: number;
  fontName?: string;
  text?: string;
  // Sunpou
  dimLine?: { x1: number; y1: number; x2: number; y2: number };
  ext1?: { x1: number; y1: number; x2: number; y2: number };
  ext2?: { x1: number; y1: number; x2: number; y2: number };
  mojiPos?: { x: number; y: number; angleDeg: number; text: string; sizeMm: number };
}

/**
 * FitCAD -> 正規 Jw_cad (.jww) MFC CArchive バイナリエクスポーター
 *
 * - Jw_cad Ver.6.00 (CP932 CArchive) 仕様完全準拠ヘッダ + `CObList` オブジェクトストリームを生成
 * - Jw_cad の座標系（レイヤグループ縮尺 `S` に対し、図形座標は「用紙上のmm = 実寸mm / S」）へ正確にスケーリング変換して出力
 */
export function exportCadToJwwBuffer(doc: CadDocument): Buffer {
  const version = JWW_EXPORT_VERSION;
  const w = new MfcArchiveWriter();

  const scaleStr = doc.printConfig?.scale || doc.titleBlock?.scale || "1:50";
  const scaleDenom = Math.max(1, Number(scaleStr.split(":")[1]) || 50);
  const paperFactor = 1.0 / scaleDenom;
  const paperSize: PaperSize =
    doc.printConfig?.paperSize || doc.titleBlock?.paperSize || "A3";

  // 1. Magic Signature (8 bytes) + Version DWORD (4 bytes)
  w.raw(Buffer.from("JwwData.", "ascii"));
  w.u32(version);

  // 2. File Memo (CString) + Paper Size (0..4 = A0..A4) + Write Layer Group
  const memo = `FitCAD - ${doc.titleBlock?.drawingNumber || ""} ${doc.titleBlock?.drawingTitle || ""}`.trim();
  w.cstringCp932(memo);
  w.u32(mapPaperSizeToJwwCode(paperSize));

  const activeLayerIdx = Math.max(
    0,
    doc.layers.findIndex((l) => l.id === doc.activeLayerId)
  );
  const writeGroup = Math.min(15, Math.floor(activeLayerIdx / 16));
  const writeLayInGroup = activeLayerIdx % 16;
  w.u32(writeGroup);

  // 3. 16 Layer Groups × 16 Layers states & scales
  for (let g = 0; g < 16; g++) {
    const isWriteG = g === writeGroup;
    const groupWriteLay = isWriteG ? writeLayInGroup : 0;
    w.u32(isWriteG ? 3 : 2); // 3:書込, 2:編集可能
    w.u32(groupWriteLay);
    w.f64(scaleDenom); // レイヤグループの縮尺分母 (例: 50.0)
    w.u32(0); // protect
    for (let l = 0; l < 16; l++) {
      const globalIdx = g * 16 + l;
      const cadLayer = doc.layers[globalIdx];
      let state = l === groupWriteLay ? 3 : 2;
      let protect = 0;
      if (cadLayer) {
        if (l === groupWriteLay) {
          state = 3;
        } else if (!cadLayer.visible) {
          state = 0;
        } else if (cadLayer.locked) {
          state = 1;
          protect = 1;
        } else {
          state = 2;
        }
      }
      w.u32(state);
      w.u32(protect);
    }
  }

  // 4. General Settings (14 dummy DWORDs, 5 Sunpou DWORDs, dummy, maxDrawWidth, print origin/scale, grid)
  for (let i = 0; i < 14; i++) w.u32(0);
  const sunpouDefaults = [2002111, 5, 50150030, 11000000, 4100];
  for (const s of sunpouDefaults) w.u32(s);
  w.u32(0); // dummy2
  w.i32(100); // nWid (MAX_DRAW_WIDTH)
  w.f64(0.0); // m_DPPrtGenten_x
  w.f64(0.0); // m_DPPrtGenten_y
  w.f64(1.0); // m_dPrtBairitsu
  w.u32(0); // m_nPrtSet
  w.i32(0); // m_nMemoriMode
  w.f64(15.0); // m_dMemoriHyoujiMin
  w.f64(5.0); // m_dMemoriX
  w.f64(5.0); // m_dMemoriY
  w.f64(0.0); // m_DpMemoriKijunTen_x
  w.f64(0.0); // m_DpMemoriKijunTen_y

  // 5. Layer Names (16 × 16 = 256 CStrings) & Group Names (16 CStrings)
  for (let g = 0; g < 16; g++) {
    for (let l = 0; l < 16; l++) {
      const cadLayer = doc.layers[g * 16 + l];
      w.cstringCp932(cadLayer ? cadLayer.name : "");
    }
  }
  for (let g = 0; g < 16; g++) {
    w.cstringCp932(g === 0 ? (doc.titleBlock?.drawingTitle || "施工図") : "");
  }

  // 6. Display Settings (Shadow, Sky, 2.5D, View, Jumps, MojiBG, Fukusen, Pens, LineTypes, Flags, Eye, Solid)
  w.f64(1.5); // shadow_level
  w.f64(36.0); // latitude
  w.u32(0); // shadow_hours
  w.f64(0.0); // wall_shadow_level
  w.f64(0.0); // sky_level (Ver>=300)
  w.f64(50.0); // sky_diameter (Ver>=300)
  w.u32(0); // mm_3d
  w.f64(1.0); // view_scale
  w.f64(0.0); // view_origin_x
  w.f64(0.0); // view_origin_y
  w.f64(1.0); // range_scale
  w.f64(0.0); // range_origin_x
  w.f64(0.0); // range_origin_y

  for (let j = 0; j < 8; j++) {
    w.f64(1.0);
    w.f64(0.0);
    w.f64(0.0);
    w.u32(0xffffffff);
  }

  // Ver>=300 text dummy & mojiBG
  w.f64(0.0);
  w.f64(0.0);
  w.f64(0.0);
  w.u32(0);
  w.f64(0.0);
  w.f64(0.0);
  w.f64(1.0); // m_dMojiBG
  w.u32(1); // m_nMojiBG

  const fukusen = [100, 200, 300, 400, 500, 1000, 2000, 3000, 4000, 5000];
  for (const fv of fukusen) w.f64(fv);
  w.f64(0.0); // m_dRyoygawaFukusenTomeDe

  for (let n = 0; n < 10; n++) {
    w.u32(JWW_PEN_COLORS[n]);
    w.u32(1);
  }
  for (let n = 0; n < 10; n++) {
    const [col, wid, rad] = JWW_PRINTER_PENS[n];
    w.u32(col);
    w.u32(wid);
    w.f64(rad);
  }
  for (let n = 0; n < 8; n++) {
    const [pat, unit] = JWW_LINE_TYPES[n];
    w.u32(pat);
    w.u32(unit);
    w.u32(1);
    w.u32(10);
  }
  for (let n = 0; n < 5; n++) {
    const [wid, pit, pwid, ppit] = JWW_RANDOM_LINES[n];
    w.u32(JWW_RANDOM_PATTERN);
    w.u32(wid);
    w.u32(pit);
    w.u32(pwid);
    w.u32(ppit);
  }
  for (let n = 0; n < 4; n++) {
    const [pat, pit, ppit] = JWW_LONG_LINE_TYPES[n];
    w.u32(pat);
    w.u32(32);
    w.u32(pit);
    w.u32(ppit);
  }

  w.u32(0); // screen_points
  w.u32(0); // printer_points
  w.u32(1); // bitmap_first
  w.u32(0); // reverse_draw
  w.u32(0); // reverse_search
  w.u32(0); // color_print
  w.u32(1); // layer_order_print
  w.u32(1); // color_order_print
  w.u32(0); // continuous_print
  w.u32(0); // gray_print
  w.u32(10); // print_display_only (Ver>=600: +10 for 300dpi)
  w.u32(0); // drawing_time
  w.u32(0); // nEyeInit
  w.i32(-4500); // m_dEye_H_Ichi_1 (Jw_cad Ver.600 既定初期値)
  w.i32(-4500); // m_dEye_H_Ichi_2
  w.i32(-4500); // m_dEye_H_Ichi_3
  w.f64(2000.0);
  w.f64(1000000.0);
  w.f64(1000000.0);
  w.f64(1000000.0);
  w.f64(35.264389682754654);
  w.f64(0.0); // last_length
  w.f64(0.0); // last_box_x
  w.f64(0.0); // last_box_y
  w.f64(0.0); // last_radius
  w.u32(0); // solid_any_color
  w.u32(0x808080); // solid_color

  // 7. SXF Extended Settings (Ver>=420: 257 screen pens, 257 printer pens, 33 line patterns, 33 user line types)
  const sxfColorRef = (idx: number): number => {
    if (idx >= 1 && idx <= 16) {
      const [r, g, b] = SXF_COLORS_RGB[idx - 1];
      return r | (g << 8) | (b << 16);
    }
    if (idx >= 17 && idx <= 255) return 0xc0c0c0;
    return 0;
  };

  for (let n = 0; n <= 256; n++) {
    w.u32(sxfColorRef(n));
    w.u32(18);
  }
  for (let n = 0; n <= 256; n++) {
    const cname = n >= 1 && n <= 16 ? SXF_COLOR_NAMES[n - 1] : "";
    w.cstringCp932(cname);
    w.u32(sxfColorRef(n));
    w.u32(18);
    w.f64(n === 256 ? 18.0 : 0.18);
  }
  for (let n = 0; n <= 32; n++) {
    if (n < SXF_LINE_TYPES_DEF.length) {
      const [pat, unit, ppit] = SXF_LINE_TYPES_DEF[n];
      w.u32(pat);
      w.u32(unit);
      w.u32(unit > 0 ? 1 : 0);
      w.u32(ppit);
    } else {
      const unit = SXF_SPARE_UNITS[n - SXF_LINE_TYPES_DEF.length] ?? 32;
      w.u32(0);
      w.u32(unit);
      w.u32(1);
      w.u32(10);
    }
  }
  for (let n = 0; n <= 32; n++) {
    if (n >= 1 && n <= 15) {
      const pitches = SXF_LINE_PITCHES[n - 1];
      w.cstringCp932(SXF_LINE_TYPE_NAMES[n - 1]);
      w.u32(pitches.length);
      for (let j = 0; j < 10; j++) w.f64(pitches[j] ?? 0.0);
    } else {
      w.cstringCp932(n === 16 ? "undefined" : "");
      w.u32(0);
      for (let j = 0; j < 10; j++) w.f64(0.0);
    }
  }

  // 8. Text Settings (10 text styles + current text style + alignment offsets)
  for (let i = 0; i < 10; i++) {
    const [wx, hy, sp, col] = JWW_TEXT_STYLES[i];
    w.f64(wx);
    w.f64(hy);
    w.f64(sp);
    w.u32(col);
  }
  w.f64(3.0); // m_dMojiSizeX
  w.f64(3.0); // m_dMojiSizeY
  w.f64(0.5); // m_dMojiKankaku
  w.u32(2); // m_nMojiColor
  w.u32(3); // m_nMojiShu
  w.f64(0.0); // m_dMojiSeiriGyouKan
  w.f64(0.0); // m_dMojiSeiriSuu
  w.u32(0); // m_nMojiKijunZureOn
  w.f64(-1.0);
  w.f64(0.0);
  w.f64(1.0);
  w.f64(-1.0);
  w.f64(0.0);
  w.f64(1.0);

  // 9. Convert FitCAD Entities into Jw_cad Paper-Space Entities (CDataSen, CDataEnko, CDataMoji, CDataSunpou)
  const layerIndexMap = new Map<string, { layer: number; group: number; cadLayer: CadLayer }>();
  doc.layers.forEach((l, idx) => {
    const clamped = Math.min(255, idx);
    layerIndexMap.set(l.id, {
      group: Math.floor(clamped / 16),
      layer: clamped % 16,
      cadLayer: l,
    });
  });

  // Compute drawing center so entities / sheet frame sit neatly centered at (0,0) in Jw_cad paper mm
  const orientation: PaperOrientation =
    doc.printConfig?.orientation || doc.titleBlock?.orientation || "landscape";
  const frameRect = getTitleFrameWorldRect(doc, {
    paperSize,
    orientation,
    scale: scaleStr,
  });

  let centerOffsetX = 0;
  let centerOffsetY = 0;
  if (doc.titleBlock?.enabled) {
    centerOffsetX = frameRect.fx + frameRect.frameW / 2;
    centerOffsetY = frameRect.fy + frameRect.frameH / 2;
  } else if (doc.entities.length > 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const visitPt = (p: Point2D) => {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    };
    for (const e of doc.entities) {
      if (e.type === "line" || e.type === "gridAxis" || e.type === "dimension") {
        visitPt(e.p1);
        visitPt(e.p2);
      } else if (e.type === "rect" || e.type === "cloud" || e.type === "hatch") {
        visitPt({ x: e.x, y: e.y });
        visitPt({ x: e.x + e.width, y: e.y + e.height });
      } else if (e.type === "circle" || e.type === "arc" || e.type === "polygon") {
        visitPt({ x: e.center.x - e.radius, y: e.center.y - e.radius });
        visitPt({ x: e.center.x + e.radius, y: e.center.y + e.radius });
      } else if (e.type === "polyline") {
        e.points.forEach(visitPt);
      } else if (e.type === "leader") {
        visitPt(e.arrowTip);
        visitPt(e.elbow);
        visitPt(e.landing);
      } else if (e.type === "text") {
        visitPt(e.position);
      }
    }
    if (Number.isFinite(minX) && Number.isFinite(maxX)) {
      centerOffsetX = (minX + maxX) / 2;
      centerOffsetY = (minY + maxY) / 2;
    }
  }

  const toPaperX = (wx: number) => (wx - centerOffsetX) * paperFactor;
  const toPaperY = (wy: number) => (wy - centerOffsetY) * paperFactor;
  const toPaperLen = (len: number) => Math.max(0.1, Math.abs(len) * paperFactor);

  const records: JwwLowLevelRecord[] = [];

  for (const ent of doc.entities) {
    const lInfo = layerIndexMap.get(ent.layerId) ?? {
      group: 0,
      layer: 0,
      cadLayer: doc.layers[0],
    };
    const hexColor =
      ent.color === "BYLAYER" || !ent.color
        ? lInfo.cadLayer?.color || "#0f172a"
        : ent.color;
    const styleName: LineStyle =
      ent.lineStyle === "BYLAYER"
        ? lInfo.cadLayer?.lineStyle || "solid"
        : ent.lineStyle;

    const base: JwwEntityBaseProps = {
      penStyle: mapLineStyleToJwwPenStyle(styleName),
      penColor: mapHexToJwwPenColor(hexColor),
      penWidth: 0,
      layer: lInfo.layer,
      layerGroup: lInfo.group,
    };

    const pushLine = (a: Point2D, b: Point2D, overrideStyle?: number) => {
      records.push({
        kind: "sen",
        base: overrideStyle ? { ...base, penStyle: overrideStyle } : base,
        x1: toPaperX(a.x),
        y1: toPaperY(a.y),
        x2: toPaperX(b.x),
        y2: toPaperY(b.y),
      });
    };

    const pushText = (pos: Point2D, str: string, worldFontMm: number, angleDeg = 0) => {
      const sizePaperMm = Math.max(1.8, Math.min(30, worldFontMm * paperFactor));
      const cleanStr = normalizeUnicodeToCp932Safe(str || " ");
      const rad = (angleDeg * Math.PI) / 180;
      const approxLen = Math.max(1, cleanStr.length) * sizePaperMm;
      const px = toPaperX(pos.x);
      const py = toPaperY(pos.y);
      records.push({
        kind: "moji",
        base: { ...base, penStyle: 1 },
        x1: px,
        y1: py,
        x2: px + Math.cos(rad) * approxLen,
        y2: py + Math.sin(rad) * approxLen,
        sizeX: sizePaperMm,
        sizeY: sizePaperMm,
        spacing: 0.2,
        angleDeg,
        fontName: "ＭＳ ゴシック",
        text: cleanStr,
      });
    };

    if (ent.type === "line") {
      pushLine(ent.p1, ent.p2);
    } else if (ent.type === "gridAxis") {
      // 通り芯: 一点鎖線 (penStyle=5) + 通り芯記号丸枠 (CDataEnko) + 記号文字 (CDataMoji)
      pushLine(ent.p1, ent.p2, 5);
      const bubbleRadiusWorld = 200;
      const ang = Math.atan2(ent.p1.y - ent.p2.y, ent.p1.x - ent.p2.x);
      const bc = {
        x: ent.p1.x + Math.cos(ang) * bubbleRadiusWorld,
        y: ent.p1.y + Math.sin(ang) * bubbleRadiusWorld,
      };
      records.push({
        kind: "enko",
        base: { ...base, penStyle: 1 },
        cx: toPaperX(bc.x),
        cy: toPaperY(bc.y),
        radius: toPaperLen(bubbleRadiusWorld),
        startRad: 0,
        sweepRad: Math.PI * 2,
        fullCircle: true,
      });
      pushText(
        { x: bc.x - bubbleRadiusWorld * 0.55, y: bc.y - bubbleRadiusWorld * 0.45 },
        ent.label,
        160
      );
    } else if (ent.type === "rect") {
      const p1 = { x: ent.x, y: ent.y };
      const p2 = { x: ent.x + ent.width, y: ent.y };
      const p3 = { x: ent.x + ent.width, y: ent.y + ent.height };
      const p4 = { x: ent.x, y: ent.y + ent.height };
      pushLine(p1, p2);
      pushLine(p2, p3);
      pushLine(p3, p4);
      pushLine(p4, p1);
    } else if (ent.type === "polyline") {
      for (let i = 0; i < ent.points.length - 1; i++) {
        pushLine(ent.points[i], ent.points[i + 1]);
      }
      if (ent.closed && ent.points.length > 2) {
        pushLine(ent.points[ent.points.length - 1], ent.points[0]);
      }
    } else if (ent.type === "polygon") {
      const pts: Point2D[] = [];
      for (let i = 0; i < ent.sides; i++) {
        const ang = (Math.PI * 2 * i) / ent.sides;
        pts.push({
          x: ent.center.x + Math.cos(ang) * ent.radius,
          y: ent.center.y + Math.sin(ang) * ent.radius,
        });
      }
      for (let i = 0; i < pts.length; i++) {
        pushLine(pts[i], pts[(i + 1) % pts.length]);
      }
    } else if (ent.type === "circle") {
      records.push({
        kind: "enko",
        base,
        cx: toPaperX(ent.center.x),
        cy: toPaperY(ent.center.y),
        radius: toPaperLen(ent.radius),
        startRad: 0,
        sweepRad: Math.PI * 2,
        fullCircle: true,
      });
    } else if (ent.type === "arc") {
      let sweep = ent.endAngle - ent.startAngle;
      while (sweep <= 0) sweep += Math.PI * 2;
      records.push({
        kind: "enko",
        base,
        cx: toPaperX(ent.center.x),
        cy: toPaperY(ent.center.y),
        radius: toPaperLen(ent.radius),
        startRad: ent.startAngle,
        sweepRad: sweep,
        fullCircle: false,
      });
    } else if (ent.type === "text") {
      pushText(ent.position, ent.text, ent.fontSize, ent.rotation || 0);
    } else if (ent.type === "leader") {
      pushLine(ent.arrowTip, ent.elbow, 1);
      pushLine(ent.elbow, ent.landing, 1);
      pushText(
        { x: Math.min(ent.elbow.x, ent.landing.x), y: ent.elbow.y + 50 },
        ent.text,
        140
      );
    } else if (ent.type === "dimension") {
      let d1: Point2D;
      let d2: Point2D;
      let valMm: number;
      if (ent.dimMode === "horizontal") {
        const y = ent.p1.y + ent.offset;
        d1 = { x: ent.p1.x, y };
        d2 = { x: ent.p2.x, y };
        valMm = Math.abs(ent.p2.x - ent.p1.x);
      } else if (ent.dimMode === "vertical") {
        const x = ent.p1.x + ent.offset;
        d1 = { x, y: ent.p1.y };
        d2 = { x, y: ent.p2.y };
        valMm = Math.abs(ent.p2.y - ent.p1.y);
      } else {
        const ang = Math.atan2(ent.p2.y - ent.p1.y, ent.p2.x - ent.p1.x);
        const nx = -Math.sin(ang) * ent.offset;
        const ny = Math.cos(ang) * ent.offset;
        d1 = { x: ent.p1.x + nx, y: ent.p1.y + ny };
        d2 = { x: ent.p2.x + nx, y: ent.p2.y + ny };
        valMm = Math.hypot(ent.p2.x - ent.p1.x, ent.p2.y - ent.p1.y);
      }
      const label = ent.overrideText || Math.round(valMm).toLocaleString();
      const angDeg =
        (Math.atan2(d2.y - d1.y, d2.x - d1.x) * 180) / Math.PI;
      records.push({
        kind: "sunpou",
        base: { ...base, penStyle: 1 },
        dimLine: {
          x1: toPaperX(d1.x),
          y1: toPaperY(d1.y),
          x2: toPaperX(d2.x),
          y2: toPaperY(d2.y),
        },
        ext1: {
          x1: toPaperX(ent.p1.x),
          y1: toPaperY(ent.p1.y),
          x2: toPaperX(d1.x),
          y2: toPaperY(d1.y),
        },
        ext2: {
          x1: toPaperX(ent.p2.x),
          y1: toPaperY(ent.p2.y),
          x2: toPaperX(d2.x),
          y2: toPaperY(d2.y),
        },
        mojiPos: {
          x: toPaperX((d1.x + d2.x) / 2),
          y: toPaperY((d1.y + d2.y) / 2) + 0.8,
          angleDeg: angDeg,
          text: normalizeUnicodeToCp932Safe(label),
          sizeMm: 2.8,
        },
      });
    } else if (ent.type === "cloud") {
      // Cloud arcs decomposed into scalloped outward Jw_cad CDataEnko arcs along perimeter
      const x0 = Math.min(ent.x, ent.x + ent.width);
      const y0 = Math.min(ent.y, ent.y + ent.height);
      const wBox = Math.abs(ent.width);
      const hBox = Math.abs(ent.height);
      const corners = [
        { x: x0, y: y0 },
        { x: x0 + wBox, y: y0 },
        { x: x0 + wBox, y: y0 + hBox },
        { x: x0, y: y0 + hBox },
      ];
      // Counter-clockwise perimeter has outward normal to the right (clockwise edge walk = outward normal on left)
      const cwCorners = [corners[0], corners[3], corners[2], corners[1]];
      for (let side = 0; side < 4; side++) {
        const a = cwCorners[side];
        const b = cwCorners[(side + 1) % 4];
        const edgeLen = Math.hypot(b.x - a.x, b.y - a.y);
        const steps = Math.max(2, Math.round(edgeLen / 220));
        const dx = (b.x - a.x) / steps;
        const dy = (b.y - a.y) / steps;
        const chord = Math.hypot(dx, dy);
        if (chord < 1) continue;
        const rWorld = chord * 0.58;
        const hOff = Math.sqrt(Math.max(0, rWorld * rWorld - (chord * 0.5) ** 2));
        // Left-hand outward normal for CW walk in +Y-up space: (-dy, dx) / chord
        const nx = -dy / chord;
        const ny = dx / chord;
        for (let k = 0; k < steps; k++) {
          const pA = { x: a.x + dx * k, y: a.y + dy * k };
          const pB = { x: a.x + dx * (k + 1), y: a.y + dy * (k + 1) };
          const cx = (pA.x + pB.x) / 2 - nx * hOff;
          const cy = (pA.y + pB.y) / 2 - ny * hOff;
          const aStart = Math.atan2(pB.y - cy, pB.x - cx);
          const aEnd = Math.atan2(pA.y - cy, pA.x - cx);
          let sweep = aEnd - aStart;
          while (sweep <= 0) sweep += Math.PI * 2;
          if (sweep > Math.PI * 1.6) {
            // Swap so outward ~140-deg puff is drawn
            let rev = aStart - aEnd;
            while (rev <= 0) rev += Math.PI * 2;
            records.push({
              kind: "enko",
              base: { ...base, penStyle: 1 },
              cx: toPaperX(cx),
              cy: toPaperY(cy),
              radius: toPaperLen(rWorld),
              startRad: aEnd,
              sweepRad: rev,
              fullCircle: false,
            });
          } else {
            records.push({
              kind: "enko",
              base: { ...base, penStyle: 1 },
              cx: toPaperX(cx),
              cy: toPaperY(cy),
              radius: toPaperLen(rWorld),
              startRad: aStart,
              sweepRad: sweep,
              fullCircle: false,
            });
          }
        }
      }
      if (ent.note) {
        pushText({ x: x0, y: y0 + hBox + 80 }, ent.note, 140);
      }
    } else if (ent.type === "hatch") {
      // Boundary + clipped diagonal hatch segments as CDataSen
      const xMin = ent.x;
      const yMin = ent.y;
      const xMax = ent.x + ent.width;
      const yMax = ent.y + ent.height;
      pushLine({ x: xMin, y: yMin }, { x: xMax, y: yMin });
      pushLine({ x: xMax, y: yMin }, { x: xMax, y: yMax });
      pushLine({ x: xMax, y: yMax }, { x: xMin, y: yMax });
      pushLine({ x: xMin, y: yMax }, { x: xMin, y: yMin });
      const pitch = Math.max(80, ent.pitch || 200);
      for (let c = xMin - ent.height; c <= xMax; c += pitch) {
        const pts: Point2D[] = [];
        // Intersect y - yMin = x - c with box [xMin,xMax]x[yMin,yMax]
        const yAtLeft = yMin + (xMin - c);
        if (yAtLeft >= yMin && yAtLeft <= yMax) pts.push({ x: xMin, y: yAtLeft });
        const yAtRight = yMin + (xMax - c);
        if (yAtRight >= yMin && yAtRight <= yMax) pts.push({ x: xMax, y: yAtRight });
        const xAtBot = c;
        if (xAtBot > xMin && xAtBot < xMax) pts.push({ x: xAtBot, y: yMin });
        const xAtTop = c + ent.height;
        if (xAtTop > xMin && xAtTop < xMax) pts.push({ x: xAtTop, y: yMax });
        if (pts.length >= 2) {
          pushLine(pts[0], pts[1]);
        }
      }
    }
  }

  // 9.5 Dynamic Bottom-Strip Title Frame (外枠四角＋下端1行帯状表題欄の動的出力: entitiesには固定焼き込みしない)
  if (doc.titleBlock?.enabled) {
    const stripLayout = computeBottomTitleStripWorldLayout(doc, frameRect, {
      paperSize,
      scaleLabel: scaleStr,
      hasStripQr: false,
    });
    const frameBase: JwwEntityBaseProps = {
      penStyle: 1,
      penColor: 2, // 黒
      penWidth: 0,
      layer: 0,
      layerGroup: 0,
    };
    const pushFrameSeg = (ax: number, ay: number, bx: number, by: number) => {
      records.push({
        kind: "sen",
        base: frameBase,
        x1: toPaperX(ax),
        y1: toPaperY(ay),
        x2: toPaperX(bx),
        y2: toPaperY(by),
      });
    };
    // 外枠4辺
    pushFrameSeg(stripLayout.ix0, stripLayout.iy0, stripLayout.ix1, stripLayout.iy0);
    pushFrameSeg(stripLayout.ix1, stripLayout.iy0, stripLayout.ix1, stripLayout.iy1);
    pushFrameSeg(stripLayout.ix1, stripLayout.iy1, stripLayout.ix0, stripLayout.iy1);
    pushFrameSeg(stripLayout.ix0, stripLayout.iy1, stripLayout.ix0, stripLayout.iy0);
    // 下端帯の上境界線
    const stripTopWorldY = stripLayout.iy0 + stripLayout.stripH;
    pushFrameSeg(stripLayout.ix0, stripTopWorldY, stripLayout.ix1, stripTopWorldY);

    for (let i = 0; i < stripLayout.cells.length; i++) {
      const cell = stripLayout.cells[i];
      if (i < stripLayout.cells.length - 1) {
        pushFrameSeg(cell.x1, stripLayout.iy0, cell.x1, stripTopWorldY);
      }
      const padWorld = 1.6 * scaleDenom;
      const capPaperSize = 2.0;
      const valPaperSize = 3.2;
      const capStr = normalizeUnicodeToCp932Safe(cell.caption);
      const valStr = normalizeUnicodeToCp932Safe(cell.value);
      const cxPaper = toPaperX(cell.x0 + padWorld);
      const capYPaper = toPaperY(stripLayout.iy0 + stripLayout.stripH * 0.68);
      const valYPaper = toPaperY(stripLayout.iy0 + stripLayout.stripH * 0.18);

      records.push({
        kind: "moji",
        base: { ...frameBase, penColor: 9 },
        x1: cxPaper,
        y1: capYPaper,
        x2: cxPaper + Math.max(1, capStr.length) * capPaperSize,
        y2: capYPaper,
        sizeX: capPaperSize,
        sizeY: capPaperSize,
        spacing: 0.1,
        angleDeg: 0,
        fontName: "ＭＳ ゴシック",
        text: capStr,
      });
      records.push({
        kind: "moji",
        base: frameBase,
        x1: cxPaper,
        y1: valYPaper,
        x2: cxPaper + Math.max(1, valStr.length) * valPaperSize,
        y2: valYPaper,
        sizeX: valPaperSize,
        sizeY: valPaperSize,
        spacing: 0.2,
        angleDeg: 0,
        fontName: "ＭＳ ゴシック",
        text: valStr,
      });
    }
  }

  // 10. Serialize m_DataList (CObList of CData*)
  w.writeCount(records.length);
  for (const rec of records) {
    if (rec.kind === "sen") {
      w.writeObjectTag("CDataSen", version);
      writeJwwBase(w, rec.base, version);
      w.f64(rec.x1 ?? 0);
      w.f64(rec.y1 ?? 0);
      w.f64(rec.x2 ?? 0);
      w.f64(rec.y2 ?? 0);
    } else if (rec.kind === "enko") {
      w.writeObjectTag("CDataEnko", version);
      writeJwwBase(w, rec.base, version);
      w.f64(rec.cx ?? 0);
      w.f64(rec.cy ?? 0);
      w.f64(rec.radius ?? 1);
      w.f64(rec.startRad ?? 0);
      w.f64(rec.sweepRad ?? Math.PI * 2);
      w.f64(0.0); // tilt
      w.f64(1.0); // flatness
      w.u32(rec.fullCircle ? 1 : 0);
    } else if (rec.kind === "moji") {
      w.writeObjectTag("CDataMoji", version);
      writeJwwBase(w, rec.base, version);
      w.f64(rec.x1 ?? 0);
      w.f64(rec.y1 ?? 0);
      w.f64(rec.x2 ?? 0);
      w.f64(rec.y2 ?? 0);
      w.u32(0); // m_nMojiShu (0 = arbitrary size)
      w.f64(rec.sizeX ?? 3.0);
      w.f64(rec.sizeY ?? 3.0);
      w.f64(rec.spacing ?? 0.2);
      w.f64(rec.angleDeg ?? 0.0);
      w.cstringCp932(rec.fontName ?? "ＭＳ ゴシック");
      w.cstringCp932(rec.text ?? "");
    } else if (rec.kind === "sunpou" && rec.dimLine && rec.ext1 && rec.ext2 && rec.mojiPos) {
      // CDataSunpou (Ver>=420 structure: CData + m_Sen + m_Moji + WORD bSxfMode + m_SenHo1 + m_SenHo2 + 4 CDataTen)
      w.writeObjectTag("CDataSunpou", version);
      writeJwwBase(w, rec.base, version);

      // m_Sen (Dimension line)
      writeJwwBase(w, rec.base, version);
      w.f64(rec.dimLine.x1);
      w.f64(rec.dimLine.y1);
      w.f64(rec.dimLine.x2);
      w.f64(rec.dimLine.y2);

      // m_Moji (Dimension value text)
      writeJwwBase(w, { ...rec.base, penStyle: 1 }, version);
      w.f64(rec.mojiPos.x);
      w.f64(rec.mojiPos.y);
      w.f64(rec.mojiPos.x + rec.mojiPos.text.length * rec.mojiPos.sizeMm);
      w.f64(rec.mojiPos.y);
      w.u32(2);
      w.f64(rec.mojiPos.sizeMm);
      w.f64(rec.mojiPos.sizeMm);
      w.f64(0.2);
      w.f64(rec.mojiPos.angleDeg);
      w.cstringCp932("ＭＳ ゴシック");
      w.cstringCp932(rec.mojiPos.text);

      // Ver >= 420 SXF dimension parts
      w.u16(0); // m_bSxfMode
      for (const ext of [rec.ext1, rec.ext2]) {
        writeJwwBase(w, rec.base, version);
        w.f64(ext.x1);
        w.f64(ext.y1);
        w.f64(ext.x2);
        w.f64(ext.y2);
      }
      const pts = [
        { x: rec.dimLine.x1, y: rec.dimLine.y1 },
        { x: rec.dimLine.x2, y: rec.dimLine.y2 },
        { x: rec.ext1.x1, y: rec.ext1.y1 },
        { x: rec.ext2.x1, y: rec.ext2.y1 },
      ];
      for (const pt of pts) {
        writeJwwBase(w, { ...rec.base, penStyle: 1 }, version);
        w.f64(pt.x);
        w.f64(pt.y);
        w.u32(0); // m_bKariten
      }
    }
  }

  // 11. Block Definitions List (m_DataListList: 0 blocks)
  w.writeCount(0);

  return w.toBuffer();
}

// ============================================================================
// 正規 MFC CArchive JWW バイナリリーダー（ラウンドトリップ検証および実ファイルインポート用）
// ============================================================================

class MfcArchiveReader {
  private buf: Buffer;
  public pos: number;
  public unicode: boolean | null = null;
  private classTable = new Map<number, { name: string; schema: number }>();
  private nextPid = 1;

  constructor(buf: Buffer, start = 0) {
    this.buf = buf;
    this.pos = start;
  }

  get remaining(): number {
    return Math.max(0, this.buf.length - this.pos);
  }

  take(n: number): Buffer {
    if (this.pos + n > this.buf.length) {
      throw new Error("JWW_EOF");
    }
    const sub = this.buf.subarray(this.pos, this.pos + n);
    this.pos += n;
    return sub;
  }

  u8(): number {
    return this.take(1).readUInt8(0);
  }

  u16(): number {
    return this.take(2).readUInt16LE(0);
  }

  u32(): number {
    return this.take(4).readUInt32LE(0);
  }

  i32(): number {
    return this.take(4).readInt32LE(0);
  }

  f64(): number {
    return this.take(8).readDoubleLE(0);
  }

  cstring(): string {
    let isUni = false;
    let len = this.u8();
    if (len === 0xff) {
      len = this.u16();
      if (len === 0xfffe) {
        isUni = true;
        len = this.u8();
        if (len === 0xff) {
          len = this.u16();
          if (len === 0xffff) {
            len = this.u32();
          }
        }
      } else if (len === 0xffff) {
        len = this.u32();
      }
    }
    if (this.unicode === null) this.unicode = isUni;
    const byteLen = isUni ? len * 2 : len;
    const slice = this.take(byteLen);
    const decoded = isUni
      ? slice.toString("utf16le")
      : iconv.decode(slice, "cp932");
    return decoded.replace(/\0+$/, "");
  }

  readCount(): number {
    const w = this.u16();
    return w === 0xffff ? this.u32() : w;
  }

  readObjectClass(): string | null {
    const word = this.u16();
    if (word === NEW_CLASS_TAG) {
      const schema = this.u16();
      const nameLen = this.u16();
      const name = this.take(nameLen).toString("ascii");
      this.classTable.set(this.nextPid, { name, schema });
      this.nextPid++;
      return name;
    }
    const big = word === BIG_OBJECT_TAG;
    const tag = big
      ? this.u32()
      : (((word & CLASS_TAG) << 16) >>> 0) | (word & 0x7fff);
    if ((tag & BIG_CLASS_TAG) !== 0) {
      const pid = (tag & ~BIG_CLASS_TAG) >>> 0;
      if (pid === 0) return null;
      const entry = this.classTable.get(pid);
      if (!entry) throw new Error(`UNKNOWN_JWW_CLASS_PID_${pid}`);
      return entry.name;
    }
    if (tag === 0) return null;
    throw new Error("UNSUPPORTED_OBJECT_BACKREF");
  }

  reserveObjectPid(): void {
    this.nextPid++;
  }
}

function findJwwEntityListOffset(buf: Buffer): number | null {
  for (let i = 100; i + 14 < buf.length; i++) {
    if (buf[i] !== 0xff || buf[i + 1] !== 0xff) continue;
    const nameLen = buf.readUInt16LE(i + 4);
    if (nameLen < 8 || nameLen > 32) continue;
    if (buf.subarray(i + 6, i + 11).toString("ascii") !== "CData") continue;
    if (i >= 6 && buf[i - 6] === 0xff && buf[i - 5] === 0xff) {
      const bigCount = buf.readUInt32LE(i - 4);
      if (bigCount >= 0xffff && bigCount * 20 <= buf.length) {
        return i - 6;
      }
    }
    return i - 2;
  }
  return null;
}

export function parseGenuineJwwBinary(
  fileName: string,
  buffer: Buffer
): CadDocument {
  const baseTitle = fileName.replace(/\.jww$/i, "") || "JWW読込図面";
  const r = new MfcArchiveReader(buffer, 8);
  const version = r.u32();
  const memo = r.cstring();
  const paperCode = r.u32();
  const _writeGroup = r.u32();
  void _writeGroup;

  const groupScales: number[] = [];
  const layerStates: number[][] = [];
  for (let g = 0; g < 16; g++) {
    r.u32(); // gState
    r.u32(); // writeLay
    const scale = r.f64();
    groupScales.push(scale > 0 && Number.isFinite(scale) ? scale : 50);
    r.u32(); // gProtect
    const lStates: number[] = [];
    for (let l = 0; l < 16; l++) {
      lStates.push(r.u32());
      r.u32(); // lProtect
    }
    layerStates.push(lStates);
  }

  // Skip General Settings before Layer Names (23*4 + 8*8 = 156 bytes)
  r.take(23 * 4 + 8 * 8);

  const layerNames: string[] = [];
  for (let i = 0; i < 256; i++) {
    layerNames.push(r.cstring());
  }
  for (let g = 0; g < 16; g++) {
    r.cstring(); // groupNames
  }

  // Position directly at the start of CObList m_DataList (works across all Jw_cad versions 2.xx - 10.xx!)
  const detectedListStart = findJwwEntityListOffset(buffer);
  if (detectedListStart !== null && detectedListStart >= r.pos) {
    r.pos = detectedListStart;
  } else {
    // Empty entity list fallback: advance through Display + SXF + Text settings
    if (version >= 300) r.take(16);
    r.take(28 + 52);
    const jumpCount = version >= 300 ? 8 : 4;
    for (let j = 0; j < jumpCount; j++) {
      r.take(24 + (version >= 300 ? 4 : 0));
    }
    if (version >= 300) r.take(56);
    r.take(88 + 532 + 44);
    if (version >= 223) r.take(60);
    if (version >= 225) r.take(32);
    if (version >= 230) r.take(8);
    if (version >= 420 && r.remaining > 4000) {
      r.take(257 * 8);
      for (let n = 0; n <= 256; n++) {
        r.cstring();
        r.take(16);
      }
      r.take(33 * 16);
      for (let n = 0; n <= 32; n++) {
        r.cstring();
        r.take(84);
      }
    }
    if (r.remaining >= 384) {
      r.take(380);
    }
  }

  const paperSize: PaperSize =
    paperCode === 1
      ? "A1"
      : paperCode === 2
        ? "A2"
        : paperCode === 4
          ? "A4"
          : "A3";
  const primaryScale = Math.round(groupScales[0] || 50);

  const doc = createInitialCadDocument({
    title: normalizeArchitecturalSymbolsToUnicode(baseTitle),
    drawingNumber: "JWW-01",
    paperSize,
    scale: `1:${primaryScale}`,
    initialState: "blank",
  });
  if (memo) {
    doc.titleBlock.siteBenchmarkNote = normalizeArchitecturalSymbolsToUnicode(memo);
  }

  const layerIdBySlot = new Map<number, string>();
  doc.layers = [];

  const ensureSlotLayer = (group: number, layer: number, penColor: number): string => {
    const slot = (group & 0x0f) * 16 + (layer & 0x0f);
    const existing = layerIdBySlot.get(slot);
    if (existing) return existing;
    const rawName = layerNames[slot]?.trim();
    const id = `jww-lay-${group}-${layer}`;
    const paletteHex: Record<number, string> = {
      1: "#0284c7",
      2: "#0f172a",
      3: "#16a34a",
      4: "#0891b2",
      5: "#9333ea",
      6: "#dc2626",
      7: "#ca8a04",
      8: "#2563eb",
      9: "#64748b",
    };
    doc.layers.push({
      id,
      name: rawName
        ? normalizeArchitecturalSymbolsToUnicode(rawName)
        : `${group.toString(16).toUpperCase()}-${layer.toString(16).toUpperCase()}`,
      color: paletteHex[penColor] || "#0f172a",
      lineStyle: "solid",
      lineWidth: 1.5,
      visible: (layerStates[group]?.[layer] ?? 2) !== 0,
      locked: false,
    });
    layerIdBySlot.set(slot, id);
    return id;
  };

  const readBase = () => {
    const group = r.u32();
    const penStyle = r.u8();
    const penColor = r.u16();
    const penWidth = version >= 351 ? r.u16() : 0;
    const layer = r.u16() & 0x0f;
    const layerGroup = r.u16() & 0x0f;
    const flag = r.u16();
    return { group, penStyle, penColor, penWidth, layer, layerGroup, flag };
  };

  const penStyleToCad = (ps: number): LineStyle => {
    if (ps === 5 || ps === 6 || ps === 7 || ps === 8) return "center";
    if (ps === 2) return "dotted";
    if (ps >= 3 && ps <= 9) return "dashed";
    return "solid";
  };

  const entityCount = r.readCount();
  for (let i = 0; i < entityCount; i++) {
    const cls = r.readObjectClass();
    if (!cls) continue;
    r.reserveObjectPid();

    const b = readBase();
    const gScale = groupScales[b.layerGroup] || primaryScale;
    const layerId = ensureSlotLayer(b.layerGroup, b.layer, b.penColor);
    const lStyle = penStyleToCad(b.penStyle);
    const entId = `jww-ent-${i + 1}`;

    if (cls === "CDataSen") {
      const x1 = r.f64() * gScale;
      const y1 = r.f64() * gScale;
      const x2 = r.f64() * gScale;
      const y2 = r.f64() * gScale;
      doc.entities.push({
        id: entId,
        type: "line",
        layerId,
        color: "BYLAYER",
        lineStyle: lStyle,
        lineWidth: 0,
        p1: { x: Math.round(x1 * 100) / 100, y: Math.round(y1 * 100) / 100 },
        p2: { x: Math.round(x2 * 100) / 100, y: Math.round(y2 * 100) / 100 },
      });
    } else if (cls === "CDataEnko") {
      const cx = r.f64() * gScale;
      const cy = r.f64() * gScale;
      const rad = Math.abs(r.f64()) * gScale;
      const startAngle = r.f64();
      const sweepAngle = r.f64();
      const _tilt = r.f64();
      const _flat = r.f64();
      void _tilt;
      void _flat;
      const fullFlg = r.u32();
      if (fullFlg !== 0 || Math.abs(Math.abs(sweepAngle) - Math.PI * 2) < 1e-3) {
        doc.entities.push({
          id: entId,
          type: "circle",
          layerId,
          color: "BYLAYER",
          lineStyle: lStyle,
          lineWidth: 0,
          center: { x: Math.round(cx * 100) / 100, y: Math.round(cy * 100) / 100 },
          radius: Math.round(rad * 100) / 100,
        });
      } else {
        doc.entities.push({
          id: entId,
          type: "arc",
          layerId,
          color: "BYLAYER",
          lineStyle: lStyle,
          lineWidth: 0,
          center: { x: Math.round(cx * 100) / 100, y: Math.round(cy * 100) / 100 },
          radius: Math.round(rad * 100) / 100,
          startAngle,
          endAngle: startAngle + sweepAngle,
        });
      }
    } else if (cls === "CDataMoji") {
      const x1 = r.f64() * gScale;
      const y1 = r.f64() * gScale;
      r.f64();
      r.f64();
      r.u32(); // mojiShu
      const sizeX = r.f64();
      const sizeY = r.f64();
      void sizeX;
      r.f64(); // kankaku
      const deg = r.f64();
      r.cstring(); // fontName
      const content = normalizeArchitecturalSymbolsToUnicode(r.cstring());
      if (content.trim()) {
        doc.entities.push({
          id: entId,
          type: "text",
          layerId,
          color: "BYLAYER",
          lineStyle: "BYLAYER",
          lineWidth: 0,
          position: { x: Math.round(x1 * 100) / 100, y: Math.round(y1 * 100) / 100 },
          fontSize: Math.max(40, Math.round(sizeY * gScale)),
          rotation: deg,
          text: content,
        });
      }
    } else if (cls === "CDataTen") {
      const px = r.f64() * gScale;
      const py = r.f64() * gScale;
      r.u32();
      if (b.penStyle === 100) {
        r.u32();
        r.f64();
        r.f64();
      }
      doc.entities.push({
        id: entId,
        type: "circle",
        layerId,
        color: "BYLAYER",
        lineStyle: "solid",
        lineWidth: 0,
        center: { x: px, y: py },
        radius: 15,
      });
    } else if (cls === "CDataSolid") {
      const pts: Point2D[] = [];
      for (let k = 0; k < 4; k++) {
        pts.push({ x: r.f64() * gScale, y: r.f64() * gScale });
      }
      if (b.penColor === 10) r.u32();
      doc.entities.push({
        id: entId,
        type: "polyline",
        layerId,
        color: "BYLAYER",
        lineStyle: "solid",
        lineWidth: 0,
        points: pts,
        closed: true,
      });
    } else if (cls === "CDataSunpou") {
      // m_Sen
      readBase();
      const sx1 = r.f64() * gScale;
      const sy1 = r.f64() * gScale;
      const sx2 = r.f64() * gScale;
      const sy2 = r.f64() * gScale;
      // m_Moji
      readBase();
      r.f64();
      r.f64();
      r.f64();
      r.f64();
      r.u32();
      r.f64();
      r.f64();
      r.f64();
      r.f64();
      r.cstring();
      const dimText = normalizeArchitecturalSymbolsToUnicode(r.cstring());
      let p1 = { x: sx1, y: sy1 };
      let p2 = { x: sx2, y: sy2 };
      if (version >= 420) {
        r.u16(); // sxfMode
        for (let k = 0; k < 2; k++) {
          readBase();
          r.f64();
          r.f64();
          r.f64();
          r.f64();
        }
        for (let k = 0; k < 4; k++) {
          const tb = readBase();
          const tx = r.f64() * gScale;
          const ty = r.f64() * gScale;
          r.u32();
          if (tb.penStyle === 100) {
            r.u32();
            r.f64();
            r.f64();
          }
          if (k === 2) p1 = { x: tx, y: ty };
          if (k === 3) p2 = { x: tx, y: ty };
        }
      }
      doc.entities.push({
        id: entId,
        type: "dimension",
        layerId,
        color: "BYLAYER",
        lineStyle: "solid",
        lineWidth: 0,
        dimMode:
          Math.abs(sy2 - sy1) < 1
            ? "horizontal"
            : Math.abs(sx2 - sx1) < 1
              ? "vertical"
              : "aligned",
        p1,
        p2,
        offset: sy1 - p1.y || sx1 - p1.x || -300,
        overrideText: dimText || undefined,
      });
    } else if (cls === "CDataBlock") {
      r.take(8 * 5 + 4);
    }
  }

  if (doc.layers.length === 0) {
    doc.layers = createInitialCadDocument({ initialState: "blank" }).layers;
  }
  doc.activeLayerId = doc.layers[0].id;
  return doc;
}

// ============================================================================
// Jw_cad 完全互換 AutoCAD R12 (AC1009 / CP932) DXF エクスポーター
// Jw_cad が最も確実に読み込める厳格な AC1009 仕様（LTYPEテーブル・3DFACE/LINE/CIRCLE/ARC/TEXT全3D座標必須）
// ============================================================================

function mapHexToAciColor(hex: string): number {
  const clean = hex.replace("#", "").toLowerCase();
  if (clean.length !== 6) return 7;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (r > 180 && g < 90 && b < 90) return 1; // Red
  if (g > 130 && r < 100 && b < 100) return 3; // Green
  if (b > 170 && r > 90) return 6; // Magenta
  if (b > 170) return 5; // Blue
  if (r > 180 && g > 100 && b < 80) return 30; // Orange
  return 7; // White/Black
}

function mapLineStyleToDxfLtype(style: LineStyle): string {
  switch (style) {
    case "dashed":
      return "DASHED";
    case "center":
      return "CENTER";
    case "dotted":
      return "DOT";
    default:
      return "CONTINUOUS";
  }
}

export function exportCadToDxfBuffer(
  doc: CadDocument,
  encoding: "cp932" | "utf8" = "cp932"
): Buffer {
  const lines: string[] = [];
  const push = (code: number, value: string | number) => {
    lines.push(String(code).padStart(3, " "), String(value));
  };

  // Compute extents for $EXTMIN / $EXTMAX (required by Jw_cad DXF reader for initial zoom)
  const scaleStr = doc.printConfig?.scale || doc.titleBlock?.scale || "1:50";
  const scaleDenom = Math.max(1, Number(scaleStr.split(":")[1]) || 50);
  const paperSize: PaperSize =
    doc.printConfig?.paperSize || doc.titleBlock?.paperSize || "A3";
  const orientation: PaperOrientation =
    doc.printConfig?.orientation || doc.titleBlock?.orientation || "landscape";
  const frameRect = getTitleFrameWorldRect(doc, {
    paperSize,
    orientation,
    scale: scaleStr,
  });

  let minX = -1000;
  let minY = -1000;
  let maxX = 10000;
  let maxY = 7000;
  if (doc.entities.length > 0 || doc.titleBlock?.enabled) {
    minX = Infinity;
    minY = Infinity;
    maxX = -Infinity;
    maxY = -Infinity;
    if (doc.titleBlock?.enabled) {
      minX = Math.min(minX, frameRect.fx);
      minY = Math.min(minY, frameRect.fy);
      maxX = Math.max(maxX, frameRect.fx + frameRect.frameW);
      maxY = Math.max(maxY, frameRect.fy + frameRect.frameH);
    }
    for (const e of doc.entities) {
      if ("p1" in e && "p2" in e) {
        minX = Math.min(minX, e.p1.x, e.p2.x);
        minY = Math.min(minY, e.p1.y, e.p2.y);
        maxX = Math.max(maxX, e.p1.x, e.p2.x);
        maxY = Math.max(maxY, e.p1.y, e.p2.y);
      } else if ("x" in e && "width" in e) {
        minX = Math.min(minX, e.x);
        minY = Math.min(minY, e.y);
        maxX = Math.max(maxX, e.x + e.width);
        maxY = Math.max(maxY, e.y + e.height);
      } else if ("center" in e && "radius" in e) {
        minX = Math.min(minX, e.center.x - e.radius);
        minY = Math.min(minY, e.center.y - e.radius);
        maxX = Math.max(maxX, e.center.x + e.radius);
        maxY = Math.max(maxY, e.center.y + e.radius);
      }
    }
    if (!Number.isFinite(minX)) {
      minX = -1000;
      minY = -1000;
      maxX = 10000;
      maxY = 7000;
    } else {
      const padX = Math.max(600, (maxX - minX) * 0.15);
      const padY = Math.max(600, (maxY - minY) * 0.15);
      minX -= padX;
      minY -= padY;
      maxX += padX;
      maxY += padY;
    }
  }

  // 1. HEADER (Strict AutoCAD R12 AC1009 for maximum Jw_cad compatibility)
  push(0, "SECTION");
  push(2, "HEADER");
  push(9, "$ACADVER");
  push(1, "AC1009");
  push(9, "$DWGCODEPAGE");
  push(3, encoding === "cp932" ? "dos932" : "UTF-8");
  push(9, "$DIMSCALE");
  push(40, scaleDenom.toFixed(3));
  push(9, "$LTSCALE");
  push(40, scaleDenom.toFixed(3));
  push(9, "$LIMMIN");
  push(10, minX.toFixed(3));
  push(20, minY.toFixed(3));
  push(9, "$LIMMAX");
  push(10, maxX.toFixed(3));
  push(20, maxY.toFixed(3));
  push(9, "$EXTMIN");
  push(10, minX.toFixed(3));
  push(20, minY.toFixed(3));
  push(30, "0.0");
  push(9, "$EXTMAX");
  push(10, maxX.toFixed(3));
  push(20, maxY.toFixed(3));
  push(30, "0.0");
  push(0, "ENDSEC");

  // 2. TABLES (LTYPE + LAYER)
  push(0, "SECTION");
  push(2, "TABLES");

  // LTYPE Table (Jw_cad matches CONTINUOUS, DASHED, CENTER, DOT)
  push(0, "TABLE");
  push(2, "LTYPE");
  push(70, 4);

  push(0, "LTYPE");
  push(2, "CONTINUOUS");
  push(70, 0);
  push(3, "Solid line");
  push(72, 65);
  push(73, 0);
  push(40, "0.0");

  push(0, "LTYPE");
  push(2, "DASHED");
  push(70, 0);
  push(3, "__ __ __");
  push(72, 65);
  push(73, 2);
  push(40, "150.0");
  push(49, "100.0");
  push(49, "-50.0");

  push(0, "LTYPE");
  push(2, "CENTER");
  push(70, 0);
  push(3, "____ _ ____");
  push(72, 65);
  push(73, 4);
  push(40, "400.0");
  push(49, "250.0");
  push(49, "-50.0");
  push(49, "50.0");
  push(49, "-50.0");

  push(0, "LTYPE");
  push(2, "DOT");
  push(70, 0);
  push(3, ". . . .");
  push(72, 65);
  push(73, 2);
  push(40, "50.0");
  push(49, "5.0");
  push(49, "-45.0");

  push(0, "ENDTAB");

  // LAYER Table
  const sanitizeLayerName = (raw: string, idx: number) => {
    const cleaned = raw.replace(/[<>/\\":;?*,=`]/g, "_").trim() || `LAYER_${idx}`;
    return encoding === "cp932" ? normalizeUnicodeToCp932Safe(cleaned) : cleaned;
  };

  const layerNameMap = new Map<string, string>();
  push(0, "TABLE");
  push(2, "LAYER");
  push(70, doc.layers.length + 1);

  push(0, "LAYER");
  push(2, "0");
  push(70, 0);
  push(62, 7);
  push(6, "CONTINUOUS");

  doc.layers.forEach((layer, idx) => {
    const safeName = sanitizeLayerName(layer.name, idx + 1);
    layerNameMap.set(layer.id, safeName);
    const aci = mapHexToAciColor(layer.color);
    push(0, "LAYER");
    push(2, safeName);
    push(70, layer.locked ? 4 : 0);
    push(62, layer.visible ? aci : -aci);
    push(6, mapLineStyleToDxfLtype(layer.lineStyle));
  });
  push(0, "ENDTAB");
  push(0, "ENDSEC");

  // 3. ENTITIES
  const getLayerName = (layerId: string) => layerNameMap.get(layerId) || "0";
  const pushLine3D = (layer: string, ax: number, ay: number, bx: number, by: number, ltype?: string) => {
    push(0, "LINE");
    push(8, layer);
    if (ltype) push(6, ltype);
    push(10, ax.toFixed(3));
    push(20, ay.toFixed(3));
    push(30, "0.0");
    push(11, bx.toFixed(3));
    push(21, by.toFixed(3));
    push(31, "0.0");
  };
  const pushText3D = (layer: string, x: number, y: number, h: number, rawStr: string, rotDeg = 0) => {
    // Jw_cad の DXF リーダーは %%C / %%P を制御コードではなくリテラル "C" / "P" として描画するため、
    // CP932 出力時は φ / ± / ° / m2 の実文字で直接エンコードする
    const outText =
      encoding === "cp932"
        ? normalizeUnicodeToCp932Safe(rawStr)
        : normalizeUnicodeToDxfText(rawStr);
    push(0, "TEXT");
    push(8, layer);
    push(10, x.toFixed(3));
    push(20, y.toFixed(3));
    push(30, "0.0");
    push(40, Math.max(20, h).toFixed(3));
    push(1, outText);
    if (rotDeg) push(50, rotDeg.toFixed(2));
  };

  push(0, "SECTION");
  push(2, "ENTITIES");

  for (const ent of doc.entities) {
    const layer = getLayerName(ent.layerId);
    const ltype =
      ent.lineStyle !== "BYLAYER" ? mapLineStyleToDxfLtype(ent.lineStyle) : undefined;

    if (ent.type === "line") {
      pushLine3D(layer, ent.p1.x, ent.p1.y, ent.p2.x, ent.p2.y, ltype);
    } else if (ent.type === "gridAxis") {
      pushLine3D(layer, ent.p1.x, ent.p1.y, ent.p2.x, ent.p2.y, "CENTER");
      const bubbleR = 200;
      const ang = Math.atan2(ent.p1.y - ent.p2.y, ent.p1.x - ent.p2.x);
      const bcx = ent.p1.x + Math.cos(ang) * bubbleR;
      const bcy = ent.p1.y + Math.sin(ang) * bubbleR;
      push(0, "CIRCLE");
      push(8, layer);
      push(6, "CONTINUOUS");
      push(10, bcx.toFixed(3));
      push(20, bcy.toFixed(3));
      push(30, "0.0");
      push(40, bubbleR.toFixed(3));
      pushText3D(
        layer,
        bcx - bubbleR * 0.55,
        bcy - bubbleR * 0.45,
        160,
        ent.label
      );
    } else if (ent.type === "rect") {
      const pts = [
        { x: ent.x, y: ent.y },
        { x: ent.x + ent.width, y: ent.y },
        { x: ent.x + ent.width, y: ent.y + ent.height },
        { x: ent.x, y: ent.y + ent.height },
      ];
      for (let i = 0; i < 4; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % 4];
        pushLine3D(layer, a.x, a.y, b.x, b.y, ltype);
      }
    } else if (ent.type === "cloud") {
      const x0 = Math.min(ent.x, ent.x + ent.width);
      const y0 = Math.min(ent.y, ent.y + ent.height);
      const wBox = Math.abs(ent.width);
      const hBox = Math.abs(ent.height);
      const cwCorners = [
        { x: x0, y: y0 },
        { x: x0, y: y0 + hBox },
        { x: x0 + wBox, y: y0 + hBox },
        { x: x0 + wBox, y: y0 },
      ];
      for (let side = 0; side < 4; side++) {
        const a = cwCorners[side];
        const b = cwCorners[(side + 1) % 4];
        const edgeLen = Math.hypot(b.x - a.x, b.y - a.y);
        const steps = Math.max(2, Math.round(edgeLen / 220));
        const dx = (b.x - a.x) / steps;
        const dy = (b.y - a.y) / steps;
        const chord = Math.hypot(dx, dy);
        if (chord < 1) continue;
        const rWorld = chord * 0.58;
        const hOff = Math.sqrt(Math.max(0, rWorld * rWorld - (chord * 0.5) ** 2));
        const nx = -dy / chord;
        const ny = dx / chord;
        for (let k = 0; k < steps; k++) {
          const pA = { x: a.x + dx * k, y: a.y + dy * k };
          const pB = { x: a.x + dx * (k + 1), y: a.y + dy * (k + 1) };
          const cx = (pA.x + pB.x) / 2 - nx * hOff;
          const cy = (pA.y + pB.y) / 2 - ny * hOff;
          let aStart = Math.atan2(pB.y - cy, pB.x - cx);
          let aEnd = Math.atan2(pA.y - cy, pA.x - cx);
          let sweep = aEnd - aStart;
          while (sweep <= 0) sweep += Math.PI * 2;
          if (sweep > Math.PI * 1.6) {
            const tmp = aStart;
            aStart = aEnd;
            aEnd = tmp;
          }
          let degStart = (aStart * 180) / Math.PI;
          let degEnd = (aEnd * 180) / Math.PI;
          if (degStart < 0) degStart += 360;
          if (degEnd < 0) degEnd += 360;
          push(0, "ARC");
          push(8, layer);
          push(6, "CONTINUOUS");
          push(10, cx.toFixed(3));
          push(20, cy.toFixed(3));
          push(30, "0.0");
          push(40, rWorld.toFixed(3));
          push(50, degStart.toFixed(3));
          push(51, degEnd.toFixed(3));
        }
      }
      if (ent.note) {
        pushText3D(layer, x0, y0 + hBox + 60, 140, ent.note);
      }
    } else if (ent.type === "hatch") {
      const xMin = Math.min(ent.x, ent.x + ent.width);
      const yMin = Math.min(ent.y, ent.y + ent.height);
      const wBox = Math.abs(ent.width);
      const hBox = Math.abs(ent.height);
      const xMax = xMin + wBox;
      const yMax = yMin + hBox;
      pushLine3D(layer, xMin, yMin, xMax, yMin, ltype);
      pushLine3D(layer, xMax, yMin, xMax, yMax, ltype);
      pushLine3D(layer, xMax, yMax, xMin, yMax, ltype);
      pushLine3D(layer, xMin, yMax, xMin, yMin, ltype);
      const pitch = Math.max(80, ent.pitch || 200);
      for (let c = xMin - hBox; c <= xMax; c += pitch) {
        const pts: Point2D[] = [];
        const yAtLeft = yMin + (xMin - c);
        if (yAtLeft >= yMin && yAtLeft <= yMax) pts.push({ x: xMin, y: yAtLeft });
        const yAtRight = yMin + (xMax - c);
        if (yAtRight >= yMin && yAtRight <= yMax) pts.push({ x: xMax, y: yAtRight });
        const xAtBot = c;
        if (xAtBot > xMin && xAtBot < xMax) pts.push({ x: xAtBot, y: yMin });
        const xAtTop = c + hBox;
        if (xAtTop > xMin && xAtTop < xMax) pts.push({ x: xAtTop, y: yMax });
        if (pts.length >= 2) {
          pushLine3D(layer, pts[0].x, pts[0].y, pts[1].x, pts[1].y, "CONTINUOUS");
        }
      }
    } else if (ent.type === "polyline") {
      for (let i = 0; i < ent.points.length - 1; i++) {
        pushLine3D(
          layer,
          ent.points[i].x,
          ent.points[i].y,
          ent.points[i + 1].x,
          ent.points[i + 1].y,
          ltype
        );
      }
      if (ent.closed && ent.points.length > 2) {
        const last = ent.points[ent.points.length - 1];
        const first = ent.points[0];
        pushLine3D(layer, last.x, last.y, first.x, first.y, ltype);
      }
    } else if (ent.type === "polygon") {
      const verts: Point2D[] = [];
      for (let i = 0; i < ent.sides; i++) {
        const ang = (Math.PI * 2 * i) / ent.sides;
        verts.push({
          x: ent.center.x + Math.cos(ang) * ent.radius,
          y: ent.center.y + Math.sin(ang) * ent.radius,
        });
      }
      for (let i = 0; i < verts.length; i++) {
        const a = verts[i];
        const b = verts[(i + 1) % verts.length];
        pushLine3D(layer, a.x, a.y, b.x, b.y, ltype);
      }
    } else if (ent.type === "circle") {
      push(0, "CIRCLE");
      push(8, layer);
      if (ltype) push(6, ltype);
      push(10, ent.center.x.toFixed(3));
      push(20, ent.center.y.toFixed(3));
      push(30, "0.0");
      push(40, ent.radius.toFixed(3));
    } else if (ent.type === "arc") {
      push(0, "ARC");
      push(8, layer);
      if (ltype) push(6, ltype);
      push(10, ent.center.x.toFixed(3));
      push(20, ent.center.y.toFixed(3));
      push(30, "0.0");
      push(40, ent.radius.toFixed(3));
      push(50, ((ent.startAngle * 180) / Math.PI).toFixed(3));
      push(51, ((ent.endAngle * 180) / Math.PI).toFixed(3));
    } else if (ent.type === "text") {
      pushText3D(
        layer,
        ent.position.x,
        ent.position.y,
        ent.fontSize,
        ent.text,
        ent.rotation || 0
      );
    } else if (ent.type === "leader") {
      pushLine3D(layer, ent.arrowTip.x, ent.arrowTip.y, ent.elbow.x, ent.elbow.y);
      pushLine3D(layer, ent.elbow.x, ent.elbow.y, ent.landing.x, ent.landing.y);
      pushText3D(layer, ent.elbow.x, ent.elbow.y + 80, 140, ent.text);
    } else if (ent.type === "dimension") {
      let d1: Point2D;
      let d2: Point2D;
      let distVal: number;
      if (ent.dimMode === "horizontal") {
        d1 = { x: ent.p1.x, y: ent.p1.y + ent.offset };
        d2 = { x: ent.p2.x, y: ent.p1.y + ent.offset };
        distVal = Math.abs(ent.p2.x - ent.p1.x);
      } else if (ent.dimMode === "vertical") {
        d1 = { x: ent.p1.x + ent.offset, y: ent.p1.y };
        d2 = { x: ent.p1.x + ent.offset, y: ent.p2.y };
        distVal = Math.abs(ent.p2.y - ent.p1.y);
      } else {
        const ang = Math.atan2(ent.p2.y - ent.p1.y, ent.p2.x - ent.p1.x);
        const nx = -Math.sin(ang) * ent.offset;
        const ny = Math.cos(ang) * ent.offset;
        d1 = { x: ent.p1.x + nx, y: ent.p1.y + ny };
        d2 = { x: ent.p2.x + nx, y: ent.p2.y + ny };
        distVal = Math.hypot(ent.p2.x - ent.p1.x, ent.p2.y - ent.p1.y);
      }
      pushLine3D(layer, ent.p1.x, ent.p1.y, d1.x, d1.y);
      pushLine3D(layer, ent.p2.x, ent.p2.y, d2.x, d2.y);
      pushLine3D(layer, d1.x, d1.y, d2.x, d2.y);
      pushText3D(
        layer,
        (d1.x + d2.x) / 2,
        (d1.y + d2.y) / 2 + 50,
        140,
        ent.overrideText || Math.round(distVal).toLocaleString()
      );
    }
  }

  // Dynamic Bottom-Strip Title Frame in DXF (外枠四角＋下端1行帯状表題欄の動的出力)
  if (doc.titleBlock?.enabled) {
    const stripLayout = computeBottomTitleStripWorldLayout(doc, frameRect, {
      paperSize,
      scaleLabel: scaleStr,
      hasStripQr: false,
    });
    const stripTopY = stripLayout.iy0 + stripLayout.stripH;
    pushLine3D("0", stripLayout.ix0, stripLayout.iy0, stripLayout.ix1, stripLayout.iy0, "CONTINUOUS");
    pushLine3D("0", stripLayout.ix1, stripLayout.iy0, stripLayout.ix1, stripLayout.iy1, "CONTINUOUS");
    pushLine3D("0", stripLayout.ix1, stripLayout.iy1, stripLayout.ix0, stripLayout.iy1, "CONTINUOUS");
    pushLine3D("0", stripLayout.ix0, stripLayout.iy1, stripLayout.ix0, stripLayout.iy0, "CONTINUOUS");
    pushLine3D("0", stripLayout.ix0, stripTopY, stripLayout.ix1, stripTopY, "CONTINUOUS");

    for (let i = 0; i < stripLayout.cells.length; i++) {
      const cell = stripLayout.cells[i];
      if (i < stripLayout.cells.length - 1) {
        pushLine3D("0", cell.x1, stripLayout.iy0, cell.x1, stripTopY, "CONTINUOUS");
      }
      const padWorld = 1.6 * scaleDenom;
      pushText3D(
        "0",
        cell.x0 + padWorld,
        stripLayout.iy0 + stripLayout.stripH * 0.68,
        2.0 * scaleDenom,
        cell.caption
      );
      pushText3D(
        "0",
        cell.x0 + padWorld,
        stripLayout.iy0 + stripLayout.stripH * 0.18,
        3.2 * scaleDenom,
        cell.value
      );
    }
  }

  push(0, "ENDSEC");
  push(0, "EOF");

  const fullText = lines.join("\r\n") + "\r\n";
  return encoding === "cp932"
    ? iconv.encode(fullText, "cp932")
    : Buffer.from(fullText, "utf8");
}

/**
 * DXF / JWW ファイルのCP932デコード＋特殊記号正規化インポーター
 * 正規 MFC CArchive JWW バイナリ、旧インターチェンジ形式、および DXF を自動判別して読み込む
 */
export function parseImportedCadBuffer(
  fileName: string,
  buffer: Buffer
): CadDocument {
  const lower = fileName.toLowerCase();

  if (
    lower.endsWith(".jww") &&
    buffer.length > 20 &&
    buffer.subarray(0, 8).toString("ascii") === "JwwData."
  ) {
    // Legacy text fallback check vs genuine MFC CArchive binary JWW
    const probe = buffer.subarray(12, Math.min(buffer.length, 44)).toString("ascii");
    if (!probe.startsWith("#FITCAD_JWW_INTERCHANGE")) {
      return parseGenuineJwwBinary(fileName, buffer);
    }
  }

  const baseTitle = fileName.replace(/\.(dxf|jww)$/i, "") || "インポート図面";
  const doc = createInitialCadDocument({
    title: baseTitle,
    drawingNumber: "IMP-01",
    initialState: "blank",
  });

  // Standard DXF group-code parser (CP932 / UTF-8 auto-detection)
  const text = decodeAutoCp932OrUtf8(buffer);
  const rawLines = text.split(/\r?\n/);
  const pairs: Array<{ code: number; val: string }> = [];
  for (let i = 0; i + 1 < rawLines.length; i += 2) {
    const code = Number.parseInt(rawLines[i].trim(), 10);
    if (!Number.isNaN(code)) {
      pairs.push({ code, val: rawLines[i + 1].trim() });
    }
  }

  const layerByName = new Map<string, string>();
  for (const l of doc.layers) {
    layerByName.set(l.name, l.id);
  }
  const ensureLayerId = (rawLayerName: string): string => {
    const normalized =
      normalizeArchitecturalSymbolsToUnicode(rawLayerName || "0").trim() || "0";
    const existing = layerByName.get(normalized);
    if (existing) return existing;
    const id = `layer-imp-${doc.layers.length + 1}`;
    doc.layers.push({
      id,
      name: normalized,
      color: "#2563eb",
      lineStyle: "solid",
      lineWidth: 1.5,
      visible: true,
      locked: false,
    });
    layerByName.set(normalized, id);
    return id;
  };

  let inEntities = false;
  let idx = 0;
  while (idx < pairs.length) {
    const p = pairs[idx];
    if (p.code === 2 && p.val === "ENTITIES") {
      inEntities = true;
      idx++;
      continue;
    }
    if (inEntities && p.code === 0 && p.val === "ENDSEC") {
      break;
    }
    if (!inEntities || p.code !== 0) {
      idx++;
      continue;
    }

    const entityKind = p.val;
    idx++;
    const props = new Map<number, string[]>();
    while (idx < pairs.length && pairs[idx].code !== 0) {
      const item = pairs[idx];
      const arr = props.get(item.code) || [];
      arr.push(item.val);
      props.set(item.code, arr);
      idx++;
    }

    const getSingle = (c: number) => props.get(c)?.[0] ?? "";
    const layerId = ensureLayerId(getSingle(8) || "0");
    const entId = `dxf-${doc.entities.length + 1}`;

    if (entityKind === "LINE") {
      const ent: CadEntity = {
        id: entId,
        type: "line",
        layerId,
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        p1: {
          x: Number(getSingle(10)) || 0,
          y: Number(getSingle(20)) || 0,
        },
        p2: {
          x: Number(getSingle(11)) || 0,
          y: Number(getSingle(21)) || 0,
        },
      };
      doc.entities.push(ent);
    } else if (entityKind === "CIRCLE") {
      doc.entities.push({
        id: entId,
        type: "circle",
        layerId,
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        center: {
          x: Number(getSingle(10)) || 0,
          y: Number(getSingle(20)) || 0,
        },
        radius: Number(getSingle(40)) || 100,
      });
    } else if (entityKind === "ARC") {
      doc.entities.push({
        id: entId,
        type: "arc",
        layerId,
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        center: {
          x: Number(getSingle(10)) || 0,
          y: Number(getSingle(20)) || 0,
        },
        radius: Number(getSingle(40)) || 100,
        startAngle: ((Number(getSingle(50)) || 0) * Math.PI) / 180,
        endAngle: ((Number(getSingle(51)) || 90) * Math.PI) / 180,
      });
    } else if (entityKind === "TEXT" || entityKind === "MTEXT") {
      doc.entities.push({
        id: entId,
        type: "text",
        layerId,
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 0,
        position: {
          x: Number(getSingle(10)) || 0,
          y: Number(getSingle(20)) || 0,
        },
        fontSize: Number(getSingle(40)) || 140,
        text: normalizeArchitecturalSymbolsToUnicode(getSingle(1) || "TEXT"),
      });
    } else if (entityKind === "LWPOLYLINE") {
      const xs = props.get(10) || [];
      const ys = props.get(20) || [];
      const pts = xs.map((xv, i) => ({
        x: Number(xv) || 0,
        y: Number(ys[i]) || 0,
      }));
      if (pts.length >= 2) {
        doc.entities.push({
          id: entId,
          type: "polyline",
          layerId,
          color: "BYLAYER",
          lineStyle: "BYLAYER",
          lineWidth: 0,
          points: pts,
          closed: (Number(getSingle(70)) & 1) === 1,
        });
      }
    }
  }

  return doc;
}
