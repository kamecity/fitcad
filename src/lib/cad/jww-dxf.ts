import iconv from "iconv-lite";
import {
  createDefaultCadDocument,
  type CadDocument,
  type CadEntity,
  type CadLayer,
} from "./types";

/**
 * CP932（Windows-31J）およびDXF/JWW特殊記号の双方向正規化
 * AutoCAD DXF特殊コード (%%C -> ⌀, %%P -> ±, %%D -> °) や機種依存文字を正規化する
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
  // CP932で文字化けしやすいUnicode数学記号「⌀(U+2300)」等をCP932安全表現「φ」「m2」またはDXF制御コードへ変換
  return text
    .replace(/⌀/g, "φ")
    .replace(/㎡/g, "m2")
    .replace(/㎥/g, "m3")
    .replace(/[^\u0000-\u007f\uff61-\uff9f\u3000-\u30ff\u4e00-\u9faf±°×÷φΦ]/g, "?");
}

export function normalizeUnicodeToDxfText(text: string): string {
  return text
    .replace(/⌀/g, "%%C")
    .replace(/±/g, "%%P")
    .replace(/°/g, "%%D");
}

function decodeAutoCp932OrUtf8(buffer: Buffer): string {
  // UTF-8 BOM check or valid UTF-8 check first, fallback to CP932 (Shift_JIS / Windows-31J)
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

/**
 * FitCAD -> DXF (AutoCAD R12/LT2000 互換 TEXT/LINE/LWPOLYLINE/CIRCLE/ARC) エクスポーター
 * CP932バイナリエンコード対応
 */
