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
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
    .replace(/%%[cC]/g, "⌀")
    .replace(/%%[pP]/g, "±")
    .replace(/%%[dD]/g, "°")
    .replace(/φ|Φ|マル/g, "⌀")
    .replace(/[mM]\^u2|m\^2|M2/g, "㎡")
    .replace(/[mM]\^u3|m\^3|M3/g, "㎥")
    .replace(/\^u2/g, "²")
    .replace(/\^u3/g, "³");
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

function isValidUtf8Buffer(buffer: Buffer): boolean {
  let i = 0;
  const len = buffer.length;
  while (i < len) {
    const b0 = buffer[i];
    if (b0 < 0x80) {
      i += 1;
      continue;
    }
    if (b0 >= 0xc2 && b0 <= 0xdf) {
      if (i + 1 >= len || (buffer[i + 1] & 0xc0) !== 0x80) return false;
      i += 2;
      continue;
    }
    if (b0 >= 0xe0 && b0 <= 0xef) {
      if (i + 2 >= len) return false;
      const b1 = buffer[i + 1];
      const b2 = buffer[i + 2];
      if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80) return false;
      if (b0 === 0xe0 && b1 < 0xa0) return false;
      if (b0 === 0xed && b1 >= 0xa0) return false;
      i += 3;
      continue;
    }
    if (b0 >= 0xf0 && b0 <= 0xf4) {
      if (i + 3 >= len) return false;
      const b1 = buffer[i + 1];
      const b2 = buffer[i + 2];
      const b3 = buffer[i + 3];
      if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80 || (b3 & 0xc0) !== 0x80) return false;
      if (b0 === 0xf0 && b1 < 0x90) return false;
      if (b0 === 0xf4 && b1 >= 0x90) return false;
      i += 4;
      continue;
    }
    return false;
  }
  return true;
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
  if (isValidUtf8Buffer(buffer)) {
    return buffer.toString("utf8");
  }
  return iconv.decode(buffer, "cp932");
}

// ============================================================================
// JWW形式 (Ver.600 / 700 バイナリ仕様) シリアライザ & デシリアライザ
// ============================================================================

const JWW_EXPORT_VERSION = 600; // CP932文字列仕様で高い後方・前方互換性を持つJWW形式バージョン識別子
const NEW_CLASS_TAG = 0xffff;
const CLASS_TAG = 0x8000;
const BIG_OBJECT_TAG = 0x7fff;
const BIG_CLASS_TAG = 0x80000000;

// JWW形式 標準ペンカラー・線種・SXF拡張テーブル既定値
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
  if (clean.length !== 6) return 2; // 2 = Black in JWW default palette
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
  // Coordinates in JWW paper-mm space (worldMm / scaleDenominator)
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
  italic?: boolean;
  bold?: boolean;
  // Sunpou
  dimLine?: { x1: number; y1: number; x2: number; y2: number };
  ext1?: { x1: number; y1: number; x2: number; y2: number };
  ext2?: { x1: number; y1: number; x2: number; y2: number };
  mojiPos?: { x: number; y: number; angleDeg: number; text: string; sizeMm: number };
}

/**
 * FitCAD -> JWW形式 (.jww) バイナリエクスポーター
 *
 * - JWW形式 Ver.600 (CP932) ヘッダ + オブジェクトストリームを生成
 * - レイヤグループ縮尺 `S` に対し、図形座標を用紙mm座標（実寸mm / S）へスケーリング変換して出力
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
  w.i32(-4500); // m_dEye_H_Ichi_1 (JWW Ver.600 既定初期値)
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

  // 9. Convert FitCAD Entities into JWW Paper-Space Entities
  const layerIndexMap = new Map<string, { layer: number; group: number; cadLayer: CadLayer }>();
  doc.layers.forEach((l, idx) => {
    const clamped = Math.min(255, idx);
    layerIndexMap.set(l.id, {
      group: Math.floor(clamped / 16),
      layer: clamped % 16,
      cadLayer: l,
    });
  });

  // Compute drawing center so entities / sheet frame sit neatly centered at (0,0) in JWW paper mm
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

    const pushText = (
      pos: Point2D,
      str: string,
      worldFontMm: number,
      angleDeg = 0,
      italic = false,
      bold = false
    ) => {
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
        italic,
        bold,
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
      pushText(
        ent.position,
        ent.text,
        ent.fontSize,
        ent.rotation || 0,
        Boolean(ent.italic),
        Boolean(ent.bold)
      );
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
      // Cloud arcs decomposed into scalloped outward JWW arc records along perimeter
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
      w.u32((rec.bold ? 20000 : 0) + (rec.italic ? 10000 : 0)); // m_nMojiShu (0 = arbitrary size, +10000 = italic, +20000 = bold)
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

const KNOWN_JWW_ENTITY_CLASSES = new Set([
  "CDataSen",
  "CDataEnko",
  "CDataTen",
  "CDataMoji",
  "CDataSolid",
  "CDataSunpou",
  "CDataBlock",
  "CDataList",
]);

type MfcClassReadResult =
  | { kind: "null" }
  | { kind: "class"; name: string }
  | { kind: "backref"; pid: number };

class MfcArchiveReader {
  public readonly buf: Buffer;
  public pos: number;
  public unicode: boolean | null = null;
  public readonly classTable = new Map<number, { name: string; schema: number }>();
  public readonly objectClassByPid = new Map<number, string>();
  private nextPid = 1;

  constructor(buf: Buffer, start = 0) {
    this.buf = buf;
    this.pos = start;
  }

  get currentNextPid(): number {
    return this.nextPid;
  }

  get remaining(): number {
    return Math.max(0, this.buf.length - this.pos);
  }

  take(n: number): Buffer {
    if (n < 0 || this.pos + n > this.buf.length) {
      throw new Error(`JWW_EOF_AT_${this.pos}_NEED_${n}_LEN_${this.buf.length}`);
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

  readObjectHeader(): MfcClassReadResult {
    const word = this.u16();
    if (word === NEW_CLASS_TAG) {
      const schema = this.u16();
      const nameLen = this.u16();
      if (nameLen === 0 || nameLen > 64) {
        throw new Error(`INVALID_JWW_CLASS_NAMELEN_${nameLen}_AT_${this.pos}`);
      }
      const name = this.take(nameLen).toString("ascii");
      this.classTable.set(this.nextPid, { name, schema });
      this.nextPid++;
      return { kind: "class", name };
    }
    const big = word === BIG_OBJECT_TAG;
    const tag = big
      ? this.u32()
      : (((word & CLASS_TAG) << 16) >>> 0) | (word & 0x7fff);
    if ((tag & BIG_CLASS_TAG) !== 0) {
      const pid = (tag & ~BIG_CLASS_TAG) >>> 0;
      if (pid === 0) return { kind: "null" };
      const entry = this.classTable.get(pid);
      if (!entry) throw new Error(`UNKNOWN_JWW_CLASS_PID_${pid}_AT_${this.pos}`);
      return { kind: "class", name: entry.name };
    }
    if (tag === 0) return { kind: "null" };
    if (tag < this.nextPid) {
      return { kind: "backref", pid: tag };
    }
    throw new Error(`INVALID_JWW_OBJECT_TAG_${tag}_AT_${this.pos}`);
  }

  reserveObjectPid(className: string): number {
    const pid = this.nextPid++;
    this.objectClassByPid.set(pid, className);
    return pid;
  }
}

interface JwwRawBase {
  group: number;
  penStyle: number;
  penColor: number;
  penWidth: number;
  layer: number;
  layerGroup: number;
  flag: number;
}

type JwwRawRecord =
  | {
      kind: "CDataSen";
      offset: number;
      base: JwwRawBase;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    }
  | {
      kind: "CDataEnko";
      offset: number;
      base: JwwRawBase;
      cx: number;
      cy: number;
      rad: number;
      startAngle: number;
      sweepAngle: number;
      tilt: number;
      flat: number;
      fullFlg: number;
    }
  | {
      kind: "CDataMoji";
      offset: number;
      base: JwwRawBase;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      mojiShu: number;
      sizeX: number;
      sizeY: number;
      kankaku: number;
      deg: number;
      fontName: string;
      rawText: string;
    }
  | {
      kind: "CDataTen";
      offset: number;
      base: JwwRawBase;
      px: number;
      py: number;
      kariten: number;
      code: number;
      rotRad: number;
      scale: number;
    }
  | {
      kind: "CDataSolid";
      offset: number;
      base: JwwRawBase;
      pts: [Point2D, Point2D, Point2D, Point2D];
      customColorRef: number | null;
    }
  | {
      kind: "CDataSunpou";
      offset: number;
      base: JwwRawBase;
      senBase: JwwRawBase;
      sx1: number;
      sy1: number;
      sx2: number;
      sy2: number;
      mojiBase: JwwRawBase;
      mx1: number;
      my1: number;
      mx2: number;
      my2: number;
      mojiShu: number;
      mSizeX: number;
      mSizeY: number;
      mKankaku: number;
      mDeg: number;
      mFontName: string;
      rawDimText: string;
      sxfMode: number;
      extLines: Array<{ x1: number; y1: number; x2: number; y2: number }>;
      tenPts: Point2D[];
    }
  | {
      kind: "CDataBlock";
      offset: number;
      base: JwwRawBase;
      refX: number;
      refY: number;
      scaleX: number;
      scaleY: number;
      rotationRad: number;
      blockNumber: number;
    };

interface JwwBlockDefinition {
  blockNumber: number;
  name: string;
  records: JwwRawRecord[];
}

interface JwwAffine2D {
  // Paper-space affine transform: P' = M * P + T
  m00: number;
  m01: number;
  m10: number;
  m11: number;
  tx: number;
  ty: number;
}

const IDENTITY_AFFINE: JwwAffine2D = {
  m00: 1,
  m01: 0,
  m10: 0,
  m11: 1,
  tx: 0,
  ty: 0,
};

function composeJwwBlockTransform(
  parent: JwwAffine2D,
  refX: number,
  refY: number,
  scaleX: number,
  scaleY: number,
  rotationRad: number
): JwwAffine2D {
  const cos = Math.cos(rotationRad);
  const sin = Math.sin(rotationRad);
  // Local block transform L: first scale (sx, sy), then rotate by rotationRad, then translate (refX, refY)
  const l00 = cos * scaleX;
  const l01 = -sin * scaleY;
  const l10 = sin * scaleX;
  const l11 = cos * scaleY;
  return {
    m00: parent.m00 * l00 + parent.m01 * l10,
    m01: parent.m00 * l01 + parent.m01 * l11,
    m10: parent.m10 * l00 + parent.m11 * l10,
    m11: parent.m10 * l01 + parent.m11 * l11,
    tx: parent.m00 * refX + parent.m01 * refY + parent.tx,
    ty: parent.m10 * refX + parent.m11 * refY + parent.ty,
  };
}

function applyJwwAffine(pt: Point2D, xf: JwwAffine2D): Point2D {
  return {
    x: xf.m00 * pt.x + xf.m01 * pt.y + xf.tx,
    y: xf.m10 * pt.x + xf.m11 * pt.y + xf.ty,
  };
}

function isIdentityOrUniformPositiveAffine(xf: JwwAffine2D): {
  uniform: boolean;
  scale: number;
  rotationRad: number;
} {
  const det = xf.m00 * xf.m11 - xf.m01 * xf.m10;
  if (det <= 1e-9) {
    return { uniform: false, scale: 1, rotationRad: 0 };
  }
  const sx = Math.hypot(xf.m00, xf.m10);
  const sy = Math.hypot(xf.m01, xf.m11);
  const dot = xf.m00 * xf.m01 + xf.m10 * xf.m11;
  if (Math.abs(sx - sy) > 1e-4 * Math.max(1, sx) || Math.abs(dot) > 1e-4 * sx * sy) {
    return { uniform: false, scale: sx, rotationRad: 0 };
  }
  return {
    uniform: true,
    scale: sx,
    rotationRad: Math.atan2(xf.m10, xf.m00),
  };
}

function extractJwwMojiStyle(
  mojiShu: number,
  fontName: string
): { italic: boolean; bold: boolean } {
  const styleDigit = Math.floor(Math.max(0, mojiShu) / 10000) % 10;
  const italic = (styleDigit & 1) !== 0 || /italic|oblique|斜体/i.test(fontName);
  const bold = (styleDigit & 2) !== 0;
  return { italic, bold };
}

/**
 * Win32 COLORREF (0x00BBGGRR) を明暗両キャンバスで視認可能な #rrggbb へ変換する
 */
