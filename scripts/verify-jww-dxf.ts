import fs from "node:fs";
import path from "node:path";
import { createDefaultCadDocument } from "../src/lib/cad/types";
import {
  exportCadToDxfBuffer,
  exportCadToJwwBuffer,
  parseGenuineJwwBinary,
  parseImportedCadBuffer,
} from "../src/lib/cad/jww-dxf";

function main() {
  const sample = createDefaultCadDocument("JWW互換検証施工図", "V-101");
  // Add explicit multi-element test set (線分・矩形・円・円弧・文字・寸法線・通り芯・雲マーク・ハッチング・5レイヤー)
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
    }
  );

  // 1. Native JWW binary export & binary structure inspection
  const jwwBuf = exportCadToJwwBuffer(sample);
  const magic = jwwBuf.subarray(0, 8).toString("ascii");
  const ver = jwwBuf.readUInt32LE(8);
  if (magic !== "JwwData." || ver !== 600) {
    throw new Error(`Invalid JWW magic/version: ${magic} / ${ver}`);
  }

  // Round-trip deserialize via strict MFC CArchive offset reader
  const parsedJww = parseGenuineJwwBinary("test_verify.jww", jwwBuf);
  const lineCount = parsedJww.entities.filter((e) => e.type === "line").length;
  const circleCount = parsedJww.entities.filter((e) => e.type === "circle").length;
  const arcCount = parsedJww.entities.filter((e) => e.type === "arc").length;
  const textCount = parsedJww.entities.filter((e) => e.type === "text").length;
  const dimCount = parsedJww.entities.filter((e) => e.type === "dimension").length;

  console.log(
    `[verify:jww] OK — JWW Ver.${ver} binary size=${jwwBuf.length} bytes | layers=${parsedJww.layers.length} | entities=${parsedJww.entities.length} (lines=${lineCount}, circles=${circleCount}, arcs=${arcCount}, texts=${textCount}, dims=${dimCount})`
  );

  if (
    lineCount === 0 ||
    circleCount === 0 ||
    arcCount === 0 ||
    textCount === 0 ||
    dimCount === 0
  ) {
    throw new Error("Missing expected entity categories after JWW binary round-trip!");
  }

  // 2. AutoCAD R12 (AC1009 / CP932) Jw_cad-compatible DXF export & round-trip
  const dxfBuf = exportCadToDxfBuffer(sample, "cp932");
  const dxfAsciiProbe = dxfBuf.toString("latin1");
  if (dxfAsciiProbe.includes("%%C") || dxfAsciiProbe.includes("%%P")) {
    throw new Error("CP932 DXF must encode native φ/± characters instead of %%C/%%P for Jw_cad!");
  }
  const parsedDxf = parseImportedCadBuffer("test_verify.dxf", dxfBuf);
  console.log(
    `[verify:dxf] OK — AC1009 CP932 DXF size=${dxfBuf.length} bytes | layers=${parsedDxf.layers.length} | entities=${parsedDxf.entities.length}`
  );
  if (parsedDxf.entities.length < 30) {
    throw new Error("DXF round-trip lost entities!");
  }

  // 3. Official Jw_cad sample .jww files check (when C:\Apps\jww is installed)
  const officialDir = "C:\\Apps\\jww";
  if (fs.existsSync(officialDir)) {
    const officialFiles = fs
      .readdirSync(officialDir)
      .filter((f) => f.toLowerCase().endsWith(".jww"))
      .sort();
    let totalEntities = 0;
    for (const f of officialFiles) {
      const buf = fs.readFileSync(path.join(officialDir, f));
      const doc = parseGenuineJwwBinary(f, buf);
      if (doc.entities.length === 0) {
        throw new Error(`Official sample ${f} parsed 0 entities!`);
      }
      totalEntities += doc.entities.length;
    }
    console.log(
      `[verify:official-jww] OK — Parsed all ${officialFiles.length} official Jw_cad sample .jww files (${totalEntities} total entities)`
    );
  }
}

main();
