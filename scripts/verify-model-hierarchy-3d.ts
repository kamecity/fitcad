import assert from "node:assert/strict";
import {
  build25DScene,
  detectModelClashes,
  detectNonOrthogonalJunctions2D,
  DISCIPLINE_OPTIONS,
  generateInterpolatedSegments2D,
  INTERPOLATED_LINE_COLOR,
  type DrawingDiscipline,
  type ModelDrawingInput,
} from "../src/lib/cad/model-25d";
import {
  computeModelSetMetrics,
  reconcileExcludedDrawingIds,
  resolveLinkedDrawingIds,
} from "../src/lib/model-set-helper";
import type { CadDocument, CadEntity } from "../src/lib/cad/types";

function makeDoc(entities: CadEntity[]): CadDocument {
  return {
    version: 1,
    paperSize: "A3",
    orientation: "landscape",
    scale: "1:100",
    units: "mm",
    layers: [{ id: "layer-1", name: "01_設計", color: "#ffffff", visible: true, locked: false, lineWidth: 1, lineStyle: "solid" }],
    activeLayerId: "layer-1",
    entities,
    printConfig: {
      paperSize: "A3",
      orientation: "landscape",
      scaleMode: "fit",
      scaleRatio: 100,
      colorMode: "color_adjusted",
      embedQr: false,
    },
    titleBlock: {
      projectName: "テスト工事",
      drawingTitle: "テスト図面",
      drawingNumber: "A-001",
      date: "2026-12-24",
      author: "tester",
      scaleText: "1:100",
    },
  } as unknown as CadDocument;
}

function makeLine(id: string, x1: number, y1: number, x2: number, y2: number): CadEntity {
  return {
    id,
    type: "line",
    layerId: "layer-1",
    color: "#ffffff",
    lineWidth: 1,
    lineStyle: "solid",
    p1: { x: x1, y: y1 },
    p2: { x: x2, y: y2 },
  };
}

function makeDrawing(
  id: string,
  title: string,
  discipline: DrawingDiscipline,
  entities: CadEntity[],
  baseElevationMm = 0,
  extrusionHeightMm = 2800
): ModelDrawingInput {
  return {
    id,
    title,
    drawingNumber: "A-001",
    folderId: "f1",
    folderName: "テスト",
    drawingKind: "PLAN",
    discipline,
    floorLabel: "1F",
    baseElevationMm,
    extrusionHeightMm,
    originX: 0,
    originY: 0,
    cadData: makeDoc(entities),
  };
}

const ALL_DISC = new Set<DrawingDiscipline>(DISCIPLINE_OPTIONS.map((d) => d.value));

// 1. Model-linked drawings helpers & metrics
{
  const valid = new Set(["d1", "d2", "d3"]);
  assert.deepEqual(
    resolveLinkedDrawingIds(["d2", "d1", "d2", "deleted", ""], valid),
    ["d2", "d1"],
    "resolveLinkedDrawingIds should dedupe, preserve order, and drop invalid IDs"
  );
  assert.deepEqual(
    reconcileExcludedDrawingIds(["d1", "d3", "d1"], ["d1", "d2"]),
    ["d1"],
    "reconcileExcludedDrawingIds should drop removed drawing IDs"
  );

  const catalog = [
    { id: "d1", projectId: "p1", folderId: "f1", partCount: 2 },
    { id: "d2", projectId: "p1", folderId: "f1", partCount: 3 },
    { id: "d3", projectId: "p1", folderId: "f2", partCount: 4 },
  ];

  const explicit = computeModelSetMetrics(
    {
      projectId: "p1",
      folderId: "f1",
      drawingIdsJson: ["d1", "d3", "missing"],
      clashSummaryJson: [{ index: 1 }, { index: 2 }],
    },
    catalog
  );
  assert.deepEqual(explicit.effectiveDrawingIds, ["d1", "d3"]);
  assert.equal(explicit.drawingCount, 2);
  assert.equal(explicit.partCount, 6);
  assert.equal(explicit.clashCount, 2);

  const fallbackFolder = computeModelSetMetrics(
    { projectId: "p1", folderId: "f1", drawingIdsJson: [] },
    catalog
  );
  assert.deepEqual(fallbackFolder.effectiveDrawingIds, ["d1", "d2"]);
  assert.equal(fallbackFolder.drawingCount, 2);
  assert.equal(fallbackFolder.partCount, 5);
  assert.equal(fallbackFolder.clashCount, 0);
}

// 2. Blue interpolated segments (collinear gap + corner gap + closed rect = 0)
{
  // Collinear wall gap of 400mm
  const colInf = generateInterpolatedSegments2D([
    { id: "w1", x1: 0, y1: 0, x2: 1000, y2: 0 },
    { id: "w2", x1: 1400, y1: 0, x2: 2400, y2: 0 },
  ]);
  assert.equal(colInf.length, 1, "collinear gap should emit 1 inferred bridge");
  assert.equal(colInf[0].isInterpolated, true);
  assert.equal(colInf[0].source, "inferred");
  assert.equal(colInf[0].interpolationReason, "collinear_gap");

  // Corner gap of 200mm x 200mm
  const cornerInf = generateInterpolatedSegments2D([
    { id: "c1", x1: 0, y1: 0, x2: 1000, y2: 0 },
    { id: "c2", x1: 1200, y1: 200, x2: 1200, y2: 1200 },
  ]);
  assert.equal(cornerInf.length, 2, "corner gap should extend both open ends to corner");
  assert.ok(cornerInf.every((s) => s.interpolationReason === "corner_gap" && s.source === "inferred"));

  // Closed orthogonal rectangle -> 0 inferred segments & 0 non-ortho annotations
  const closedRect = [
    { id: "r1", x1: 0, y1: 0, x2: 3000, y2: 0 },
    { id: "r2", x1: 3000, y1: 0, x2: 3000, y2: 2000 },
    { id: "r3", x1: 3000, y1: 2000, x2: 0, y2: 2000 },
    { id: "r4", x1: 0, y1: 2000, x2: 0, y2: 0 },
  ];
  assert.equal(generateInterpolatedSegments2D(closedRect).length, 0, "closed rect should emit 0 inferred segments");
  assert.equal(
    detectNonOrthogonalJunctions2D(closedRect, {
      drawingId: "d1",
      drawingTitle: "矩形",
      discipline: "ARCHITECTURAL",
      z: 2800,
    }).length,
    0,
    "closed orthogonal rect should emit 0 non-ortho annotations"
  );
}

