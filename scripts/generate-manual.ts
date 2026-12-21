import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  CAD_COMMAND_ALIASES,
  CAD_GLOBAL_SHORTCUTS,
  CAD_SUPPORTED_SCALES,
  CAD_TOOL_DEFINITIONS,
} from "../src/lib/cad/tools-catalog";
import { createBaseLayers, PAPER_DIMENSIONS_MM } from "../src/lib/cad/types";
import { LANGUAGE_LABELS, SUPPORTED_LANGUAGES } from "../src/i18n/dictionaries";

function extractQuotaDefaultsFromSchema(schemaText: string) {
  const matchInt = (field: string, fallback: number): number => {
    const re = new RegExp(`${field}\\s+Int\\s+@default\\((\\d+)\\)`);
    const m = schemaText.match(re);
    return m ? Number(m[1]) : fallback;
  };
  const matchBigIntMb = (field: string, fallbackMb: number): number => {
    const re = new RegExp(`${field}\\s+BigInt\\s+@default\\((\\d+)\\)`);
    const m = schemaText.match(re);
    return m ? Math.round(Number(m[1]) / (1024 * 1024)) : fallbackMb;
  };

  return {
    personalFreeMaxDrawings: matchInt("personalFreeMaxDrawings", 100),
    personalFreeMaxDbMb: matchBigIntMb("personalFreeMaxDbBytes", 100),
    corporateFreeMaxDrawings: matchInt("corporateFreeMaxDrawings", 1000),
    corporateFreeMaxDbMb: matchBigIntMb("corporateFreeMaxDbBytes", 1000),
    personalPaidMaxDrawings: matchInt("personalPaidMaxDrawings", 5000),
    personalPaidMaxDbMb: matchBigIntMb("personalPaidMaxDbBytes", 10240),
    corporatePaidMaxDrawings: matchInt("corporatePaidMaxDrawings", 50000),
    corporatePaidMaxDbMb: matchBigIntMb("corporatePaidMaxDbBytes", 102400),
  };
}