function colorRefToReadableHex(colorRef: number): string {
  let r = colorRef & 0xff;
  let g = (colorRef >>> 8) & 0xff;
  let b = (colorRef >>> 16) & 0xff;

  // 純白または極端な高輝度無彩色（黒背景CAD画面用の白線）は標準濃色へ正規化
  // （ダークモード表示時は resolveEntityDisplayColor が自動で明色へ反転表示する）
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const spread = Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
  if (lum > 235 && spread < 24) {
    return "#0f172a";
  }
  // 白背景上で見えにくい極端な高輝度イエロー等のみ、彩度を保ったまま適度に締める
  if (lum > 222) {
    r = Math.round(r * 0.78);
    g = Math.round(g * 0.74);
    b = Math.round(b * 0.78);
  }
  const hex = (v: number) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

/**
 * Ver.8系以降で後方互換のために CDataMoji として末尾(0, -1000mm等)へ埋め込まれる
 * 非表示システム設定文字列（Printer_* / View_* / Draw_*）および画像マクロ文字列を判定する
 */
function isHiddenJwwSystemMoji(
  rawText: string,
  xPaperMm: number,
  yPaperMm: number
): boolean {
  const trimmed = rawText.trim();
  if (!trimmed) return true;
  if (/^(Printer_|View_Direct2d|Draw_BMPTOUKA|Pdf_|Key_)[A-Za-z0-9_]*\s*=/i.test(trimmed)) {
    return true;
  }
  if (/^\^@(BM|PM)/i.test(trimmed)) {
    return true;
  }
  if (
    Math.abs(xPaperMm) < 1e-2 &&
    yPaperMm <= -999 &&
    /^[A-Za-z][A-Za-z0-9_]*\s*=\s*[-0-9.]+$/.test(trimmed)
  ) {
    return true;
  }
  return false;
}

/**
 * 確定ヘッダー終端位置 startFrom 以降で正規 m_DataList (CObList) 先頭オフセットを検証付きで特定する
 */
function findValidatedJwwEntityListOffset(
  buf: Buffer,
  startFrom: number
): number | null {
  const scanStart = Math.max(100, startFrom);
  // Empty CObList right at deterministic header end (count == 0, followed by m_DataListList count == 0 at EOF)
  if (
    scanStart + 2 <= buf.length &&
    buf.readUInt16LE(scanStart) === 0 &&
    buf.length - scanStart <= 8
  ) {
    return scanStart;
  }

  for (let i = scanStart; i + 14 < buf.length; i++) {
    if (buf[i] !== 0xff || buf[i + 1] !== 0xff) continue;
    const nameLen = buf.readUInt16LE(i + 4);
    if (nameLen < 8 || nameLen > 20 || i + 6 + nameLen > buf.length) continue;
    const clsName = buf.subarray(i + 6, i + 6 + nameLen).toString("ascii");
    if (!KNOWN_JWW_ENTITY_CLASSES.has(clsName) || clsName === "CDataList") {
      continue;
    }
    if (i >= scanStart + 6 && buf[i - 6] === 0xff && buf[i - 5] === 0xff) {
      const bigCount = buf.readUInt32LE(i - 4);
      if (bigCount >= 0xffff && bigCount * 15 <= buf.length) {
        return i - 6;
      }
    }
    if (i >= scanStart + 2) {
      const smallCount = buf.readUInt16LE(i - 2);
      if (smallCount >= 1 && smallCount < 0xffff) {
        return i - 2;
      }
    }
  }
  return null;
}

/**
 * CDataList (ブロック定義) 内の CTime (32-bit 4B / 64-bit 8B) 差異を後続 CString + CObList 構造から決定論的に判定する
 */
function advanceCDataListTimestamp(r: MfcArchiveReader): void {
  const basePos = r.pos;
  const looksLikeValidNameAndChildList = (candidatePos: number): boolean => {
    if (candidatePos + 3 > r.buf.length) return false;
    const strLen = r.buf[candidatePos];
    if (strLen === 0xff) return false;
    const afterStr = candidatePos + 1 + strLen;
    if (afterStr + 2 > r.buf.length) return false;
    const rawCount = r.buf.readUInt16LE(afterStr);
    let tagPos = afterStr + 2;
    let count = rawCount;
    if (rawCount === 0xffff) {
      if (tagPos + 4 > r.buf.length) return false;
      count = r.buf.readUInt32LE(tagPos);
      tagPos += 4;
    }
    if (count === 0) {
      if (tagPos === r.buf.length) return true;
      if (tagPos + 2 <= r.buf.length) {
        const nextWord = r.buf.readUInt16LE(tagPos);
        if (nextWord === NEW_CLASS_TAG) return true;
        if ((nextWord & CLASS_TAG) !== 0 && r.classTable.has(nextWord & 0x7fff)) {
          return true;
        }
      }
      return false;
    }
    if (tagPos + 2 > r.buf.length) return false;
    const word = r.buf.readUInt16LE(tagPos);
    if (word === NEW_CLASS_TAG) {
      if (tagPos + 6 > r.buf.length) return false;
      const nlen = r.buf.readUInt16LE(tagPos + 4);
      if (nlen < 8 || nlen > 20 || tagPos + 6 + nlen > r.buf.length) return false;
      const cname = r.buf.subarray(tagPos + 6, tagPos + 6 + nlen).toString("ascii");
      return KNOWN_JWW_ENTITY_CLASSES.has(cname);
    }
    if (word === BIG_OBJECT_TAG) {
      if (tagPos + 6 > r.buf.length) return false;
      const bigTag = r.buf.readUInt32LE(tagPos + 2);
      if ((bigTag & BIG_CLASS_TAG) !== 0) {
        return r.classTable.has((bigTag & ~BIG_CLASS_TAG) >>> 0);
      }
      return false;
    }
    if ((word & CLASS_TAG) !== 0) {
      return r.classTable.has(word & 0x7fff);
    }
    return false;
  };

  if (
    basePos + 8 <= r.buf.length &&
    r.buf.readUInt32LE(basePos + 4) === 0 &&
    !looksLikeValidNameAndChildList(basePos + 4) &&
    looksLikeValidNameAndChildList(basePos + 8)
  ) {
    r.take(8);
    return;
  }
  r.take(4);
}

export interface JwwParseDiagnostics {
  version: number;
  paperSize: PaperSize;
  deterministicHeaderEndOffset: number;
  entityListStartOffset: number;
  entityListEndOffset: number;
  rawEntityCount: number;
  rawCountsByClass: Record<string, number>;
  blockDefinitionCount: number;
  expandedBlockInstances: number;
  filteredSystemStrings: number;
  rejectedInvalidEntities: number;
  unifiedSheetScale: number;
  groupScales: number[];
  emittedCountsByType: Record<string, number>;
  boundingBox: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  } | null;
}

