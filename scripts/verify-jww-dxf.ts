import fs from "node:fs";
import path from "node:path";
import iconv from "iconv-lite";
import { createDefaultCadDocument } from "../src/lib/cad/types";
import {
  computeDrawingContentBounds,
  computeDynamicZoomLimits,
} from "../src/lib/cad/renderer";
import { getEntityBoundingBox } from "../src/lib/cad/geometry";
import {
  exportCadToDxfBuffer,
  exportCadToJwwBuffer,
  inspectJwwBinaryDiagnostics,
  mapDxfAciToHex,
  mapDxfLtypeToLineStyle,
  normalizeDxfMtextToPlainText,
  parseGenuineJwwBinary,
  parseImportedCadBuffer,
} from "../src/lib/cad/jww-dxf";

function assert(cond: boolean, msg: string): void {
  if (!cond) {
    throw new Error(`[verify:jww ASSERTION FAILED] ${msg}`);
  }
}

function validateCadDocumentGeometrySanity(
  label: string,
  doc: ReturnType<typeof parseGenuineJwwBinary>,
  maxAllowedSpanMm = 2_000_000
): void {
  assert(doc.entities.length > 0, `${label}: parsed 0 entities`);
  let circleOrArcOver100m = 0;
  for (const e of doc.entities) {
    const bb = getEntityBoundingBox(e);
    assert(
      Number.isFinite(bb.minX) &&
        Number.isFinite(bb.minY) &&
        Number.isFinite(bb.maxX) &&
        Number.isFinite(bb.maxY),
      `${label}: entity ${e.id} (${e.type}) has non-finite bounding box ${JSON.stringify(bb)}`
    );
    if (e.type === "circle" || e.type === "arc") {
      assert(
        Number.isFinite(e.radius) && e.radius > 0,
        `${label}: ${e.id} invalid radius ${e.radius}`
      );
      if (e.radius > 500_000) {
        circleOrArcOver100m++;
      }
      if (e.type === "arc") {
        assert(
          e.endAngle > e.startAngle &&
            e.endAngle - e.startAngle <= Math.PI * 2 + 1e-6,
          `${label}: arc ${e.id} sweep not normalized positive CCW (${e.startAngle} -> ${e.endAngle})`
        );
      }
    }
    if (e.type === "text") {
      assert(
        !/^(Printer_|View_Direct2d|Draw_BMPTOUKA)/i.test(e.text.trim()),
        `${label}: hidden system metadata string leaked into text entity: ${e.text}`
      );
    }
  }
  assert(
    circleOrArcOver100m === 0,
    `${label}: detected ${circleOrArcOver100m} giant misparsed circle/arc entities (>500m radius)`
  );

  const bounds = computeDrawingContentBounds(doc);
  const spanW = bounds.maxX - bounds.minX;
  const spanH = bounds.maxY - bounds.minY;
  assert(
    Number.isFinite(spanW) &&
      Number.isFinite(spanH) &&
      spanW > 0 &&
      spanH > 0 &&
      spanW <= maxAllowedSpanMm &&
      spanH <= maxAllowedSpanMm,
    `${label}: abnormal content bounding box span (${spanW} x ${spanH})`
  );

  const zoomLim = computeDynamicZoomLimits(doc, 1280, 720);
  assert(
    Number.isFinite(zoomLim.fitViewport.zoom) &&
      zoomLim.fitViewport.zoom > 0 &&
      Number.isFinite(zoomLim.fitViewport.panX) &&
      Number.isFinite(zoomLim.fitViewport.panY),
    `${label}: invalid dynamic zoom fit viewport ${JSON.stringify(zoomLim)}`
  );
}

/**
 * 実建築JWW図面（Ver.803拡張ヘッダ・A2複合縮尺［1:200 配置図/断面図/面積表 + 1:1 下端表題欄枠］・
 * 負スイープ長大半径円弧・傾き付き楕円・非SXF寸法・ブロック定義/反転参照・末尾Printer_*システム文字列）
 * をクリーンルーム構築するバイナリフィクスチャ生成器
 */