// 3. Non-orthogonal angle detection (90°/180°/rotated 90° ignored; 88.5°, 135°, 176.5° flagged)
{
  // Rotated orthogonal L (30° and 120°, relative angle = 90°)
  const rad30 = (30 * Math.PI) / 180;
  const rad120 = (120 * Math.PI) / 180;
  const rotOrtho = detectNonOrthogonalJunctions2D(
    [
      { id: "a", x1: 0, y1: 0, x2: Math.cos(rad30) * 1000, y2: Math.sin(rad30) * 1000 },
      { id: "b", x1: 0, y1: 0, x2: Math.cos(rad120) * 1000, y2: Math.sin(rad120) * 1000 },
    ],
    { drawingId: "d", drawingTitle: "回転直交", discipline: "ARCHITECTURAL", z: 0 }
  );
  assert.equal(rotOrtho.length, 0, "rotated 90° junction should NOT be flagged");

  // 88.5° wall junction
  const rad885 = (88.5 * Math.PI) / 180;
  const hit885 = detectNonOrthogonalJunctions2D(
    [
      { id: "a", x1: 0, y1: 0, x2: 1000, y2: 0 },
      { id: "b", x1: 0, y1: 0, x2: Math.cos(rad885) * 1000, y2: Math.sin(rad885) * 1000 },
    ],
    { drawingId: "d", drawingTitle: "壁", discipline: "ARCHITECTURAL", z: 2800 }
  );
  assert.equal(hit885.length, 1);
  assert.equal(hit885[0].label, "角度確認 88.5°");

  // 135° junction
  const rad135 = (135 * Math.PI) / 180;
  const hit135 = detectNonOrthogonalJunctions2D(
    [
      { id: "a", x1: 0, y1: 0, x2: 1000, y2: 0 },
      { id: "b", x1: 0, y1: 0, x2: Math.cos(rad135) * 1000, y2: Math.sin(rad135) * 1000 },
    ],
    { drawingId: "d", drawingTitle: "斜壁", discipline: "ARCHITECTURAL", z: 2800 }
  );
  assert.equal(hit135.length, 1);
  assert.equal(hit135[0].label, "角度確認 135.0°");

  // 176.5° near-straight bend
  const rad1765 = (176.5 * Math.PI) / 180;
  const hit1765 = detectNonOrthogonalJunctions2D(
    [
      { id: "a", x1: 0, y1: 0, x2: 1000, y2: 0 },
      { id: "b", x1: 0, y1: 0, x2: Math.cos(rad1765) * 1000, y2: Math.sin(rad1765) * 1000 },
    ],
    { drawingId: "d", drawingTitle: "微傾斜", discipline: "ARCHITECTURAL", z: 2800 }
  );
  assert.equal(hit1765.length, 1);
  assert.equal(hit1765[0].label, "角度確認 176.5°");
}

// 4. Full build25DScene integration: red clashes (real only), blue inferred lines, amber angle notes
{
  const structDrawing = makeDrawing(
    "struct-1",
    "構造梁",
    "STRUCTURAL",
    [
      makeLine("s1", 0, 0, 1000, 0),
      makeLine("s2", 1400, 0, 3000, 0), // 400mm gap -> blue inferred bridge at x=1000..1400
      makeLine("s3", 3000, 0, 3000 + Math.cos((135 * Math.PI) / 180) * 1000, Math.sin((135 * Math.PI) / 180) * 1000),
    ],
    0,
    600
  );

  // Mechanical duct crossing the REAL structural beam at x=500, plus one crossing ONLY the inferred gap at x=1200
  const mechDrawing = makeDrawing(
    "mech-1",
    "空調ダクト",
    "MECHANICAL",
    [
      makeLine("m-real", 500, -500, 500, 500),
      makeLine("m-gap-only", 1200, -500, 1200, 500),
    ],
    0,
    400
  );

  const scene = build25DScene([structDrawing, mechDrawing], ALL_DISC, new Set());
  const inferredBoxes = scene.boxes.filter((b) => b.isInterpolated);
  assert.ok(inferredBoxes.length >= 1, "scene should include blue interpolated boxes");
  assert.ok(inferredBoxes.every((b) => b.color === INTERPOLATED_LINE_COLOR && b.source === "inferred"));
  assert.equal(scene.stats.interpolatedCount, inferredBoxes.length);
  assert.ok(scene.nonOrthoAnnotations.length >= 1, "scene should include non-ortho angle annotations");
  assert.equal(scene.stats.nonOrthoCount, scene.nonOrthoAnnotations.length);

  const clashes = detectModelClashes(scene);
  assert.equal(clashes.length, 1, "only real beam x duct should clash; blue inferred gap must NOT create false clash");
  assert.ok(Math.abs(clashes[0].x - 500) < 200, `expected clash near x=500, got x=${clashes[0].x}`);
}

console.log("ALL_MODEL_HIERARCHY_3D_TESTS_PASSED");