function main() {
  const rootDir = path.resolve(__dirname, "..");
  const schemaPath = path.join(rootDir, "prisma", "schema.prisma");
  const toolsCatalogPath = path.join(
    rootDir,
    "src",
    "lib",
    "cad",
    "tools-catalog.ts"
  );
  const typesPath = path.join(rootDir, "src", "lib", "cad", "types.ts");
  const dictPath = path.join(rootDir, "src", "i18n", "dictionaries.ts");

  const schemaText = fs.readFileSync(schemaPath, "utf8");
  const sourceHash = crypto
    .createHash("sha256")
    .update(schemaText)
    .update(fs.readFileSync(toolsCatalogPath, "utf8"))
    .update(fs.readFileSync(typesPath, "utf8"))
    .update(fs.readFileSync(dictPath, "utf8"))
    .digest("hex")
    .slice(0, 12);

  const quotas = extractQuotaDefaultsFromSchema(schemaText);
  const baseLayers = createBaseLayers();

  const manualPayload = {
    productName: "FitCAD",
    editionNote: "自動生成マニュアル（常に最新の単一版を表示・版管理なし）",
    sourceSignature: sourceHash,
    initialLayers: baseLayers.map((l) => ({
      id: l.id,
      name: l.name,
      lineStyle: l.lineStyle,
    })),
    supportedPapers: (
      Object.entries(PAPER_DIMENSIONS_MM) as Array<
        [string, { longMm: number; shortMm: number }]
      >
    ).map(([size, dim]) => ({
      size,
      landscapeMm: `${dim.longMm} × ${dim.shortMm} mm`,
      portraitMm: `${dim.shortMm} × ${dim.longMm} mm`,
    })),
    supportedScales: [...CAD_SUPPORTED_SCALES, "FIT（用紙に自動フィット）"],
    exportFormats: [
      {
        ext: ".jww",
        spec: "JWW形式（Ver.600 バイナリ仕様 / CP932 / 16×16レイヤグループ互換）",
      },
      {
        ext: ".dxf",
        spec: "DXF形式（AC1009 / CP932 仕様 / 建築特殊記号 φ・±・° 実文字出力）",
      },
      {
        ext: ".pdf",
        spec: "A4〜A1・縦横向き・実寸縮尺/フィット独立出力（下端帯状表題欄およびQR埋め込み対応・版固定PDF対応）",
      },
      {
        ext: ".zip",
        spec: "選択図面または階層フォルダ単位の JWW形式 + DXF形式 一括アーカイブ出力",
      },
    ],
    supportedLanguages: SUPPORTED_LANGUAGES.map((code) => ({
      code,
      label: LANGUAGE_LABELS[code],
    })),
    quotas,
    corporateRoles: [
      {
        role: "ADMIN_AND_USER",
        label: "管理者兼務ユーザ",
        permissions: "テナント管理設定 ＋ CAD作図利用権あり",
        billable: true,
      },
      {
        role: "CAD_USER",
        label: "利用ユーザ",
        permissions: "CAD作図利用権のみ",
        billable: true,
      },
      {
        role: "ADMIN_ONLY",
        label: "管理者ユーザ",
        permissions: "テナント管理・閲覧出力のみ（CAD利用権なし）",
        billable: false,
      },
    ],
    tools: CAD_TOOL_DEFINITIONS.map((t) => ({
      id: t.id,
      label: t.label,
      shortLabel: t.shortLabel,
      category: t.category,
      shortcut: t.shortcut,
      aliases: [...t.aliases],
      guideIdle: t.guideIdle,
      manualSummary: t.manualSummary,
    })),
    commandAliases: [...CAD_COMMAND_ALIASES],
    globalShortcuts: [...CAD_GLOBAL_SHORTCUTS],
    dynamicFrameFields: [
      "工事名（図面個別指定 または 設定画面の規定工事名を自動適用）",
      "図面番号（図面一覧の名称変更およびエディタヘッダーと動的連動）",
      "図面名称（図面一覧の名称変更およびエディタヘッダーと動的連動）",
      "縮尺（基準用紙サイズと出力縮尺を表示）",
      "会社名（設定画面の会社名 / テナント名称と動的連動）",
      "作成者（設定画面の表示名と動的連動）",
      "作成/更新日（最終保存日と自動連動）",
      "QRコード（有効時のみ下端帯の右端セルまたは指定位置に格納）",
    ],
    drawingManagementOps: [
      "新規自動採番（初期名称は「新規図面」→重複時「新規図面 1, 2...」、初期図面番号は「D-001, D-002...」または空欄「-」に対応）",
      "名称変更（図面一覧の「名称変更」ボタンから図面名称と図面番号を変更でき、下端表題欄・印刷・PDF・JWW/DXF出力へ即時連動）",
      "個別削除・一括削除（各行の「削除」および複数チェック時の「選択図面を削除（N件）」に対応し、削除後は登録図面数・DB容量クォータを即時再計算）",
    ],
  };

  const outDir = path.join(rootDir, "src", "generated");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "manual-data.json");
  const serialized = JSON.stringify(manualPayload, null, 2) + "\n";

  const existing = fs.existsSync(outPath)
    ? fs.readFileSync(outPath, "utf8")
    : "";
  if (existing !== serialized) {
    fs.writeFileSync(outPath, serialized, "utf8");
    console.log(
      `[generate:manual] Updated src/generated/manual-data.json (sig=${sourceHash}, tools=${manualPayload.tools.length}, langs=${manualPayload.supportedLanguages.length})`
    );
  } else {
    console.log(
      `[generate:manual] Up-to-date (sig=${sourceHash}, tools=${manualPayload.tools.length}, langs=${manualPayload.supportedLanguages.length})`
    );
  }
}

main();