export function buildMultiScaleRealWorldJwwFixtureBuffer(): Buffer {
  // Start from a clean Ver.600 header template via exportCadToJwwBuffer on an empty doc, then patch header & append Ver.803 records
  const blank = createDefaultCadDocument("複合縮尺配置断面検証図", "A-00");
  blank.entities = [];
  blank.titleBlock.enabled = false;
  blank.titleBlock.paperSize = "A2";
  blank.titleBlock.scale = "1:200";
  const baseTemplate = exportCadToJwwBuffer(blank);

  // Locate deterministic end of Ver.600 header (baseTemplate has 0 entities => last 4 bytes are count(0) + blockCount(0))
  const headerOnly = Buffer.from(baseTemplate.subarray(0, baseTemplate.length - 4));
  // Upgrade version field at offset 8 to 803 (Ver.8.03)
  headerOnly.writeUInt32LE(803, 8);

  // Patch groupScales in header so:
  // Group 1 = 100, Group 2 = 200 (配置図), Group 3 = 200 (面積表), Group 12 = 200 (断面図), Group 15 = 1 (1:1 図面枠/下端表題欄)
  // Offset of group table: 8 (magic) + 4 (ver) + (1 + memoLen) + 4 (paperCode) + 4 (writeGroup)
  const memoLen = headerOnly.readUInt8(12);
  let gPos = 12 + 1 + memoLen + 8;
  const targetGroupScales: Record<number, number> = {
    0: 200,
    1: 100,
    2: 200,
    3: 200,
    12: 200,
    15: 1,
  };
  for (let g = 0; g < 16; g++) {
    // gState(4), writeLay(4), scale(8), gProtect(4), 16*(lState(4)+lProtect(4)) = 148 bytes per group
    headerOnly.writeUInt32LE(2, gPos); // gState = editable/visible
    headerOnly.writeDoubleLE(targetGroupScales[g] ?? 200, gPos + 8);
    for (let l = 0; l < 16; l++) {
      headerOnly.writeUInt32LE(2, gPos + 20 + l * 8); // lState = visible
    }
    gPos += 148;
  }

  // Patch screen/printer pens in header to simulate a real monochrome-print JWW file
  // (printerPens 1..8 all black 0x000000, while screenPens keep distinct chromatic colors!)
  // Advance past layer names (256+16 CStrings) and display settings to Screen Pens & Printer Pens
  let penPos = gPos + 23 * 4 + 8 * 8;
  for (let i = 0; i < 256 + 16; i++) {
    const sl = headerOnly.readUInt8(penPos);
    penPos += 1 + sl;
  }
  penPos += 28 + 16 + 52 + 8 * 28 + 56 + 88;
  const screenPenColorsOffset = penPos;
  const printerPenColorsOffset = screenPenColorsOffset + 10 * 8;
  for (let n = 1; n <= 8; n++) {
    headerOnly.writeUInt32LE(0x000000, printerPenColorsOffset + n * 16);
  }

  // Simulate Ver.803 post-Ver.600 extended header settings (128 bytes of printer/Direct2D header data)
  const ver803ExtendedHeader = Buffer.alloc(128, 0);
  ver803ExtendedHeader.writeUInt32LE(1, 0);
  ver803ExtendedHeader.writeDoubleLE(0.5, 16);

  // Low-level MFC CArchive stream builder for m_DataList + m_DataListList
  const chunks: Buffer[] = [headerOnly, ver803ExtendedHeader];
  const classPids = new Map<string, number>();
  let nextPid = 1;

  const pushU8 = (v: number) => {
    const b = Buffer.alloc(1);
    b.writeUInt8(v & 0xff, 0);
    chunks.push(b);
  };
  const pushU16 = (v: number) => {
    const b = Buffer.alloc(2);
    b.writeUInt16LE(v & 0xffff, 0);
    chunks.push(b);
  };
  const pushU32 = (v: number) => {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(v >>> 0, 0);
    chunks.push(b);
  };
  const pushF64 = (v: number) => {
    const b = Buffer.alloc(8);
    b.writeDoubleLE(v, 0);
    chunks.push(b);
  };
  const pushCStr = (s: string) => {
    const enc = iconv.encode(s, "cp932");
    if (enc.length < 0xff) {
      pushU8(enc.length);
    } else {
      pushU8(0xff);
      pushU16(enc.length);
    }
    chunks.push(enc);
  };
  const pushClassTag = (clsName: string) => {
    const existing = classPids.get(clsName);
    if (existing !== undefined) {
      pushU16(0x8000 | existing);
    } else {
      pushU16(0xffff);
      pushU16(803);
      pushU16(clsName.length);
      chunks.push(Buffer.from(clsName, "ascii"));
      classPids.set(clsName, nextPid++);
    }
    nextPid++; // reserve object PID
  };
  const pushBase = (
    layerGroup: number,
    layer: number,
    penColor = 2,
    penStyle = 1
  ) => {
    pushU32(0); // m_lGroup
    pushU8(penStyle);
    pushU16(penColor);
    pushU16(0); // penWidth (Ver>=351)
    pushU16(layer);
    pushU16(layerGroup);
    pushU16(0); // flag
  };

  type WriterFn = () => void;
  const topEntityWriters: WriterFn[] = [];

  const addSen = (
    grp: number,
    lay: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    col = 2,
    style = 1
  ) => {
    topEntityWriters.push(() => {
      pushClassTag("CDataSen");
      pushBase(grp, lay, col, style);
      pushF64(x1);
      pushF64(y1);
      pushF64(x2);
      pushF64(y2);
    });
  };

  const addMoji = (
    grp: number,
    lay: number,
    x: number,
    y: number,
    hMm: number,
    deg: number,
    text: string,
    col = 2,
    mojiShu = 0
  ) => {
    topEntityWriters.push(() => {
      pushClassTag("CDataMoji");
      pushBase(grp, lay, col, 1);
      pushF64(x);
      pushF64(y);
      pushF64(x + text.length * hMm);
      pushF64(y);
      pushU32(mojiShu);
      pushF64(hMm);
      pushF64(hMm);
      pushF64(0.2);
      pushF64(deg);
      pushCStr("ＭＳ ゴシック");
      pushCStr(text);
    });
  };

  const addEnko = (
    grp: number,
    lay: number,
    cx: number,
    cy: number,
    rad: number,
    startRad: number,
    sweepRad: number,
    tiltRad: number,
    flat: number,
    full: number,
    col = 2
  ) => {
    topEntityWriters.push(() => {
      pushClassTag("CDataEnko");
      pushBase(grp, lay, col, 1);
      pushF64(cx);
      pushF64(cy);
      pushF64(rad);
      pushF64(startRad);
      pushF64(sweepRad);
      pushF64(tiltRad);
      pushF64(flat);
      pushU32(full);
    });
  };

  // Non-SXF standard JWW CDataSunpou (sxfMode = 0, unpopulated TenHo = (0,0)!)
  const addNonSxfSunpou = (
    grp: number,
    lay: number,
    sx1: number,
    sy1: number,
    sx2: number,
    sy2: number,
    mx: number,
    my: number,
    deg: number,
    label: string
  ) => {
    topEntityWriters.push(() => {
      pushClassTag("CDataSunpou");
      pushBase(grp, lay, 1, 1);
      // m_Sen
      pushBase(grp, lay, 1, 1);
      pushF64(sx1);
      pushF64(sy1);
      pushF64(sx2);
      pushF64(sy2);
      // m_Moji
      pushBase(grp, lay, 2, 1);
      pushF64(mx);
      pushF64(my);
      pushF64(mx + label.length * 2.5);
      pushF64(my);
      pushU32(2);
      pushF64(2.5);
      pushF64(2.5);
      pushF64(0.2);
      pushF64(deg);
      pushCStr("ＭＳ ゴシック");
      pushCStr(label);
      // sxfMode = 0 with uninitialized/zero m_SenHo & m_TenHo (exact real-world JWW behavior!)
      pushU16(0);
      for (let k = 0; k < 2; k++) {
        pushBase(grp, lay, 1, 1);
        pushF64(0);
        pushF64(0);
        pushF64(0);
        pushF64(0);
      }
      for (let k = 0; k < 4; k++) {
        pushBase(grp, lay, 1, 1);
        pushF64(0);
        pushF64(0);
        pushU32(0);
      }
    });
  };

  // 1) Group F (15, scale = 1): A2 outer frame [-285..+285, -198..+198] + bottom title strip [-285..+285, -198..-180]
  addSen(15, 0, -285, -198, 285, -198, 2);
  addSen(15, 0, 285, -198, 285, 198, 2);
  addSen(15, 0, 285, 198, -285, 198, 2);
  addSen(15, 0, -285, 198, -285, -198, 2);
  addSen(15, 0, -285, -180, 285, -180, 2); // Bottom title strip top border
  for (const xDiv of [-160, -20, 90, 180]) {
    addSen(15, 0, xDiv, -198, xDiv, -180, 2);
  }
  addMoji(15, 2, -280, -187, 2.5, 0, "工事名", 1);
  addMoji(15, 3, -280, -195, 3.5, 0, "(仮称)千種区内山二丁目 共同住宅新築工事", 2);
  addMoji(15, 2, -155, -187, 2.5, 0, "図面名称", 1);
  addMoji(15, 3, -155, -195, 3.5, 0, "面積表 / 配置図 / 断面図", 2);
  addMoji(15, 2, -15, -187, 2.5, 0, "縮尺", 1);
  addMoji(15, 3, -15, -195, 3.5, 0, "S=1:200 (A2)", 2);
  addMoji(15, 3, 96, -193, 3.2, 0, "大井建設一級建築士事務所", 2);
  addMoji(15, 3, 190, -194, 4.0, 0, "A-00", 2);

  // 2) Group 3 (scale = 200): Left column ■建築概要 & ■面積表 tables (x = -270..-155, y = -80..+175)
  addMoji(3, 5, -268, 168, 3.5, 0, "■建築概要", 2);
  for (let row = 0; row <= 6; row++) {
    const ry = 162 - row * 12;
    addSen(3, 5, -270, ry, -155, ry, 1);
  }
  addSen(3, 5, -270, 90, -270, 162, 1);
  addSen(3, 5, -230, 90, -230, 162, 1);
  addSen(3, 5, -155, 90, -155, 162, 1);
  addMoji(3, 5, -267, 153, 2.8, 0, "地名地番", 2);
  addMoji(3, 5, -226, 153, 2.8, 0, "名古屋市千種区内山二丁目", 2);
  addMoji(3, 5, -267, 141, 2.8, 0, "用途地域", 2);
  addMoji(3, 5, -226, 141, 2.8, 0, "近隣商業地域 / 準防火地域", 2);
  addMoji(3, 5, -267, 129, 2.8, 0, "主要用途", 2);
  addMoji(3, 5, -226, 129, 2.8, 0, "共同住宅 RC8階建 (15戸)", 2);

  addMoji(3, 5, -268, 66, 3.5, 0, "■面積表", 2);
  for (let row = 0; row <= 7; row++) {
    const ry = 60 - row * 12;
    addSen(3, 5, -270, ry, -155, ry, 1);
  }
  for (const cx of [-270, -225, -190, -155]) {
    addSen(3, 5, cx, -24, cx, 60, 1);
  }
  addMoji(3, 5, -267, 51, 2.8, 0, "項目", 2);
  addMoji(3, 5, -218, 51, 2.8, 0, "面積(m^u2)", 2);
  addMoji(3, 5, -182, 51, 2.8, 0, "坪数(坪)", 2);
  addMoji(3, 5, -267, 39, 2.8, 0, "敷地面積", 2);
  addMoji(3, 5, -220, 39, 2.8, 0, "275.27", 2);
  addMoji(3, 5, -184, 39, 2.8, 0, "83.27", 2);
  addMoji(3, 5, -267, 27, 2.8, 0, "建築面積", 2);
  addMoji(3, 5, -220, 27, 2.8, 0, "134.63", 2);
  addMoji(3, 5, -267, 15, 2.8, 0, "延床面積", 2);
  addMoji(3, 5, -220, 15, 2.8, 0, "793.29", 2);
  addMoji(3, 5, -267, 3, 2.8, 0, "建蔽率", 2);
  addMoji(3, 5, -220, 3, 2.8, 0, "48.91% ≦ 80%", 2);
  addMoji(3, 5, -267, -9, 2.8, 0, "容積率", 2);
  addMoji(3, 5, -220, -9, 2.8, 0, "237.64% ≦ 300%", 2);

  // 3) Group 2 (scale = 200): Center 配置図 S=1:200 (x = -125..+15, y = -130..+155)
  addMoji(2, 5, -90, -148, 4.2, 0, "配置図 S=1:200", 2);
  // Site boundary (一点鎖線 style=5)
  addSen(2, 8, -115, -105, -25, -105, 3, 5);
  addSen(2, 8, -25, -105, -25, 115, 3, 5);
  addSen(2, 8, -25, 115, -115, 115, 3, 5);
  addSen(2, 8, -115, 115, -115, -105, 3, 5);
  addMoji(2, 5, -96, 121, 2.8, 0, "道路境界線　10,200", 2);
  addMoji(2, 5, -90, 138, 3.2, 0, "前面市道 (幅員 7.50M)", 2);
  addMoji(2, 5, -120, -25, 2.6, 90, "隣地境界線　25,000", 2);
  addMoji(2, 5, -18, -25, 2.6, 90, "25,000　隣地境界線", 2);
  addMoji(2, 5, -95, -113, 2.6, 0, "10,200　隣地境界線", 2);

  // Building outline & core inside site
  addSen(2, 1, -102, -80, -38, -80, 2);
  addSen(2, 1, -38, -80, -38, 82, 2);
  addSen(2, 1, -38, 82, -102, 82, 2);
  addSen(2, 1, -102, 82, -102, -80, 2);
  addSen(2, 2, -102, -62, -38, -62, 1); // Balcony rail
  addMoji(2, 5, -88, -73, 2.6, 0, "バルコニー", 2);
  addMoji(2, 5, -112, 10, 2.5, 90, "敷地内通路", 2);
  addMoji(2, 5, -90, 62, 2.8, 0, "斜体注記テスト", 3, 10002); // m_nMojiShu=10002 -> italic=true

  // Non-SXF dimensions ("1,500" setback & "10,200" width)
  addNonSxfSunpou(2, 4, -115, 20, -102, 20, -113, 22, 0, "1,500");
  addNonSxfSunpou(2, 4, -38, 20, -25, 20, -36, 22, 0, "1,500");
  addNonSxfSunpou(2, 4, -115, -122, -25, -122, -78, -120, 0, "10,200");

  // Two negative-sweep + tilted HUGE-RADIUS shallow arcs (R_paper = 59,420mm -> R_world = 11,884,000mm, sweep = -0.000072 rad => ~4.3mm paper curve!)
  // Previously these 2 arcs rendered as TWO 23.7km FULL CIRCLES and collapsed zoom to 0.00002!
  const hugeR = 59420.0;
  const tilt1 = -1.31;
  const st1 = 1.59685;
  const angWorld1 = tilt1 + st1;
  const cx1 = -70 - hugeR * Math.cos(angWorld1);
  const cy1 = 98 - hugeR * Math.sin(angWorld1);
  addEnko(2, 12, cx1, cy1, hugeR, st1, -0.000072, tilt1, 1.0, 0, 4);

  const tilt2 = 1.83;
  const st2 = -1.59685;
  const angWorld2 = tilt2 + st2;
  const cx2 = -52 - hugeR * Math.cos(angWorld2);
  const cy2 = 98 - hugeR * Math.sin(angWorld2);
  addEnko(2, 12, cx2, cy2, hugeR, st2, -0.000072, tilt2, 1.0, 0, 4);

  // Tilted elliptical arc (planting / car curve) + tilted negative-sweep door arc
  addEnko(2, 11, -92, 98, 6.5, 0, Math.PI * 2, Math.PI / 6, 0.55, 1, 3);
  addEnko(2, 3, -82, 82, 8.0, 0, -Math.PI / 2, Math.PI / 2, 1.0, 0, 3);

  // Two CDataBlock instances referencing block #0 (1LDK apartment unit: normal + mirrored scaleX=-1!)
  topEntityWriters.push(() => {
    pushClassTag("CDataBlock");
    pushBase(2, 6, 2, 1);
    pushF64(-70);
    pushF64(-20);
    pushF64(1.0);
    pushF64(1.0);
    pushF64(0.0);
    pushU32(0);
  });
  topEntityWriters.push(() => {
    pushClassTag("CDataBlock");
    pushBase(2, 6, 2, 1);
    pushF64(-70);
    pushF64(32);
    pushF64(-1.0); // Mirrored horizontally!
    pushF64(1.0);
    pushF64(0.0);
    pushU32(0);
  });

  // 4) Group 1 (scale = 100): Compass symbol at top-right of site plan (x = -12, y = 135 on paper)
  addEnko(1, 8, -12, 135, 6.0, 0, Math.PI * 2, 0, 1.0, 1, 2);
  addSen(1, 8, -12, 127, -12, 143, 2);
  addSen(1, 8, -12, 143, -15, 136, 2);
  addMoji(1, 8, -14, 145, 3.2, 0, "N", 2);

  // 5) Group C (12, scale = 200): Right column 断面図 S=1:200 (x = +45..+255, y = -130..+155)
  addMoji(12, 5, 115, -148, 4.2, 0, "断面図 S=1:200", 2);
  addSen(12, 1, 55, -105, 250, -105, 2); // GL line
  addMoji(12, 4, 58, -103, 2.5, 0, "▽GL", 2);
  // 8 stories RC frame
  addSen(12, 1, 95, -105, 95, 135, 2);
  addSen(12, 1, 215, -105, 215, 135, 2);
  for (let fl = 0; fl <= 8; fl++) {
    const sy = -100 + fl * 28;
    addSen(12, 1, 95, sy, 215, sy, 2);
    // Balcony slab projection
    if (fl >= 1 && fl <= 8) {
      addSen(12, 2, 78, sy, 95, sy, 3);
      addSen(12, 2, 78, sy, 78, sy + 11, 3);
    }
    const label = fl === 0 ? "▽1FL" : fl === 8 ? "▽RSL" : `▽${fl + 1}SL`;
    addMoji(12, 4, 58, sy + 1.5, 2.4, 0, label, 1);
    if (fl < 8) {
      addMoji(12, 5, 142, sy + 11, 2.6, 0, `住戸 (${fl + 1}F)`, 2);
      addNonSxfSunpou(12, 4, 232, sy, 232, sy + 28, 236, sy + 10, 90, "2,900");
    }
  }
  addNonSxfSunpou(12, 4, 252, -105, 252, 124, 256, 0, 90, "24,500");

  // 6) Ver.8+ hidden system settings stored as trailing CDataMoji at (0, -1000) on red pen 8
  for (const sysStr of [
    "Printer_Orientation = 0",
    "Printer_PaperSize = 0",
    "Printer_D2dBMP = 0",
    "Printer_BmpZENTAI = 0",
    "View_Direct2d = 1",
    "Draw_BMPTOUKA = 1",
  ]) {
    addMoji(2, 10, 0, -1000, 3.0, 0, sysStr, 8);
  }

  // Write m_DataList
  pushU16(topEntityWriters.length);
  for (const fn of topEntityWriters) {
    fn();
  }

  // Write m_DataListList (1 CDataList block definition #0: 1LDK interior partition + fixture arc + label)
  pushU16(1); // blockCount = 1
  pushClassTag("CDataList");
  pushBase(2, 6, 2, 1);
  pushU32(0); // m_nNumber = 0
  pushU32(1); // m_bReffered = TRUE
  pushU32(1700000000); // 32-bit CTime
  pushCStr("1LDK_UNIT_A");
  pushU16(6); // 6 child entities inside block #0
  // Partition lines in local paper mm
  const blockLines: Array<[number, number, number, number]> = [
    [-28, -20, 28, -20],
    [28, -20, 28, 20],
    [28, 20, -28, 20],
    [-28, 20, -28, -20],
  ];
  for (const [bx1, by1, bx2, by2] of blockLines) {
    pushClassTag("CDataSen");
    pushBase(2, 6, 4, 1);
    pushF64(bx1);
    pushF64(by1);
    pushF64(bx2);
    pushF64(by2);
  }
  // Door arc inside block (will also be mirrored in 2nd instance!)
  pushClassTag("CDataEnko");
  pushBase(2, 3, 3, 1);
  pushF64(-10);
  pushF64(-20);
  pushF64(9.0);
  pushF64(0);
  pushF64(Math.PI / 2);
  pushF64(0);
  pushF64(1.0);
  pushU32(0);
  // Unit text inside block
  pushClassTag("CDataMoji");
  pushBase(2, 5, 2, 1);
  pushF64(-16);
  pushF64(-3);
  pushF64(16);
  pushF64(-3);
  pushU32(0);
  pushF64(2.6);
  pushF64(2.6);
  pushF64(0.2);
  pushF64(0);
  pushCStr("ＭＳ ゴシック");
  pushCStr("1LDK (43.61m^u2)");

  return Buffer.concat(chunks);
}