function parseGenuineJwwBinaryInternal(
  fileName: string,
  buffer: Buffer
): { doc: CadDocument; diagnostics: JwwParseDiagnostics } {
  const baseTitle = fileName.replace(/\.jww$/i, "") || "JWW読込図面";
  const r = new MfcArchiveReader(buffer, 8);
  const version = r.u32();
  const memo = r.cstring();
  const paperCode = r.u32();
  const writeGroup = r.u32() & 0x0f;

  const groupStates: number[] = [];
  const groupScales: number[] = [];
  const layerStates: number[][] = [];
  for (let g = 0; g < 16; g++) {
    groupStates.push(r.u32());
    r.u32(); // writeLay
    const scale = r.f64();
    groupScales.push(scale > 0 && Number.isFinite(scale) ? scale : 100);
    r.u32(); // gProtect
    const lStates: number[] = [];
    for (let l = 0; l < 16; l++) {
      lStates.push(r.u32());
      r.u32(); // lProtect
    }
    layerStates.push(lStates);
  }

  // General Settings before Layer Names (23*4 + 8*8 = 156 bytes)
  r.take(23 * 4 + 8 * 8);

  const layerNames: string[] = [];
  for (let i = 0; i < 256; i++) {
    layerNames.push(r.cstring());
  }
  for (let g = 0; g < 16; g++) {
    r.cstring(); // groupNames
  }

  // Deterministic traversal of Display + Pen + SXF + Text settings (Ver.230 - Ver.600+)
  const screenPenHex: Record<number, string> = {};
  const printerPenHex: Record<number, string> = {};
  const sxfPenHex: Record<number, string> = {};
  const textStyleHeightsMm: Record<number, number> = {};

  r.take(28); // shadow_level(8), latitude(8), shadow_hours(4), wall_shadow(8)
  if (version >= 300) r.take(16); // sky_level(8), sky_diameter(8)
  r.take(52); // mm_3d(4) + view(24) + range(24)
  const jumpCount = version >= 300 ? 8 : 4;
  for (let j = 0; j < jumpCount; j++) {
    r.take(24 + (version >= 300 ? 4 : 0));
  }
  if (version >= 300) r.take(56);
  r.take(88); // fukusen(80) + tomeDe(8)

  // Screen Pens (10 * 8 = 80 bytes) & Printer Pens (10 * 16 = 160 bytes)
  for (let n = 0; n < 10; n++) {
    const col = r.u32();
    r.u32();
    screenPenHex[n] = colorRefToReadableHex(col);
  }
  for (let n = 0; n < 10; n++) {
    const col = r.u32();
    r.u32();
    r.f64();
    printerPenHex[n] = colorRefToReadableHex(col);
  }
  // LineTypes(128) + RandomLines(100) + LongLineTypes(64) = 292 bytes
  r.take(292);
  r.take(44);
  if (version >= 223) r.take(60);
  if (version >= 225) r.take(32);
  if (version >= 230) r.take(8);

  if (version >= 420 && r.remaining > 4000) {
    for (let n = 0; n <= 256; n++) {
      const col = r.u32();
      r.u32();
      sxfPenHex[n] = colorRefToReadableHex(col);
    }
    for (let n = 0; n <= 256; n++) {
      r.cstring();
      const col = r.u32();
      r.u32();
      r.f64();
      if (!sxfPenHex[n]) {
        sxfPenHex[n] = colorRefToReadableHex(col);
      }
    }
    r.take(33 * 16);
    for (let n = 0; n <= 32; n++) {
      r.cstring();
      r.take(84);
    }
  }

  if (r.remaining >= 380) {
    for (let i = 1; i <= 10; i++) {
      r.f64(); // wx
      const hy = r.f64();
      r.f64(); // sp
      r.u32(); // col
      if (hy > 0 && Number.isFinite(hy)) {
        textStyleHeightsMm[i] = hy;
      }
    }
    r.take(100);
  }

  const deterministicHeaderEndOffset = r.pos;
  let entityListStartOffset = deterministicHeaderEndOffset;

  // Ver.700+ adds post-Ver.600 header extensions (line width / printer / image flags) before m_DataList
  const detectedOffset = findValidatedJwwEntityListOffset(
    buffer,
    deterministicHeaderEndOffset
  );
  if (detectedOffset !== null) {
    entityListStartOffset = detectedOffset;
    r.pos = detectedOffset;
  } else if (version > 600) {
    // Empty entity list in Ver.700+ file
    entityListStartOffset = buffer.length;
    r.pos = buffer.length;
  }

  const readBase = (): JwwRawBase => {
    const group = r.u32();
    const penStyle = r.u8();
    const penColor = r.u16();
    const penWidth = version >= 351 ? r.u16() : 0;
    const layer = r.u16() & 0x0f;
    const layerGroup = r.u16() & 0x0f;
    const flag = r.u16();
    return { group, penStyle, penColor, penWidth, layer, layerGroup, flag };
  };

  const rawCountsByClass: Record<string, number> = {};
  const rawByObjectPid = new Map<number, JwwRawRecord>();

  const readRawRecord = (): JwwRawRecord | null => {
    const offset = r.pos;
    const header = r.readObjectHeader();
    if (header.kind === "null") return null;
    if (header.kind === "backref") {
      return rawByObjectPid.get(header.pid) ?? null;
    }
    const cls = header.name;
    const objPid = r.reserveObjectPid(cls);
    rawCountsByClass[cls] = (rawCountsByClass[cls] || 0) + 1;

    const base = readBase();
    let rec: JwwRawRecord | null = null;

    if (cls === "CDataSen") {
      rec = {
        kind: "CDataSen",
        offset,
        base,
        x1: r.f64(),
        y1: r.f64(),
        x2: r.f64(),
        y2: r.f64(),
      };
    } else if (cls === "CDataEnko") {
      rec = {
        kind: "CDataEnko",
        offset,
        base,
        cx: r.f64(),
        cy: r.f64(),
        rad: r.f64(),
        startAngle: r.f64(),
        sweepAngle: r.f64(),
        tilt: r.f64(),
        flat: r.f64(),
        fullFlg: r.u32(),
      };
    } else if (cls === "CDataMoji") {
      rec = {
        kind: "CDataMoji",
        offset,
        base,
        x1: r.f64(),
        y1: r.f64(),
        x2: r.f64(),
        y2: r.f64(),
        mojiShu: r.u32(),
        sizeX: r.f64(),
        sizeY: r.f64(),
        kankaku: r.f64(),
        deg: r.f64(),
        fontName: r.cstring(),
        rawText: r.cstring(),
      };
    } else if (cls === "CDataTen") {
      const px = r.f64();
      const py = r.f64();
      const kariten = r.u32();
      let code = 0;
      let rotRad = 0;
      let scale = 1;
      if (base.penStyle === 100) {
        code = r.u32();
        rotRad = r.f64();
        scale = r.f64();
      }
      rec = {
        kind: "CDataTen",
        offset,
        base,
        px,
        py,
        kariten,
        code,
        rotRad,
        scale,
      };
    } else if (cls === "CDataSolid") {
      const p0 = { x: r.f64(), y: r.f64() };
      const p1 = { x: r.f64(), y: r.f64() };
      const p2 = { x: r.f64(), y: r.f64() };
      const p3 = { x: r.f64(), y: r.f64() };
      const customColorRef = base.penColor === 10 ? r.u32() : null;
      rec = {
        kind: "CDataSolid",
        offset,
        base,
        pts: [p0, p1, p2, p3],
        customColorRef,
      };
    } else if (cls === "CDataSunpou") {
      const senBase = readBase();
      const sx1 = r.f64();
      const sy1 = r.f64();
      const sx2 = r.f64();
      const sy2 = r.f64();

      const mojiBase = readBase();
      const mx1 = r.f64();
      const my1 = r.f64();
      const mx2 = r.f64();
      const my2 = r.f64();
      const mojiShu = r.u32();
      const mSizeX = r.f64();
      const mSizeY = r.f64();
      const mKankaku = r.f64();
      const mDeg = r.f64();
      const mFontName = r.cstring();
      const rawDimText = r.cstring();

      let sxfMode = 0;
      const extLines: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
      const tenPts: Point2D[] = [];
      if (version >= 420) {
        sxfMode = r.u16();
        for (let k = 0; k < 2; k++) {
          readBase();
          extLines.push({
            x1: r.f64(),
            y1: r.f64(),
            x2: r.f64(),
            y2: r.f64(),
          });
        }
        for (let k = 0; k < 4; k++) {
          const tb = readBase();
          const tx = r.f64();
          const ty = r.f64();
          r.u32();
          if (tb.penStyle === 100) {
            r.u32();
            r.f64();
            r.f64();
          }
          tenPts.push({ x: tx, y: ty });
        }
      }
      rec = {
        kind: "CDataSunpou",
        offset,
        base,
        senBase,
        sx1,
        sy1,
        sx2,
        sy2,
        mojiBase,
        mx1,
        my1,
        mx2,
        my2,
        mojiShu,
        mSizeX,
        mSizeY,
        mKankaku,
        mDeg,
        mFontName,
        rawDimText,
        sxfMode,
        extLines,
        tenPts,
      };
    } else if (cls === "CDataBlock") {
      rec = {
        kind: "CDataBlock",
        offset,
        base,
        refX: r.f64(),
        refY: r.f64(),
        scaleX: r.f64(),
        scaleY: r.f64(),
        rotationRad: r.f64(),
        blockNumber: r.u32(),
      };
    } else {
      throw new Error(`UNSUPPORTED_JWW_ENTITY_CLASS_${cls}_AT_${offset}`);
    }

    if (rec) {
      rawByObjectPid.set(objPid, rec);
    }
    return rec;
  };

  // Pass 1A: Read top-level m_DataList
  const rawEntityCount = r.remaining >= 2 ? r.readCount() : 0;
  const topRecords: JwwRawRecord[] = [];
  for (let i = 0; i < rawEntityCount; i++) {
    const rec = readRawRecord();
    if (rec) topRecords.push(rec);
  }
  const entityListEndOffset = r.pos;

  // Pass 1B: Read m_DataListList (CDataList block definitions referenced by CDataBlock)
  const blockDefsByNumber = new Map<number, JwwBlockDefinition>();
  const blockDefsList: JwwBlockDefinition[] = [];
  if (r.remaining >= 2) {
    try {
      const blockCount = r.readCount();
      for (let bIdx = 0; bIdx < blockCount && r.remaining > 0; bIdx++) {
        const hdr = r.readObjectHeader();
        if (hdr.kind === "null") continue;
        if (hdr.kind === "backref") continue;
        r.reserveObjectPid(hdr.name);
        if (hdr.name !== "CDataList") break;
        rawCountsByClass.CDataList = (rawCountsByClass.CDataList || 0) + 1;

        readBase();
        const blockNumber = r.u32();
        r.u32(); // m_bReffered
        advanceCDataListTimestamp(r);
        const blockName = r.cstring();
        const childCount = r.readCount();
        const children: JwwRawRecord[] = [];
        for (let c = 0; c < childCount; c++) {
          const child = readRawRecord();
          if (child) children.push(child);
        }
        const def: JwwBlockDefinition = {
          blockNumber,
          name: blockName,
          records: children,
        };
        blockDefsByNumber.set(blockNumber, def);
        blockDefsList.push(def);
      }
    } catch (err) {
      console.warn(
        `[JWW Parser] Block definition list trailing parse stopped cleanly at pos=${r.pos}:`,
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  // Pass 2: Compute unified sheet reference scale across multi-scale layer groups
  // JWW stores ALL entity coordinates in paper millimeters on a single shared sheet plane.
  // Using a single dominant drawing scale preserves exact 1:1 real-world coordinates for single-scale
  // drawings while keeping 1:1 outer frames / bottom title strips and multi-scale views 100% aligned.
  const isGroupLayerVisible = (group: number, layer: number): boolean =>
    (groupStates[group] ?? 2) !== 0 && (layerStates[group]?.[layer] ?? 2) !== 0;

  const entityWeightByScale = new Map<number, number>();
  for (const rec of topRecords) {
    if (
      rec.kind === "CDataMoji" &&
      isHiddenJwwSystemMoji(rec.rawText, rec.x1, rec.y1)
    ) {
      continue;
    }
    const g = rec.base.layerGroup & 0x0f;
    const l = rec.base.layer & 0x0f;
    if (!isGroupLayerVisible(g, l)) continue;
    const sc = groupScales[g] || 100;
    if (sc > 1.01 && Number.isFinite(sc)) {
      entityWeightByScale.set(sc, (entityWeightByScale.get(sc) || 0) + 1);
    }
  }

  let unifiedSheetScale = groupScales[writeGroup] || groupScales[0] || 100;
  if (entityWeightByScale.size > 0) {
    let bestScale = unifiedSheetScale;
    let bestCount = -1;
    for (const [sc, cnt] of entityWeightByScale.entries()) {
      if (cnt > bestCount || (cnt === bestCount && sc > bestScale)) {
        bestCount = cnt;
        bestScale = sc;
      }
    }
    unifiedSheetScale = bestScale;
  } else if (unifiedSheetScale <= 1.01) {
    const firstScaled = groupScales.find((s) => s > 1.01 && Number.isFinite(s));
    if (firstScaled && topRecords.length === 0) {
      unifiedSheetScale = firstScaled;
    }
  }

  const paperSize: PaperSize =
    paperCode === 0 || paperCode === 1
      ? "A1"
      : paperCode === 2
        ? "A2"
        : paperCode === 4
          ? "A4"
          : "A3";
  const roundedScale = Math.max(1, Math.round(unifiedSheetScale));

  const doc = createInitialCadDocument({
    title: normalizeArchitecturalSymbolsToUnicode(baseTitle),
    drawingNumber: "JWW-01",
    paperSize,
    scale: `1:${roundedScale}`,
    initialState: "blank",
  });
  if (memo) {
    doc.titleBlock.siteBenchmarkNote = normalizeArchitecturalSymbolsToUnicode(memo);
  }

  const resolvePenHex = (penColor: number, customColorRef?: number | null): string => {
    if (penColor === 10 && customColorRef !== null && customColorRef !== undefined) {
      return colorRefToReadableHex(customColorRef);
    }
    if (penColor >= 101 && penColor <= 356) {
      const sxfIdx = penColor - 100;
      if (sxfPenHex[sxfIdx]) return sxfPenHex[sxfIdx];
      if (sxfIdx >= 1 && sxfIdx <= 16) {
        const [r, g, b] = SXF_COLORS_RGB[sxfIdx - 1];
        return colorRefToReadableHex(r | (g << 8) | (b << 16));
      }
    }
    // 画面表示パレット（0x00BBGGRR）を最優先参照する
    // （モノクロ印刷設定のプリンタペンが全て黒になっている実図面でも画面上の線色を忠実再現）
    if (screenPenHex[penColor]) {
      return screenPenHex[penColor];
    }
    if (penColor === 9) {
      return "#94a3b8"; // 補助線色
    }
    if (printerPenHex[penColor]) {
      return printerPenHex[penColor];
    }
    const fallbackPalette: Record<number, string> = {
      1: "#0891b2",
      2: "#0f172a",
      3: "#16a34a",
      4: "#ca8a04",
      5: "#9333ea",
      6: "#2563eb",
      7: "#0d9488",
      8: "#dc2626",
      9: "#94a3b8",
    };
    return fallbackPalette[penColor] || "#0f172a";
  };

  const layerBySlot = new Map<number, CadLayer>();
  doc.layers = [];

  const ensureSlotLayer = (
    group: number,
    layer: number,
    initialHex: string
  ): CadLayer => {
    const g = group & 0x0f;
    const l = layer & 0x0f;
    const slot = g * 16 + l;
    const existing = layerBySlot.get(slot);
    if (existing) return existing;
    const rawName = layerNames[slot]?.trim();
    const cadLayer: CadLayer = {
      id: `jww-lay-${g}-${l}`,
      name: rawName
        ? normalizeArchitecturalSymbolsToUnicode(rawName)
        : `${g.toString(16).toUpperCase()}-${l.toString(16).toUpperCase()}`,
      color: initialHex,
      lineStyle: "solid",
      lineWidth: 1.5,
      visible: isGroupLayerVisible(g, l),
      locked: false,
    };
    doc.layers.push(cadLayer);
    layerBySlot.set(slot, cadLayer);
    return cadLayer;
  };

  const penStyleToCad = (ps: number): LineStyle => {
    if (ps === 5 || ps === 6 || ps === 7 || ps === 8) return "center";
    if (ps === 2 || ps === 9) return "dotted";
    if (ps >= 3 && ps <= 4) return "dashed";
    if (ps >= 101) return "solid";
    return "solid";
  };

  // Sanity guard against stream corruption / NaN / extreme outlier coordinates
  const MAX_PAPER_ABS_MM = 200_000; // 200m in paper space
  const MAX_WORLD_ABS_MM = 50_000_000; // 50km in world space
  let filteredSystemStrings = 0;
  let rejectedInvalidEntities = 0;
  let expandedBlockInstances = 0;
  let nextEntSeq = 1;

  const isValidPaperCoord = (v: number) =>
    Number.isFinite(v) && Math.abs(v) <= MAX_PAPER_ABS_MM;
  const isValidWorldCoord = (v: number) =>
    Number.isFinite(v) && Math.abs(v) <= MAX_WORLD_ABS_MM;
  const round2 = (v: number) => Math.round(v * 100) / 100;

  const rejectWithWarn = (reason: string, rec: JwwRawRecord) => {
    rejectedInvalidEntities++;
    console.warn(
      `[JWW Parser] Skipped anomalous ${rec.kind} at byteOffset=${rec.offset}: ${reason}`
    );
  };

  const emitEnkoGeometry = (
    rec: JwwRawRecord,
    layer: CadLayer,
    entityColor: string,
    lStyle: LineStyle,
    lineWidth: number,
    cxPaper: number,
    cyPaper: number,
    radPaper: number,
    startAngle: number,
    sweepAngle: number,
    tilt: number,
    flat: number,
    fullFlg: number,
    xf: JwwAffine2D
  ) => {
    const absRadPaper = Math.abs(radPaper);
    if (
      !Number.isFinite(cxPaper) ||
      !Number.isFinite(cyPaper) ||
      !Number.isFinite(absRadPaper) ||
      !Number.isFinite(startAngle) ||
      !Number.isFinite(sweepAngle) ||
      !Number.isFinite(tilt) ||
      !Number.isFinite(flat) ||
      absRadPaper <= 1e-6
    ) {
      rejectWithWarn("non-finite or zero radius arc/circle parameters", rec);
      return;
    }

    const isFull =
      fullFlg !== 0 || Math.abs(sweepAngle) >= Math.PI * 2 - 1e-4;
    const isCircular = Math.abs(flat - 1) <= 1e-4;
    const xfCheck = isIdentityOrUniformPositiveAffine(xf);
    const scaledRadiusWorld = absRadPaper * xfCheck.scale * unifiedSheetScale;

    // Shallow huge-radius arcs (e.g. R > 50,000mm with tiny sweep angle) or ellipses / mirrored blocks:
    // Tessellate directly along the true curve so centers 10+ km away never pollute bounding boxes or Canvas2D precision
    const isShallowHugeRadiusArc =
      !isFull && scaledRadiusWorld > 50_000 && Math.abs(sweepAngle) < 0.35;

    if (!isCircular || !xfCheck.uniform || isShallowHugeRadiusArc) {
      const tStart = isFull ? 0 : startAngle;
      const tSweep = isFull ? Math.PI * 2 : sweepAngle;
      const approxArcLenWorld =
        scaledRadiusWorld * Math.max(1, Math.abs(flat)) * Math.abs(tSweep);
      if (
        !Number.isFinite(approxArcLenWorld) ||
        approxArcLenWorld > MAX_WORLD_ABS_MM
      ) {
        rejectWithWarn(`abnormal arc length ${approxArcLenWorld}`, rec);
        return;
      }
      const steps = isShallowHugeRadiusArc
        ? Math.max(4, Math.min(48, Math.ceil(approxArcLenWorld / 200)))
        : Math.max(
            12,
            Math.min(72, Math.ceil((Math.abs(tSweep) / (Math.PI * 2)) * 48))
          );

      const cosTilt = Math.cos(tilt);
      const sinTilt = Math.sin(tilt);
      const rx = absRadPaper;
      const ry = absRadPaper * flat;
      const pts: Point2D[] = [];
      const countPts = isFull ? steps : steps + 1;
      for (let s = 0; s < countPts; s++) {
        const th = tStart + (tSweep * s) / steps;
        const lx = rx * Math.cos(th);
        const ly = ry * Math.sin(th);
        const px = cxPaper + lx * cosTilt - ly * sinTilt;
        const py = cyPaper + lx * sinTilt + ly * cosTilt;
        const pXf = applyJwwAffine({ x: px, y: py }, xf);
        const wx = pXf.x * unifiedSheetScale;
        const wy = pXf.y * unifiedSheetScale;
        if (!isValidWorldCoord(wx) || !isValidWorldCoord(wy)) {
          rejectWithWarn(`out-of-range tessellated arc point (${wx}, ${wy})`, rec);
          return;
        }
        pts.push({ x: round2(wx), y: round2(wy) });
      }
      if (pts.length >= 2) {
        doc.entities.push({
          id: `jww-ent-${nextEntSeq++}`,
          type: "polyline",
          layerId: layer.id,
          color: entityColor,
          lineStyle: lStyle,
          lineWidth,
          points: pts,
          closed: isFull,
        });
      }
      return;
    }

    // Uniform circular circle or circular arc
    const centerPaper = applyJwwAffine({ x: cxPaper, y: cyPaper }, xf);
    const cxWorld = centerPaper.x * unifiedSheetScale;
    const cyWorld = centerPaper.y * unifiedSheetScale;
    if (
      !isValidWorldCoord(cxWorld) ||
      !isValidWorldCoord(cyWorld) ||
      !isValidWorldCoord(scaledRadiusWorld)
    ) {
      rejectWithWarn(
        `out-of-range circle/arc center=(${cxWorld},${cyWorld}) R=${scaledRadiusWorld}`,
        rec
      );
      return;
    }

    if (isFull) {
      doc.entities.push({
        id: `jww-ent-${nextEntSeq++}`,
        type: "circle",
        layerId: layer.id,
        color: entityColor,
        lineStyle: lStyle,
        lineWidth,
        center: { x: round2(cxWorld), y: round2(cyWorld) },
        radius: round2(scaledRadiusWorld),
      });
    } else {
      // JWW CDataEnko startAngle is relative to m_dKatamukiKakudo (tilt), and sweepAngle may be negative (CW)
      const baseTilt = tilt + xfCheck.rotationRad;
      const ccwStart =
        sweepAngle >= 0
          ? baseTilt + startAngle
          : baseTilt + startAngle + sweepAngle;
      const ccwEnd = ccwStart + Math.abs(sweepAngle);
      doc.entities.push({
        id: `jww-ent-${nextEntSeq++}`,
        type: "arc",
        layerId: layer.id,
        color: entityColor,
        lineStyle: lStyle,
        lineWidth,
        center: { x: round2(cxWorld), y: round2(cyWorld) },
        radius: round2(scaledRadiusWorld),
        startAngle: ccwStart,
        endAngle: ccwEnd,
      });
    }
  };

  const emitRecord = (
    rec: JwwRawRecord,
    xf: JwwAffine2D,
    depth: number,
    inheritedBase?: JwwRawBase
  ) => {
    if (depth > 8) return;

    const effectiveBase = inheritedBase ?? rec.base;
    const penHex = resolvePenHex(
      rec.base.penColor,
      rec.kind === "CDataSolid" ? rec.customColorRef : null
    );
    const layer = ensureSlotLayer(
      effectiveBase.layerGroup,
      effectiveBase.layer,
      penHex
    );
    // JWW取込時は元の見た目を崩さないよう、各図形の線色番号から解決した色をオブジェクト色として保持
    const entityColor = penHex;
    const isAux = rec.base.penColor === 9 || rec.base.penStyle === 9;
    const lineWidth = isAux ? 0.8 : 0;
    const lStyle = penStyleToCad(rec.base.penStyle);

    if (rec.kind === "CDataSen") {
      if (
        !isValidPaperCoord(rec.x1) ||
        !isValidPaperCoord(rec.y1) ||
        !isValidPaperCoord(rec.x2) ||
        !isValidPaperCoord(rec.y2)
      ) {
        rejectWithWarn("invalid line coordinates", rec);
        return;
      }
      const a = applyJwwAffine({ x: rec.x1, y: rec.y1 }, xf);
      const b = applyJwwAffine({ x: rec.x2, y: rec.y2 }, xf);
      const wx1 = a.x * unifiedSheetScale;
      const wy1 = a.y * unifiedSheetScale;
      const wx2 = b.x * unifiedSheetScale;
      const wy2 = b.y * unifiedSheetScale;
      if (
        !isValidWorldCoord(wx1) ||
        !isValidWorldCoord(wy1) ||
        !isValidWorldCoord(wx2) ||
        !isValidWorldCoord(wy2)
      ) {
        rejectWithWarn("out-of-range world line coordinates", rec);
        return;
      }
      doc.entities.push({
        id: `jww-ent-${nextEntSeq++}`,
        type: "line",
        layerId: layer.id,
        color: entityColor,
        lineStyle: lStyle,
        lineWidth,
        p1: { x: round2(wx1), y: round2(wy1) },
        p2: { x: round2(wx2), y: round2(wy2) },
      });
    } else if (rec.kind === "CDataEnko") {
      emitEnkoGeometry(
        rec,
        layer,
        entityColor,
        lStyle,
        lineWidth,
        rec.cx,
        rec.cy,
        rec.rad,
        rec.startAngle,
        rec.sweepAngle,
        rec.tilt,
        rec.flat,
        rec.fullFlg,
        xf
      );
    } else if (rec.kind === "CDataMoji") {
      if (isHiddenJwwSystemMoji(rec.rawText, rec.x1, rec.y1)) {
        filteredSystemStrings++;
        return;
      }
      if (!isValidPaperCoord(rec.x1) || !isValidPaperCoord(rec.y1)) {
        rejectWithWarn("invalid text coordinates", rec);
        return;
      }
      const content = normalizeArchitecturalSymbolsToUnicode(rec.rawText);
      if (!content.trim()) return;

      const pStartPaper = applyJwwAffine({ x: rec.x1, y: rec.y1 }, xf);
      const pEndPaper = applyJwwAffine({ x: rec.x2, y: rec.y2 }, xf);
      const radLocal = ((Number.isFinite(rec.deg) ? rec.deg : 0) * Math.PI) / 180;
      const dirPaper = {
        x: xf.m00 * Math.cos(radLocal) + xf.m01 * Math.sin(radLocal),
        y: xf.m10 * Math.cos(radLocal) + xf.m11 * Math.sin(radLocal),
      };
      let worldRotDeg =
        Math.hypot(dirPaper.x, dirPaper.y) > 1e-6
          ? (Math.atan2(dirPaper.y, dirPaper.x) * 180) / Math.PI
          : 0;
      let anchorPaper = pStartPaper;
      const det = xf.m00 * xf.m11 - xf.m01 * xf.m10;
      if (det < 0 && (worldRotDeg > 90 || worldRotDeg < -90)) {
        // Keep text inside mirrored blocks upright and readable from left-to-right
        if (Math.hypot(pEndPaper.x - pStartPaper.x, pEndPaper.y - pStartPaper.y) > 1e-3) {
          anchorPaper = pEndPaper;
        }
        worldRotDeg += worldRotDeg > 0 ? -180 : 180;
      }

      const wx = anchorPaper.x * unifiedSheetScale;
      const wy = anchorPaper.y * unifiedSheetScale;
      if (!isValidWorldCoord(wx) || !isValidWorldCoord(wy)) {
        rejectWithWarn("out-of-range world text coordinates", rec);
        return;
      }

      const styleIdx = rec.mojiShu % 10000;
      const { italic, bold } = extractJwwMojiStyle(rec.mojiShu, rec.fontName);
      const baseHeightMm =
        rec.sizeY > 0 && Number.isFinite(rec.sizeY) && rec.sizeY < 500
          ? rec.sizeY
          : textStyleHeightsMm[styleIdx] || 3.0;
      const xfScaleY = Math.max(0.1, Math.hypot(xf.m01, xf.m11));
      const worldFontSize = Math.max(
        20,
        Math.round(baseHeightMm * xfScaleY * unifiedSheetScale)
      );

      doc.entities.push({
        id: `jww-ent-${nextEntSeq++}`,
        type: "text",
        layerId: layer.id,
        color: entityColor,
        lineStyle: "BYLAYER",
        lineWidth: 0,
        position: { x: round2(wx), y: round2(wy) },
        fontSize: worldFontSize,
        rotation: Math.round(worldRotDeg * 100) / 100,
        text: content,
        ...(italic ? { italic: true } : {}),
        ...(bold ? { bold: true } : {}),
      });
    } else if (rec.kind === "CDataTen") {
      // Skip temporary non-printing construction points (仮点)
      if (rec.kariten !== 0 || isAux) return;
      if (!isValidPaperCoord(rec.px) || !isValidPaperCoord(rec.py)) {
        rejectWithWarn("invalid point coordinates", rec);
        return;
      }
      const p = applyJwwAffine({ x: rec.px, y: rec.py }, xf);
      const wx = p.x * unifiedSheetScale;
      const wy = p.y * unifiedSheetScale;
      if (!isValidWorldCoord(wx) || !isValidWorldCoord(wy)) return;
      doc.entities.push({
        id: `jww-ent-${nextEntSeq++}`,
        type: "circle",
        layerId: layer.id,
        color: entityColor,
        lineStyle: "solid",
        lineWidth: 0,
        center: { x: round2(wx), y: round2(wy) },
        radius: Math.max(8, round2(0.2 * unifiedSheetScale)),
      });
    } else if (rec.kind === "CDataSolid") {
      // JWW circle / arc / ring solids pack (cx,cy), (r,flat), (tilt,startAngle), (sweepAngle,innerR) into pts[0..3]
      if (rec.base.penStyle >= 101) {
        const cx = rec.pts[0].x;
        const cy = rec.pts[0].y;
        const rad = rec.pts[1].x;
        const flat = rec.pts[1].y > 0 ? rec.pts[1].y : 1;
        const tilt = rec.pts[2].x;
        const st = rec.pts[2].y;
        const sw = rec.pts[3].x;
        const isFullCircle = Math.abs(sw) >= Math.PI * 2 - 1e-4 ? 1 : 0;
        emitEnkoGeometry(
          rec,
          layer,
          entityColor,
          "solid",
          lineWidth,
          cx,
          cy,
          rad,
          st,
          sw || Math.PI * 2,
          tilt,
          flat,
          isFullCircle,
          xf
        );
        if (rec.base.penStyle === 111 && rec.pts[3].y > 1e-4) {
          // Inner ring circle/arc
          emitEnkoGeometry(
            rec,
            layer,
            entityColor,
            "solid",
            lineWidth,
            cx,
            cy,
            rec.pts[3].y,
            st,
            sw || Math.PI * 2,
            tilt,
            flat,
            isFullCircle,
            xf
          );
        }
        return;
      }

      const worldPts: Point2D[] = [];
      for (const pt of rec.pts) {
        if (!isValidPaperCoord(pt.x) || !isValidPaperCoord(pt.y)) {
          rejectWithWarn("invalid solid vertex coordinates", rec);
          return;
        }
        const tp = applyJwwAffine(pt, xf);
        const wx = round2(tp.x * unifiedSheetScale);
        const wy = round2(tp.y * unifiedSheetScale);
        if (!isValidWorldCoord(wx) || !isValidWorldCoord(wy)) {
          rejectWithWarn("out-of-range world solid vertex", rec);
          return;
        }
        const prev = worldPts[worldPts.length - 1];
        if (!prev || Math.hypot(wx - prev.x, wy - prev.y) > 0.01) {
          worldPts.push({ x: wx, y: wy });
        }
      }
      if (worldPts.length >= 2) {
        doc.entities.push({
          id: `jww-ent-${nextEntSeq++}`,
          type: "polyline",
          layerId: layer.id,
          color: entityColor,
          lineStyle: "solid",
          lineWidth,
          points: worldPts,
          closed: worldPts.length >= 3,
        });
      }
    } else if (rec.kind === "CDataSunpou") {
      // Check if SXF / FitCAD extension points tenPts[2] & tenPts[3] and extLines[0..1] are genuinely populated
      const d1Paper = applyJwwAffine({ x: rec.sx1, y: rec.sy1 }, xf);
      const d2Paper = applyJwwAffine({ x: rec.sx2, y: rec.sy2 }, xf);
      const dimText = normalizeArchitecturalSymbolsToUnicode(rec.rawDimText);
      const xfCheck = isIdentityOrUniformPositiveAffine(xf);

      let emittedStructuredDim = false;
      if (rec.tenPts.length === 4 && rec.extLines.length === 2 && xfCheck.uniform) {
        const origin1 = applyJwwAffine(rec.tenPts[2], xf);
        const origin2 = applyJwwAffine(rec.tenPts[3], xf);
        const extEnd1 = applyJwwAffine(
          { x: rec.extLines[0].x2, y: rec.extLines[0].y2 },
          xf
        );
        const extEnd2 = applyJwwAffine(
          { x: rec.extLines[1].x2, y: rec.extLines[1].y2 },
          xf
        );
        const originSpan = Math.hypot(origin2.x - origin1.x, origin2.y - origin1.y);
        const connectsToDimLine =
          Math.hypot(extEnd1.x - d1Paper.x, extEnd1.y - d1Paper.y) < 1.0 &&
          Math.hypot(extEnd2.x - d2Paper.x, extEnd2.y - d2Paper.y) < 1.0;

        if (
          originSpan > 0.05 &&
          connectsToDimLine &&
          isValidPaperCoord(origin1.x) &&
          isValidPaperCoord(origin1.y) &&
          isValidPaperCoord(origin2.x) &&
          isValidPaperCoord(origin2.y)
        ) {
          const p1 = {
            x: round2(origin1.x * unifiedSheetScale),
            y: round2(origin1.y * unifiedSheetScale),
          };
          const p2 = {
            x: round2(origin2.x * unifiedSheetScale),
            y: round2(origin2.y * unifiedSheetScale),
          };
          const sd1 = {
            x: d1Paper.x * unifiedSheetScale,
            y: d1Paper.y * unifiedSheetScale,
          };
          const sd2 = {
            x: d2Paper.x * unifiedSheetScale,
            y: d2Paper.y * unifiedSheetScale,
          };
          const dimMode =
            Math.abs(sd2.y - sd1.y) < 1
              ? "horizontal"
              : Math.abs(sd2.x - sd1.x) < 1
                ? "vertical"
                : "aligned";
          const offset =
            dimMode === "horizontal"
              ? round2(sd1.y - p1.y)
              : dimMode === "vertical"
                ? round2(sd1.x - p1.x)
                : round2(
                    -(sd1.x - p1.x) *
                      Math.sin(Math.atan2(p2.y - p1.y, p2.x - p1.x)) +
                      (sd1.y - p1.y) *
                        Math.cos(Math.atan2(p2.y - p1.y, p2.x - p1.x))
                  );
          doc.entities.push({
            id: `jww-ent-${nextEntSeq++}`,
            type: "dimension",
            layerId: layer.id,
            color: entityColor,
            lineStyle: "solid",
            lineWidth: 0,
            dimMode,
            p1,
            p2,
            offset,
            overrideText: dimText || undefined,
          });
          emittedStructuredDim = true;
        }
      }

      if (!emittedStructuredDim) {
        // Standard JWW CDataSunpou (sxfMode == 0): emit exact m_Sen dimension line + m_Moji dimension text
        // at their true paper coordinates so dimension texts (e.g. "1,500") never collapse to (0,0) or stale offsets
        if (
          isValidPaperCoord(rec.sx1) &&
          isValidPaperCoord(rec.sy1) &&
          isValidPaperCoord(rec.sx2) &&
          isValidPaperCoord(rec.sy2)
        ) {
          const wx1 = d1Paper.x * unifiedSheetScale;
          const wy1 = d1Paper.y * unifiedSheetScale;
          const wx2 = d2Paper.x * unifiedSheetScale;
          const wy2 = d2Paper.y * unifiedSheetScale;
          if (
            Math.hypot(wx2 - wx1, wy2 - wy1) > 0.5 &&
            isValidWorldCoord(wx1) &&
            isValidWorldCoord(wy1) &&
            isValidWorldCoord(wx2) &&
            isValidWorldCoord(wy2)
          ) {
            const senHex = resolvePenHex(rec.senBase.penColor);
            doc.entities.push({
              id: `jww-dim-${nextEntSeq++}`,
              type: "line",
              layerId: layer.id,
              color: senHex,
              lineStyle: penStyleToCad(rec.senBase.penStyle),
              lineWidth: 0,
              p1: { x: round2(wx1), y: round2(wy1) },
              p2: { x: round2(wx2), y: round2(wy2) },
            });
          }
        }
        if (rec.sxfMode !== 0) {
          for (const ext of rec.extLines) {
            if (
              isValidPaperCoord(ext.x1) &&
              isValidPaperCoord(ext.y1) &&
              isValidPaperCoord(ext.x2) &&
              isValidPaperCoord(ext.y2)
            ) {
              const ea = applyJwwAffine({ x: ext.x1, y: ext.y1 }, xf);
              const eb = applyJwwAffine({ x: ext.x2, y: ext.y2 }, xf);
              if (Math.hypot(eb.x - ea.x, eb.y - ea.y) > 0.05) {
                doc.entities.push({
                  id: `jww-dim-${nextEntSeq++}`,
                  type: "line",
                  layerId: layer.id,
                  color: entityColor,
                  lineStyle: "solid",
                  lineWidth: 0,
                  p1: {
                    x: round2(ea.x * unifiedSheetScale),
                    y: round2(ea.y * unifiedSheetScale),
                  },
                  p2: {
                    x: round2(eb.x * unifiedSheetScale),
                    y: round2(eb.y * unifiedSheetScale),
                  },
                });
              }
            }
          }
        }
        if (
          dimText.trim() &&
          isValidPaperCoord(rec.mx1) &&
          isValidPaperCoord(rec.my1)
        ) {
          const mp = applyJwwAffine({ x: rec.mx1, y: rec.my1 }, xf);
          const mwx = mp.x * unifiedSheetScale;
          const mwy = mp.y * unifiedSheetScale;
          if (isValidWorldCoord(mwx) && isValidWorldCoord(mwy)) {
            const mojiHex = resolvePenHex(rec.mojiBase.penColor);
            const styleIdx = rec.mojiShu % 10000;
            const { italic: dimItalic, bold: dimBold } = extractJwwMojiStyle(
              rec.mojiShu,
              rec.mFontName
            );
            const hPaper =
              rec.mSizeY > 0 && Number.isFinite(rec.mSizeY) && rec.mSizeY < 500
                ? rec.mSizeY
                : textStyleHeightsMm[styleIdx] || 2.5;
            const xfScaleY = Math.max(0.1, Math.hypot(xf.m01, xf.m11));
            const radLocal =
              ((Number.isFinite(rec.mDeg) ? rec.mDeg : 0) * Math.PI) / 180;
            const dirPaper = {
              x: xf.m00 * Math.cos(radLocal) + xf.m01 * Math.sin(radLocal),
              y: xf.m10 * Math.cos(radLocal) + xf.m11 * Math.sin(radLocal),
            };
            const worldRotDeg =
              Math.hypot(dirPaper.x, dirPaper.y) > 1e-6
                ? (Math.atan2(dirPaper.y, dirPaper.x) * 180) / Math.PI
                : 0;
            doc.entities.push({
              id: `jww-ent-${nextEntSeq++}`,
              type: "text",
              layerId: layer.id,
              color: mojiHex,
              lineStyle: "BYLAYER",
              lineWidth: 0,
              position: { x: round2(mwx), y: round2(mwy) },
              fontSize: Math.max(
                20,
                Math.round(hPaper * xfScaleY * unifiedSheetScale)
              ),
              rotation: Math.round(worldRotDeg * 100) / 100,
              text: dimText,
              ...(dimItalic ? { italic: true } : {}),
              ...(dimBold ? { bold: true } : {}),
            });
          }
        }
      }
    } else if (rec.kind === "CDataBlock") {
      if (
        !isValidPaperCoord(rec.refX) ||
        !isValidPaperCoord(rec.refY) ||
        !Number.isFinite(rec.scaleX) ||
        !Number.isFinite(rec.scaleY) ||
        !Number.isFinite(rec.rotationRad)
      ) {
        rejectWithWarn("invalid block transform", rec);
        return;
      }
      const def =
        blockDefsByNumber.get(rec.blockNumber) ??
        blockDefsList[rec.blockNumber];
      if (!def || /^\^@(BM|PM)/i.test(def.name)) return;

      expandedBlockInstances++;
      const childXf = composeJwwBlockTransform(
        xf,
        rec.refX,
        rec.refY,
        rec.scaleX,
        rec.scaleY,
        rec.rotationRad
      );
      for (const child of def.records) {
        emitRecord(child, childXf, depth + 1);
      }
    }
  };

  for (const rec of topRecords) {
    emitRecord(rec, IDENTITY_AFFINE, 0);
  }

  if (doc.layers.length === 0) {
    doc.layers = createInitialCadDocument({ initialState: "blank" }).layers;
  }
  doc.activeLayerId =
    doc.layers.find((l) => l.visible)?.id || doc.layers[0].id;

  // Compute diagnostic summary
  const emittedCountsByType: Record<string, number> = {};
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const markPt = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };
  for (const e of doc.entities) {
    emittedCountsByType[e.type] = (emittedCountsByType[e.type] || 0) + 1;
    if ("p1" in e && "p2" in e) {
      markPt(e.p1.x, e.p1.y);
      markPt(e.p2.x, e.p2.y);
    } else if (e.type === "polyline") {
      for (const pt of e.points) markPt(pt.x, pt.y);
    } else if (e.type === "circle" || e.type === "polygon") {
      markPt(e.center.x - e.radius, e.center.y - e.radius);
      markPt(e.center.x + e.radius, e.center.y + e.radius);
    } else if (e.type === "arc") {
      markPt(
        e.center.x + Math.cos(e.startAngle) * e.radius,
        e.center.y + Math.sin(e.startAngle) * e.radius
      );
      markPt(
        e.center.x + Math.cos(e.endAngle) * e.radius,
        e.center.y + Math.sin(e.endAngle) * e.radius
      );
    } else if (e.type === "text") {
      markPt(e.position.x, e.position.y);
    }
  }

  return {
    doc,
    diagnostics: {
      version,
      paperSize,
      deterministicHeaderEndOffset,
      entityListStartOffset,
      entityListEndOffset,
      rawEntityCount,
      rawCountsByClass,
      blockDefinitionCount: blockDefsList.length,
      expandedBlockInstances,
      filteredSystemStrings,
      rejectedInvalidEntities,
      unifiedSheetScale,
      groupScales,
      emittedCountsByType,
      boundingBox: Number.isFinite(minX)
        ? { minX, minY, maxX, maxY }
        : null,
    },
  };
}

export function inspectJwwBinaryDiagnostics(
  fileName: string,
  buffer: Buffer
): { doc: CadDocument; diagnostics: JwwParseDiagnostics } {
  return parseGenuineJwwBinaryInternal(fileName, buffer);
}

export function parseGenuineJwwBinary(
  fileName: string,
  buffer: Buffer
): CadDocument {
  return parseGenuineJwwBinaryInternal(fileName, buffer).doc;
}

// ============================================================================
// DXF形式 (AC1009 / CP932 仕様) エクスポーター
// 汎用2D CAD互換の AC1009 仕様（LTYPEテーブル・LINE/CIRCLE/ARC/TEXT全3D座標出力）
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

  // Compute extents for $EXTMIN / $EXTMAX (used by DXF readers for initial viewport fit)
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

  // 1. HEADER (AC1009 / CP932 standard DXF header)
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

  // LTYPE Table (CONTINUOUS, DASHED, CENTER, DOT)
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
  const getEntityAci = (color?: string): number | undefined =>
    color && color !== "BYLAYER" ? mapHexToAciColor(color) : undefined;
  const pushLine3D = (
    layer: string,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    ltype?: string,
    aci?: number
  ) => {
    push(0, "LINE");
    push(8, layer);
    if (ltype) push(6, ltype);
    if (aci !== undefined) push(62, aci);
    push(10, ax.toFixed(3));
    push(20, ay.toFixed(3));
    push(30, "0.0");
    push(11, bx.toFixed(3));
    push(21, by.toFixed(3));
    push(31, "0.0");
  };
  const pushText3D = (
    layer: string,
    x: number,
    y: number,
    h: number,
    rawStr: string,
    rotDeg = 0,
    aci?: number,
    italic = false
  ) => {
    // 国内2D CADの DXF リーダー互換のため %%C / %%P ではなく
    // CP932 出力時は φ / ± / ° / m2 の実文字で直接エンコードする
    const outText =
      encoding === "cp932"
        ? normalizeUnicodeToCp932Safe(rawStr)
        : normalizeUnicodeToDxfText(rawStr);
    push(0, "TEXT");
    push(8, layer);
    if (aci !== undefined) push(62, aci);
    push(10, x.toFixed(3));
    push(20, y.toFixed(3));
    push(30, "0.0");
    push(40, Math.max(20, h).toFixed(3));
    push(1, outText);
    if (rotDeg) push(50, rotDeg.toFixed(2));
    if (italic) push(51, "15.00");
  };

  push(0, "SECTION");
  push(2, "ENTITIES");

  for (const ent of doc.entities) {
    const layer = getLayerName(ent.layerId);
    const ltype =
      ent.lineStyle !== "BYLAYER" ? mapLineStyleToDxfLtype(ent.lineStyle) : undefined;
    const aci = getEntityAci(ent.color);

    if (ent.type === "line") {
      pushLine3D(layer, ent.p1.x, ent.p1.y, ent.p2.x, ent.p2.y, ltype, aci);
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
      if (aci !== undefined) push(62, aci);
      push(10, ent.center.x.toFixed(3));
      push(20, ent.center.y.toFixed(3));
      push(30, "0.0");
      push(40, ent.radius.toFixed(3));
    } else if (ent.type === "arc") {
      push(0, "ARC");
      push(8, layer);
      if (ltype) push(6, ltype);
      if (aci !== undefined) push(62, aci);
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
        ent.rotation || 0,
        aci,
        Boolean(ent.italic)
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
 * DXF MTEXT 制御コード（\pxql; \f...; \C...; \H...; \S...; {} 等）を除去し、
 * \P を改行 (\n) へ変換・\U+XXXX および建築記号を正規化する純粋関数
 */
export function normalizeDxfMtextToPlainText(raw: string): string {
  if (!raw) return "";
  const ESC_BS = "\uE000";
  const ESC_LC = "\uE001";
  const ESC_RC = "\uE002";

  let s = raw
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\\\\/g, ESC_BS)
    .replace(/\\\{/g, ESC_LC)
    .replace(/\\\}/g, ESC_RC);

  // Unicode escape sequences (\U+XXXX)
  s = s.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, hex: string) => {
    const code = Number.parseInt(hex, 16);
    return Number.isFinite(code) ? String.fromCharCode(code) : "";
  });

  // Paragraph breaks & non-breaking spaces
  s = s.replace(/\\P/g, "\n").replace(/\\~/g, " ");

  // Stacked text / fractions: \Sa/b; or \Sa^b; or \Sa#b;
  s = s.replace(/\\S([^;]*);/g, (_, inner: string) =>
    inner.replace(/\^/g, "/").replace(/#/g, "/")
  );

  // Paragraph formatting codes (\pxql;, \pxqr;, \pxqc;, \pxi...;, \pt...;, etc.)
  s = s.replace(/\\p[^;]*;/g, "");

  // Inline formatting codes with semicolon terminator (\f...;, \F...;, \C...;, \c...;, \H...;, \W...;, \T...;, \Q...;, \A...;, \q...;)
  s = s.replace(/\\[fFcChHwWtTqQaA][^;]*;/g, "");

  // Formatting toggle flags (\L, \l, \O, \o, \K, \k)
  s = s.replace(/\\[LlOoKk]/g, "");

  // Strip grouping braces
  s = s.replace(/[{}]/g, "");

  // Restore escaped literals
  s = s
    .replaceAll(ESC_BS, "\\")
    .replaceAll(ESC_LC, "{")
    .replaceAll(ESC_RC, "}");

  return normalizeArchitecturalSymbolsToUnicode(s);
}

const DXF_BASE_ACI_HEX: Record<number, string> = {
  1: "#dc2626", // Red
  2: "#ca8a04", // Yellow
  3: "#16a34a", // Green
  4: "#0891b2", // Cyan
  5: "#2563eb", // Blue
  6: "#9333ea", // Magenta
  7: "#ffffff", // White (auto-inverted to dark slate on light canvas / print)
  8: "#94a3b8", // Dark gray
  9: "#cbd5e1", // Light gray
  30: "#ea580c", // Orange
};

const DXF_GRAY_ACI_HEX: Record<number, string> = {
  250: "#333333",
  251: "#505050",
  252: "#696969",
  253: "#828282",
  254: "#bebebe",
  255: "#ffffff",
};

function hslToHexString(hDeg: number, sPct: number, lPct: number): string {
  const h = ((hDeg % 360) + 360) % 360;
  const s = Math.max(0, Math.min(1, sPct));
  const l = Math.max(0, Math.min(1, lPct));
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const to2 = (v: number) =>
    Math.max(0, Math.min(255, Math.round((v + m) * 255)))
      .toString(16)
      .padStart(2, "0");
  return `#${to2(r)}${to2(g)}${to2(b)}`;
}

/**
 * DXF カラーインデックス（ACI 1..255）を #rrggbb へ変換する
 */
export function mapDxfAciToHex(aci: number): string | null {
  const idx = Math.abs(Math.trunc(aci));
  if (idx < 1 || idx > 255) return null;
  if (DXF_BASE_ACI_HEX[idx]) return DXF_BASE_ACI_HEX[idx];
  if (DXF_GRAY_ACI_HEX[idx]) return DXF_GRAY_ACI_HEX[idx];
  if (idx >= 10 && idx <= 249) {
    const offset = idx - 10;
    const hueIdx = Math.floor(offset / 10); // 0..23
    const subIdx = offset % 10; // 0..9
    const lightnessLevels = [0.55, 0.72, 0.42, 0.30, 0.20];
    const row = Math.floor(subIdx / 2); // 0..4
    const muted = subIdx % 2 === 1;
    const hueDeg = hueIdx * 15;
    const sat = muted ? 0.5 : 1.0;
    const light = lightnessLevels[row] ?? 0.5;
    return hslToHexString(hueDeg, sat, light);
  }
  return null;
}

/**
 * DXF TrueColor（グループコード 420、24bit RGB整数）を #rrggbb へ変換する
 */
export function mapDxfTrueColorToHex(rgbInt: number): string | null {
  if (!Number.isFinite(rgbInt)) return null;
  const val = Math.trunc(rgbInt);
  if (val < 0 || val > 0xffffff) return null;
  return `#${val.toString(16).padStart(6, "0")}`;
}

/**
 * DXF LTYPE テーブルのダッシュ配列（グループコード 49）から FitCAD 線種を判定する
 */
export function classifyDxfLtypePattern(dashes: number[]): LineStyle {
  if (dashes.length < 2) return "solid";
  const positives = dashes.filter((d) => d > 0);
  const negatives = dashes.filter((d) => d < 0);
  if (negatives.length === 0) return "solid";
  if (positives.length === 0) return "dotted";
  if (positives.length >= 2) {
    const maxPos = Math.max(...positives);
    const minPos = Math.min(...positives);
    if (maxPos >= minPos * 2.0) {
      return "center";
    }
  }
  const maxPos = Math.max(...positives);
  const maxNeg = Math.max(...negatives.map((d) => Math.abs(d)));
  if (maxPos <= 0.1 || maxNeg >= maxPos * 3.0) {
    return "dotted";
  }
  return "dashed";
}

/**
 * DXF 線種名および LTYPE テーブル定義を FitCAD LineStyle へマッピングする
 */
export function mapDxfLtypeToLineStyle(
  ltypeName: string,
  ltypeTable?: ReadonlyMap<string, LineStyle>
): LineStyle {
  const upper = (ltypeName || "").trim().toUpperCase();
  if (!upper || upper === "CONTINUOUS" || upper === "SOLID" || upper === "BYLAYER" || upper === "BYBLOCK") {
    return "solid";
  }
  const fromTable = ltypeTable?.get(upper);
  if (fromTable && fromTable !== "solid") {
    return fromTable;
  }
  if (
    upper.includes("CENTER") ||
    upper.includes("PHANTOM") ||
    upper.includes("DASHDOT") ||
    upper.includes("DIVIDE") ||
    upper.includes("BORDER") ||
    upper.includes("ISO04") ||
    upper.includes("ISO05") ||
    upper.includes("ISO08") ||
    upper.includes("ISO09") ||
    upper.includes("ISO10") ||
    upper.includes("ISO11") ||
    upper.includes("ISO12") ||
    upper.includes("一点鎖") ||
    upper.includes("二点鎖") ||
    upper.includes("鎖線") ||
    upper.includes("中心")
  ) {
    return "center";
  }
  if (
    upper.includes("DOT") ||
    upper.includes("ISO07") ||
    upper.includes("点線")
  ) {
    return "dotted";
  }
  if (
    upper.includes("HIDDEN") ||
    upper.includes("DASH") ||
    upper.includes("FENCELINE") ||
    upper.includes("ISO02") ||
    upper.includes("ISO03") ||
    upper.includes("JIS_02") ||
    upper.includes("破線") ||
    upper.includes("隠れ")
  ) {
    return "dashed";
  }
  return fromTable || "solid";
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

  // Streaming single-pass DXF group-code parser (CP932 / UTF-8 auto-detection, low memory)
  const text = decodeAutoCp932OrUtf8(buffer);
  const textLen = text.length;
  let cursor = 0;

  const readNextLine = (): string | null => {
    if (cursor >= textLen) return null;
    const nl = text.indexOf("\n", cursor);
    let line: string;
    if (nl === -1) {
      line = text.slice(cursor);
      cursor = textLen;
    } else {
      line = text.slice(cursor, nl);
      cursor = nl + 1;
    }
    if (line.length > 0 && line.charCodeAt(line.length - 1) === 13) {
      line = line.slice(0, -1);
    }
    return line;
  };

  // Skip leading blank lines so group code/value pairs stay aligned
  let lookaheadCodeLine: string | null = readNextLine();
  while (lookaheadCodeLine !== null && lookaheadCodeLine.trim() === "") {
    lookaheadCodeLine = readNextLine();
  }

  let peekedPair: { code: number; val: string } | null = null;
  let peekLoaded = false;

  const readRawPair = (): { code: number; val: string } | null => {
    while (true) {
      const codeLine = lookaheadCodeLine !== null ? lookaheadCodeLine : readNextLine();
      lookaheadCodeLine = null;
      if (codeLine === null) return null;
      const valLine = readNextLine();
      if (valLine === null) return null;
      const code = Number.parseInt(codeLine.trim(), 10);
      if (!Number.isNaN(code)) {
        // Preserve intentional spaces in text payloads (codes 1, 3)
        const val = code === 1 || code === 3 ? valLine : valLine.trim();
        return { code, val };
      }
    }
  };

  const peekPair = (): { code: number; val: string } | null => {
    if (!peekLoaded) {
      peekedPair = readRawPair();
      peekLoaded = true;
    }
    return peekedPair;
  };

  const consumePair = (): { code: number; val: string } | null => {
    const p = peekPair();
    peekLoaded = false;
    peekedPair = null;
    return p;
  };

  const USED_DXF_CODES = new Set([
    1, 2, 3, 6, 8, 10, 11, 20, 21, 40, 41, 42, 49, 50, 51, 62, 70, 370, 420,
  ]);
  const SUPPORTED_DXF_ENTITY_KINDS = new Set([
    "LINE",
    "CIRCLE",
    "ARC",
    "TEXT",
    "MTEXT",
    "LWPOLYLINE",
    "POLYLINE",
    "VERTEX",
    "SEQEND",
    "INSERT",
  ]);

  const ltypeTable = new Map<string, LineStyle>();
  const importedLayers: CadLayer[] = [];
  const importedLayerRawLtypes = new Map<string, string>();
  const layerByName = new Map<string, string>();
  const layerByLower = new Map<string, string>();

  const registerLayer = (layer: CadLayer) => {
    const normName = layer.name.trim() || "0";
    if (layerByLower.has(normName.toLowerCase())) return;
    importedLayers.push({ ...layer, name: normName });
    layerByName.set(normName, layer.id);
    layerByLower.set(normName.toLowerCase(), layer.id);
  };

  interface RawDxfEntityRecord {
    kind: string;
    props: Map<number, string[]>;
    vertices?: Array<{ x: number; y: number }>;
  }
  interface RawDxfBlockDef {
    name: string;
    baseX: number;
    baseY: number;
    records: RawDxfEntityRecord[];
  }
  const blockDefs = new Map<string, RawDxfBlockDef>();
  const topEntities: RawDxfEntityRecord[] = [];

  const readRecordProps = (keepProps: boolean): Map<number, string[]> => {
    const props = new Map<number, string[]>();
    while (true) {
      const next = peekPair();
      if (!next || next.code === 0) break;
      consumePair();
      if (keepProps && USED_DXF_CODES.has(next.code)) {
        const arr = props.get(next.code);
        if (arr) arr.push(next.val);
        else props.set(next.code, [next.val]);
      }
    }
    return props;
  };

  const resolveColorFromProps = (props: Map<number, string[]>, defaultColor: string): string => {
    const trueColorRaw = Number.parseInt(props.get(420)?.[0] ?? "", 10);
    if (!Number.isNaN(trueColorRaw)) {
      const hex = mapDxfTrueColorToHex(trueColorRaw);
      if (hex) return hex;
    }
    const aciRaw = Number.parseInt(props.get(62)?.[0] ?? "", 10);
    if (!Number.isNaN(aciRaw) && aciRaw !== 0 && Math.abs(aciRaw) !== 256) {
      const hex = mapDxfAciToHex(Math.abs(aciRaw));
      if (hex) return hex;
    }
    return defaultColor;
  };

  // Parse relevant sections only: TABLES (LTYPE, LAYER), BLOCKS, ENTITIES
  let section: "" | "TABLES" | "BLOCKS" | "ENTITIES" = "";
  let activeTable = "";
  let activeBlock: RawDxfBlockDef | null = null;
  let activePolylineRec: { list: RawDxfEntityRecord[]; rec: RawDxfEntityRecord } | null = null;

  while (true) {
    const p = consumePair();
    if (!p) break;
    if (p.code !== 0) continue;

    if (p.val === "SECTION") {
      const next = peekPair();
      if (next && next.code === 2) {
        consumePair();
        const sName = next.val.toUpperCase();
        if (sName === "TABLES" || sName === "BLOCKS" || sName === "ENTITIES") {
          section = sName;
        } else {
          section = "";
        }
        activeTable = "";
        activeBlock = null;
        activePolylineRec = null;
      }
      continue;
    }
    if (p.val === "ENDSEC") {
      section = "";
      activeTable = "";
      activeBlock = null;
      activePolylineRec = null;
      continue;
    }

    if (section === "TABLES") {
      if (p.val === "TABLE") {
        const props = readRecordProps(true);
        activeTable = (props.get(2)?.[0] ?? "").toUpperCase();
      } else if (p.val === "ENDTAB") {
        activeTable = "";
      } else if (activeTable === "LTYPE" && p.val === "LTYPE") {
        const props = readRecordProps(true);
        const rawName = (props.get(2)?.[0] ?? "").trim().toUpperCase();
        if (rawName) {
          const dashes = (props.get(49) || [])
            .map((v) => Number(v))
            .filter((n) => Number.isFinite(n));
          const style = dashes.length >= 2
            ? classifyDxfLtypePattern(dashes)
            : mapDxfLtypeToLineStyle(rawName);
          ltypeTable.set(rawName, style);
        }
      } else if (activeTable === "LAYER" && p.val === "LAYER") {
        const props = readRecordProps(true);
        const rawName = normalizeArchitecturalSymbolsToUnicode(props.get(2)?.[0] ?? "").trim();
        if (rawName) {
          const flags = Number.parseInt(props.get(70)?.[0] ?? "0", 10) || 0;
          const aciRaw = Number.parseInt(props.get(62)?.[0] ?? "7", 10);
          const isHiddenByNegColor = !Number.isNaN(aciRaw) && aciRaw < 0;
          const isFrozen = (flags & 1) === 1;
          const isLocked = (flags & 4) === 4;
          const rawLtype = (props.get(6)?.[0] ?? "CONTINUOUS").trim();
          const lineweightRaw = Number.parseInt(props.get(370)?.[0] ?? "", 10);
          const lineWidth =
            !Number.isNaN(lineweightRaw) && lineweightRaw > 0
              ? Math.max(0.5, Math.min(4.0, (lineweightRaw / 100) * 3.0))
              : 1.5;
          const layerColor = resolveColorFromProps(props, "#ffffff");
          const newLayerId = `layer-dxf-${importedLayers.length + 1}`;
          importedLayerRawLtypes.set(newLayerId, rawLtype);
          registerLayer({
            id: newLayerId,
            name: rawName,
            color: layerColor,
            lineStyle: mapDxfLtypeToLineStyle(rawLtype, ltypeTable),
            lineWidth: Math.round(lineWidth * 10) / 10,
            visible: !isHiddenByNegColor && !isFrozen,
            locked: isLocked,
          });
        }
      } else {
        readRecordProps(false);
      }
      continue;
    }

    if (section === "BLOCKS") {
      if (p.val === "BLOCK") {
        const props = readRecordProps(true);
        const name = (props.get(2)?.[0] ?? "").trim();
        activeBlock = {
          name,
          baseX: Number(props.get(10)?.[0]) || 0,
          baseY: Number(props.get(20)?.[0]) || 0,
          records: [],
        };
        activePolylineRec = null;
      } else if (p.val === "ENDBLK") {
        if (activeBlock && activeBlock.name) {
          blockDefs.set(activeBlock.name, activeBlock);
        }
        activeBlock = null;
        activePolylineRec = null;
        readRecordProps(false);
      } else if (activeBlock) {
        const kind = p.val.toUpperCase();
        if (!SUPPORTED_DXF_ENTITY_KINDS.has(kind)) {
          readRecordProps(false);
          continue;
        }
        const props = readRecordProps(true);
        if (kind === "VERTEX" && activePolylineRec) {
          const vx = Number(props.get(10)?.[0]) || 0;
          const vy = Number(props.get(20)?.[0]) || 0;
          activePolylineRec.rec.vertices?.push({ x: vx, y: vy });
        } else if (kind === "SEQEND") {
          activePolylineRec = null;
        } else if (kind === "POLYLINE") {
          const rec: RawDxfEntityRecord = { kind, props, vertices: [] };
          activeBlock.records.push(rec);
          activePolylineRec = { list: activeBlock.records, rec };
        } else if (kind !== "VERTEX") {
          activePolylineRec = null;
          activeBlock.records.push({ kind, props });
        }
      } else {
        readRecordProps(false);
      }
      continue;
    }

    if (section === "ENTITIES") {
      const kind = p.val.toUpperCase();
      if (!SUPPORTED_DXF_ENTITY_KINDS.has(kind)) {
        readRecordProps(false);
        continue;
      }
      const props = readRecordProps(true);
      if (kind === "VERTEX" && activePolylineRec) {
        const vx = Number(props.get(10)?.[0]) || 0;
        const vy = Number(props.get(20)?.[0]) || 0;
        activePolylineRec.rec.vertices?.push({ x: vx, y: vy });
      } else if (kind === "SEQEND") {
        activePolylineRec = null;
      } else if (kind === "POLYLINE") {
        const rec: RawDxfEntityRecord = { kind, props, vertices: [] };
        topEntities.push(rec);
        activePolylineRec = { list: topEntities, rec };
      } else if (kind !== "VERTEX") {
        activePolylineRec = null;
        topEntities.push({ kind, props });
      }
      continue;
    }

    // Unsupported section (HEADER, CLASSES, OBJECTS, etc.) — skip without allocating
    readRecordProps(false);
  }

  // Re-evaluate imported layer lineStyles with complete LTYPE table (handles LAYER appearing before LTYPE)
  for (const layer of importedLayers) {
    const rawLtype = importedLayerRawLtypes.get(layer.id);
    if (rawLtype) {
      layer.lineStyle = mapDxfLtypeToLineStyle(rawLtype, ltypeTable);
    }
  }

  // Replace default blank placeholder layer when DXF defines its own layers
  if (importedLayers.length > 0) {
    doc.layers = importedLayers;
    doc.activeLayerId = importedLayers[0].id;
  } else {
    doc.layers = [];
  }

  const ensureLayerId = (rawLayerName: string): string => {
    const normalized =
      normalizeArchitecturalSymbolsToUnicode(rawLayerName || "0").trim() || "0";
    const exact = layerByName.get(normalized);
    if (exact) return exact;
    const byLower = layerByLower.get(normalized.toLowerCase());
    if (byLower) return byLower;
    const id = `layer-imp-${doc.layers.length + 1}`;
    doc.layers.push({
      id,
      name: normalized,
      color: "#ffffff",
      lineStyle: "solid",
      lineWidth: 1.5,
      visible: true,
      locked: false,
    });
    layerByName.set(normalized, id);
    layerByLower.set(normalized.toLowerCase(), id);
    if (!doc.activeLayerId) doc.activeLayerId = id;
    return id;
  };

  interface Xform2D {
    tx: number;
    ty: number;
    sx: number;
    sy: number;
    rotRad: number;
    inheritLayerName?: string;
    inheritColor?: string;
  }

  const transformPoint = (x: number, y: number, xf: Xform2D): { x: number; y: number } => {
    const px = x * xf.sx;
    const py = y * xf.sy;
    const cos = Math.cos(xf.rotRad);
    const sin = Math.sin(xf.rotRad);
    return {
      x: xf.tx + px * cos - py * sin,
      y: xf.ty + px * sin + py * cos,
    };
  };

  const MAX_ENTITIES = 50000;
  const emitRecord = (rec: RawDxfEntityRecord, xf: Xform2D, depth: number) => {
    if (doc.entities.length >= MAX_ENTITIES) return;
    const { kind, props } = rec;
    const getSingle = (c: number) => props.get(c)?.[0] ?? "";
    const rawLayer = (getSingle(8) || "0").trim();
    const effectiveLayerName =
      rawLayer === "0" && xf.inheritLayerName ? xf.inheritLayerName : rawLayer;
    const layerId = ensureLayerId(effectiveLayerName);

    const rawColor = resolveColorFromProps(props, "BYLAYER");
    const entColor =
      rawColor === "BYLAYER" && Number.parseInt(getSingle(62), 10) === 0 && xf.inheritColor
        ? xf.inheritColor
        : rawColor;

    const rawLtype = getSingle(6).trim();
    const upperLtype = rawLtype.toUpperCase();
    const entLineStyle: CadEntity["lineStyle"] =
      !rawLtype || upperLtype === "BYLAYER" || upperLtype === "BYBLOCK"
        ? "BYLAYER"
        : mapDxfLtypeToLineStyle(rawLtype, ltypeTable);

    const entId = `dxf-${doc.entities.length + 1}`;

    if (kind === "INSERT" && depth < 4) {
      const bName = getSingle(2).trim();
      const bDef = blockDefs.get(bName);
      if (!bDef) return;
      const insX = Number(getSingle(10)) || 0;
      const insY = Number(getSingle(20)) || 0;
      const insSx = props.has(41) ? Number(getSingle(41)) || 1 : 1;
      const insSy = props.has(42) ? Number(getSingle(42)) || 1 : 1;
      const insRot = ((Number(getSingle(50)) || 0) * Math.PI) / 180;
      const origin = transformPoint(
        insX - bDef.baseX * insSx * Math.cos(insRot) + bDef.baseY * insSy * Math.sin(insRot),
        insY - bDef.baseX * insSx * Math.sin(insRot) - bDef.baseY * insSy * Math.cos(insRot),
        xf
      );
      const childXf: Xform2D = {
        tx: origin.x,
        ty: origin.y,
        sx: xf.sx * insSx,
        sy: xf.sy * insSy,
        rotRad: xf.rotRad + insRot,
        inheritLayerName: effectiveLayerName,
        inheritColor: entColor !== "BYLAYER" ? entColor : xf.inheritColor,
      };
      for (const child of bDef.records) {
        emitRecord(child, childXf, depth + 1);
      }
      return;
    }

    if (kind === "LINE") {
      const p1 = transformPoint(Number(getSingle(10)) || 0, Number(getSingle(20)) || 0, xf);
      const p2 = transformPoint(Number(getSingle(11)) || 0, Number(getSingle(21)) || 0, xf);
      doc.entities.push({
        id: entId,
        type: "line",
        layerId,
        color: entColor,
        lineStyle: entLineStyle,
        lineWidth: 0,
        p1,
        p2,
      });
    } else if (kind === "CIRCLE") {
      const center = transformPoint(Number(getSingle(10)) || 0, Number(getSingle(20)) || 0, xf);
      const scaleR = Math.max(Math.abs(xf.sx), Math.abs(xf.sy));
      doc.entities.push({
        id: entId,
        type: "circle",
        layerId,
        color: entColor,
        lineStyle: entLineStyle,
        lineWidth: 0,
        center,
        radius: Math.max(0.01, (Number(getSingle(40)) || 100) * scaleR),
      });
    } else if (kind === "ARC") {
      const center = transformPoint(Number(getSingle(10)) || 0, Number(getSingle(20)) || 0, xf);
      const scaleR = Math.max(Math.abs(xf.sx), Math.abs(xf.sy));
      const startRad = ((Number(getSingle(50)) || 0) * Math.PI) / 180 + xf.rotRad;
      let endRad = ((Number(getSingle(51)) || 90) * Math.PI) / 180 + xf.rotRad;
      while (endRad <= startRad) endRad += Math.PI * 2;
      doc.entities.push({
        id: entId,
        type: "arc",
        layerId,
        color: entColor,
        lineStyle: entLineStyle,
        lineWidth: 0,
        center,
        radius: Math.max(0.01, (Number(getSingle(40)) || 100) * scaleR),
        startAngle: startRad,
        endAngle: endRad,
      });
    } else if (kind === "TEXT" || kind === "MTEXT") {
      const obliqueDeg = Number(getSingle(51)) || 0;
      const rotDeg = (Number(getSingle(50)) || 0) + (xf.rotRad * 180) / Math.PI;
      const position = transformPoint(Number(getSingle(10)) || 0, Number(getSingle(20)) || 0, xf);
      const joinedRaw = [...(props.get(3) || []), ...(props.get(1) || [])].join("");
      const normalizedText =
        kind === "MTEXT"
          ? normalizeDxfMtextToPlainText(joinedRaw || "TEXT")
          : normalizeArchitecturalSymbolsToUnicode(joinedRaw || "TEXT");
      const scaleH = Math.max(0.1, Math.abs(xf.sy));
      doc.entities.push({
        id: entId,
        type: "text",
        layerId,
        color: entColor,
        lineStyle: entLineStyle,
        lineWidth: 0,
        position,
        fontSize: (Number(getSingle(40)) || 140) * scaleH,
        ...(Math.abs(rotDeg) > 1e-3 ? { rotation: rotDeg } : {}),
        ...(Math.abs(obliqueDeg) >= 1 ? { italic: true } : {}),
        text: normalizedText,
      });
    } else if (kind === "LWPOLYLINE") {
      const xs = props.get(10) || [];
      const ys = props.get(20) || [];
      const pts = xs.map((xv, i) =>
        transformPoint(Number(xv) || 0, Number(ys[i]) || 0, xf)
      );
      if (pts.length >= 2) {
        doc.entities.push({
          id: entId,
          type: "polyline",
          layerId,
          color: entColor,
          lineStyle: entLineStyle,
          lineWidth: 0,
          points: pts,
          closed: (Number(getSingle(70)) & 1) === 1,
        });
      }
    } else if (kind === "POLYLINE" && rec.vertices && rec.vertices.length >= 2) {
      const pts = rec.vertices.map((v) => transformPoint(v.x, v.y, xf));
      doc.entities.push({
        id: entId,
        type: "polyline",
        layerId,
        color: entColor,
        lineStyle: entLineStyle,
        lineWidth: 0,
        points: pts,
        closed: (Number(getSingle(70)) & 1) === 1,
      });
    }
  };

  const identityXf: Xform2D = { tx: 0, ty: 0, sx: 1, sy: 1, rotRad: 0 };
  for (const rec of topEntities) {
    emitRecord(rec, identityXf, 0);
  }
  blockDefs.clear();
  topEntities.length = 0;

  if (doc.layers.length === 0) {
    ensureLayerId("0");
  }
  if (!doc.activeLayerId || !doc.layers.some((l) => l.id === doc.activeLayerId)) {
    doc.activeLayerId = doc.layers[0].id;
  }

  return doc;
}