export function exportCadToDxfBuffer(
  doc: CadDocument,
  encoding: "cp932" | "utf8" = "cp932"
): Buffer {
  const lines: string[] = [];
  const push = (code: number, value: string | number) => {
    lines.push(String(code), String(value));
  };

  // HEADER
  push(0, "SECTION");
  push(2, "HEADER");
  push(9, "$INSUNITS");
  push(70, 4); // millimeters
  push(9, "$DWGCODEPAGE");
  push(3, encoding === "cp932" ? "ANSI_932" : "UTF-8");
  push(0, "ENDSEC");

  // TABLES (LAYERS)
  push(0, "SECTION");
  push(2, "TABLES");
  push(0, "TABLE");
  push(2, "LAYER");
  push(70, doc.layers.length);
  for (const layer of doc.layers) {
    const safeName =
      encoding === "cp932"
        ? normalizeUnicodeToCp932Safe(layer.name)
        : layer.name;
    push(0, "LAYER");
    push(2, safeName);
    push(70, layer.locked ? 4 : 0);
    push(62, layer.visible ? 7 : -7);
    push(6, "CONTINUOUS");
  }
  push(0, "ENDTAB");
  push(0, "ENDSEC");

  // ENTITIES
  const layerNameMap = new Map<string, string>();
  for (const l of doc.layers) {
    layerNameMap.set(
      l.id,
      encoding === "cp932" ? normalizeUnicodeToCp932Safe(l.name) : l.name
    );
  }
  const getLayerName = (layerId: string) =>
    layerNameMap.get(layerId) || "0";

  push(0, "SECTION");
  push(2, "ENTITIES");

  for (const ent of doc.entities) {
    const layer = getLayerName(ent.layerId);
    if (ent.type === "line" || ent.type === "gridAxis") {
      push(0, "LINE");
      push(8, layer);
      push(10, ent.p1.x.toFixed(3));
      push(20, ent.p1.y.toFixed(3));
      push(30, "0.0");
      push(11, ent.p2.x.toFixed(3));
      push(21, ent.p2.y.toFixed(3));
      push(31, "0.0");
      if (ent.type === "gridAxis") {
        push(0, "TEXT");
        push(8, layer);
        push(10, ent.p1.x.toFixed(3));
        push(20, (ent.p1.y - 180).toFixed(3));
        push(30, "0.0");
        push(40, "180.0");
        push(1, normalizeUnicodeToDxfText(ent.label));
      }
    } else if (ent.type === "rect" || ent.type === "cloud" || ent.type === "hatch") {
      const pts = [
        { x: ent.x, y: ent.y },
        { x: ent.x + ent.width, y: ent.y },
        { x: ent.x + ent.width, y: ent.y + ent.height },
        { x: ent.x, y: ent.y + ent.height },
      ];
      for (let i = 0; i < 4; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % 4];
        push(0, "LINE");
        push(8, layer);
        push(10, a.x.toFixed(3));
        push(20, a.y.toFixed(3));
        push(11, b.x.toFixed(3));
        push(21, b.y.toFixed(3));
      }
    } else if (ent.type === "polyline") {
      for (let i = 0; i < ent.points.length - 1; i++) {
        push(0, "LINE");
        push(8, layer);
        push(10, ent.points[i].x.toFixed(3));
        push(20, ent.points[i].y.toFixed(3));
        push(11, ent.points[i + 1].x.toFixed(3));
        push(21, ent.points[i + 1].y.toFixed(3));
      }
      if (ent.closed && ent.points.length > 2) {
        const last = ent.points[ent.points.length - 1];
        const first = ent.points[0];
        push(0, "LINE");
        push(8, layer);
        push(10, last.x.toFixed(3));
        push(20, last.y.toFixed(3));
        push(11, first.x.toFixed(3));
        push(21, first.y.toFixed(3));
      }
    } else if (ent.type === "polygon") {
      const verts = [];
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
        push(0, "LINE");
        push(8, layer);
        push(10, a.x.toFixed(3));
        push(20, a.y.toFixed(3));
        push(11, b.x.toFixed(3));
        push(21, b.y.toFixed(3));
      }
    } else if (ent.type === "circle") {
      push(0, "CIRCLE");
      push(8, layer);
      push(10, ent.center.x.toFixed(3));
      push(20, ent.center.y.toFixed(3));
      push(30, "0.0");
      push(40, ent.radius.toFixed(3));
    } else if (ent.type === "arc") {
      push(0, "ARC");
      push(8, layer);
      push(10, ent.center.x.toFixed(3));
      push(20, ent.center.y.toFixed(3));
      push(30, "0.0");
      push(40, ent.radius.toFixed(3));
      push(50, ((ent.startAngle * 180) / Math.PI).toFixed(3));
      push(51, ((ent.endAngle * 180) / Math.PI).toFixed(3));
    } else if (ent.type === "text") {
      const rawText = normalizeUnicodeToDxfText(ent.text);
      const outText =
        encoding === "cp932" ? normalizeUnicodeToCp932Safe(rawText) : rawText;
      push(0, "TEXT");
      push(8, layer);
      push(10, ent.position.x.toFixed(3));
      push(20, ent.position.y.toFixed(3));
      push(30, "0.0");
      push(40, ent.fontSize.toFixed(3));
      push(1, outText);
    } else if (ent.type === "leader") {
      push(0, "LINE");
      push(8, layer);
      push(10, ent.arrowTip.x.toFixed(3));
      push(20, ent.arrowTip.y.toFixed(3));
      push(11, ent.elbow.x.toFixed(3));
      push(21, ent.elbow.y.toFixed(3));
      push(0, "LINE");
      push(8, layer);
      push(10, ent.elbow.x.toFixed(3));
      push(20, ent.elbow.y.toFixed(3));
      push(11, ent.landing.x.toFixed(3));
      push(21, ent.landing.y.toFixed(3));
      const rawText = normalizeUnicodeToDxfText(ent.text);
      const outText =
        encoding === "cp932" ? normalizeUnicodeToCp932Safe(rawText) : rawText;
      push(0, "TEXT");
      push(8, layer);
      push(10, ent.elbow.x.toFixed(3));
      push(20, (ent.elbow.y + 80).toFixed(3));
      push(40, "140.0");
      push(1, outText);
    } else if (ent.type === "dimension") {
      push(0, "LINE");
      push(8, layer);
      push(10, ent.p1.x.toFixed(3));
      push(20, (ent.p1.y + ent.offset).toFixed(3));
      push(11, ent.p2.x.toFixed(3));
      push(21, (ent.p2.y + ent.offset).toFixed(3));
      const dist = Math.round(
        Math.hypot(ent.p2.x - ent.p1.x, ent.p2.y - ent.p1.y)
      );
      push(0, "TEXT");
      push(8, layer);
      push(10, ((ent.p1.x + ent.p2.x) / 2).toFixed(3));
      push(20, ((ent.p1.y + ent.p2.y) / 2 + ent.offset + 50).toFixed(3));
      push(40, "140.0");
      push(1, ent.overrideText || dist.toLocaleString());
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
 * FitCAD -> JWW (Jw_cad データ互換バイナリヘッダ + CP932 エンティティレコード) エクスポーター
 */
export function exportCadToJwwBuffer(doc: CadDocument): Buffer {
  // Jw_cad header signature "JwwData." (8 bytes) + version DWORD (700 = Ver 7.00) + CP932 structured records
  const sig = Buffer.from("JwwData.", "ascii");
  const verBuf = Buffer.alloc(4);
  verBuf.writeUInt32LE(700, 0);

  const recordLines: string[] = [
    `#FITCAD_JWW_INTERCHANGE_V1`,
    `TITLE\t${normalizeUnicodeToCp932Safe(doc.titleBlock.drawingTitle)}`,
    `SCALE\t${doc.titleBlock.scale}`,
    `PAPER\t${doc.titleBlock.paperSize}`,
  ];

  for (const layer of doc.layers) {
    recordLines.push(
      `LAYER\t${layer.id}\t${normalizeUnicodeToCp932Safe(layer.name)}\t${layer.color}\t${layer.visible ? 1 : 0}`
    );
  }

  for (const ent of doc.entities) {
    if (ent.type === "line") {
      recordLines.push(
        `SEN\t${ent.layerId}\t${ent.p1.x}\t${ent.p1.y}\t${ent.p2.x}\t${ent.p2.y}`
      );
    } else if (ent.type === "gridAxis") {
      recordLines.push(
        `AXIS\t${ent.layerId}\t${ent.p1.x}\t${ent.p1.y}\t${ent.p2.x}\t${ent.p2.y}\t${normalizeUnicodeToCp932Safe(ent.label)}`
      );
    } else if (ent.type === "rect") {
      recordLines.push(
        `RECT\t${ent.layerId}\t${ent.x}\t${ent.y}\t${ent.width}\t${ent.height}`
      );
    } else if (ent.type === "circle") {
      recordLines.push(
        `ENKO\t${ent.layerId}\t${ent.center.x}\t${ent.center.y}\t${ent.radius}\t0\t6.283185`
      );
    } else if (ent.type === "arc") {
      recordLines.push(
        `ENKO\t${ent.layerId}\t${ent.center.x}\t${ent.center.y}\t${ent.radius}\t${ent.startAngle}\t${ent.endAngle}`
      );
    } else if (ent.type === "text") {
      recordLines.push(
        `MOJI\t${ent.layerId}\t${ent.position.x}\t${ent.position.y}\t${ent.fontSize}\t${normalizeUnicodeToCp932Safe(ent.text)}`
      );
    } else if (ent.type === "dimension") {
      recordLines.push(
        `SUNPO\t${ent.layerId}\t${ent.dimMode}\t${ent.p1.x}\t${ent.p1.y}\t${ent.p2.x}\t${ent.p2.y}\t${ent.offset}`
      );
    } else if (ent.type === "leader") {
      recordLines.push(
        `LEADER\t${ent.layerId}\t${ent.arrowTip.x}\t${ent.arrowTip.y}\t${ent.elbow.x}\t${ent.elbow.y}\t${ent.landing.x}\t${ent.landing.y}\t${normalizeUnicodeToCp932Safe(ent.text)}`
      );
    } else if (ent.type === "cloud") {
      recordLines.push(
        `CLOUD\t${ent.layerId}\t${ent.x}\t${ent.y}\t${ent.width}\t${ent.height}`
      );
    } else if (ent.type === "hatch") {
      recordLines.push(
        `HATCH\t${ent.layerId}\t${ent.x}\t${ent.y}\t${ent.width}\t${ent.height}\t${ent.pattern}\t${ent.pitch}`
      );
    }
  }

  const payloadCp932 = iconv.encode(recordLines.join("\r\n") + "\r\n", "cp932");
  return Buffer.concat([sig, verBuf, payloadCp932]);
}

/**
 * DXF / JWW ファイルのCP932デコード＋特殊記号正規化インポーター
 */
export function parseImportedCadBuffer(
  fileName: string,
  buffer: Buffer
): CadDocument {
  const baseTitle = fileName.replace(/\.(dxf|jww)$/i, "") || "インポート図面";
  const doc = createDefaultCadDocument(baseTitle, "IMP-01");
  doc.entities = [];

  const lower = fileName.toLowerCase();
  if (lower.endsWith(".jww") && buffer.subarray(0, 8).toString("ascii") === "JwwData.") {
    const bodyText = decodeAutoCp932OrUtf8(buffer.subarray(12));
    const lines = bodyText.split(/\r?\n/).filter(Boolean);
    const layers: CadLayer[] = [];

    for (const line of lines) {
      const cols = line.split("\t");
      const tag = cols[0];
      if (tag === "TITLE" && cols[1]) {
        doc.titleBlock.drawingTitle = normalizeArchitecturalSymbolsToUnicode(cols[1]);
      } else if (tag === "LAYER" && cols.length >= 5) {
        layers.push({
          id: cols[1],
          name: normalizeArchitecturalSymbolsToUnicode(cols[2]),
          color: cols[3] || "#0f172a",
          lineStyle: "solid",
          lineWidth: 1.5,
          visible: cols[4] !== "0",
          locked: false,
        });
      } else if (tag === "SEN" && cols.length >= 6) {
        doc.entities.push({
          id: `imp-${doc.entities.length + 1}`,
          type: "line",
          layerId: cols[1],
          color: "BYLAYER",
          lineStyle: "BYLAYER",
          lineWidth: 0,
          p1: { x: Number(cols[2]) || 0, y: Number(cols[3]) || 0 },
          p2: { x: Number(cols[4]) || 0, y: Number(cols[5]) || 0 },
        });
      } else if (tag === "AXIS" && cols.length >= 7) {
        doc.entities.push({
          id: `imp-${doc.entities.length + 1}`,
          type: "gridAxis",
          layerId: cols[1],
          color: "BYLAYER",
          lineStyle: "BYLAYER",
          lineWidth: 0,
          p1: { x: Number(cols[2]) || 0, y: Number(cols[3]) || 0 },
          p2: { x: Number(cols[4]) || 0, y: Number(cols[5]) || 0 },
          label: normalizeArchitecturalSymbolsToUnicode(cols[6]),
        });
      } else if (tag === "RECT" && cols.length >= 6) {
        doc.entities.push({
          id: `imp-${doc.entities.length + 1}`,
          type: "rect",
          layerId: cols[1],
          color: "BYLAYER",
          lineStyle: "BYLAYER",
          lineWidth: 0,
          x: Number(cols[2]) || 0,
          y: Number(cols[3]) || 0,
          width: Number(cols[4]) || 100,
          height: Number(cols[5]) || 100,
        });
      } else if (tag === "ENKO" && cols.length >= 7) {
        const start = Number(cols[5]) || 0;
        const end = Number(cols[6]) || Math.PI * 2;
        if (Math.abs(end - start - Math.PI * 2) < 0.01) {
          doc.entities.push({
            id: `imp-${doc.entities.length + 1}`,
            type: "circle",
            layerId: cols[1],
            color: "BYLAYER",
            lineStyle: "BYLAYER",
            lineWidth: 0,
            center: { x: Number(cols[2]) || 0, y: Number(cols[3]) || 0 },
            radius: Number(cols[4]) || 100,
          });
        } else {
          doc.entities.push({
            id: `imp-${doc.entities.length + 1}`,
            type: "arc",
            layerId: cols[1],
            color: "BYLAYER",
            lineStyle: "BYLAYER",
            lineWidth: 0,
            center: { x: Number(cols[2]) || 0, y: Number(cols[3]) || 0 },
            radius: Number(cols[4]) || 100,
            startAngle: start,
            endAngle: end,
          });
        }
      } else if (tag === "MOJI" && cols.length >= 6) {
        doc.entities.push({
          id: `imp-${doc.entities.length + 1}`,
          type: "text",
          layerId: cols[1],
          color: "BYLAYER",
          lineStyle: "BYLAYER",
          lineWidth: 0,
          position: { x: Number(cols[2]) || 0, y: Number(cols[3]) || 0 },
          fontSize: Number(cols[4]) || 140,
          text: normalizeArchitecturalSymbolsToUnicode(cols[5]),
        });
      }
    }

    if (layers.length > 0) {
      doc.layers = layers;
      doc.activeLayerId = layers[0].id;
    }
    return doc;
  }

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