function main() {
  // =========================================================================
  // 1. FitCAD 標準 JWW バイナリ出力 → 再読込ラウンドトリップ検証
  // =========================================================================
  const sample = createDefaultCadDocument("JWW互換検証施工図", "V-101");
  sample.entities.push(
    {
      id: "ent-test-arc",
      type: "arc",
      layerId: "layer-arch",
      color: "BYLAYER",
      lineStyle: "BYLAYER",
      lineWidth: 0,
      center: { x: 1800, y: 0 },
      radius: 850,
      startAngle: 0,
      endAngle: Math.PI / 2,
    },
    {
      id: "ent-test-text",
      type: "text",
      layerId: "layer-dim",
      color: "BYLAYER",
      lineStyle: "BYLAYER",
      lineWidth: 0,
      position: { x: 1500, y: 2600 },
      fontSize: 180,
      text: "躯体実測 ⌀250 ±2mm 120㎡",
    },
    {
      id: "ent-test-italic-text",
      type: "text",
      layerId: "layer-dim",
      color: "#16a34a",
      lineStyle: "BYLAYER",
      lineWidth: 0,
      position: { x: 1500, y: 2900 },
      fontSize: 180,
      italic: true,
      text: "斜体テスト注記",
    }
  );

  const jwwBuf = exportCadToJwwBuffer(sample);
  const magic = jwwBuf.subarray(0, 8).toString("ascii");
  const ver = jwwBuf.readUInt32LE(8);
  assert(
    magic === "JwwData." && ver === 600,
    `Invalid JWW magic/version: ${magic} / ${ver}`
  );

  const { doc: parsedJww, diagnostics: rtDiag } = inspectJwwBinaryDiagnostics(
    "test_verify.jww",
    jwwBuf
  );
  assert(
    rtDiag.deterministicHeaderEndOffset === rtDiag.entityListStartOffset,
    `Ver.600 header offset drift: ${rtDiag.deterministicHeaderEndOffset} vs ${rtDiag.entityListStartOffset}`
  );
  assert(
    rtDiag.rejectedInvalidEntities === 0,
    `Round-trip rejected entities: ${rtDiag.rejectedInvalidEntities}`
  );
  validateCadDocumentGeometrySanity("roundtrip-ver600", parsedJww, 200_000);

  const lineCount = parsedJww.entities.filter((e) => e.type === "line").length;
  const circleCount = parsedJww.entities.filter((e) => e.type === "circle").length;
  const arcCount = parsedJww.entities.filter((e) => e.type === "arc").length;
  const textCount = parsedJww.entities.filter((e) => e.type === "text").length;
  const dimCount = parsedJww.entities.filter((e) => e.type === "dimension").length;

  console.log(
    `[verify:jww] OK — JWW Ver.${ver} binary size=${jwwBuf.length} bytes | layers=${parsedJww.layers.length} | entities=${parsedJww.entities.length} (lines=${lineCount}, circles=${circleCount}, arcs=${arcCount}, texts=${textCount}, dims=${dimCount})`
  );
  assert(
    lineCount > 0 && circleCount > 0 && arcCount > 0 && textCount > 0 && dimCount > 0,
    "Missing expected entity categories after JWW binary round-trip"
  );
  const rtItalic = parsedJww.entities.find(
    (e) => e.type === "text" && e.text.includes("斜体テスト注記")
  );
  assert(
    Boolean(rtItalic && rtItalic.type === "text" && rtItalic.italic === true),
    `Expected italic=true preserved in JWW round-trip: ${JSON.stringify(rtItalic)}`
  );
  assert(
    parsedJww.entities.every((e) => e.color !== "BYLAYER" && e.color.startsWith("#")),
    "JWW import must retain resolved pen colors as explicit object colors"
  );

  // =========================================================================
  // 2. 実図面相当の複合縮尺 Ver.803 JWW バイナリ検証（巨大円抑止・Printer除外・ブロック展開・外枠整列）
  // =========================================================================
  const realV803Buf = buildMultiScaleRealWorldJwwFixtureBuffer();
  const { doc: v803Doc, diagnostics: v803Diag } = inspectJwwBinaryDiagnostics(
    "A00_複合縮尺配置断面検証図.jww",
    realV803Buf
  );
  validateCadDocumentGeometrySanity("multiscale-ver803", v803Doc, 250_000);

  assert(v803Diag.version === 803, `Expected version 803, got ${v803Diag.version}`);
  assert(
    v803Diag.entityListStartOffset === v803Diag.deterministicHeaderEndOffset + 128,
    `Ver.803 extended header sync failed: ${v803Diag.entityListStartOffset} vs ${v803Diag.deterministicHeaderEndOffset + 128}`
  );
  assert(
    v803Diag.filteredSystemStrings === 6,
    `Expected 6 filtered Printer_*/View_*/Draw_* strings, got ${v803Diag.filteredSystemStrings}`
  );
  assert(
    v803Diag.blockDefinitionCount === 1 && v803Diag.expandedBlockInstances === 2,
    `Expected 1 block definition and 2 expanded instances, got defs=${v803Diag.blockDefinitionCount}, expanded=${v803Diag.expandedBlockInstances}`
  );
  assert(
    v803Diag.unifiedSheetScale === 200,
    `Expected unified sheet scale 200, got ${v803Diag.unifiedSheetScale}`
  );

  const v803Bounds = computeDrawingContentBounds(v803Doc);
  const v803Width = v803Bounds.maxX - v803Bounds.minX;
  const v803Height = v803Bounds.maxY - v803Bounds.minY;
  assert(
    v803Width > 100_000 && v803Width < 160_000 && v803Height > 70_000 && v803Height < 120_000,
    `Expected A2 1:200 sheet bounds (~114m x 79m), got ${Math.round(v803Width)} x ${Math.round(v803Height)}`
  );

  const textEntries = v803Doc.entities.filter((e) => e.type === "text");
  const findText = (substr: string) =>
    textEntries.find((e) => e.type === "text" && e.text.includes(substr));
  const txt1500 = findText("1,500");
  const txtRinchi = findText("隣地境界線");
  const txtAreaSqm = findText("面積(㎡)");
  const txtUnitSqm = findText("1LDK (43.61㎡)");
  assert(Boolean(txt1500), 'Missing non-SXF dimension text "1,500"');
  assert(Boolean(txtRinchi), 'Missing boundary text "隣地境界線"');
  assert(Boolean(txtAreaSqm), 'Superscript "面積(m^u2)" was not normalized to "面積(㎡)"');
  assert(Boolean(txtUnitSqm), 'Block definition child text "1LDK (43.61㎡)" was not expanded');
  assert(
    Math.hypot(txt1500!.position.x, txt1500!.position.y) > 5000 &&
      Math.hypot(txtRinchi!.position.x, txtRinchi!.position.y) > 5000,
    "Texts collapsed near origin (0,0)!"
  );
  // Assert screen pen color fidelity even when printer pens are all black (0x000000)!
  const txtItalicV803 = findText("斜体注記テスト");
  assert(
    Boolean(txtItalicV803 && txtItalicV803.type === "text" && txtItalicV803.italic === true),
    `Expected italic=true on Ver.803 CDataMoji (mojiShu=10002): ${JSON.stringify(txtItalicV803)}`
  );
  assert(
    txtItalicV803!.color === "#00c000",
    `Expected screen pen 3 green (#00c000) despite black printer pen, got: ${txtItalicV803!.color}`
  );
  const v803Colors = new Set(v803Doc.entities.map((e) => e.color));
  assert(
    v803Colors.has("#00c0c0") && v803Colors.has("#00c000") && v803Colors.has("#c0c000"),
    `Expected JWW screen palette colors preserved as object colors, got: ${Array.from(v803Colors).join(", ")}`
  );

  console.log(
    `[verify:jww-v803] OK — Ver.${v803Diag.version} multi-scale sheet (1:${v803Diag.unifiedSheetScale}) | entities=${v803Doc.entities.length} | blocks=${v803Diag.expandedBlockInstances} | filteredSystem=${v803Diag.filteredSystemStrings} | bbox=${Math.round(v803Width)}x${Math.round(v803Height)}mm`
  );

  // =========================================================================
  // 3. DXF形式 (AC1009 / CP932) エクスポートおよび往復検証
  // =========================================================================
  const dxfBuf = exportCadToDxfBuffer(sample, "cp932");
  const dxfAsciiProbe = dxfBuf.toString("latin1");
  assert(
    !dxfAsciiProbe.includes("%%C") && !dxfAsciiProbe.includes("%%P"),
    "CP932 DXF must encode native φ/± characters instead of %%C/%%P"
  );
  const parsedDxf = parseImportedCadBuffer("test_verify.dxf", dxfBuf);
  validateCadDocumentGeometrySanity("roundtrip-dxf", parsedDxf, 200_000);
  const dxfItalic = parsedDxf.entities.find(
    (e) => e.type === "text" && e.text.includes("斜体テスト注記")
  );
  assert(
    Boolean(dxfItalic && dxfItalic.type === "text" && dxfItalic.italic === true && dxfItalic.color === "#16a34a"),
    `Expected italic=true & color=#16a34a preserved in DXF round-trip: ${JSON.stringify(dxfItalic)}`
  );
  console.log(
    `[verify:dxf] OK — AC1009 CP932 DXF size=${dxfBuf.length} bytes | layers=${parsedDxf.layers.length} | entities=${parsedDxf.entities.length}`
  );
  assert(parsedDxf.entities.length >= 30, "DXF round-trip lost entities");

  // =========================================================================
  // 5. DXF MTEXT 制御コード・線種・全レイヤー・ACI/TrueColor 検証
  // =========================================================================
  assert(
    normalizeDxfMtextToPlainText("\\pxql;nf_2\\P内装_革\\P0.35mm") ===
      "nf_2\n内装_革\n0.35mm",
    "MTEXT paragraph format & \\P newline normalization failed"
  );
  assert(
    normalizeDxfMtextToPlainText("{\\fMS Gothic;\\C1;\\H2.0x;仕上\\P\\L確認済\\l\\U+00B12mm}") ===
      "仕上\n確認済±2mm",
    "MTEXT inline font/color/height/underline/unicode normalization failed"
  );
  assert(mapDxfLtypeToLineStyle("HIDDEN") === "dashed", "HIDDEN must map to dashed");
  assert(mapDxfLtypeToLineStyle("DASHED2") === "dashed", "DASHED2 must map to dashed");
  assert(mapDxfLtypeToLineStyle("CENTER") === "center", "CENTER must map to center");
  assert(mapDxfLtypeToLineStyle("DOT") === "dotted", "DOT must map to dotted");
  assert(mapDxfAciToHex(1) === "#dc2626" && mapDxfAciToHex(3) === "#16a34a" && mapDxfAciToHex(6) === "#9333ea" && mapDxfAciToHex(7) === "#ffffff", "Base ACI colors mismatch");

  const richDxfLines = [
    "0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1015", "0", "ENDSEC",
    "0", "SECTION", "2", "TABLES",
    // Define LAYER table BEFORE LTYPE table to verify second-pass resolution too
    "0", "TABLE", "2", "LAYER", "70", "6",
    "0", "LAYER", "2", "0", "70", "0", "62", "7", "6", "CONTINUOUS",
    "0", "LAYER", "2", "赤壁", "70", "0", "62", "1", "6", "CONTINUOUS",
    "0", "LAYER", "2", "緑隠れ線", "70", "0", "62", "3", "6", "HIDDEN",
    "0", "LAYER", "2", "マゼンタ中心", "70", "0", "62", "6", "6", "CENTER",
    "0", "LAYER", "2", "TrueColor枠", "70", "0", "62", "5", "420", "16744192", "6", "MY_CUSTOM_DASH",
    "0", "LAYER", "2", "未使用レイヤー", "70", "0", "62", "-252", "6", "DOT",
    "0", "ENDTAB",
    "0", "TABLE", "2", "LTYPE", "70", "3",
    "0", "LTYPE", "2", "HIDDEN", "70", "0", "73", "2", "40", "15", "49", "10", "49", "-5",
    "0", "LTYPE", "2", "CENTER", "70", "0", "73", "4", "40", "40", "49", "25", "49", "-5", "49", "5", "49", "-5",
    "0", "LTYPE", "2", "MY_CUSTOM_DASH", "70", "0", "73", "2", "40", "20", "49", "12", "49", "-8",
    "0", "ENDTAB",
    "0", "ENDSEC",
    "0", "SECTION", "2", "ENTITIES",
    "0", "LINE", "8", "緑隠れ線", "10", "0", "20", "0", "11", "2000", "21", "0",
    "0", "LINE", "8", "0", "6", "HIDDEN", "62", "1", "10", "0", "20", "500", "11", "2000", "21", "500",
    "0", "LWPOLYLINE", "8", "赤壁", "62", "3", "70", "1", "10", "0", "20", "0", "10", "1000", "20", "0", "10", "1000", "20", "1000",
    "0", "MTEXT", "8", "マゼンタ中心", "10", "200", "20", "200", "40", "120", "1", "\\pxql;nf_2\\P内装_革\\P0.35mm",
    "0", "ENDSEC",
    "0", "EOF",
  ].join("\r\n");

  const richDoc = parseImportedCadBuffer("rich_test.dxf", Buffer.from(richDxfLines, "utf8"));
  assert(
    richDoc.layers.length === 6,
    `Expected all 6 DXF layers preserved (incl. unused hidden layer), got ${richDoc.layers.length}: ${richDoc.layers.map((l) => l.name).join(", ")}`
  );
  const layRed = richDoc.layers.find((l) => l.name === "赤壁");
  const layGreenHid = richDoc.layers.find((l) => l.name === "緑隠れ線");
  const layMagCen = richDoc.layers.find((l) => l.name === "マゼンタ中心");
  const layTrueCol = richDoc.layers.find((l) => l.name === "TrueColor枠");
  const layUnused = richDoc.layers.find((l) => l.name === "未使用レイヤー");
  assert(layRed?.color === "#dc2626", `赤壁 color mismatch: ${layRed?.color}`);
  assert(layGreenHid?.color === "#16a34a" && layGreenHid?.lineStyle === "dashed", `緑隠れ線 mismatch: ${JSON.stringify(layGreenHid)}`);
  assert(layMagCen?.color === "#9333ea" && layMagCen?.lineStyle === "center", `マゼンタ中心 mismatch: ${JSON.stringify(layMagCen)}`);
  assert(layTrueCol?.color === "#ff7f00" && layTrueCol?.lineStyle === "dashed", `TrueColor枠 mismatch: ${JSON.stringify(layTrueCol)}`);
  assert(layUnused?.visible === false && layUnused?.color === "#696969" && layUnused?.lineStyle === "dotted", `未使用レイヤー mismatch: ${JSON.stringify(layUnused)}`);

  const entHidLine = richDoc.entities.find((e) => e.type === "line" && e.color === "#dc2626");
  assert(entHidLine?.lineStyle === "dashed", `Entity explicit HIDDEN lineStyle mismatch: ${JSON.stringify(entHidLine)}`);
  const entPoly = richDoc.entities.find((e) => e.type === "polyline");
  assert(entPoly?.color === "#16a34a", `LWPOLYLINE explicit color mismatch: ${JSON.stringify(entPoly)}`);
  const entMtext = richDoc.entities.find((e) => e.type === "text");
  assert(
    Boolean(entMtext && entMtext.type === "text" && entMtext.text === "nf_2\n内装_革\n0.35mm"),
    `Parsed MTEXT mismatch: ${JSON.stringify(entMtext)}`
  );
  console.log(
    `[verify:dxf-rich] OK — layers=${richDoc.layers.length}, ACI/TrueColor, HIDDEN/CENTER/DOT/custom LTYPE, MTEXT multiline`
  );

  // =========================================================================
  // 4. ローカル検証用サンプル .jww ファイル全件のストリーム同期・外接矩形検証
  // =========================================================================
  const officialDir = "C:\\Apps\\jww";
  if (fs.existsSync(officialDir)) {
    const officialFiles = fs
      .readdirSync(officialDir)
      .filter((f) => f.toLowerCase().endsWith(".jww"))
      .sort();
    let totalEntities = 0;
    for (const f of officialFiles) {
      const buf = fs.readFileSync(path.join(officialDir, f));
      const { doc, diagnostics } = inspectJwwBinaryDiagnostics(f, buf);
      assert(
        diagnostics.deterministicHeaderEndOffset ===
          diagnostics.entityListStartOffset,
        `${f}: header offset drift (${diagnostics.deterministicHeaderEndOffset} vs ${diagnostics.entityListStartOffset})`
      );
      assert(
        diagnostics.rejectedInvalidEntities === 0,
        `${f}: rejected ${diagnostics.rejectedInvalidEntities} entities due to stream desync`
      );
      validateCadDocumentGeometrySanity(f, doc, 2_000_000);
      totalEntities += doc.entities.length;
    }
    console.log(
      `[verify:sample-jww] OK — Verified stream sync & bounding boxes across all ${officialFiles.length} reference .jww files (${totalEntities} total entities, 0 rejected, 0 giant circles)`
    );
  }
}

if (require.main === module) {
  main();
}
