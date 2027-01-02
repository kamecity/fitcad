import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  RADIAL_MENU_CANCEL_RADIUS_PX,
  RADIAL_MENU_ITEMS,
  RADIAL_MENU_TRIGGER_PX,
  RIGHT_DRAG_COOLDOWN_MS,
  beginRightDragSession,
  buildSectorArcPath,
  computeClampedRadialLabelPositions,
  createIdleRightDragSession,
  finishRightDragSession,
  isRightDragBlocked,
  isRightDragSessionActive,
  resolveRadialMenuSelection,
  updateRightDragSession,
} from "../src/lib/cad/radial-menu";
import {
  build25DScene,
  deduplicateBoxes3D,
  detectModelClashes,
  detectNonOrthogonalJunctions2D,
  DISCIPLINE_OPTIONS,
  DRAWING_SHEET_2D_COLOR,
  extractColumnAndFootingFootprints2D,
  generateInterpolatedSegments2D,
  INTERPOLATED_LINE_COLOR,
  isModelPartPlaced,
  mergeAndCleanPlanBeams2D,
  UPPER_PLAN_WALL_COLOR,
  type DrawingDiscipline,
  type ModelDrawingInput,
} from "../src/lib/cad/model-25d";
import {
  buildExtractorDisplayDocument,
  computeDefaultSectionGlY,
  DEFAULT_UPPER_PLAN_BASE_HEIGHT_MM,
  DEFAULT_UPPER_PLAN_WALL_HEIGHT_MM,
  DEFAULT_VIEW_ENTITY_FILTER,
  EXTRACTOR_DIM_COLOR,
  extractCroppedSegmentsAndCircles,
  findNearestEntityAtPoint,
  getDrawingViewKindMeta,
  normalizeDrawingViews,
  resolveDesignPopoverActions,
  resolveSectionGlY,
  setSectionGlDatumY,
  type DrawingViewDefinition,
} from "../src/lib/cad/drawing-views";
import {
  applyRecommendedAlignmentToViews,
  buildPromotedGridLineFromEntity,
  buildSavedGridLinesSnapshot,
  computeGridConnectionAnchorPoints,
  computeNonOverlappingPillPosition,
  dedupeGridLinesInView,
  ensureSavedGridSnapshot,
  excludeGridLinesFromView,
  excludeNonStarredGridLinesFromView,
  extractPreModelViewGeometry,
  findDuplicateActiveGridLabels,
  findGridLineForEntity,
  isGridLineExcluded,
  isObliqueEntityInGridTab,
  promoteEntityAsNewGridInView,
  reopenPartForReediting,
  resolveGridBadgeAnchor,
  resolveGridBadgeAnchorsForEntry,
  resolveGridTabEntitySets,
  restoreAllGridLinesInView,
  restoreGridLineInView,
  selectBestGridConnectionAnchors,
  shiftSavedGridLinesForCropChange,
  sortGridLinesWithStarredFirst,
  toggleGridEntityInView,
  toggleStarredGridInView,
} from "../src/lib/cad/premodel-layout";
import { computeClampedCursorOverlayPosition } from "../src/lib/cad/cursor-overlay";
import {
  getMaxNonWorkProjectsForPlan,
  PUBLIC_SHOWCASE_PLANS,
} from "../src/lib/plans";
import {
  filterDrawingsByScopeAndQuery,
  filterModelsByScopeAndQuery,
  filterSchedulesByScopeAndQuery,
  resolveFileLocationLabel,
  type FilterableDrawing,
  type FilterableFolder,
  type FilterableModel,
  type FilterableProject,
} from "../src/lib/file-list-filter";
import {
  computeBarGeometry,
  diffDaysInclusive,
  isScheduleShareValid,
  moveBarByDays,
  resizeBarByDays,
  sanitizeScheduleForPublicView,
  sanitizeScheduleRows,
} from "../src/lib/schedule-memos";
import {
  computeShareStatus,
  filterUnifiedShareItems,
  type UnifiedShareItem,
} from "../src/lib/share-management";
import {
  calculateContractPricingBreakdown,
  isDiscountCurrentlyActive,
} from "../src/lib/tenant-contract";
import {
  buildCustomerFacingPartnerDocument,
  normalizePartnerSlug,
  resolvePartnerWholesaleRatePct,
} from "../src/lib/partners";
import {
  signPartnerSessionToken,
  signSessionToken,
  signSysadminSessionToken,
  verifyPartnerSessionToken,
  verifySessionToken,
} from "../src/lib/session";
import { cadDocumentHasImageEntities } from "../src/lib/cad/types";
import robotsConfig from "../src/app/robots";
import sitemapConfig from "../src/app/sitemap";
import {
  buildCustomerReplyNotificationEmail,
  sanitizeInquiryForCustomer,
} from "../src/lib/inquiry-store";
import { isPotentialAutoReplyOrLoop } from "../src/lib/mailer";
import {
  getSysadminPlanLabel,
  normalizeSysadminPlanCode,
  SYSADMIN_PLAN_OPTIONS,
} from "../src/lib/sysadmin-plans";
import {
  classifyAuditLogCategory,
  filterAuditLogs,
  formatAuditLogsCsv,
} from "../src/lib/audit-log-export";
import {
  calculateTenantFileLimit,
  CANONICAL_PLAN_SPECS,
  isSessionRevokedForUser,
  isUserSuspendedInTenant,
  resolveEffectiveAppRole,
  resolveEffectivePlanEntitlements,
  resolveProjectAllocatedFileLimit,
  resolveUserAllocatedFileLimit,
} from "../src/lib/plan-entitlements";
import { evaluateFileCreationQuota, type EffectiveQuotaSummary } from "../src/lib/quota";
import { resolveProjectAccess } from "../src/lib/projects-access";
import {
  FONT_SIZE_OPTIONS,
  normalizeFontSizePercent,
} from "../src/lib/font-size";
import {
  applyDeviceSettingChange,
  applyDeviceSettingLinkToggle,
  createDefaultDeviceSettings,
  normalizeUserDeviceSettings,
} from "../src/lib/device-settings";
import {
  computeModelSetMetrics,
  reconcileExcludedDrawingIds,
  resolveLinkedDrawingIds,
} from "../src/lib/model-set-helper";
import {
  appendUniqueLibraryTemplates,
  buildLibraryTemplateFromPart,
  buildNextUniquePartLabel,
  cloneLibraryPartForModel,
  groupPartsByDrawing,
  parseModelSetPartsPayload,
  resolveModelDrawingViews,
  serializeModelSetPartsPayload,
} from "../src/lib/cad/model-parts-isolation";
import {
  buildClashCheckHistoryUrl,
  parseClashCheckHistorySearch,
} from "../src/lib/clash-history-url";
import {
  dist2D,
  getEntityBoundingBox,
  getPolygonVertices,
  hitTestEntity,
  isAngleWithinArcSweep,
  pickEntityFromIndex,
  projectPointToSegment,
} from "../src/lib/cad/geometry";
import {
  applyChamferBetweenLines,
  applyFilletBetweenLines,
  computeArcStartCenterEnd,
  computeArcStartEndRadius,
  computeArcThreePoints,
  computeCircleTangentTangentRadius,
  computeCircleThreePoints,
  computeCircleThreeTangents,
  computeCircleTwoPoints,
  computeRotatedRectPoints,
  createOffsetEntity,
  createPolarArray,
  createRectangularArray,
  explodeEntities,
  extendLineEntityAtClick,
  joinEntitiesToPolylines,
  mirrorEntityAcrossAxis,
  trimLineEntityAtClick,
} from "../src/lib/cad/operations";
import {
  CAD_TOOL_DEFINITIONS,
  CAD_TOOLBAR_CATEGORY_GROUPS,
  getToolbarCategoryForTool,
  resolveCommandAlias,
} from "../src/lib/cad/tools-catalog";
import { CadSpatialIndex } from "../src/lib/cad/spatial-index";
import { parseImportedCadBuffer } from "../src/lib/cad/jww-dxf";
import type { CadDocument, CadEntity, LineEntity, TextEntity } from "../src/lib/cad/types";

function makeDoc(entities: CadEntity[]): CadDocument {
  return {
    version: 1,
    paperSize: "A3",
    orientation: "landscape",
    scale: "1:100",
    units: "mm",
    layers: [
      {
        id: "layer-1",
        name: "01_設計",
        color: "#ffffff",
        visible: true,
        locked: false,
        lineWidth: 1,
        lineStyle: "solid",
      },
    ],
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

function makePlanPart(
  id: string,
  sourceDrawingId: string,
  label: string,
  discipline: DrawingDiscipline,
  placed: boolean,
  elevationMm = 0,
  extrusionHeightMm = 500
): DrawingViewDefinition {
  return {
    id,
    label,
    sourceDrawingId,
    kind: "plan",
    discipline,
    cropBounds: { x: -2000, y: -2000, width: 8000, height: 8000 },
    scale: {
      scaleDenominator: 100,
      sourceSheetScaleDenominator: 100,
      calibrationFactor: 1,
      calibrationMode: "scale",
    },
    entityFilter: {
      ...DEFAULT_VIEW_ENTITY_FILTER,
      excludedLayerIds: [],
      excludedColors: [],
      excludedLineStyles: [],
    },
    planAnchor: {
      x: 0,
      y: 0,
      gridLabelX: "X1",
      gridLabelY: "Y1",
      elevationMm,
      extrusionHeightMm,
    },
    ...(placed ? { canvasPosition: { x: 420, y: 260, order: 1 } } : {}),
  };
}

function makeDrawing(
  id: string,
  title: string,
  discipline: DrawingDiscipline,
  entities: CadEntity[],
  drawingViews?: DrawingViewDefinition[]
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
    baseElevationMm: 0,
    extrusionHeightMm: 2800,
    originX: 0,
    originY: 0,
    drawingViews,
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

// 2. Blue interpolated segments & non-orthogonal angle detection unit tests
{
  const colInf = generateInterpolatedSegments2D([
    { id: "w1", x1: 0, y1: 0, x2: 1000, y2: 0 },
    { id: "w2", x1: 1400, y1: 0, x2: 2400, y2: 0 },
  ]);
  assert.equal(colInf.length, 1);
  assert.equal(colInf[0].isInterpolated, true);
  assert.equal(colInf[0].source, "inferred");
  assert.equal(colInf[0].interpolationReason, "collinear_gap");

  const cornerInf = generateInterpolatedSegments2D([
    { id: "c1", x1: 0, y1: 0, x2: 1000, y2: 0 },
    { id: "c2", x1: 1200, y1: 200, x2: 1200, y2: 1200 },
  ]);
  assert.equal(cornerInf.length, 2);
  assert.ok(cornerInf.every((s) => s.interpolationReason === "corner_gap"));

  const closedRect = [
    { id: "r1", x1: 0, y1: 0, x2: 3000, y2: 0 },
    { id: "r2", x1: 3000, y1: 0, x2: 3000, y2: 2000 },
    { id: "r3", x1: 3000, y1: 2000, x2: 0, y2: 2000 },
    { id: "r4", x1: 0, y1: 2000, x2: 0, y2: 0 },
  ];
  assert.equal(generateInterpolatedSegments2D(closedRect).length, 0);
  assert.equal(
    detectNonOrthogonalJunctions2D(closedRect, {
      drawingId: "d1",
      drawingTitle: "矩形",
      discipline: "ARCHITECTURAL",
      z: 2800,
    }).length,
    0
  );

  const rad30 = (30 * Math.PI) / 180;
  const rad120 = (120 * Math.PI) / 180;
  assert.equal(
    detectNonOrthogonalJunctions2D(
      [
        { id: "a", x1: 0, y1: 0, x2: Math.cos(rad30) * 1000, y2: Math.sin(rad30) * 1000 },
        { id: "b", x1: 0, y1: 0, x2: Math.cos(rad120) * 1000, y2: Math.sin(rad120) * 1000 },
      ],
      { drawingId: "d", drawingTitle: "回転直交", discipline: "ARCHITECTURAL", z: 0 }
    ).length,
    0
  );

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
}

// 3. STRICT PART-ONLY 3D RULE: 0 parts or 0 placed parts MUST produce ZERO 3D primitives, ZERO interpolated lines, ZERO non-ortho annotations, ZERO clashes
{
  const rawEntitiesA = [
    makeLine("s1", 0, 0, 1000, 0),
    makeLine("s2", 1400, 0, 3000, 0),
    makeLine(
      "s3",
      3000,
      0,
      3000 + Math.cos((135 * Math.PI) / 180) * 1000,
      Math.sin((135 * Math.PI) / 180) * 1000
    ),
  ];
  const rawEntitiesB = [makeLine("m1", 500, -500, 500, 500)];

  // Case A: 0 modelParts (no drawingViews)
  const noPartsA = makeDrawing("struct-0", "構造図（パーツ未切出）", "STRUCTURAL", rawEntitiesA, []);
  const noPartsB = makeDrawing("mech-0", "設備図（パーツ未切出）", "MECHANICAL", rawEntitiesB);
  const emptyScene = build25DScene([noPartsA, noPartsB], ALL_DISC, new Set());
  assert.equal(emptyScene.boxes.length, 0, "0 parts must produce 0 3D boxes");
  assert.equal(emptyScene.verticalPlanes.length, 0, "0 parts must produce 0 vertical planes");
  assert.equal(emptyScene.stats.interpolatedCount, 0, "0 parts must produce 0 blue interpolated lines");
  assert.equal(emptyScene.nonOrthoAnnotations.length, 0, "0 parts must produce 0 non-ortho annotations");
  assert.equal(detectModelClashes(emptyScene).length, 0, "0 parts must produce 0 clashes");

  // Case B: modelParts exist, but 0 are placed on layout canvas
  const unplacedPartA = makePlanPart("vp-a", "struct-u", "構造伏図", "STRUCTURAL", false);
  const unplacedPartB = makePlanPart("vp-b", "mech-u", "設備伏図", "MECHANICAL", false);
  assert.equal(isModelPartPlaced(unplacedPartA), false);
  const unplacedScene = build25DScene(
    [
      makeDrawing("struct-u", "構造図", "STRUCTURAL", rawEntitiesA, [unplacedPartA]),
      makeDrawing("mech-u", "設備図", "MECHANICAL", rawEntitiesB, [unplacedPartB]),
    ],
    ALL_DISC,
    new Set()
  );
  assert.equal(unplacedScene.stats.totalPartCount, 2);
  assert.equal(unplacedScene.stats.placedPartCount, 0);
  assert.equal(unplacedScene.boxes.length, 0, "unplaced parts must produce 0 3D boxes");
  assert.equal(unplacedScene.stats.interpolatedCount, 0);
  assert.equal(unplacedScene.nonOrthoAnnotations.length, 0);
  assert.equal(detectModelClashes(unplacedScene).length, 0);

  // Case C1: Plan-only placed parts WITHOUT any connected section MUST NOT extrude 3D boxes or emit 角度確認 warnings
  const planOnlyPartA = makePlanPart("vp-pa-only", "struct-1", "構造梁パーツ", "STRUCTURAL", true, 0, 600);
  const planOnlyDrawing = makeDrawing("struct-1", "構造梁", "STRUCTURAL", rawEntitiesA, [planOnlyPartA]);
  const planOnlyScene = build25DScene([planOnlyDrawing], ALL_DISC, new Set());
  assert.equal(planOnlyScene.boxes.length, 0, "plan-only part without section must NOT extrude fake 3D boxes");
  assert.ok((planOnlyScene.groundLines?.length || 0) >= 3, "plan-only part must stay flat in groundLines at z=0");
  assert.ok(
    (planOnlyScene.groundLines || []).every((gl) => gl.a.z === 0 && gl.b.z === 0),
    "groundLines must be strictly flat at z=0"
  );
  assert.equal(planOnlyScene.nonOrthoAnnotations.length, 0, "plan-only part must NOT emit 角度確認 warnings");

  // Case C2: Placed modelParts WITH a connected section generate height-confirmed 3D boxes, blue inferred lines, non-ortho notes, and real clashes (excluding inferred gaps)
  const placedPartA: DrawingViewDefinition = {
    ...makePlanPart("vp-pa", "struct-1", "構造梁パーツ", "STRUCTURAL", true, 0, 600),
    savedGridLines: [
      { id: "g-pa-x1", orientation: "vertical", posOnAxis: 2000, x1: 2000, y1: 0, x2: 2000, y2: 8000, midX: 2000, midY: 4000, label: "X1" },
      { id: "g-pa-x2", orientation: "vertical", posOnAxis: 6000, x1: 6000, y1: 0, x2: 6000, y2: 8000, midX: 6000, midY: 4000, label: "X2" },
    ],
  };
  const placedPartB: DrawingViewDefinition = {
    ...makePlanPart("vp-pb", "mech-1", "ダクトパーツ", "MECHANICAL", true, 0, 400),
    savedGridLines: [
      { id: "g-pb-x1", orientation: "vertical", posOnAxis: 2000, x1: 2000, y1: 0, x2: 2000, y2: 8000, midX: 2000, midY: 4000, label: "X1" },
      { id: "g-pb-x2", orientation: "vertical", posOnAxis: 6000, x1: 6000, y1: 0, x2: 6000, y2: 8000, midX: 6000, midY: 4000, label: "X2" },
    ],
  };
  const confirmSecA: DrawingViewDefinition = {
    id: "vp-sec-a",
    label: "構造断面X1-X2",
    sourceDrawingId: "sec-1",
    kind: "section",
    discipline: "STRUCTURAL",
    cropBounds: { x: 0, y: -500, width: 4000, height: 1500 },
    scale: { scaleDenominator: 100, sourceSheetScaleDenominator: 100, calibrationFactor: 1, calibrationMode: "scale" },
    canvasPosition: { x: 420, y: 500, order: 2 },
    sectionAnchor: { x: 0, y: 0, gridLabel: "X1", levelLabel: "GL", elevationMm: 0, orientationAxis: "X", planeOffsetMm: 0 },
    savedGridLines: [
      { id: "gs-a-1", orientation: "vertical", posOnAxis: 0, x1: 0, y1: 0, x2: 0, y2: 1500, midX: 0, midY: 750, label: "X1" },
      { id: "gs-a-2", orientation: "vertical", posOnAxis: 4000, x1: 4000, y1: 0, x2: 4000, y2: 1500, midX: 4000, midY: 750, label: "X2" },
    ],
    gridConnections: [
      { id: "c-a1", fromViewId: "vp-pa", fromGridId: "g-pa-x1", toViewId: "vp-sec-a", toGridId: "gs-a-1" },
      { id: "c-a2", fromViewId: "vp-pa", fromGridId: "g-pa-x2", toViewId: "vp-sec-a", toGridId: "gs-a-2" },
    ],
  };
  const confirmSecB: DrawingViewDefinition = {
    ...confirmSecA,
    id: "vp-sec-b",
    label: "設備断面X1-X2",
    sourceDrawingId: "sec-2",
    discipline: "MECHANICAL",
    gridConnections: [
      { id: "c-b1", fromViewId: "vp-pb", fromGridId: "g-pb-x1", toViewId: "vp-sec-b", toGridId: "gs-a-1" },
      { id: "c-b2", fromViewId: "vp-pb", fromGridId: "g-pb-x2", toViewId: "vp-sec-b", toGridId: "gs-a-2" },
    ],
  };
  assert.equal(isModelPartPlaced(placedPartA), true);

  const sheetMarginMarks = [
    makeLine("sheet-bl", -5000, -5000, -4500, -5000),
    makeLine("sheet-tr", 9000, 9000, 9500, 9000),
  ];
  const structDrawing = makeDrawing(
    "struct-1",
    "構造梁",
    "STRUCTURAL",
    [...rawEntitiesA, ...sheetMarginMarks],
    [placedPartA]
  );
  const mechDrawing = makeDrawing(
    "mech-1",
    "空調ダクト",
    "MECHANICAL",
    [
      makeLine("m-real", 500, -500, 500, 500),
      makeLine("m-gap-only", 1200, -500, 1200, 500),
      ...sheetMarginMarks,
    ],
    [placedPartB]
  );
  const secEntities = [
    makeLine("sec-bot", 0, -500, 4000, -500),
    makeLine("sec-top", 0, 600, 4000, 600),
  ];
  const secDrawingA = makeDrawing("sec-1", "構造断面", "STRUCTURAL", secEntities, [confirmSecA]);
  const secDrawingB = makeDrawing("sec-2", "設備断面", "MECHANICAL", secEntities, [confirmSecB]);

  const activeScene = build25DScene([structDrawing, mechDrawing, secDrawingA, secDrawingB], ALL_DISC, new Set());
  assert.equal(activeScene.stats.placedPartCount, 4);
  const inferredBoxes = activeScene.boxes.filter((b) => b.isInterpolated);
  assert.ok(inferredBoxes.length >= 1, "height-confirmed placed parts should emit blue interpolated boxes");
  assert.ok(
    inferredBoxes.every((b) => b.color === INTERPOLATED_LINE_COLOR && b.source === "inferred")
  );
  assert.equal(activeScene.stats.interpolatedCount, inferredBoxes.length);
  assert.ok(activeScene.nonOrthoAnnotations.length >= 1, "height-confirmed placed parts should emit non-ortho annotations");

  const clashes = detectModelClashes(activeScene);
  assert.equal(clashes.length, 1, "only real beam x duct should clash; blue inferred gap must NOT clash");
  assert.ok(Math.abs(clashes[0].x - 500) < 200);
}

// 4. History API URL builder & parser (Tier 1 <-> Tier 2 <-> Tier 3)
{
  const u1 = buildClashCheckHistoryUrl({ modelId: "mdl_123", view: "models" });
  assert.equal(u1, "/clash-check?modelId=mdl_123");
  assert.deepEqual(parseClashCheckHistorySearch("?modelId=mdl_123"), {
    modelId: "mdl_123",
    view: "models",
    tier: "models",
    drawingId: null,
  });

  const u2 = buildClashCheckHistoryUrl({ modelId: "mdl_123", view: "layout" });
  assert.equal(u2, "/clash-check?modelId=mdl_123&view=layout");
  assert.deepEqual(parseClashCheckHistorySearch("?modelId=mdl_123&view=layout"), {
    modelId: "mdl_123",
    view: "layout",
    tier: "builder",
    drawingId: null,
  });

  const u3 = buildClashCheckHistoryUrl({
    modelId: "mdl_123",
    view: "parts",
    drawingId: "drw_456",
  });
  assert.equal(u3, "/clash-check?modelId=mdl_123&view=parts&drawingId=drw_456");
  assert.deepEqual(
    parseClashCheckHistorySearch("?modelId=mdl_123&view=parts&drawingId=drw_456"),
    {
      modelId: "mdl_123",
      view: "parts",
      tier: "builder",
      drawingId: "drw_456",
    }
  );
}

// 5. Auto-exclusion retired (manual layer toggle only) & 5-step font size persistence
{
  const mixedDoc = {
    ...makeDoc([
      // Normal design line
      makeLine("ent-design", 100, 100, 2000, 100),
      // Cyan line (previously auto-classified as dimension and dropped)
      {
        id: "ent-cyan",
        type: "line",
        layerId: "layer-1",
        color: "#00ffff",
        lineWidth: 1,
        lineStyle: "solid",
        p1: { x: 100, y: 300 },
        p2: { x: 2000, y: 300 },
      },
      // Dimension entity (previously auto-dropped)
      {
        id: "ent-dim",
        type: "dimension",
        layerId: "layer-1",
        color: "#ffffff",
        lineWidth: 1,
        lineStyle: "solid",
        p1: { x: 100, y: 500 },
        p2: { x: 1500, y: 500 },
        text: "1400",
        offset: 100,
      },
      // Hatch-named layer line (must stay INCLUDED until manually excluded)
      {
        id: "ent-hatch-layer",
        type: "line",
        layerId: "layer-hatch",
        color: "#ffffff",
        lineWidth: 1,
        lineStyle: "solid",
        p1: { x: 200, y: 200 },
        p2: { x: 800, y: 800 },
      },
    ] as CadEntity[]),
    layers: [
      {
        id: "layer-1",
        name: "01_設計",
        color: "#ffffff",
        visible: true,
        locked: false,
        lineWidth: 1,
        lineStyle: "solid",
      },
      {
        id: "layer-hatch",
        name: "02_ハッチング",
        color: "#94a3b8",
        visible: true,
        locked: false,
        lineWidth: 1,
        lineStyle: "solid",
      },
    ],
  } as unknown as CadDocument;

  // Even when a legacy saved filter has include* = false, auto-exclusion must NOT drop elements
  const legacyFalseFilter = {
    ...DEFAULT_VIEW_ENTITY_FILTER,
    includeDimensions: false,
    includeHatching: false,
    includeSheetFrame: false,
    includeSymbolBoxes: false,
    includeCrossDiags: false,
    excludedLayerIds: [],
    excludedColors: [],
    excludedLineStyles: [],
  };

  const bounds = { x: 0, y: 0, width: 4000, height: 4000 };
  const extractedAll = extractCroppedSegmentsAndCircles(mixedDoc, bounds, {
    filter: legacyFalseFilter,
  });
  const extractedIds = new Set(extractedAll.segments.map((s) => s.id));
  assert.ok(extractedIds.has("ent-design"));
  assert.ok(extractedIds.has("ent-cyan"), "cyan line must NOT be auto-excluded");
  assert.ok(extractedIds.has("ent-dim"), "dimension entity must NOT be auto-excluded");
  assert.ok(extractedIds.has("ent-hatch-layer"), "hatch layer must NOT be auto-excluded");

  // Manual layer exclusion DOES exclude only that layer
  const extractedNoHatch = extractCroppedSegmentsAndCircles(mixedDoc, bounds, {
    filter: { ...legacyFalseFilter, excludedLayerIds: ["layer-hatch"] },
  });
  const noHatchIds = new Set(extractedNoHatch.segments.map((s) => s.id));
  assert.ok(noHatchIds.has("ent-design"));
  assert.ok(noHatchIds.has("ent-cyan"));
  assert.ok(noHatchIds.has("ent-dim"));
  assert.ok(!noHatchIds.has("ent-hatch-layer"), "manually excluded layer must be excluded");

  const partView: DrawingViewDefinition = {
    ...makePlanPart("vp-auto-off", "d-auto-off", "テストパーツ", "STRUCTURAL", true),
    cropBounds: bounds,
    entityFilter: legacyFalseFilter,
  };
  const preGeo = extractPreModelViewGeometry(mixedDoc, partView);
  const preAllIds = new Set(preGeo.designSegments.map((s) => s.entityId));
  assert.ok(preAllIds.has("ent-cyan"));
  assert.ok(preAllIds.has("ent-dim"));
  assert.ok(preAllIds.has("ent-hatch-layer"));
  assert.ok(
    preGeo.designSegments.every((s) => !s.excluded),
    "premodel segments must NOT be auto-excluded"
  );

  // 5-step font size helper & DB settings round-trip
  assert.deepEqual(
    FONT_SIZE_OPTIONS.map((o) => o.percent),
    [100, 108, 116, 125, 135]
  );
  assert.equal(FONT_SIZE_OPTIONS[0].percent, 100);
  assert.equal(normalizeFontSizePercent("116"), 116);
  assert.equal(normalizeFontSizePercent(135), 135);
  assert.equal(normalizeFontSizePercent(999), 100);
  assert.equal(normalizeFontSizePercent(undefined), 100);
  const normalizedSettings = normalizeUserDeviceSettings({ fontSizePercent: 125 });
  assert.equal(normalizedSettings.fontSizePercent, 125);
}

// 6. Unified grid line data source, X2 ID stability, excluded circle/text dimming & restore sync
{
  const gridDoc = {
    ...makeDoc([
      // X1, X2 vertical center lines (multi-entity for X2 to verify full cluster sync)
      { id: "jww-ent-x1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 1000, y: 0 }, p2: { x: 1000, y: 6000 } },
      { id: "jww-ent-x1-text", type: "text", layerId: "layer-grid", color: "#00ffff", position: { x: 1000, y: -200 }, text: "X1", fontSize: 180 },
      { id: "jww-ent-x2a", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 4000, y: 0 }, p2: { x: 4000, y: 3000 } },
      { id: "jww-ent-x2b", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 4000, y: 3000 }, p2: { x: 4000, y: 6000 } },
      { id: "jww-ent-x2-text", type: "text", layerId: "layer-grid", color: "#00ffff", position: { x: 4000, y: -200 }, text: "X2", fontSize: 180 },
      // Y1, Y2 horizontal center lines
      { id: "jww-ent-y1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 1000 }, p2: { x: 6000, y: 1000 } },
      { id: "jww-ent-y1-text", type: "text", layerId: "layer-grid", color: "#00ffff", position: { x: -200, y: 1000 }, text: "Y1", fontSize: 180 },
      { id: "jww-ent-y2", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 4000 }, p2: { x: 6000, y: 4000 } },
      // Round label circle + text near Y2 endpoint
      { id: "jww-ent-y2-circle", type: "circle", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "solid", center: { x: -200, y: 4000 }, radius: 180 },
      { id: "jww-ent-y2-text", type: "text", layerId: "layer-grid", color: "#00ffff", position: { x: -200, y: 4000 }, text: "Y2", fontSize: 180 },
      // Non-grid design line
      { id: "jww-ent-wall", type: "line", layerId: "layer-1", color: "#ffffff", lineWidth: 2, lineStyle: "solid", p1: { x: 1000, y: 1000 }, p2: { x: 4000, y: 1000 } },
    ] as CadEntity[]),
    layers: [
      { id: "layer-1", name: "01_設計", color: "#ffffff", visible: true, locked: false, lineWidth: 1, lineStyle: "solid" },
      { id: "layer-grid", name: "02_通り芯", color: "#00ffff", visible: true, locked: false, lineWidth: 1, lineStyle: "center" },
    ],
  } as unknown as CadDocument;

  const baseView: DrawingViewDefinition = {
    ...makePlanPart("vp-grid-sync", "d-grid", "通り芯テスト", "GROUND", true),
    cropBounds: { x: -500, y: -500, width: 7000, height: 7000 },
  };

  const g0 = extractPreModelViewGeometry(gridDoc, baseView);
  assert.equal(g0.allGridLines.length, 4);
  assert.equal(g0.gridLines.length, 4);
  assert.deepEqual(
    g0.gridLines.map((g) => g.label),
    ["X1", "X2", "Y1", "Y2"]
  );
  const x2Before = g0.allGridLines.find((g) => g.label === "X2")!;
  assert.equal(x2Before.id, "grid-v-1");
  assert.deepEqual(
    new Set(x2Before.sourceEntityIds),
    new Set(["jww-ent-x2a", "jww-ent-x2b"])
  );

  // Exclude X2 by clicking one of its source entities -> entire X2 cluster excluded, IDs stay stable
  const afterEx = toggleGridEntityInView(baseView, "jww-ent-x2a", "gridAxis", g0.allGridLines);
  assert.equal(afterEx.action, "excluded");
  const g1 = extractPreModelViewGeometry(gridDoc, afterEx.nextView);
  assert.equal(g1.allGridLines.length, 4, "allGridLines must keep stable count & IDs");
  assert.equal(g1.gridLines.length, 3, "active gridLines must drop X2");
  assert.deepEqual(
    g1.gridLines.map((g) => g.label),
    ["X1", "Y1", "Y2"]
  );
  const x2Excluded = g1.allGridLines.find((g) => g.id === "grid-v-1")!;
  assert.equal(x2Excluded.excluded, true);

  // Restore X2 -> BOTH grid-v-1 AND jww-ent-x2a/x2b must be cleared from gridExcludedIds
  const restoredView = restoreGridLineInView(afterEx.nextView, x2Excluded);
  assert.equal(restoredView.gridExcludedIds, undefined);
  const g2 = extractPreModelViewGeometry(gridDoc, restoredView);
  assert.equal(g2.gridLines.length, 4);
  assert.ok(g2.gridLines.some((g) => g.id === "grid-v-1" && g.label === "X2"));

  // Legacy data: only raw entity ID "jww-ent-y2" in gridExcludedIds
  const legacyExView: DrawingViewDefinition = {
    ...baseView,
    gridExcludedIds: ["jww-ent-y2"],
  };
  const gLegacy = extractPreModelViewGeometry(gridDoc, legacyExView);
  const y2Legacy = gLegacy.allGridLines.find((g) => g.label === "Y2")!;
  assert.equal(isGridLineExcluded(y2Legacy, new Set(legacyExView.gridExcludedIds)), true);
  assert.equal(y2Legacy.excluded, true);
  assert.equal(gLegacy.gridLines.length, 3);

  const sets = resolveGridTabEntitySets(gridDoc, legacyExView, gLegacy.allGridLines);
  assert.ok(sets.excludedGridEntityIds.has("jww-ent-y2"), "excluded grid line must be in excludedGridEntityIds");
  assert.ok(sets.excludedGridEntityIds.has("jww-ent-y2-circle"), "circle label near excluded grid must be dimmed/hidden");
  assert.ok(sets.excludedGridTextIds.has("jww-ent-y2-text"), "text label near excluded grid must be dimmed/hidden");
  assert.ok(!sets.activeGridEntityIds.has("jww-ent-y2"), "excluded grid line must NOT stay cyan active");
  assert.ok(sets.activeGridEntityIds.has("jww-ent-x1"), "active grid X1 must remain cyan active");

  // Restore all clears both grid-* and raw entity IDs
  const exMulti = excludeGridLinesFromView(baseView, [x2Before, y2Legacy]);
  const cleared = restoreAllGridLinesInView(exMulti, gLegacy.allGridLines);
  assert.equal(cleared.gridExcludedIds, undefined);
  assert.equal(extractPreModelViewGeometry(gridDoc, cleared).gridLines.length, 4);
}

// 7. Starred grid persistence, top-pinned sorting, bulk exclude non-starred, and card re-edit reopen
{
  const gridDoc = {
    ...makeDoc([
      { id: "g-x1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 1000, y: 0 }, p2: { x: 1000, y: 5000 } },
      { id: "g-x1-t", type: "text", layerId: "layer-grid", color: "#00ffff", position: { x: 1000, y: -150 }, text: "X1", fontSize: 180 },
      { id: "g-x2", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 3000, y: 0 }, p2: { x: 3000, y: 5000 } },
      { id: "g-x2-t", type: "text", layerId: "layer-grid", color: "#00ffff", position: { x: 3000, y: -150 }, text: "X2", fontSize: 180 },
      { id: "g-y1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 1000 }, p2: { x: 5000, y: 1000 } },
      { id: "g-y1-t", type: "text", layerId: "layer-grid", color: "#00ffff", position: { x: -150, y: 1000 }, text: "Y1", fontSize: 180 },
      { id: "g-y2", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 3000 }, p2: { x: 5000, y: 3000 } },
      { id: "g-y2-t", type: "text", layerId: "layer-grid", color: "#00ffff", position: { x: -150, y: 3000 }, text: "Y2", fontSize: 180 },
    ] as CadEntity[]),
    layers: [
      { id: "layer-grid", name: "通り芯", color: "#00ffff", visible: true, locked: false, lineWidth: 1, lineStyle: "center" },
    ],
  } as unknown as CadDocument;

  const baseView: DrawingViewDefinition = {
    ...makePlanPart("vp-star", "d-star", "★検証", "GROUND", true),
    cropBounds: { x: -500, y: -500, width: 6000, height: 6000 },
    partStatus: "done",
  };

  // No stars yet: bulk exclude must be a no-op
  const initialGeo = extractPreModelViewGeometry(gridDoc, baseView);
  const noopRes = excludeNonStarredGridLinesFromView(baseView, initialGeo.gridLines);
  assert.equal(noopRes.excludedCount, 0);

  // Star X2 (grid-v-1) and Y2 (grid-h-1) and persist via normalizeDrawingViews
  let starredView = toggleStarredGridInView(baseView, "grid-v-1");
  starredView = toggleStarredGridInView(starredView, "grid-h-1");
  const persisted = normalizeDrawingViews([starredView], "d-star", "1:100")[0];
  assert.deepEqual(persisted.starredGridIds, ["grid-v-1", "grid-h-1"]);

  // Verify starred flag & top-pinned natural sort
  const geoStarred = extractPreModelViewGeometry(gridDoc, persisted);
  const sorted = sortGridLinesWithStarredFirst(geoStarred.gridLines);
  assert.deepEqual(
    sorted.map((g) => g.label),
    ["X2", "Y2", "X1", "Y1"]
  );
  assert.equal(sorted[0].starred, true);
  assert.equal(sorted[1].starred, true);
  assert.equal(sorted[2].starred, false);
  assert.equal(sorted[3].starred, false);

  // Bulk exclude non-starred leaves only X2 & Y2
  const bulk = excludeNonStarredGridLinesFromView(persisted, geoStarred.gridLines);
  assert.equal(bulk.excludedCount, 2);
  const geoAfterBulk = extractPreModelViewGeometry(gridDoc, bulk.nextView);
  assert.deepEqual(
    geoAfterBulk.gridLines.map((g) => g.label),
    ["X2", "Y2"]
  );

  // Restore all restores all 4 lines
  const restoredAll = restoreAllGridLinesInView(bulk.nextView, geoAfterBulk.allGridLines);
  assert.equal(extractPreModelViewGeometry(gridDoc, restoredAll).gridLines.length, 4);

  // Left card "編集" re-opens done part back to selecting status
  const reopened = reopenPartForReediting(persisted);
  assert.equal(reopened.partStatus, "selecting");
}

// 8. Reverse lookup by sourceEntityIds -> gridId matches sorted rows & star toggle (no index drift)
{
  const manyGridDoc = {
    ...makeDoc([
      { id: "ent-x1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 1000, y: 0 }, p2: { x: 1000, y: 5000 } },
      { id: "ent-x1-t", type: "text", layerId: "layer-grid", color: "#00ffff", position: { x: 1000, y: -150 }, text: "X1", fontSize: 180 },
      { id: "ent-x2", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 2000, y: 0 }, p2: { x: 2000, y: 5000 } },
      { id: "ent-x2-t", type: "text", layerId: "layer-grid", color: "#00ffff", position: { x: 2000, y: -150 }, text: "X2", fontSize: 180 },
      { id: "ent-x3", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 3000, y: 0 }, p2: { x: 3000, y: 5000 } },
      { id: "ent-x3-t", type: "text", layerId: "layer-grid", color: "#00ffff", position: { x: 3000, y: -150 }, text: "X3", fontSize: 180 },
      { id: "ent-x4", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 4000, y: 0 }, p2: { x: 4000, y: 5000 } },
      { id: "ent-x4-t", type: "text", layerId: "layer-grid", color: "#00ffff", position: { x: 4000, y: -150 }, text: "X4", fontSize: 180 },
      { id: "ent-x5", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 5000, y: 0 }, p2: { x: 5000, y: 5000 } },
      { id: "ent-x5-t", type: "text", layerId: "layer-grid", color: "#00ffff", position: { x: 5000, y: -150 }, text: "X5", fontSize: 180 },
      { id: "ent-y1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 1000 }, p2: { x: 6000, y: 1000 } },
      { id: "ent-y1-t", type: "text", layerId: "layer-grid", color: "#00ffff", position: { x: -150, y: 1000 }, text: "Y1", fontSize: 180 },
      { id: "ent-y2", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 2500 }, p2: { x: 6000, y: 2500 } },
      { id: "ent-y2-t", type: "text", layerId: "layer-grid", color: "#00ffff", position: { x: -150, y: 2500 }, text: "Y2", fontSize: 180 },
      { id: "ent-y3", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 4000 }, p2: { x: 6000, y: 4000 } },
      { id: "ent-y3-t", type: "text", layerId: "layer-grid", color: "#00ffff", position: { x: -150, y: 4000 }, text: "Y3", fontSize: 180 },
      // Shared polyline covering both X1 (x=1000) and Y1 (y=1000)
      {
        id: "poly-shared",
        type: "polyline",
        layerId: "layer-grid",
        color: "#00ffff",
        lineWidth: 1,
        lineStyle: "center",
        closed: false,
        points: [
          { x: 1000, y: 4000 },
          { x: 1000, y: 1000 },
          { x: 4000, y: 1000 },
        ],
      },
      // Non-grid wall near X5
      { id: "ent-wall", type: "line", layerId: "layer-1", color: "#ffffff", lineWidth: 2, lineStyle: "solid", p1: { x: 4950, y: 500 }, p2: { x: 4950, y: 4500 } },
    ] as CadEntity[]),
    layers: [
      { id: "layer-1", name: "設計", color: "#ffffff", visible: true, locked: false, lineWidth: 1, lineStyle: "solid" },
      { id: "layer-grid", name: "通り芯", color: "#00ffff", visible: true, locked: false, lineWidth: 1, lineStyle: "center" },
    ],
  } as unknown as CadDocument;

  const bounds = { x: -500, y: -500, width: 7000, height: 6000 };
  const view0: DrawingViewDefinition = {
    ...makePlanPart("vp-id-match", "d-id", "ID一致検証", "GROUND", true),
    cropBounds: bounds,
    starredGridIds: ["grid-v-2", "grid-h-1"], // X3 and Y2 starred
  };

  const geo0 = extractPreModelViewGeometry(manyGridDoc, view0);
  const sorted0 = sortGridLinesWithStarredFirst(geo0.gridLines);
  assert.deepEqual(
    sorted0.map((g) => g.label),
    ["X3", "Y2", "X1", "X2", "X4", "X5", "Y1", "Y3"]
  );

  // Clicking ent-x2 must resolve EXACTLY to grid-v-1 (X2), never X5 or another row
  const matchedX2 = findGridLineForEntity(sorted0, "ent-x2");
  assert.ok(matchedX2);
  assert.equal(matchedX2.id, "grid-v-1");
  assert.equal(matchedX2.label, "X2");

  // Toggling star via reverse-looked-up gridId stars ONLY X2 and moves it into the starred top group
  const viewAfterStarX2 = toggleStarredGridInView(view0, matchedX2.id);
  const geo1 = extractPreModelViewGeometry(manyGridDoc, viewAfterStarX2);
  const sorted1 = sortGridLinesWithStarredFirst(geo1.gridLines);
  assert.deepEqual(
    sorted1.map((g) => g.label),
    ["X2", "X3", "Y2", "X1", "X4", "X5", "Y1", "Y3"]
  );
  assert.equal(sorted1.find((g) => g.id === "grid-v-1")?.starred, true);
  assert.equal(sorted1.find((g) => g.id === "grid-v-4")?.starred, false);

  // Non-grid wall near X5 must return null (no accidental highlight on X5)
  assert.equal(findGridLineForEntity(sorted1, "ent-wall"), null);

  // Shared polyline resolves to Y1 or X1 based on click local point
  const pickY1 = findGridLineForEntity(sorted1, "poly-shared", { x: 3500 - bounds.x, y: 1000 - bounds.y });
  const pickX1 = findGridLineForEntity(sorted1, "poly-shared", { x: 1000 - bounds.x, y: 3500 - bounds.y });
  assert.equal(pickY1?.label, "Y1");
  assert.equal(pickX1?.label, "X1");
}

// 9. No proximity merge (distinct X1 vs X5 lines), create new grid from unregistered line, and circle/arc/oblique exclusion
{
  const doc9 = {
    ...makeDoc([
      // Two coincident fragments at x = 1000 (should merge into 1 grid line)
      { id: "x1-a", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 1000, y: 0 }, p2: { x: 1000, y: 2000 } },
      { id: "x1-b", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 1000, y: 2500 }, p2: { x: 1000, y: 5000 } },
      // Nearby parallel line at x = 1080 (80mm offset inside a 10,000mm sheet — previously merged by 1.5%=150mm tol!)
      { id: "x5-near", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 1080, y: 0 }, p2: { x: 1080, y: 5000 } },
      // Unregistered regular design line (not in grid layer)
      { id: "ent-unreg", type: "line", layerId: "layer-1", color: "#ffffff", lineWidth: 1, lineStyle: "solid", p1: { x: 3000, y: 0 }, p2: { x: 3000, y: 4000 } },
      // Large & small circles and arc
      { id: "circ-large", type: "circle", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "solid", center: { x: 1000, y: -250 }, radius: 350 },
      { id: "circ-small", type: "circle", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "solid", center: { x: 1080, y: 2500 }, radius: 15 },
      { id: "arc-1", type: "arc", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "solid", center: { x: 2000, y: 2000 }, radius: 200, startAngle: 0, endAngle: Math.PI },
      // 45-degree oblique line on grid layer
      { id: "oblique-1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 500, y: 500 }, p2: { x: 2500, y: 2500 } },
    ] as CadEntity[]),
    layers: [
      { id: "layer-1", name: "設計", color: "#ffffff", visible: true, locked: false, lineWidth: 1, lineStyle: "solid" },
      { id: "layer-grid", name: "通り芯", color: "#00ffff", visible: true, locked: false, lineWidth: 1, lineStyle: "center" },
    ],
  } as unknown as CadDocument;

  const bounds = { x: -500, y: -800, width: 10000, height: 7000 };
  const view9: DrawingViewDefinition = {
    ...makePlanPart("vp-no-merge", "d9", "非マージ検証", "GROUND", true),
    cropBounds: bounds,
  };

  // Default: oblique lines & circles excluded from grid candidates
  const geoDefault = extractPreModelViewGeometry(doc9, view9);
  assert.equal(geoDefault.allGridLines.length, 2, "x=1000 and x=1080 must stay separate; oblique must be excluded");
  assert.equal(geoDefault.allGridLines[0].id, "grid-v-0");
  assert.deepEqual(new Set(geoDefault.allGridLines[0].sourceEntityIds), new Set(["x1-a", "x1-b"]));
  assert.equal(geoDefault.allGridLines[1].id, "grid-v-1");
  assert.deepEqual(geoDefault.allGridLines[1].sourceEntityIds, ["x5-near"]);
  assert.equal(findGridLineForEntity(geoDefault.allGridLines, "x1-a")?.id, "grid-v-0");
  assert.equal(findGridLineForEntity(geoDefault.allGridLines, "x5-near")?.id, "grid-v-1");

  // Unregistered regular line is null initially, then promoted as its own independent grid-p-*
  assert.equal(findGridLineForEntity(geoDefault.allGridLines, "ent-unreg"), null);
  const created = promoteEntityAsNewGridInView(view9, "ent-unreg");
  assert.equal(created.createdGridId, "grid-p-ent-unreg");
  const geoPromoted = extractPreModelViewGeometry(doc9, created.nextView);
  assert.equal(geoPromoted.gridLines.length, 3);
  const newGrid = geoPromoted.gridLines.find((g) => g.id === "grid-p-ent-unreg");
  assert.ok(newGrid, "promoted line must appear as independent grid-p-* entry");
  assert.equal(geoPromoted.gridLines.find((g) => g.id === "grid-v-0")?.sourceEntityIds?.includes("x1-a"), true);
  assert.equal(geoPromoted.gridLines.find((g) => g.id === "grid-v-1")?.sourceEntityIds?.includes("x5-near"), true);
  // Star works on newly created grid
  const starredNew = toggleStarredGridInView(created.nextView, created.createdGridId);
  assert.equal(
    extractPreModelViewGeometry(doc9, starredNew).gridLines.find((g) => g.id === created.createdGridId)?.starred,
    true
  );

  // Circle, arc, oblique exclusion ON (default)
  const setsOn = resolveGridTabEntitySets(doc9, view9, geoDefault.allGridLines);
  assert.equal(isObliqueEntityInGridTab(doc9.entities.find((e) => e.id === "oblique-1")!), true);
  assert.ok(setsOn.excludedGridEntityIds.has("circ-large"));
  assert.ok(setsOn.excludedGridEntityIds.has("circ-small"));
  assert.ok(setsOn.excludedGridEntityIds.has("arc-1"));
  assert.ok(setsOn.excludedGridEntityIds.has("oblique-1"));
  assert.ok(!setsOn.activeGridEntityIds.has("circ-large"));
  assert.ok(!setsOn.activeGridEntityIds.has("circ-small"));
  assert.ok(!setsOn.activeGridEntityIds.has("arc-1"));
  assert.ok(!setsOn.activeGridEntityIds.has("oblique-1"));

  // Toggle OFF: oblique becomes a candidate and circles/arc/oblique leave excludedByRuleEntityIds
  const geoOff = extractPreModelViewGeometry(doc9, view9, { excludeObliqueGrids: false });
  assert.equal(geoOff.allGridLines.length, 3);
  assert.ok(geoOff.allGridLines.some((g) => g.orientation === "oblique"));
  const setsOff = resolveGridTabEntitySets(doc9, view9, geoOff.allGridLines, {
    excludeGridCircles: false,
    excludeGridObliques: false,
  });
  assert.equal(setsOff.excludedByRuleEntityIds.size, 0);
}

// 10. Initial-only snapshot persistence, exclusion override on manual promotion, and strict initial filtering
{
  // 10a. Snapshot immutability on reopen / drawing edits / toggle
  const doc10Base = {
    ...makeDoc([
      { id: "s10-x1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 1000, y: 0 }, p2: { x: 1000, y: 6000 } },
      { id: "s10-x2", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 4000, y: 0 }, p2: { x: 4000, y: 6000 } },
      { id: "s10-y1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 2000 }, p2: { x: 6000, y: 2000 } },
    ] as CadEntity[]),
    layers: [
      { id: "layer-1", name: "01_設計", color: "#ffffff", visible: true, locked: false, lineWidth: 1, lineStyle: "solid" },
      { id: "layer-grid", name: "02_通り芯", color: "#00ffff", visible: true, locked: false, lineWidth: 1, lineStyle: "center" },
    ],
  } as unknown as CadDocument;

  const bounds10 = { x: -500, y: -500, width: 7000, height: 7000 };
  const freshView10: DrawingViewDefinition = {
    ...makePlanPart("vp-snap-10", "d10", "スナップショット検証", "GROUND", true),
    cropBounds: bounds10,
  };
  const initGeo10 = extractPreModelViewGeometry(doc10Base, freshView10);
  assert.equal(initGeo10.allGridLines.length, 3);
  let snapView = ensureSavedGridSnapshot(freshView10, initGeo10.allGridLines);
  // Star X1 (grid-v-0), exclude X2 (grid-v-1), rename Y1 (grid-h-0) -> A通
  snapView = toggleStarredGridInView(snapView, "grid-v-0");
  const x2Snap = initGeo10.allGridLines.find((g) => g.id === "grid-v-1")!;
  snapView = excludeGridLinesFromView(snapView, [x2Snap]);
  snapView = {
    ...snapView,
    gridLabels: { "grid-h-0": "A通" },
    savedGridLines: snapView.savedGridLines?.map((s) =>
      s.id === "grid-h-0" ? { ...s, label: "A通" } : s
    ),
  };
  const persisted10 = normalizeDrawingViews([snapView], "d10", "1:100")[0];
  assert.ok(Array.isArray(persisted10.savedGridLines));
  assert.equal(persisted10.savedGridLines!.length, 3);

  // Add brand-new center lines & oblique lines to the drawing and re-evaluate with excludeObliqueGrids: false
  const doc10Modified = {
    ...doc10Base,
    entities: [
      ...doc10Base.entities,
      { id: "s10-new-v", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 2500, y: 0 }, p2: { x: 2500, y: 6000 } },
      { id: "s10-new-ob", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 0 }, p2: { x: 5000, y: 5000 } },
    ] as CadEntity[],
  } as unknown as CadDocument;

  const reopenGeo10 = extractPreModelViewGeometry(doc10Modified, persisted10, {
    excludeObliqueGrids: false,
  });
  assert.deepEqual(
    reopenGeo10.allGridLines.map((g) => g.id),
    ["grid-v-0", "grid-v-1", "grid-h-0"],
    "saved snapshot must NEVER auto-add new grids (e.g. G1/X3) on reopen"
  );
  assert.equal(reopenGeo10.allGridLines.find((g) => g.id === "grid-v-0")?.starred, true);
  assert.equal(reopenGeo10.allGridLines.find((g) => g.id === "grid-v-1")?.excluded, true);
  assert.equal(reopenGeo10.allGridLines.find((g) => g.id === "grid-h-0")?.label, "A通");
  assert.equal(reopenGeo10.gridLines.length, 2);

  // Empty snapshot [] MUST stay [] across normalizeDrawingViews and NOT trigger auto-extraction
  const emptySnapView: DrawingViewDefinition = {
    ...freshView10,
    savedGridLines: buildSavedGridLinesSnapshot([]),
  };
  const persistedEmpty = normalizeDrawingViews([emptySnapView], "d10", "1:100")[0];
  assert.deepEqual(persistedEmpty.savedGridLines, []);
  const reopenEmpty = extractPreModelViewGeometry(doc10Modified, persistedEmpty, {
    excludeObliqueGrids: false,
  });
  assert.equal(reopenEmpty.allGridLines.length, 0, "empty savedGridLines must NOT re-run auto-extraction");

  // Crop shift helper keeps existing snapshot entries without re-extracting
  const shifted = shiftSavedGridLinesForCropChange(
    persisted10.savedGridLines!,
    bounds10,
    { x: -1000, y: -500, width: 7000, height: 7000 }
  );
  assert.equal(shifted.length, 3);
  assert.equal(Math.round(shifted[0].x1), Math.round(persisted10.savedGridLines![0].x1 + 500));

  // 10b. Exclusion override when promoting an entity on an excluded layer/color/lineStyle
  const exLayerView: DrawingViewDefinition = {
    ...persisted10,
    entityFilter: {
      ...DEFAULT_VIEW_ENTITY_FILTER,
      excludedLayerIds: ["layer-grid"],
      excludedColors: ["#00ffff"],
      excludedLineStyles: ["center"],
    },
  };
  const promotedEx = promoteEntityAsNewGridInView(exLayerView, "s10-new-v", doc10Modified);
  assert.equal(promotedEx.createdGridId, "grid-p-s10-new-v");
  const geoPromEx = extractPreModelViewGeometry(doc10Modified, promotedEx.nextView);
  const createdExGrid = geoPromEx.allGridLines.find((g) => g.id === "grid-p-s10-new-v");
  assert.ok(createdExGrid, "promoted line on excluded layer must be added to allGridLines");
  assert.equal(createdExGrid.excluded, false, "promoted line must immediately be active (not excluded)");
  assert.ok(geoPromEx.gridLines.some((g) => g.id === "grid-p-s10-new-v"));
  const setsPromEx = resolveGridTabEntitySets(doc10Modified, promotedEx.nextView, geoPromEx.allGridLines);
  assert.ok(setsPromEx.activeGridEntityIds.has("s10-new-v"), "promoted line must be in activeGridEntityIds");
  assert.ok(!setsPromEx.excludedGridEntityIds.has("s10-new-v"), "promoted line must NOT be in excludedGridEntityIds");

  // Exclude and restore the promoted line on the excluded layer -> must become active again
  const exAgain = excludeGridLinesFromView(promotedEx.nextView, [createdExGrid]);
  assert.equal(
    extractPreModelViewGeometry(doc10Modified, exAgain).allGridLines.find((g) => g.id === "grid-p-s10-new-v")?.excluded,
    true
  );
  const restoredProm = restoreGridLineInView(exAgain, createdExGrid);
  const geoRestoredProm = extractPreModelViewGeometry(doc10Modified, restoredProm);
  assert.equal(
    geoRestoredProm.allGridLines.find((g) => g.id === "grid-p-s10-new-v")?.excluded,
    false,
    "restoring a manual grid on an excluded layer must override exclusion again"
  );

  // 10c. Strict initial auto-extraction filtering (first load only)
  const docStrict = {
    ...makeDoc([
      // PASS: long center line on 02_通り芯 layer
      { id: "st-pass-layer", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 1000, y: 0 }, p2: { x: 1000, y: 6000 } },
      // PASS: long center line on 01_設計 layer WITH endpoint label "X3"
      { id: "st-pass-label", type: "line", layerId: "layer-design", color: "#ffffff", lineWidth: 1, lineStyle: "center", p1: { x: 4000, y: 0 }, p2: { x: 4000, y: 6000 } },
      { id: "st-label-txt", type: "text", layerId: "layer-design", color: "#ffffff", position: { x: 4000, y: -200 }, text: "X3", fontSize: 180 },
      // FAIL: long solid line on 02_通り芯 layer
      { id: "st-fail-solid", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "solid", p1: { x: 2000, y: 0 }, p2: { x: 2000, y: 6000 } },
      // FAIL: long dashed line on 02_通り芯 layer
      { id: "st-fail-dashed", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "dashed", p1: { x: 3000, y: 0 }, p2: { x: 3000, y: 6000 } },
      // FAIL: short center line (< 25% of height=7000 => < 1750) on 02_通り芯 layer
      { id: "st-fail-short", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 5000, y: 1000 }, p2: { x: 5000, y: 2000 } },
      // FAIL: long center line on non-grid named layer (03_設備) WITHOUT endpoint label
      { id: "st-fail-mep", type: "line", layerId: "layer-mep", color: "#00ff00", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 3000 }, p2: { x: 6000, y: 3000 } },
      // FAIL: long solid wall line on 01_設計 layer (no fallbackRefFrags)
      { id: "st-fail-wall", type: "line", layerId: "layer-design", color: "#ffffff", lineWidth: 2, lineStyle: "solid", p1: { x: 0, y: 1000 }, p2: { x: 6000, y: 1000 } },
    ] as CadEntity[]),
    layers: [
      { id: "layer-design", name: "01_設計", color: "#ffffff", visible: true, locked: false, lineWidth: 1, lineStyle: "solid" },
      { id: "layer-grid", name: "02_通り芯", color: "#00ffff", visible: true, locked: false, lineWidth: 1, lineStyle: "center" },
      { id: "layer-mep", name: "03_設備", color: "#00ff00", visible: true, locked: false, lineWidth: 1, lineStyle: "solid" },
    ],
  } as unknown as CadDocument;

  const strictView: DrawingViewDefinition = {
    ...makePlanPart("vp-strict-10", "d10-strict", "初回厳格抽出検証", "GROUND", true),
    cropBounds: { x: -500, y: -500, width: 7000, height: 7000 },
  };
  const geoStrict = extractPreModelViewGeometry(docStrict, strictView);
  assert.equal(geoStrict.allGridLines.length, 2, "only chain lines meeting length and layer/label rules should pass");
  assert.deepEqual(
    geoStrict.allGridLines.map((g) => g.sourceEntityIds?.[0]),
    ["st-pass-layer", "st-pass-label"]
  );
  assert.equal(geoStrict.allGridLines[1].label, "X3", "nearby endpoint text must be picked up as label");
}

// 11. Grid label uniqueness (1-to-1 text consumption, distance cap, provisional G1/G2 numbering, saved duplicate detection & dedupe)
{
  // 11a. Distant parallel lines (1,900mm & 4,300mm away) must NEVER steal the single "Y1" label
  const doc11Far = {
    ...makeDoc([
      { id: "f11-y1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 1000 }, p2: { x: 30000, y: 1000 } },
      { id: "f11-y2", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 2900 }, p2: { x: 30000, y: 2900 } },
      { id: "f11-y3", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 5300 }, p2: { x: 30000, y: 5300 } },
      { id: "f11-txt", type: "text", layerId: "layer-grid", color: "#00ffff", position: { x: -200, y: 1000 }, text: "Y1", fontSize: 200 },
    ] as CadEntity[]),
    layers: [
      { id: "layer-grid", name: "02_通り芯", color: "#00ffff", visible: true, locked: false, lineWidth: 1, lineStyle: "center" },
    ],
  } as unknown as CadDocument;

  const view11Far: DrawingViewDefinition = {
    ...makePlanPart("vp-11-far", "d11", "重複解消検証", "GROUND", true),
    cropBounds: { x: -1000, y: -1000, width: 40000, height: 20000 },
  };
  const geo11Far = extractPreModelViewGeometry(doc11Far, view11Far);
  assert.equal(geo11Far.allGridLines.length, 3);
  assert.deepEqual(
    geo11Far.allGridLines.map((g) => g.label),
    ["Y1", "G1", "G2"],
    "single Y1 text must only bind to nearest line; distant 1,900mm/4,300mm lines must get G1/G2"
  );
  assert.equal(findDuplicateActiveGridLabels(geo11Far.gridLines).size, 0);

  // Close parallel lines (both within tolerance of a single "Y1" text): ONLY the closer one consumes "Y1"
  const doc11Close = {
    ...makeDoc([
      { id: "c11-a", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 1000 }, p2: { x: 6000, y: 1000 } },
      { id: "c11-b", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 1300 }, p2: { x: 6000, y: 1300 } },
      { id: "c11-txt", type: "text", layerId: "layer-grid", color: "#00ffff", position: { x: -100, y: 1020 }, text: "Y1", fontSize: 180 },
    ] as CadEntity[]),
    layers: [
      { id: "layer-grid", name: "02_通り芯", color: "#00ffff", visible: true, locked: false, lineWidth: 1, lineStyle: "center" },
    ],
  } as unknown as CadDocument;

  const view11Close: DrawingViewDefinition = {
    ...makePlanPart("vp-11-close", "d11c", "近接1対1検証", "GROUND", true),
    cropBounds: { x: -500, y: -500, width: 7000, height: 4000 },
  };
  const geo11Close = extractPreModelViewGeometry(doc11Close, view11Close);
  assert.deepEqual(
    geo11Close.allGridLines.map((g) => g.label),
    ["Y1", "G1"],
    "only the closest line may consume the Y1 text entity"
  );

  // 11b. Manual promotion (buildPromotedGridLineFromEntity / promoteEntityAsNewGridInView) avoids collisions
  const doc11Prom = {
    ...doc11Close,
    entities: [
      ...doc11Close.entities,
      { id: "p11-unlabeled", type: "line", layerId: "layer-design", color: "#ffffff", lineWidth: 1, lineStyle: "solid", p1: { x: 0, y: 2500 }, p2: { x: 6000, y: 2500 } },
      { id: "p11-collide", type: "gridAxis", layerId: "layer-design", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 3000 }, p2: { x: 6000, y: 3000 }, label: "Y1" },
    ] as CadEntity[],
  } as unknown as CadDocument;

  const snapped11 = ensureSavedGridSnapshot(view11Close, geo11Close.allGridLines);
  const builtUnlabeled = buildPromotedGridLineFromEntity(doc11Prom, snapped11, "p11-unlabeled");
  assert.equal(builtUnlabeled?.label, "G2", "manual promote must allocate next free provisional label G2");
  const prom1 = promoteEntityAsNewGridInView(snapped11, "p11-unlabeled", doc11Prom);
  const prom2 = promoteEntityAsNewGridInView(prom1.nextView, "p11-collide", doc11Prom);
  const geoProm2 = extractPreModelViewGeometry(doc11Prom, prom2.nextView);
  assert.equal(
    geoProm2.gridLines.find((g) => g.id === "grid-p-p11-unlabeled")?.label,
    "G2"
  );
  assert.equal(
    geoProm2.gridLines.find((g) => g.id === "grid-p-p11-collide")?.label,
    "G3",
    "colliding gridAxis raw label Y1 must be bumped to G3"
  );
  assert.equal(findDuplicateActiveGridLabels(geoProm2.gridLines).size, 0);

  // 11c. Saved snapshot duplicate detection & one-click auto-rename (preserving starred)
  const dupSavedView: DrawingViewDefinition = {
    ...view11Close,
    savedGridLines: [
      { id: "dup-1", orientation: "horizontal", posOnAxis: 1000, x1: 0, y1: 1000, x2: 6000, y2: 1000, midX: 3000, midY: 1000, label: "Y1" },
      { id: "dup-2", orientation: "horizontal", posOnAxis: 2000, x1: 0, y1: 2000, x2: 6000, y2: 2000, midX: 3000, midY: 2000, label: "Y1", starred: true },
      { id: "dup-3", orientation: "horizontal", posOnAxis: 3000, x1: 0, y1: 3000, x2: 6000, y2: 3000, midX: 3000, midY: 3000, label: "Y1" },
      { id: "exist-g1", orientation: "vertical", posOnAxis: 500, x1: 500, y1: 0, x2: 500, y2: 3500, midX: 500, midY: 1750, label: "G1" },
    ],
  };
  const geoDup = extractPreModelViewGeometry(doc11Close, dupSavedView);
  const dupMap = findDuplicateActiveGridLabels(geoDup.gridLines);
  assert.equal(dupMap.size, 1);
  assert.equal(dupMap.get("Y1")?.length, 3);

  const deduped = dedupeGridLinesInView(dupSavedView, geoDup.allGridLines);
  assert.equal(deduped.renamedCount, 2);
  const geoDeduped = extractPreModelViewGeometry(doc11Close, deduped.nextView);
  assert.equal(findDuplicateActiveGridLabels(geoDeduped.gridLines).size, 0);
  assert.equal(geoDeduped.gridLines.find((g) => g.id === "dup-2")?.label, "Y1", "starred grid keeps original label");
  assert.equal(geoDeduped.gridLines.find((g) => g.id === "dup-1")?.label, "G2", "must skip existing G1");
  assert.equal(geoDeduped.gridLines.find((g) => g.id === "dup-3")?.label, "G3");
}

// 12. Y1-Y2 90° section rotation & label sync, height-confirmed extrusion / 角度確認 suppression, unified badge endpoints & anti-overlap, dense plan segment budget
{
  // 12a & 12b: Y1-Y2 connected section rotates to Y axis (90°), syncs label to "Y1-Y2 GL=0", and unbacked plan region stays flat at z=0 with 0 角度確認 warnings
  const planView12: DrawingViewDefinition = {
    id: "vp-plan-12",
    label: "基礎伏図",
    sourceDrawingId: "d12-plan",
    kind: "plan",
    discipline: "GROUND",
    cropBounds: { x: 0, y: 0, width: 6000, height: 10000 },
    scale: { scaleDenominator: 100, sourceSheetScaleDenominator: 100, calibrationFactor: 1, calibrationMode: "scale" },
    canvasPosition: { x: 500, y: 200, order: 0 },
    planAnchor: { x: 0, y: 0, gridLabelX: "X1", gridLabelY: "Y1", elevationMm: 0, extrusionHeightMm: 500 },
    savedGridLines: [
      { id: "p12-y1", orientation: "horizontal", posOnAxis: 1000, x1: 0, y1: 1000, x2: 6000, y2: 1000, midX: 3000, midY: 1000, label: "Y1" },
      { id: "p12-y2", orientation: "horizontal", posOnAxis: 5000, x1: 0, y1: 5000, x2: 6000, y2: 5000, midX: 3000, midY: 5000, label: "Y2" },
    ],
  };
  const secView12Y: DrawingViewDefinition = {
    id: "vp-sec-12y",
    label: "基礎断面Y1-Y2",
    sourceDrawingId: "d12-sec",
    kind: "section",
    discipline: "STRUCTURAL",
    cropBounds: { x: 0, y: -600, width: 5000, height: 1400 },
    scale: { scaleDenominator: 100, sourceSheetScaleDenominator: 100, calibrationFactor: 1, calibrationMode: "scale" },
    canvasPosition: { x: 100, y: 200, order: 1 },
    // Intentionally stale default X1 / axis X to verify dynamic override from Y1-Y2 connections
    sectionAnchor: { x: 500, y: 0, gridLabel: "X1", levelLabel: "GL", elevationMm: 0, orientationAxis: "X", planeOffsetMm: 0 },
    savedGridLines: [
      { id: "s12-y1", orientation: "vertical", posOnAxis: 500, x1: 500, y1: 0, x2: 500, y2: 1400, midX: 500, midY: 700, label: "Y1" },
      { id: "s12-y2", orientation: "vertical", posOnAxis: 4500, x1: 4500, y1: 0, x2: 4500, y2: 1400, midX: 4500, midY: 700, label: "Y2" },
    ],
    gridConnections: [
      { id: "c12-y1", fromViewId: "vp-sec-12y", fromGridId: "s12-y1", toViewId: "vp-plan-12", toGridId: "p12-y1" },
      { id: "c12-y2", fromViewId: "vp-sec-12y", fromGridId: "s12-y2", toViewId: "vp-plan-12", toGridId: "p12-y2" },
    ],
  };
  const d12Plan = makeDrawing(
    "d12-plan",
    "基礎伏図",
    "GROUND",
    [
      // Inside Y1..Y2 (1000..5000) -> MUST extrude
      makeLine("p-in-1", 1000, 2500, 4000, 2500),
      // Outside Y1..Y2 (at y=8000, diagonal 45°) -> MUST stay flat at z=0 with 0 角度確認 warnings
      makeLine("p-out-h", 1000, 8000, 3000, 8000),
      makeLine("p-out-diag", 3000, 8000, 4000, 9000),
    ],
    [planView12]
  );
  const d12Sec = makeDrawing(
    "d12-sec",
    "基礎断面Y1-Y2",
    "STRUCTURAL",
    [
      makeLine("s-bot", 500, -500, 4500, -500),
      makeLine("s-top", 500, 200, 4500, 200),
    ],
    [secView12Y]
  );
  const scene12 = build25DScene([d12Plan, d12Sec], ALL_DISC, new Set());
  assert.equal(scene12.verticalPlanes.length, 1);
  const vpY = scene12.verticalPlanes[0];
  assert.equal(vpY.orientationAxis, "Y", "Y1-Y2 connected section MUST rotate 90° along Y axis");
  assert.equal(vpY.floorLabel, "Y1-Y2 GL=0", "floorLabel must match connected grids");
  assert.equal(vpY.anchorLabel, "Y1-Y2 / GL=0", "anchorLabel must match connected grids");
  assert.ok(Math.abs(vpY.minY! - 1000) < 5 && Math.abs(vpY.maxY! - 5000) < 5, "Y plane must align to plan Y1..Y2 world coordinates");
  assert.equal(scene12.boxes.filter((b) => b.source === "drawing").length, 1, "only p-in-1 inside Y1..Y2 must extrude");
  assert.equal(scene12.groundLines?.length, 2, "outside lines p-out-h and p-out-diag must remain flat in groundLines");
  assert.ok(scene12.groundLines!.every((gl) => gl.a.z === 0 && gl.b.z === 0));
  assert.equal(scene12.nonOrthoAnnotations.length, 0, "unbacked plan diagonal line must NOT emit 角度確認 warnings");

  // Also verify X1-X2 connected section stays along X axis (0°) with label "X1-X2 GL=0"
  const planView12X: DrawingViewDefinition = {
    ...planView12,
    id: "vp-plan-12x",
    savedGridLines: [
      { id: "p12-x1", orientation: "vertical", posOnAxis: 1000, x1: 1000, y1: 0, x2: 1000, y2: 6000, midX: 1000, midY: 3000, label: "X1" },
      { id: "p12-x2", orientation: "vertical", posOnAxis: 4000, x1: 4000, y1: 0, x2: 4000, y2: 6000, midX: 4000, midY: 3000, label: "X2" },
    ],
  };
  const secView12X: DrawingViewDefinition = {
    ...secView12Y,
    id: "vp-sec-12x",
    label: "基礎断面X1-X2",
    savedGridLines: [
      { id: "s12-x1", orientation: "vertical", posOnAxis: 500, x1: 500, y1: 0, x2: 500, y2: 1400, midX: 500, midY: 700, label: "X1" },
      { id: "s12-x2", orientation: "vertical", posOnAxis: 3500, x1: 3500, y1: 0, x2: 3500, y2: 1400, midX: 3500, midY: 700, label: "X2" },
    ],
    gridConnections: [
      { id: "c12-x1", fromViewId: "vp-sec-12x", fromGridId: "s12-x1", toViewId: "vp-plan-12x", toGridId: "p12-x1" },
      { id: "c12-x2", fromViewId: "vp-sec-12x", fromGridId: "s12-x2", toViewId: "vp-plan-12x", toGridId: "p12-x2" },
    ],
  };
  const scene12X = build25DScene(
    [
      makeDrawing("d12-plan", "基礎伏図", "GROUND", [makeLine("p-in-x", 2000, 1000, 3000, 1000)], [planView12X]),
      makeDrawing("d12-sec", "基礎断面X1-X2", "STRUCTURAL", [makeLine("sx-bot", 500, -500, 3500, -500)], [secView12X]),
    ],
    ALL_DISC,
    new Set()
  );
  assert.equal(scene12X.verticalPlanes[0].orientationAxis, "X");
  assert.equal(scene12X.verticalPlanes[0].floorLabel, "X1-X2 GL=0");

  // 12c: Unified badge endpoint anchors & non-overlapping pill geometry
  const a1 = resolveGridBadgeAnchor({
    viewId: "v-sec",
    grid: { id: "s-y1", viewId: "v-sec", orientation: "vertical", posOnAxis: 100, x1: 100, y1: 300, x2: 100, y2: 180, midX: 100, midY: 240, label: "Y1" },
    x1: 120,
    y1: 320,
    x2: 120,
    y2: 200,
  });
  const b1 = resolveGridBadgeAnchor({
    viewId: "v-plan",
    grid: { id: "p-y1", viewId: "v-plan", orientation: "horizontal", posOnAxis: 100, x1: 500, y1: 320, x2: 750, y2: 320, midX: 625, midY: 320, label: "Y1" },
    x1: 500,
    y1: 320,
    x2: 750,
    y2: 320,
  });
  const pts1 = computeGridConnectionAnchorPoints(a1, b1, 10);
  assert.equal(pts1.sy, 320, "Y1 connector must start at canonical badgeY (320)");
  assert.equal(pts1.sx, 130, "Y1 start offset should touch outer rim of badge");
  assert.equal(pts1.ex, 490, "Y1 end offset should touch outer rim of badge");

  const a2 = resolveGridBadgeAnchor({
    viewId: "v-sec",
    grid: { id: "s-y2", viewId: "v-sec", orientation: "vertical", posOnAxis: 200, x1: 220, y1: 320, x2: 220, y2: 200, midX: 220, midY: 260, label: "Y2" },
    x1: 220,
    y1: 320,
    x2: 220,
    y2: 200,
  });
  const b2 = resolveGridBadgeAnchor({
    viewId: "v-plan",
    grid: { id: "p-y2", viewId: "v-plan", orientation: "horizontal", posOnAxis: 200, x1: 500, y1: 240, x2: 750, y2: 240, midX: 625, midY: 240, label: "Y2" },
    x1: 500,
    y1: 240,
    x2: 750,
    y2: 240,
  });
  const pts2 = computeGridConnectionAnchorPoints(a2, b2, 10);
  assert.equal(Math.round(a2.badgeY), 320, "Y2 must also anchor strictly to its canonical badge (never top dot y=200)");

  const obstacles = [a1, b1, a2, b2].map((ba) => ({ x: ba.badgeX - 14, y: ba.badgeY - 9, w: 28, h: 18 }));
  const pill1 = computeNonOverlappingPillPosition(pts1.sx, pts1.sy, pts1.ex, pts1.ey, 58, 18, 0, 2, obstacles);
  const obstaclesWith1 = [...obstacles, { x: pill1.mx - 29, y: pill1.my - 9, w: 58, h: 18 }];
  const pill2 = computeNonOverlappingPillPosition(pts2.sx, pts2.sy, pts2.ex, pts2.ey, 58, 18, 1, 2, obstaclesWith1);
  const overlaps = (x1: number, y1: number, x2: number, y2: number, w: number, h: number) =>
    x1 - w / 2 < x2 + w / 2 && x1 + w / 2 > x2 - w / 2 && y1 - h / 2 < y2 + h / 2 && y1 + h / 2 > y2 - h / 2;
  assert.equal(overlaps(pill1.mx, pill1.my, pill2.mx, pill2.my, 58, 18), false, "Y1-Y1 and Y2-Y2 pills must NOT overlap");

  // 12d: Dense plan view (700 excluded segments before 50 active design segments) must keep ALL 50 active segments visible
  const denseEntities: CadEntity[] = [];
  for (let i = 0; i < 700; i++) {
    denseEntities.push({
      id: `ex-${i}`,
      type: "line",
      layerId: "layer-ex",
      color: "#94a3b8",
      lineWidth: 1,
      lineStyle: "solid",
      p1: { x: 100, y: 100 + i * 5 },
      p2: { x: 1000, y: 100 + i * 5 },
    });
  }
  for (let i = 0; i < 50; i++) {
    denseEntities.push({
      id: `act-${i}`,
      type: "line",
      layerId: "layer-design",
      color: "#ffffff",
      lineWidth: 1,
      lineStyle: "solid",
      p1: { x: 1200, y: 100 + i * 40 },
      p2: { x: 3500, y: 100 + i * 40 },
    });
  }
  const denseDoc = {
    ...makeDoc(denseEntities),
    layers: [
      { id: "layer-ex", name: "除外対象", color: "#94a3b8", visible: true, locked: false, lineWidth: 1, lineStyle: "solid" },
      { id: "layer-design", name: "01_設計", color: "#ffffff", visible: true, locked: false, lineWidth: 1, lineStyle: "solid" },
    ],
  } as unknown as CadDocument;
  const denseView: DrawingViewDefinition = {
    ...makePlanPart("vp-dense", "d-dense", "基礎伏図", "GROUND", true),
    cropBounds: { x: 0, y: 0, width: 5000, height: 5000 },
    entityFilter: {
      ...DEFAULT_VIEW_ENTITY_FILTER,
      excludedLayerIds: ["layer-ex"],
      excludedColors: [],
      excludedLineStyles: [],
    },
  };
  const denseGeo = extractPreModelViewGeometry(denseDoc, denseView);
  const activeCount = denseGeo.designSegments.filter((s) => !s.excluded).length;
  assert.equal(activeCount, 50, "all 50 active design segments on plan MUST survive 700 prior excluded segments");
}

// 13. Excluded entity display modes (dim/hide/show), overlap stacking/hit-test priority, and popover color/action consistency
{
  const srcDoc13 = {
    ...makeDoc([
      // Overlapping pair at (0,0)-(5000,0): excluded column layer FIRST, active design layer SECOND
      {
        id: "col-overlap",
        type: "line",
        layerId: "layer-col",
        color: "#ffffff",
        lineWidth: 1,
        lineStyle: "solid",
        p1: { x: 0, y: 0 },
        p2: { x: 5000, y: 0 },
      },
      {
        id: "design-overlap",
        type: "line",
        layerId: "layer-design",
        color: "#38bdf8",
        lineWidth: 1,
        lineStyle: "solid",
        p1: { x: 0, y: 0 },
        p2: { x: 5000, y: 0 },
      },
      // Non-overlapping excluded column line on a layer that was originally hidden in the source drawing
      {
        id: "col-solo-hidden-layer",
        type: "line",
        layerId: "layer-col",
        color: "#ffffff",
        lineWidth: 1,
        lineStyle: "solid",
        p1: { x: 0, y: 2000 },
        p2: { x: 4000, y: 2000 },
      },
    ] as CadEntity[]),
    layers: [
      { id: "layer-col", name: "柱構造", color: "#ffffff", visible: false, locked: false, lineWidth: 1, lineStyle: "solid" },
      { id: "layer-design", name: "設計", color: "#38bdf8", visible: true, locked: false, lineWidth: 1, lineStyle: "solid" },
    ],
  } as unknown as CadDocument;

  const reasonMap13 = new Map<string, string>([
    ["col-overlap", "レイヤー「柱構造」が除外設定"],
    ["col-solo-hidden-layer", "レイヤー「柱構造」が除外設定"],
  ]);
  const excludedSet13 = new Set(reasonMap13.keys());

  // 13a. dim mode: all layers forced visible, excluded entities dimmed (never white, never dropped), stacked BEFORE active
  const dimDoc = buildExtractorDisplayDocument(srcDoc13, {
    exclusionReasonMap: reasonMap13,
    hasSelectedView: true,
    rightTab: "design",
    excludedDisplayMode: "dim",
    textDisplayMode: "dim",
  });
  assert.equal(dimDoc.layers.every((l) => l.visible === true), true, "dim mode must normalize all layers visible");
  const dimColOverlap = dimDoc.entities.find((e) => e.id === "col-overlap");
  const dimColSolo = dimDoc.entities.find((e) => e.id === "col-solo-hidden-layer");
  const dimDesignOverlap = dimDoc.entities.find((e) => e.id === "design-overlap");
  assert.ok(dimColOverlap && dimColSolo && dimDesignOverlap, "dim mode must retain both active and excluded entities");
  assert.equal(dimColOverlap.color, EXTRACTOR_DIM_COLOR, "excluded entity must use dimmed color in dim mode");
  assert.equal(dimColSolo.color, EXTRACTOR_DIM_COLOR, "excluded entity on hidden layer must still draw dimmed");
  assert.equal(dimDesignOverlap.color, "#38bdf8", "active entity keeps its original color");
  assert.ok(
    dimDoc.entities.indexOf(dimColOverlap) < dimDoc.entities.indexOf(dimDesignOverlap),
    "excluded underlay entity must be drawn BEFORE overlapping active entity"
  );

  // 13b. hide mode: excluded entities completely removed
  const hideDoc = buildExtractorDisplayDocument(srcDoc13, {
    exclusionReasonMap: reasonMap13,
    hasSelectedView: true,
    rightTab: "design",
    excludedDisplayMode: "hide",
    textDisplayMode: "hide",
  });
  assert.deepEqual(
    hideDoc.entities.map((e) => e.id),
    ["design-overlap"],
    "hide mode must omit all excluded entities"
  );

  // 13c. show mode: excluded entities keep original color
  const showDoc = buildExtractorDisplayDocument(srcDoc13, {
    exclusionReasonMap: reasonMap13,
    hasSelectedView: true,
    rightTab: "design",
    excludedDisplayMode: "show",
    textDisplayMode: "clear",
  });
  const showColSolo = showDoc.entities.find((e) => e.id === "col-solo-hidden-layer");
  assert.equal(showColSolo?.color, "#ffffff", "show mode must preserve original entity color");

  // 13d. Overlap hit-test prefers active topmost entity even when excluded appears earlier in source
  const hitOverlap = findNearestEntityAtPoint(
    dimDoc,
    { x: 2500, y: 0 },
    20,
    { sourceCadData: srcDoc13, excludedEntityIds: excludedSet13 }
  );
  assert.ok(hitOverlap);
  assert.equal(hitOverlap.entityId, "design-overlap", "overlapping hit-test must prefer active entity on top");
  assert.equal(hitOverlap.color, "#38bdf8", "picked active entity must report original CAD color");

  // 13e. Picking non-overlapping dimmed excluded entity returns ORIGINAL color (#ffffff), NOT rgba(...)
  const hitSoloExcluded = findNearestEntityAtPoint(
    dimDoc,
    { x: 2000, y: 2000 },
    20,
    { sourceCadData: srcDoc13, excludedEntityIds: excludedSet13 }
  );
  assert.ok(hitSoloExcluded);
  assert.equal(hitSoloExcluded.entityId, "col-solo-hidden-layer");
  assert.equal(
    hitSoloExcluded.color,
    "#ffffff",
    "picked dimmed excluded entity must return original hex color instead of dimmed rgba()"
  );
  assert.equal(hitSoloExcluded.layerId, "layer-col");
  assert.equal(hitSoloExcluded.layerName, "柱構造");

  // 13f. Popover actions: layer-excluded entity puts toggle_layer restore first and hides exclude_one, no duplicates
  const layerExActions = resolveDesignPopoverActions({
    isManuallyExcluded: false,
    layerExcluded: true,
    colorExcluded: false,
    styleExcluded: false,
  });
  assert.equal(layerExActions[0]?.kind, "toggle_layer");
  assert.equal(layerExActions[0]?.isPrimaryRestore, true);
  assert.equal(layerExActions.some((a) => a.kind === "exclude_one"), false);
  assert.equal(
    new Set(layerExActions.map((a) => a.kind)).size,
    layerExActions.length,
    "popover actions must not duplicate any button"
  );
  assert.equal(layerExActions.length, 3);

  // Active entity shows exclude_one first
  const activeActions = resolveDesignPopoverActions({
    isManuallyExcluded: false,
    layerExcluded: false,
    colorExcluded: false,
    styleExcluded: false,
  });
  assert.equal(activeActions[0]?.kind, "exclude_one");
  assert.equal(activeActions[0]?.isPrimaryRestore, false);
  assert.equal(activeActions.length, 4);
}

// 14. Plan dual-end X/Y grid badges, anchorSide persistence & 3D side orientation, and cursor overlay clamping
{
  // 14a. Plan card shows top/bottom badges for X vertical lines and left/right badges for Y horizontal lines
  const xGrid = {
    viewId: "plan-1",
    grid: {
      id: "g-x1",
      viewId: "plan-1",
      orientation: "vertical" as const,
      posOnAxis: 100,
      x1: 100,
      y1: 0,
      x2: 100,
      y2: 200,
      midX: 100,
      midY: 100,
      label: "X1",
    },
    x1: 420,
    y1: 220,
    x2: 420,
    y2: 440,
    isPlan: true,
  };
  const yGrid = {
    viewId: "plan-1",
    grid: {
      id: "g-y1",
      viewId: "plan-1",
      orientation: "horizontal" as const,
      posOnAxis: 100,
      x1: 0,
      y1: 100,
      x2: 200,
      y2: 100,
      midX: 100,
      midY: 100,
      label: "Y1",
    },
    x1: 360,
    y1: 300,
    x2: 680,
    y2: 300,
    isPlan: true,
  };
  const xPlanBadges = resolveGridBadgeAnchorsForEntry(xGrid, true);
  assert.deepEqual(xPlanBadges.map((b) => b.side), ["top", "bottom"]);
  assert.equal(xPlanBadges[0].badgeY, 220);
  assert.equal(xPlanBadges[1].badgeY, 440);

  const yPlanBadges = resolveGridBadgeAnchorsForEntry(yGrid, true);
  assert.deepEqual(yPlanBadges.map((b) => b.side), ["left", "right"]);
  assert.equal(yPlanBadges[0].badgeX, 360);
  assert.equal(yPlanBadges[1].badgeX, 680);

  // Non-plan section card emits single badge
  assert.equal(resolveGridBadgeAnchorsForEntry(yGrid, false).length, 1);

  // 14b. selectBestGridConnectionAnchors picks closest end (right) when target card sits to the right, or respects explicit side
  const rightSecGrid = {
    viewId: "sec-1",
    grid: {
      id: "s-y1",
      viewId: "sec-1",
      orientation: "vertical" as const,
      posOnAxis: 0,
      x1: 0,
      y1: 0,
      x2: 0,
      y2: 150,
      midX: 0,
      midY: 75,
      label: "Y1",
    },
    x1: 790,
    y1: 300,
    x2: 790,
    y2: 430,
    isPlan: false,
  };
  const autoPicked = selectBestGridConnectionAnchors(yGrid, rightSecGrid);
  assert.equal(autoPicked.fromAnchor.side, "right", "must connect to right badge so line does not cross plan card");
  const forcedLeft = selectBestGridConnectionAnchors(yGrid, rightSecGrid, { fromAnchorSide: "left" });
  assert.equal(forcedLeft.fromAnchor.side, "left", "explicit fromAnchorSide must override auto nearest end");

  // 14c. normalizeDrawingViews round-trips fromAnchorSide / toAnchorSide / sectionAnchor.anchorSide
  const planForSide: DrawingViewDefinition = {
    ...makePlanPart("plan-side", "d-side", "基礎伏図", "GROUND", true),
    cropBounds: { x: 0, y: 0, width: 6000, height: 6000 },
    gridConnections: [
      {
        id: "c-side-1",
        fromViewId: "plan-side",
        fromGridId: "grid-h-0",
        fromLabel: "Y1",
        fromAnchorSide: "right",
        toViewId: "sec-side",
        toGridId: "grid-v-0",
        toLabel: "Y1",
        toAnchorSide: "top",
      },
    ],
  };
  const secForSide: DrawingViewDefinition = {
    ...makePlanPart("sec-side", "d-side-sec", "Y1-Y2断面", "STRUCTURAL", true),
    kind: "section",
    cropBounds: { x: 0, y: 0, width: 6000, height: 3000 },
    planAnchor: undefined,
    sectionAnchor: {
      x: 0,
      y: 0,
      gridLabel: "Y1",
      levelLabel: "GL",
      elevationMm: 0,
      orientationAxis: "Y",
      planeOffsetMm: 0,
      anchorSide: "left",
    },
  };
  const normPlan = normalizeDrawingViews([planForSide], "d-side", "1:100")[0];
  assert.equal(normPlan.gridConnections?.[0].fromAnchorSide, "right");
  assert.equal(normPlan.gridConnections?.[0].toAnchorSide, "top");
  const normSec = normalizeDrawingViews([secForSide], "d-side-sec", "1:100")[0];
  assert.equal(normSec.sectionAnchor?.anchorSide, "left");

  // 14d. build25DScene places Y1-Y2 section on west (left) vs east (right) edge according to anchorSide
  const sidePlanDoc = {
    ...makeDoc([
      { id: "sy-1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 1000 }, p2: { x: 6000, y: 1000 } },
      { id: "sy-2", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 4000 }, p2: { x: 6000, y: 4000 } },
      { id: "sp-w", type: "line", layerId: "layer-1", color: "#ffffff", lineWidth: 1, lineStyle: "solid", p1: { x: 0, y: 1000 }, p2: { x: 6000, y: 1000 } },
    ] as CadEntity[]),
    layers: [
      { id: "layer-1", name: "設計", color: "#ffffff", visible: true, locked: false, lineWidth: 1, lineStyle: "solid" },
      { id: "layer-grid", name: "通り芯", color: "#00ffff", visible: true, locked: false, lineWidth: 1, lineStyle: "center" },
    ],
  } as unknown as CadDocument;
  const sideSecDoc = {
    ...makeDoc([
      { id: "ss-1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 0 }, p2: { x: 0, y: 2000 } },
      { id: "ss-2", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 3000, y: 0 }, p2: { x: 3000, y: 2000 } },
      { id: "ss-w", type: "line", layerId: "layer-1", color: "#fde68a", lineWidth: 1, lineStyle: "solid", p1: { x: 0, y: 0 }, p2: { x: 3000, y: 0 } },
    ] as CadEntity[]),
    layers: sidePlanDoc.layers,
  } as unknown as CadDocument;

  const makeSidePairInputs = (side: "left" | "right"): ModelDrawingInput[] => [
    {
      ...makeDrawing("d-side", "平面図", "GROUND", sidePlanDoc.entities, [
        {
          ...planForSide,
          gridConnections: [
            { id: "cs-1", fromViewId: "plan-side", fromGridId: "grid-h-0", fromAnchorSide: side, toViewId: "sec-side", toGridId: "grid-v-0" },
            { id: "cs-2", fromViewId: "plan-side", fromGridId: "grid-h-1", fromAnchorSide: side, toViewId: "sec-side", toGridId: "grid-v-1" },
          ],
        },
      ]),
      cadData: sidePlanDoc,
    },
    {
      ...makeDrawing("d-side-sec", "Y断面図", "STRUCTURAL", sideSecDoc.entities, [
        { ...secForSide, sectionAnchor: { ...secForSide.sectionAnchor!, anchorSide: undefined } },
      ]),
      cadData: sideSecDoc,
    },
  ];

  const allDisc14 = new Set<DrawingDiscipline>(DISCIPLINE_OPTIONS.map((d) => d.value));
  const leftScene = build25DScene(makeSidePairInputs("left"), allDisc14, new Set());
  const rightScene = build25DScene(makeSidePairInputs("right"), allDisc14, new Set());
  const leftPlane = leftScene.verticalPlanes[0];
  const rightPlane = rightScene.verticalPlanes[0];
  assert.ok(leftPlane && rightPlane);
  assert.equal(leftPlane.anchorSide, "left");
  assert.equal(rightPlane.anchorSide, "right");
  assert.ok(
    (leftPlane.planeX ?? 0) < (rightPlane.planeX ?? 0),
    `left anchorSide planeX (${leftPlane.planeX}) must be west of right anchorSide planeX (${rightPlane.planeX})`
  );

  // 14e. Cursor dynamic overlay clamping flips inward near right/bottom edges
  const midPos = computeClampedCursorOverlayPosition(200, 200, 1000, 700, { width: 250, height: 34 });
  assert.equal(midPos.left, 218);
  assert.equal(midPos.top, 218);
  assert.equal(midPos.flippedX, false);
  assert.equal(midPos.flippedY, false);

  const edgePos = computeClampedCursorOverlayPosition(980, 690, 1000, 700, { width: 250, height: 34 });
  assert.equal(edgePos.flippedX, true);
  assert.equal(edgePos.flippedY, true);
  assert.ok(edgePos.left + 250 <= 992 && edgePos.left >= 8);
  assert.ok(edgePos.top + 34 <= 692 && edgePos.top >= 8);
}

// 15. 平面図(上階) (upper_plan): classification metadata, height parameter persistence, X/Y alignment, and 3D translucent wall extrusion
{
  // 15a. Metadata label without middle dot
  const upperMeta = getDrawingViewKindMeta("upper_plan");
  assert.equal(upperMeta.label, "平面図(上階)");
  assert.equal(upperMeta.label.includes("・"), false);

  // 15b. Default and custom baseHeightMm / wallHeightMm survive normalizeDrawingViews round-trip
  const rawUpperDefault = {
    ...makePlanPart("up-def", "d-up", "", "STRUCTURAL", true),
    kind: "upper_plan",
    label: "",
    cropBounds: { x: 0, y: 0, width: 6000, height: 6000 },
  };
  const normDefault = normalizeDrawingViews([rawUpperDefault], "d-up", "1:100")[0];
  assert.equal(normDefault.kind, "upper_plan");
  assert.equal(normDefault.baseHeightMm, DEFAULT_UPPER_PLAN_BASE_HEIGHT_MM);
  assert.equal(normDefault.wallHeightMm, DEFAULT_UPPER_PLAN_WALL_HEIGHT_MM);
  assert.equal(normDefault.label, "平面図(上階) 1");

  const rawUpperCustom: DrawingViewDefinition = {
    ...makePlanPart("up-cus", "d-up", "1階平面図", "ARCHITECTURAL", true),
    kind: "upper_plan",
    cropBounds: { x: 10000, y: 2000, width: 6000, height: 6000 },
    baseHeightMm: 500,
    wallHeightMm: 2600,
  };
  const normCustom = normalizeDrawingViews([rawUpperCustom], "d-up", "1:100")[0];
  assert.equal(normCustom.kind, "upper_plan");
  assert.equal(normCustom.baseHeightMm, 500);
  assert.equal(normCustom.wallHeightMm, 2600);

  // 15c. Plan-like dual-end badges work identically for upper_plan
  const xBadges = resolveGridBadgeAnchorsForEntry(
    {
      viewId: "up-cus",
      grid: {
        id: "ug-x1",
        viewId: "up-cus",
        orientation: "vertical",
        posOnAxis: 1000,
        x1: 1000,
        y1: 0,
        x2: 1000,
        y2: 4000,
        midX: 1000,
        midY: 2000,
        label: "X1",
      },
      x1: 100,
      y1: 80,
      x2: 100,
      y2: 260,
      isPlan: true,
    },
    true
  );
  assert.deepEqual(xBadges.map((b) => b.side), ["top", "bottom"]);

  // 15d. Connecting X1/X2 and Y1/Y2 aligns offset upper_plan walls onto base foundation plan coordinates with z=[500..3100]
  const basePlanDoc = {
    ...makeDoc([
      { id: "bp-x1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 1000, y: 0 }, p2: { x: 1000, y: 5000 } },
      { id: "bp-x2", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 5000, y: 0 }, p2: { x: 5000, y: 5000 } },
      { id: "bp-y1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 1000 }, p2: { x: 6000, y: 1000 } },
      { id: "bp-y2", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 4000 }, p2: { x: 6000, y: 4000 } },
      { id: "bp-wall", type: "line", layerId: "layer-1", color: "#ffffff", lineWidth: 1, lineStyle: "solid", p1: { x: 1000, y: 1000 }, p2: { x: 5000, y: 1000 } },
    ] as CadEntity[]),
    layers: [
      { id: "layer-1", name: "設計", color: "#ffffff", visible: true, locked: false, lineWidth: 1, lineStyle: "solid" },
      { id: "layer-grid", name: "通り芯", color: "#00ffff", visible: true, locked: false, lineWidth: 1, lineStyle: "center" },
    ],
  } as unknown as CadDocument;

  // Upper plan drawn at an offset (+10000, +2000) on the sheet
  const upperPlanDoc = {
    ...makeDoc([
      { id: "up-x1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 11000, y: 2000 }, p2: { x: 11000, y: 7000 } },
      { id: "up-x2", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 15000, y: 2000 }, p2: { x: 15000, y: 7000 } },
      { id: "up-y1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 10000, y: 3000 }, p2: { x: 16000, y: 3000 } },
      { id: "up-y2", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 10000, y: 6000 }, p2: { x: 16000, y: 6000 } },
      { id: "up-wall-1", type: "line", layerId: "layer-1", color: "#ffffff", lineWidth: 1, lineStyle: "solid", p1: { x: 11000, y: 3000 }, p2: { x: 15000, y: 3000 } },
    ] as CadEntity[]),
    layers: basePlanDoc.layers,
  } as unknown as CadDocument;

  const basePlanView: DrawingViewDefinition = {
    ...makePlanPart("bp-v", "d-bp", "基礎伏図", "GROUND", true),
    cropBounds: { x: 0, y: 0, width: 6000, height: 5000 },
    planAnchor: { x: 0, y: 0, gridLabelX: "X1", gridLabelY: "Y1", elevationMm: -500, extrusionHeightMm: 500 },
    gridConnections: [
      { id: "pu-x1", fromViewId: "bp-v", fromGridId: "grid-v-0", toViewId: "up-cus", toGridId: "grid-v-0" },
      { id: "pu-x2", fromViewId: "bp-v", fromGridId: "grid-v-1", toViewId: "up-cus", toGridId: "grid-v-1" },
      { id: "pu-y1", fromViewId: "bp-v", fromGridId: "grid-h-0", toViewId: "up-cus", toGridId: "grid-h-0" },
      { id: "pu-y2", fromViewId: "bp-v", fromGridId: "grid-h-1", toViewId: "up-cus", toGridId: "grid-h-1" },
    ],
  };

  const upperPlanView: DrawingViewDefinition = {
    ...normCustom,
    planAnchor: { x: 10000, y: 2000, gridLabelX: "X1", gridLabelY: "Y1", elevationMm: 500, extrusionHeightMm: 2600 },
  };

  const allDisc15 = new Set<DrawingDiscipline>(DISCIPLINE_OPTIONS.map((d) => d.value));
  const scene15 = build25DScene(
    [
      { ...makeDrawing("d-bp", "基礎伏図", "GROUND", basePlanDoc.entities, [basePlanView]), cadData: basePlanDoc },
      { ...makeDrawing("d-up", "1階平面図", "ARCHITECTURAL", upperPlanDoc.entities, [upperPlanView]), cadData: upperPlanDoc },
    ],
    allDisc15,
    new Set()
  );

  const upperWalls = scene15.boxes.filter((b) => b.isUpperPlanWall);
  assert.equal(upperWalls.length, 1);
  assert.equal(scene15.stats.upperPlanPrimitiveCount, 1);
  assert.equal(upperWalls[0].zMin, 500);
  assert.equal(upperWalls[0].zMax, 3100);
  assert.equal(upperWalls[0].color, UPPER_PLAN_WALL_COLOR);
  // Must align precisely with base plan line (1000,1000)-(5000,1000) => midpoint (3000, 1000)
  assert.ok(Math.abs(upperWalls[0].cx - 3000) < 1, `expected cx=3000, got ${upperWalls[0].cx}`);
  assert.ok(Math.abs(upperWalls[0].cy - 1000) < 1, `expected cy=1000, got ${upperWalls[0].cy}`);
}

// 16. Section GL=0 datum line default (75%), preservation across alignment, and negative-Z foundation + upper_plan stacking
{
  // 16a. computeDefaultSectionGlY & normalizeDrawingViews default omitted sectionAnchor.y to 75% of crop height
  const secCrop = { x: 0, y: 0, width: 6000, height: 2000 };
  assert.equal(computeDefaultSectionGlY(secCrop), 1500);
  const [normSecDefault] = normalizeDrawingViews(
    [
      {
        id: "sec-def",
        label: "基礎断面",
        sourceDrawingId: "d-sec16",
        kind: "section",
        discipline: "STRUCTURAL",
        cropBounds: secCrop,
        scale: { scaleDenominator: 50, sourceSheetScaleDenominator: 50, calibrationFactor: 1, calibrationMode: "scale" },
      },
    ],
    "d-sec16"
  );
  assert.equal(normSecDefault.sectionAnchor?.y, 1500, "omitted sectionAnchor.y must default to 75% (1500)");
  assert.equal(resolveSectionGlY(normSecDefault), 1500);

  // 16b. setSectionGlDatumY updates section GL=0 near top (y=1800) and leaves plan / upper_plan untouched
  const secGl1800 = setSectionGlDatumY(normSecDefault, 1800);
  assert.equal(secGl1800.sectionAnchor?.y, 1800);
  assert.equal(secGl1800.sectionAnchor?.elevationMm, 0);

  const [normPlanUntouched] = normalizeDrawingViews(
    [
      {
        id: "pl-16",
        label: "基礎伏図",
        sourceDrawingId: "d-pl16",
        kind: "plan",
        discipline: "GROUND",
        cropBounds: { x: 0, y: 0, width: 6000, height: 5000 },
        scale: { scaleDenominator: 50, sourceSheetScaleDenominator: 50, calibrationFactor: 1, calibrationMode: "scale" },
      },
    ],
    "d-pl16"
  );
  assert.equal(setSectionGlDatumY(normPlanUntouched, 999), normPlanUntouched);

  const [normUpper16] = normalizeDrawingViews(
    [
      {
        id: "up-16",
        label: "1階平面図",
        sourceDrawingId: "d-up16",
        kind: "upper_plan",
        discipline: "ARCHITECTURAL",
        cropBounds: { x: 0, y: 0, width: 6000, height: 5000 },
        scale: { scaleDenominator: 50, sourceSheetScaleDenominator: 50, calibrationFactor: 1, calibrationMode: "scale" },
        baseHeightMm: 400,
        wallHeightMm: 2400,
      },
    ],
    "d-up16"
  );
  assert.equal(setSectionGlDatumY(normUpper16, 999), normUpper16);

  // 16c. applyRecommendedAlignmentToViews MUST preserve sectionAnchor.y (never overwrite with vertical grid midY)
  const basePlanDoc16 = {
    ...makeDoc([
      { id: "p16-x1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 1000, y: 0 }, p2: { x: 1000, y: 5000 } },
      { id: "p16-x2", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 5000, y: 0 }, p2: { x: 5000, y: 5000 } },
      { id: "p16-foot", type: "line", layerId: "layer-1", color: "#ffffff", lineWidth: 1, lineStyle: "solid", p1: { x: 1000, y: 1000 }, p2: { x: 5000, y: 1000 } },
    ] as CadEntity[]),
    layers: [
      { id: "layer-1", name: "設計", color: "#ffffff", visible: true, locked: false, lineWidth: 1, lineStyle: "solid" },
      { id: "layer-grid", name: "通り芯", color: "#00ffff", visible: true, locked: false, lineWidth: 1, lineStyle: "center" },
    ],
  } as unknown as CadDocument;

  // Section drawing has footing extending from y=400 up to GL=1800
  const secDoc16 = {
    ...makeDoc([
      { id: "s16-x1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 1000, y: 0 }, p2: { x: 1000, y: 2000 } },
      { id: "s16-x2", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 5000, y: 0 }, p2: { x: 5000, y: 2000 } },
      { id: "s16-gl", type: "line", layerId: "layer-1", color: "#ffffff", lineWidth: 1, lineStyle: "solid", p1: { x: 1000, y: 1800 }, p2: { x: 5000, y: 1800 } },
      { id: "s16-bot", type: "line", layerId: "layer-1", color: "#ffffff", lineWidth: 1, lineStyle: "solid", p1: { x: 1000, y: 400 }, p2: { x: 5000, y: 400 } },
      { id: "s16-l", type: "line", layerId: "layer-1", color: "#ffffff", lineWidth: 1, lineStyle: "solid", p1: { x: 1000, y: 400 }, p2: { x: 1000, y: 1800 } },
      { id: "s16-r", type: "line", layerId: "layer-1", color: "#ffffff", lineWidth: 1, lineStyle: "solid", p1: { x: 5000, y: 400 }, p2: { x: 5000, y: 1800 } },
    ] as CadEntity[]),
    layers: basePlanDoc16.layers,
  } as unknown as CadDocument;

  const planGeo16 = extractPreModelViewGeometry(basePlanDoc16, normPlanUntouched);
  const secGeo16 = extractPreModelViewGeometry(secDoc16, secGl1800);
  const conns16 = [
    { id: "c16-1", fromViewId: "pl-16", fromGridId: "grid-v-0", toViewId: "sec-def", toGridId: "grid-v-0" },
    { id: "c16-2", fromViewId: "pl-16", fromGridId: "grid-v-1", toViewId: "sec-def", toGridId: "grid-v-1" },
  ];
  const aligned16 = applyRecommendedAlignmentToViews(
    [normPlanUntouched, secGl1800],
    "sec-def",
    {
      targetViewId: "sec-def",
      baseViewId: "pl-16",
      connectionCount: 2,
      autoDisplayScaleRatio: 1,
      recommendedCalibrationFactor: 1,
      recommendedScaleDenominator: 50,
      status: "ok",
      inconsistentDrawing: false,
      maxDiffMm: 0,
      summary: "ok",
      anchorOffsetLocal: null,
    },
    new Map([
      ["pl-16", planGeo16],
      ["sec-def", secGeo16],
    ]),
    conns16
  );
  const alignedSec = aligned16.find((v) => v.id === "sec-def")!;
  assert.equal(alignedSec.sectionAnchor?.y, 1800, "alignment MUST preserve sectionAnchor.y instead of grid midY=1000");

  // 16d. build25DScene: foundation below GL=0 maps to negative Z [-1400..0], upper_plan sits above at [400..2800]
  const upperDoc16 = {
    ...makeDoc([
      { id: "u16-w", type: "line", layerId: "layer-1", color: "#ffffff", lineWidth: 1, lineStyle: "solid", p1: { x: 1000, y: 1000 }, p2: { x: 5000, y: 1000 } },
    ] as CadEntity[]),
    layers: basePlanDoc16.layers,
  } as unknown as CadDocument;

  const planView16: DrawingViewDefinition = {
    ...normPlanUntouched,
    canvasPosition: { x: 400, y: 260, order: 0 },
    planAnchor: { x: 0, y: 0, gridLabelX: "X1", gridLabelY: "Y1", elevationMm: -500, extrusionHeightMm: 500 },
    gridConnections: conns16,
  };
  const secView16: DrawingViewDefinition = {
    ...secGl1800,
    canvasPosition: { x: 400, y: 520, order: 1 },
  };
  const upperView16: DrawingViewDefinition = {
    ...normUpper16,
    canvasPosition: { x: 400, y: 40, order: 2 },
    planAnchor: { x: 0, y: 0, gridLabelX: "X1", gridLabelY: "Y1", elevationMm: 400, extrusionHeightMm: 2400 },
  };

  const allDisc16 = new Set<DrawingDiscipline>(DISCIPLINE_OPTIONS.map((d) => d.value));
  const scene16 = build25DScene(
    [
      { ...makeDrawing("d-pl16", "基礎伏図", "GROUND", basePlanDoc16.entities, [planView16]), cadData: basePlanDoc16 },
      { ...makeDrawing("d-sec16", "基礎断面", "STRUCTURAL", secDoc16.entities, [secView16]), cadData: secDoc16 },
      { ...makeDrawing("d-up16", "1階平面図", "ARCHITECTURAL", upperDoc16.entities, [upperView16]), cadData: upperDoc16 },
    ],
    allDisc16,
    new Set()
  );

  assert.equal(scene16.verticalPlanes.length, 1);
  assert.equal(scene16.verticalPlanes[0].minZ, -1400);
  assert.equal(scene16.verticalPlanes[0].maxZ, 0);
  assert.equal(scene16.verticalPlanes[0].anchorPoint?.z, 0);
  const footBoxes = scene16.boxes.filter((b) => !b.isUpperPlanWall && !b.isInterpolated);
  assert.equal(footBoxes.length, 1);
  assert.equal(footBoxes[0].zMin, -1400);
  assert.equal(footBoxes[0].zMax, 0);
  const upperBoxes16 = scene16.boxes.filter((b) => b.isUpperPlanWall);
  assert.equal(upperBoxes16.length, 1);
  assert.equal(upperBoxes16[0].zMin, 400);
  assert.equal(upperBoxes16[0].zMax, 2800);
  assert.equal(scene16.stats.hasUnderground, true);
  assert.equal(scene16.bounds.minZ, -1400);
  assert.equal(scene16.bounds.maxZ, 2800);

  // Shifting GL=0 to y=1900 moves foundation down by 100mm to [-1500..-100], leaving upper_plan fixed at [400..2800]
  const secView16Shifted = setSectionGlDatumY(secView16, 1900);
  const scene16Shifted = build25DScene(
    [
      { ...makeDrawing("d-pl16", "基礎伏図", "GROUND", basePlanDoc16.entities, [planView16]), cadData: basePlanDoc16 },
      { ...makeDrawing("d-sec16", "基礎断面", "STRUCTURAL", secDoc16.entities, [secView16Shifted]), cadData: secDoc16 },
      { ...makeDrawing("d-up16", "1階平面図", "ARCHITECTURAL", upperDoc16.entities, [upperView16]), cadData: upperDoc16 },
    ],
    allDisc16,
    new Set()
  );
  assert.equal(scene16Shifted.verticalPlanes[0].minZ, -1500);
  assert.equal(scene16Shifted.verticalPlanes[0].maxZ, -100);
  const upperBoxes16Shifted = scene16Shifted.boxes.filter((b) => b.isUpperPlanWall);
  assert.equal(upperBoxes16Shifted[0].zMin, 400);
  assert.equal(upperBoxes16Shifted[0].zMax, 2800);

  // 17. Project count limits & 3D offset 2D drawing sheets with guide lines
  assert.equal(getMaxNonWorkProjectsForPlan("PERSONAL_FREE"), 0);
  assert.equal(getMaxNonWorkProjectsForPlan("CORP_FREE"), 0);
  assert.equal(getMaxNonWorkProjectsForPlan(undefined), 0);
  assert.equal(getMaxNonWorkProjectsForPlan("CORP_MINI"), null);
  assert.equal(getMaxNonWorkProjectsForPlan("CORP_BASIC"), null);
  assert.equal(getMaxNonWorkProjectsForPlan("CORP_PRO"), null);

  // Offset vertical section sheet outside core model footprint with guide lines
  assert.ok(
    (scene16.verticalPlanes[0].offsetDistanceMm ?? 0) !== 0,
    "vertical section sheet must be offset outward from model core"
  );
  assert.ok(
    (scene16.verticalPlanes[0].guideLines?.length ?? 0) >= 2,
    "offset section sheet must carry guide lines"
  );

  // Plan sheets: foundation plan underground, upper_plan in sky, each with 4 corner guide lines
  const sheets17 = scene16.planSheets || [];
  const ugSheet = sheets17.find((s) => s.placement === "underground");
  const skySheet = sheets17.find((s) => s.placement === "sky");
  assert.ok(ugSheet, "underground foundation plan sheet must exist");
  assert.ok(skySheet, "sky upper_plan sheet must exist");
  assert.ok(ugSheet.sheetZ < scene16.bounds.minZ, "underground sheet must sit below model minZ");
  assert.ok(skySheet.sheetZ > scene16.bounds.maxZ, "sky sheet must sit above model maxZ");
  assert.equal(ugSheet.guideLines.length, 4);
  assert.equal(skySheet.guideLines.length, 4);
}

// 18. operationMode matrix persistence & passive wheel / D&D upload regressions
{
  const base = createDefaultDeviceSettings();
  assert.equal(base.linked.operationMode, true);
  assert.equal(base.profiles.pc.operationMode, "standard");

  // Linked ON: changing PC to jww_style propagates to pc, tablet, mobile
  const linkedUpdated = applyDeviceSettingChange(
    base,
    "pc",
    "operationMode",
    "jww_style"
  );
  assert.equal(linkedUpdated.profiles.pc.operationMode, "jww_style");
  assert.equal(linkedUpdated.profiles.tablet.operationMode, "jww_style");
  assert.equal(linkedUpdated.profiles.mobile.operationMode, "jww_style");

  // Round-trip through JSON serialization + normalizeUserDeviceSettings
  const roundTripped = normalizeUserDeviceSettings(
    JSON.parse(JSON.stringify(linkedUpdated))
  );
  assert.equal(roundTripped.profiles.pc.operationMode, "jww_style");
  assert.equal(roundTripped.profiles.tablet.operationMode, "jww_style");
  assert.equal(roundTripped.profiles.mobile.operationMode, "jww_style");

  // Linked OFF: changing tablet back to standard leaves pc & mobile as jww_style
  const unlinked = applyDeviceSettingLinkToggle(
    roundTripped,
    "operationMode",
    false,
    "pc"
  );
  const perDevice = applyDeviceSettingChange(
    unlinked,
    "tablet",
    "operationMode",
    "standard"
  );
  assert.equal(perDevice.profiles.pc.operationMode, "jww_style");
  assert.equal(perDevice.profiles.tablet.operationMode, "standard");
  assert.equal(perDevice.profiles.mobile.operationMode, "jww_style");

  // Static assertions for key regressions
  const extractorSrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/DrawingViewExtractorModal.tsx"),
    "utf8"
  );
  assert.ok(
    !extractorSrc.includes("onWheel={handleWheel}"),
    "DrawingViewExtractorModal must not bind synthetic passive onWheel"
  );
  assert.ok(
    extractorSrc.includes('addEventListener("wheel", onWheel, { passive: false })'),
    "DrawingViewExtractorModal must attach non-passive native wheel listener"
  );

  const deviceClientSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/device-settings/DeviceSettingsClient.tsx"),
    "utf8"
  );
  assert.ok(
    deviceClientSrc.includes('row.key === "operationMode"'),
    "DeviceSettingsClient must handle operationMode select onChange"
  );

  const projectsClientSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/projects/ProjectsClient.tsx"),
    "utf8"
  );
  assert.ok(
    projectsClientSrc.includes('data-testid="drawing-list-dropzone"'),
    "ProjectsClient must expose drawing-list-dropzone"
  );
  assert.ok(
    projectsClientSrc.includes('data-testid="drawing-list-drop-overlay"'),
    "ProjectsClient must expose drawing-list-drop-overlay"
  );
  assert.ok(
    projectsClientSrc.includes("isExternalFileDrag"),
    "ProjectsClient must guard external file drags from internal drawing drags"
  );
}

// 19. 3D section anchor-driven offset sides, unified green 2D sheets, and edge-only DXF hit testing
{
  // 19A. Left/right/top/bottom offset strictly by 2D anchor (NEVER by drawing name) + stagger on same side
  const plan19Doc = {
    ...makeDoc([
      { id: "p19-y1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 1000 }, p2: { x: 6000, y: 1000 } },
      { id: "p19-y2", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 4000 }, p2: { x: 6000, y: 4000 } },
      { id: "p19-x1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 1000, y: 0 }, p2: { x: 1000, y: 5000 } },
      { id: "p19-x2", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 5000, y: 0 }, p2: { x: 5000, y: 5000 } },
      { id: "p19-w1", type: "line", layerId: "layer-1", color: "#ffffff", lineWidth: 1, lineStyle: "solid", p1: { x: 1000, y: 1000 }, p2: { x: 5000, y: 1000 } },
      { id: "p19-w2", type: "line", layerId: "layer-1", color: "#ffffff", lineWidth: 1, lineStyle: "solid", p1: { x: 1000, y: 4000 }, p2: { x: 5000, y: 4000 } },
    ] as CadEntity[]),
    layers: [
      { id: "layer-1", name: "設計", color: "#ffffff", visible: true, locked: false, lineWidth: 1, lineStyle: "solid" },
      { id: "layer-grid", name: "通り芯", color: "#00ffff", visible: true, locked: false, lineWidth: 1, lineStyle: "center" },
    ],
  } as unknown as CadDocument;

  const sec19YDoc = {
    ...makeDoc([
      { id: "sy19-g1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 0 }, p2: { x: 0, y: 2000 } },
      { id: "sy19-g2", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 3000, y: 0 }, p2: { x: 3000, y: 2000 } },
      { id: "sy19-s1", type: "line", layerId: "layer-1", color: "#fde68a", lineWidth: 1, lineStyle: "solid", p1: { x: 0, y: 0 }, p2: { x: 3000, y: 0 } },
      { id: "sy19-s2", type: "line", layerId: "layer-1", color: "#fde68a", lineWidth: 1, lineStyle: "solid", p1: { x: 0, y: 1000 }, p2: { x: 3000, y: 1000 } },
    ] as CadEntity[]),
    layers: plan19Doc.layers,
  } as unknown as CadDocument;

  const sec19XDoc = {
    ...makeDoc([
      { id: "sx19-g1", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 0, y: 0 }, p2: { x: 0, y: 2000 } },
      { id: "sx19-g2", type: "line", layerId: "layer-grid", color: "#00ffff", lineWidth: 1, lineStyle: "center", p1: { x: 4000, y: 0 }, p2: { x: 4000, y: 2000 } },
      { id: "sx19-s1", type: "line", layerId: "layer-1", color: "#fde68a", lineWidth: 1, lineStyle: "solid", p1: { x: 0, y: 0 }, p2: { x: 4000, y: 0 } },
      { id: "sx19-s2", type: "line", layerId: "layer-1", color: "#fde68a", lineWidth: 1, lineStyle: "solid", p1: { x: 0, y: 1000 }, p2: { x: 4000, y: 1000 } },
    ] as CadEntity[]),
    layers: plan19Doc.layers,
  } as unknown as CadDocument;

  const makeSecView19 = (
    id: string,
    label: string,
    axis: "X" | "Y",
    canvasX: number,
    canvasY: number
  ): DrawingViewDefinition => ({
    id,
    sourceDrawingId: axis === "X" ? "d19-sx" : "d19-sy",
    label,
    kind: "section",
    discipline: "STRUCTURAL",
    cropBounds: { x: 0, y: 0, width: axis === "X" ? 4000 : 3000, height: 2000 },
    scale: { calibrationMode: "scale", calibrationFactor: 1, scaleDenominator: 100, sourceSheetScaleDenominator: 100 },
    canvasPosition: { x: canvasX, y: canvasY, order: 1 },
    sectionAnchor: {
      x: 0,
      y: 1000,
      gridLabel: axis === "X" ? "X1" : "Y1",
      levelLabel: "GL",
      elevationMm: 0,
      orientationAxis: axis,
      planeOffsetMm: 0,
    },
  });

  const plan19View: DrawingViewDefinition = {
    id: "p19",
    sourceDrawingId: "d19-p",
    label: "基礎伏図",
    kind: "plan",
    discipline: "STRUCTURAL",
    cropBounds: { x: 0, y: 0, width: 6000, height: 5000 },
    scale: { calibrationMode: "scale", calibrationFactor: 1, scaleDenominator: 100, sourceSheetScaleDenominator: 100 },
    canvasPosition: { x: 400, y: 300, order: 0 },
    planAnchor: { x: 0, y: 0, gridLabelX: "X1", gridLabelY: "Y1", elevationMm: -500, extrusionHeightMm: 500 },
    gridConnections: [
      // Neutral names intentionally opposite to any name heuristic
      { id: "c19-r1", fromViewId: "p19", fromGridId: "grid-h-0", fromAnchorSide: "right", toViewId: "sec-a", toGridId: "grid-v-0" },
      { id: "c19-l1", fromViewId: "p19", fromGridId: "grid-h-0", fromAnchorSide: "left", toViewId: "sec-b", toGridId: "grid-v-0" },
      { id: "c19-r2", fromViewId: "p19", fromGridId: "grid-h-1", fromAnchorSide: "right", toViewId: "sec-c", toGridId: "grid-v-1" },
      // Legacy connection WITHOUT fromAnchorSide — card placed to the RIGHT of plan (x=820 > 400)
      { id: "c19-legacy", fromViewId: "p19", fromGridId: "grid-h-0", toViewId: "sec-legacy", toGridId: "grid-v-0" },
      // Top & bottom X-axis connections
      { id: "c19-top", fromViewId: "p19", fromGridId: "grid-v-0", fromAnchorSide: "top", toViewId: "sec-top", toGridId: "grid-v-0" },
      { id: "c19-bot", fromViewId: "p19", fromGridId: "grid-v-0", fromAnchorSide: "bottom", toViewId: "sec-bot", toGridId: "grid-v-0" },
    ],
  };

  const upper19View: DrawingViewDefinition = {
    id: "up19",
    sourceDrawingId: "d19-p",
    label: "1階平面図",
    kind: "upper_plan",
    discipline: "ARCHITECTURAL",
    cropBounds: { x: 0, y: 0, width: 6000, height: 5000 },
    scale: { calibrationMode: "scale", calibrationFactor: 1, scaleDenominator: 100, sourceSheetScaleDenominator: 100 },
    canvasPosition: { x: 400, y: 40, order: 2 },
    baseHeightMm: 0,
    wallHeightMm: 2400,
    planAnchor: { x: 0, y: 0, gridLabelX: "X1", gridLabelY: "Y1", elevationMm: 0, extrusionHeightMm: 2400 },
  };

  const inputs19: ModelDrawingInput[] = [
    { ...makeDrawing("d19-p", "基礎", "STRUCTURAL", plan19Doc.entities, [plan19View, upper19View]), cadData: plan19Doc },
    {
      ...makeDrawing("d19-sy", "Y断面", "STRUCTURAL", sec19YDoc.entities, [
        makeSecView19("sec-a", "断面A", "Y", 820, 300),
        makeSecView19("sec-b", "断面B", "Y", 80, 300),
        makeSecView19("sec-c", "断面C", "Y", 820, 500),
        makeSecView19("sec-legacy", "断面レガシー右", "Y", 820, 120),
      ]),
      cadData: sec19YDoc,
    },
    {
      ...makeDrawing("d19-sx", "X断面", "STRUCTURAL", sec19XDoc.entities, [
        makeSecView19("sec-top", "断面上", "X", 400, 40),
        makeSecView19("sec-bot", "断面下", "X", 400, 620),
      ]),
      cadData: sec19XDoc,
    },
  ];

  const allDisc19 = new Set<DrawingDiscipline>(DISCIPLINE_OPTIONS.map((d) => d.value));
  const scene19 = build25DScene(inputs19, allDisc19, new Set());
  const byTitle = (label: string) =>
    scene19.verticalPlanes.find((vp) => vp.drawingTitle === label)!;

  const vpA = byTitle("断面A");
  const vpB = byTitle("断面B");
  const vpC = byTitle("断面C");
  const vpLegacy = byTitle("断面レガシー右");
  const vpTop = byTitle("断面上");
  const vpBot = byTitle("断面下");

  assert.ok((vpB.planeX ?? 0) < scene19.bounds.minX, "left anchor must sit on -X side");
  assert.ok((vpA.planeX ?? 0) > scene19.bounds.maxX, "right anchor A must sit on +X side");
  assert.ok((vpC.planeX ?? 0) > scene19.bounds.maxX, "right anchor C must sit on +X side");
  assert.ok(
    Math.abs((vpA.planeX ?? 0) - (vpC.planeX ?? 0)) >= 600,
    "multiple sections on same side must stagger without overlap"
  );
  assert.ok(
    (vpLegacy.planeX ?? 0) > scene19.bounds.maxX,
    "legacy connection without explicit anchorSide must fallback to card side (+X)"
  );
  assert.ok((vpTop.planeY ?? 0) > scene19.bounds.maxY, "top anchor must sit on +Y side");
  assert.ok((vpBot.planeY ?? 0) < scene19.bounds.minY, "bottom anchor must sit on -Y side");

  // 19B. Unified green color on ALL 2D drawing sheets; 3D solid body colors remain unchanged
  assert.equal(DRAWING_SHEET_2D_COLOR, "#22c55e");
  for (const vp of scene19.verticalPlanes) {
    assert.equal(vp.color, DRAWING_SHEET_2D_COLOR, `vertical sheet ${vp.drawingTitle} must be green`);
  }
  assert.ok((scene19.planSheets?.length ?? 0) >= 2);
  for (const ps of scene19.planSheets || []) {
    assert.equal(ps.color, DRAWING_SHEET_2D_COLOR, `plan sheet ${ps.drawingTitle} must be green`);
  }
  const structSolid = scene19.boxes.find((b) => !b.isUpperPlanWall && b.discipline === "STRUCTURAL");
  const upperSolid = scene19.boxes.find((b) => b.isUpperPlanWall);
  assert.ok(structSolid && structSolid.color === "#f59e0b", "target floor solid keeps orange/amber");
  assert.ok(upperSolid && upperSolid.color === UPPER_PLAN_WALL_COLOR, "upper floor solid keeps sky-blue");

  // 19C. Edge-only DXF hit testing (no BBox/fill interior hits; nearest candidate wins over array order)
  const innerLine: CadEntity = {
    id: "inner-line",
    type: "line",
    layerId: "layer-1",
    color: "#ffffff",
    lineWidth: 1,
    lineStyle: "solid",
    p1: { x: 200, y: 500 },
    p2: { x: 800, y: 500 },
  };
  const outerRect: CadEntity = {
    id: "outer-orange-rect",
    type: "rect",
    layerId: "layer-1",
    color: "#f97316",
    lineWidth: 1,
    lineStyle: "solid",
    x: 0,
    y: 0,
    width: 1000,
    height: 1000,
  };
  const outerClosedPoly: CadEntity = {
    id: "outer-poly",
    type: "polyline",
    layerId: "layer-1",
    color: "#f97316",
    lineWidth: 1,
    lineStyle: "solid",
    closed: true,
    points: [
      { x: 2000, y: 0 },
      { x: 3000, y: 0 },
      { x: 3000, y: 1000 },
      { x: 2000, y: 1000 },
    ],
  };
  const circleEnt: CadEntity = {
    id: "circle-frame",
    type: "circle",
    layerId: "layer-1",
    color: "#f97316",
    lineWidth: 1,
    lineStyle: "solid",
    center: { x: 4500, y: 500 },
    radius: 400,
  };
  const farLineHigherIdx: CadEntity = {
    id: "far-line",
    type: "line",
    layerId: "layer-1",
    color: "#ffffff",
    lineWidth: 1,
    lineStyle: "solid",
    p1: { x: 200, y: 508 },
    p2: { x: 800, y: 508 },
  };

  // outerRect placed AFTER innerLine (higher array index) to prove interior never steals click
  const hitIndex = new CadSpatialIndex([
    innerLine,
    outerRect,
    outerClosedPoly,
    circleEnt,
    farLineHigherIdx,
  ]);

  assert.equal(hitTestEntity(outerRect, { x: 500, y: 250 }, 15), false, "closed rect interior must not hit");
  assert.equal(pickEntityFromIndex(hitIndex, { x: 500, y: 250 }, 15), undefined, "empty interior click returns undefined");
  assert.equal(pickEntityFromIndex(hitIndex, { x: 500, y: 501 }, 15)?.id, "inner-line", "inner line beats higher-index outer rect & farther parallel line");
  assert.equal(pickEntityFromIndex(hitIndex, { x: 500, y: 2 }, 15)?.id, "outer-orange-rect", "clicking outer rect edge hits outer rect");
  assert.equal(hitTestEntity(outerClosedPoly, { x: 2500, y: 500 }, 15), false, "closed polyline interior must not hit");
  assert.equal(pickEntityFromIndex(hitIndex, { x: 2500, y: 3 }, 15)?.id, "outer-poly", "closed polyline edge must hit");
  assert.equal(hitTestEntity(circleEnt, { x: 4500, y: 500 }, 15), false, "circle center must not hit");
  assert.equal(hitTestEntity(circleEnt, { x: 4900, y: 500 }, 15), true, "circle perimeter must hit");
}

// 20. Streaming low-memory DXF parser, Cloud Run 1Gi config, and FC favicon regressions
{
  const syntheticDxf = [
    "0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1015", "0", "ENDSEC",
    "0", "SECTION", "2", "CLASSES", "0", "CLASS", "1", "DUMMY", "0", "ENDSEC",
    "0", "SECTION", "2", "TABLES",
    "0", "TABLE", "2", "LAYER",
    "0", "LAYER", "2", "WALL", "70", "0", "62", "1", "6", "DASHED",
    "0", "ENDTAB",
    "0", "TABLE", "2", "LTYPE",
    "0", "LTYPE", "2", "DASHED", "49", "2.0", "49", "-1.0",
    "0", "ENDTAB",
    "0", "ENDSEC",
    "0", "SECTION", "2", "BLOCKS",
    "0", "BLOCK", "2", "SYM", "10", "0", "20", "0",
    "0", "LINE", "8", "0", "10", "0", "20", "0", "11", "100", "21", "0",
    "0", "ENDBLK",
    "0", "ENDSEC",
    "0", "SECTION", "2", "ENTITIES",
    // Unsupported HATCH entity with heavy dummy vertex pairs (must be skipped cleanly)
    "0", "HATCH", "8", "WALL", "10", "0", "20", "0", "91", "1", "93", "200",
    ...Array.from({ length: 200 }, (_, i) => ["10", String(i), "20", String(i)]).flat(),
    "0", "LINE", "8", "WALL", "10", "0", "20", "0", "11", "500", "21", "0",
    "0", "LWPOLYLINE", "8", "WALL", "70", "1", "10", "0", "20", "0", "10", "200", "20", "0", "10", "200", "20", "100",
    "0", "INSERT", "2", "SYM", "8", "WALL", "10", "1000", "20", "500",
    "0", "TEXT", "8", "WALL", "10", "10", "20", "20", "40", "150", "1", "  KEEP SPACES",
    "0", "ENDSEC",
    "0", "SECTION", "2", "OBJECTS", "0", "DICTIONARY", "3", "ROOT", "0", "ENDSEC",
    "0", "EOF",
  ].join("\n");

  const parsed = parseImportedCadBuffer("stream-test.dxf", Buffer.from(syntheticDxf, "utf8"));
  assert.equal(parsed.layers.length, 1);
  assert.equal(parsed.layers[0].name, "WALL");
  assert.equal(parsed.layers[0].lineStyle, "dashed");
  assert.equal(parsed.entities.length, 4, "must emit LINE + LWPOLYLINE + expanded INSERT + TEXT and skip HATCH");
  const textEnt = parsed.entities.find((e) => e.type === "text");
  assert.ok(textEnt && textEnt.type === "text" && textEnt.text === "  KEEP SPACES", "DXF code 1 leading spaces preserved");

  // Favicon & proxy allowlist & Cloud Run memory check
  const svgPath = path.join(process.cwd(), "src/app/icon.svg");
  const icoPath = path.join(process.cwd(), "src/app/favicon.ico");
  assert.ok(fs.existsSync(svgPath), "src/app/icon.svg must exist");
  assert.ok(fs.existsSync(icoPath), "src/app/favicon.ico must exist");
  const icoBuf = fs.readFileSync(icoPath);
  assert.ok(icoBuf.length > 100, "favicon.ico must be non-empty");
  assert.equal(icoBuf.subarray(0, 4).toString("hex"), "00000100", "favicon.ico must have valid ICO magic header");

  const proxySrc = fs.readFileSync(path.join(process.cwd(), "src/proxy.ts"), "utf8");
  assert.ok(proxySrc.includes('"/favicon.ico"'), "proxy must allow /favicon.ico");
  assert.ok(proxySrc.includes('"/icon.svg"'), "proxy must allow /icon.svg");

  const cloudBuildSrc = fs.readFileSync(path.join(process.cwd(), "cloudbuild-fitcad.yaml"), "utf8");
  assert.ok(cloudBuildSrc.includes("--memory=1Gi"), "Cloud Run memory must be upgraded to 1Gi");
}

// 21. Public showcase plans (Free / Personal / Basic / Team / Pro)
{
  const byId = new Map(PUBLIC_SHOWCASE_PLANS.map((p) => [p.id, p]));
  assert.equal(PUBLIC_SHOWCASE_PLANS.length, 5);
  assert.equal(byId.get("free")?.priceDisplay, "無料");
  assert.equal(byId.get("personal")?.priceDisplay, "準備中");
  assert.equal(byId.get("basic")?.priceDisplay, "準備中");
  assert.equal(byId.get("team")?.priceDisplay, "準備中");
  assert.equal(byId.get("pro")?.priceDisplay, "準備中");
  assert.equal(byId.get("free")?.initialTenantTotalLabel, "5件");
  assert.equal(byId.get("personal")?.initialTenantTotalLabel, "30件");
  assert.equal(byId.get("basic")?.initialTenantTotalLabel, "200件");
  assert.equal(byId.get("team")?.initialTenantTotalLabel, "2,000件");
  assert.equal(byId.get("pro")?.initialTenantTotalLabel, "9,000件");
}

// 22. Inline Text Formatting + Analytical 2D Drawing & Editing Solvers
{
  // 22a. Circle modes: 2-point, 3-point, TTR (2 tangents + radius), TTT (3 tangents)
  const c2 = computeCircleTwoPoints({ x: 0, y: 0 }, { x: 1000, y: 0 });
  assert.ok(c2);
  assert.deepEqual(c2.center, { x: 500, y: 0 });
  assert.equal(c2.radius, 500);

  const c3 = computeCircleThreePoints(
    { x: 0, y: 0 },
    { x: 600, y: 0 },
    { x: 0, y: 800 }
  );
  assert.ok(c3);
  assert.deepEqual(c3.center, { x: 300, y: 400 });
  assert.equal(c3.radius, 500);
  assert.equal(
    computeCircleThreePoints({ x: 0, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 200 }),
    null,
    "collinear points must return null"
  );

  const xAxis = { p1: { x: -2000, y: 0 }, p2: { x: 2000, y: 0 } };
  const yAxis = { p1: { x: 0, y: -2000 }, p2: { x: 0, y: 2000 } };
  const ttrQ1 = computeCircleTangentTangentRadius(
    xAxis,
    yAxis,
    300,
    { x: 400, y: 0 },
    { x: 0, y: 400 }
  );
  assert.ok(ttrQ1);
  assert.deepEqual(ttrQ1.center, { x: 300, y: 300 });
  assert.equal(ttrQ1.radius, 300);

  const ttrQ2 = computeCircleTangentTangentRadius(
    xAxis,
    yAxis,
    300,
    { x: -400, y: 0 },
    { x: 0, y: 400 }
  );
  assert.ok(ttrQ2);
  assert.deepEqual(ttrQ2.center, { x: -300, y: 300 });

  // TTT: incircle of 3000-4000-5000 right triangle -> r = 1000, center = (1000, 1000)
  const triHyp = { p1: { x: 3000, y: 0 }, p2: { x: 0, y: 4000 } };
  const tttIncircle = computeCircleThreeTangents(
    { p1: { x: 0, y: 0 }, p2: { x: 3000, y: 0 } },
    { p1: { x: 0, y: 0 }, p2: { x: 0, y: 4000 } },
    triHyp,
    { x: 1000, y: 0 },
    { x: 0, y: 1000 },
    { x: 1500, y: 2000 }
  );
  assert.ok(tttIncircle);
  assert.ok(Math.abs(tttIncircle.center.x - 1000) < 0.5);
  assert.ok(Math.abs(tttIncircle.center.y - 1000) < 0.5);
  assert.ok(Math.abs(tttIncircle.radius - 1000) < 0.5);

  // 22b. Arc modes: 3-point, start-center-end, start-end-radius
  const arc3 = computeArcThreePoints(
    { x: 1000, y: 0 },
    { x: 0, y: 1000 },
    { x: -1000, y: 0 }
  );
  assert.ok(arc3);
  assert.deepEqual(arc3.center, { x: 0, y: 0 });
  assert.equal(arc3.radius, 1000);
  assert.equal(
    isAngleWithinArcSweep(Math.PI / 2, arc3.startAngle, arc3.endAngle),
    true,
    "3-point arc must sweep through the middle point at +Y"
  );

  const arcSce = computeArcStartCenterEnd(
    { x: 500, y: 0 },
    { x: 0, y: 0 },
    { x: 0, y: 500 }
  );
  assert.ok(arcSce);
  assert.equal(arcSce.radius, 500);
  assert.equal(
    isAngleWithinArcSweep(Math.PI / 4, arcSce.startAngle, arcSce.endAngle),
    true
  );

  const arcSer = computeArcStartEndRadius(
    { x: 0, y: 0 },
    { x: 1000, y: 0 },
    500,
    { x: 500, y: 500 }
  );
  assert.ok(arcSer);
  assert.deepEqual(arcSer.center, { x: 500, y: 0 });
  assert.equal(arcSer.radius, 500);
  assert.equal(
    computeArcStartEndRadius({ x: 0, y: 0 }, { x: 1000, y: 0 }, 400),
    null,
    "radius smaller than half chord must return null"
  );

  // 22c. Rotated rectangle & regular polygon (inscribed vs circumscribed)
  const rotRect = computeRotatedRectPoints(
    { x: 0, y: 0 },
    { x: 1000, y: 1000 },
    { x: 0, y: 1000 }
  );
  assert.ok(rotRect && rotRect.length === 4);
  const baseLen = dist2D(rotRect[0], rotRect[1]);
  const sideLen = dist2D(rotRect[1], rotRect[2]);
  assert.ok(Math.abs(baseLen - Math.SQRT2 * 1000) < 1);
  assert.ok(Math.abs(sideLen - Math.SQRT1_2 * 1000) < 1);

  const hexInscribed = getPolygonVertices({
    center: { x: 0, y: 0 },
    radius: 1000,
    sides: 6,
    polygonMode: "inscribed",
  });
  const hexCircumscribed = getPolygonVertices({
    center: { x: 0, y: 0 },
    radius: 1000,
    sides: 6,
    polygonMode: "circumscribed",
  });
  assert.ok(Math.abs(dist2D({ x: 0, y: 0 }, hexInscribed[0]) - 1000) < 0.1);
  const hexApothem = projectPointToSegment(
    { x: 0, y: 0 },
    hexCircumscribed[0],
    hexCircumscribed[1]
  ).distance;
  assert.ok(
    Math.abs(hexApothem - 1000) < 0.5,
    "circumscribed polygon edge apothem must equal specified radius"
  );

  // 22d. Offset (polyline & arc), Fillet, Chamfer, Trim, Extend, Mirror, Array, Explode & Join
  const polySrc: CadEntity = {
    id: "pl-ofs",
    type: "polyline",
    layerId: "layer-1",
    color: "BYLAYER",
    lineStyle: "BYLAYER",
    lineWidth: 0,
    points: [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 1000 },
    ],
  };
  const ofsPoly = createOffsetEntity(polySrc, 100, { x: 200, y: 200 }, "pl-ofs-out");
  assert.ok(ofsPoly && ofsPoly.type === "polyline");
  assert.equal(ofsPoly.points.length, 3);
  assert.deepEqual(ofsPoly.points[1], { x: 900, y: 100 });

  const lineH: LineEntity = {
    id: "l-h",
    type: "line",
    layerId: "layer-1",
    color: "BYLAYER",
    lineStyle: "BYLAYER",
    lineWidth: 0,
    p1: { x: 0, y: 0 },
    p2: { x: 1000, y: 0 },
  };
  const lineV: LineEntity = {
    id: "l-v",
    type: "line",
    layerId: "layer-1",
    color: "BYLAYER",
    lineStyle: "BYLAYER",
    lineWidth: 0,
    p1: { x: 0, y: 0 },
    p2: { x: 0, y: 1000 },
  };
  const fil = applyFilletBetweenLines(
    lineH,
    lineV,
    200,
    "fil-arc",
    { x: 800, y: 0 },
    { x: 0, y: 800 }
  );
  assert.ok(fil && fil.filletArc);
  assert.deepEqual(fil.filletArc.center, { x: 200, y: 200 });
  assert.equal(fil.filletArc.radius, 200);

  const cha = applyChamferBetweenLines(
    lineH,
    lineV,
    150,
    250,
    "cha-ln",
    { x: 800, y: 0 },
    { x: 0, y: 800 }
  );
  assert.ok(cha && cha.chamferLine);
  assert.deepEqual(cha.chamferLine.p1, { x: 150, y: 0 });
  assert.deepEqual(cha.chamferLine.p2, { x: 0, y: 250 });

  // Trim & Extend
  const crossBoundary: LineEntity = {
    id: "bnd-1",
    type: "line",
    layerId: "layer-1",
    color: "BYLAYER",
    lineStyle: "BYLAYER",
    lineWidth: 0,
    p1: { x: 500, y: -500 },
    p2: { x: 500, y: 500 },
  };
  const trimmed = trimLineEntityAtClick(lineH, { x: 800, y: 0 }, [crossBoundary]);
  assert.equal(trimmed.length, 1);
  assert.deepEqual(trimmed[0].p1, { x: 0, y: 0 });
  assert.deepEqual(trimmed[0].p2, { x: 500, y: 0 });

  const shortLine: LineEntity = { ...lineH, p2: { x: 300, y: 0 } };
  const extended = extendLineEntityAtClick(shortLine, { x: 290, y: 0 }, [crossBoundary]);
  assert.ok(extended);
  assert.deepEqual(extended.p2, { x: 500, y: 0 });

  // Mirror across Y axis (x = 0)
  const mirrored = mirrorEntityAcrossAxis(
    { ...lineH, p1: { x: 200, y: 100 }, p2: { x: 600, y: 300 } },
    { x: 0, y: 0 },
    { x: 0, y: 1000 },
    "mir-1"
  );
  assert.equal(mirrored.type, "line");
  if (mirrored.type === "line") {
    assert.deepEqual(mirrored.p1, { x: -200, y: 100 });
    assert.deepEqual(mirrored.p2, { x: -600, y: 300 });
  }

  // Rectangular & Polar Array
  const rectArr = createRectangularArray(
    [shortLine],
    { rows: 2, cols: 3, rowSpacingMm: 500, colSpacingMm: 1000 },
    "rarr"
  );
  assert.equal(rectArr.length, 5, "2x3 rectangular array creates 5 additional copies");

  const polarArr = createPolarArray(
    [shortLine],
    { center: { x: 0, y: 0 }, count: 6, totalAngleDeg: 360, rotateItems: true },
    "parr"
  );
  assert.equal(polarArr.length, 5, "6-item polar array creates 5 additional rotated copies");

  // Explode & Join round-trip
  const boxEnt: CadEntity = {
    id: "box-1",
    type: "rect",
    layerId: "layer-1",
    color: "BYLAYER",
    lineStyle: "BYLAYER",
    lineWidth: 0,
    x: 0,
    y: 0,
    width: 1200,
    height: 800,
  };
  const exp = explodeEntities([boxEnt], "exp");
  assert.equal(exp.explodedCount, 1);
  assert.equal(exp.generatedCount, 4);
  const joined = joinEntitiesToPolylines(exp.result, "join");
  assert.equal(joined.polylines.length, 1);
  assert.equal(joined.polylines[0].closed, true);
  assert.equal(joined.polylines[0].points.length, 4);

  // 22e. Formatted TextEntity bounding box, hit-test, command aliases, and focus guard audit
  const styledText: TextEntity = {
    id: "txt-styled",
    type: "text",
    layerId: "layer-1",
    color: "#3b82f6",
    lineStyle: "BYLAYER",
    lineWidth: 0,
    position: { x: 1000, y: 2000 },
    text: "RC造 基礎梁符号\nFG1 (600×1200)",
    fontSize: 200,
    fontFamily: "serif",
    bold: true,
    italic: true,
    underline: true,
    strikethrough: false,
    alignH: "right",
    alignV: "top",
    rotation: 0,
  };
  const txtBb = getEntityBoundingBox(styledText);
  assert.ok(txtBb.maxX <= 1000.1 && txtBb.minX < 200, "right-aligned text bbox extends to the left of anchor");
  assert.ok(txtBb.maxY <= 2000.1 && txtBb.minY < 1600, "top-aligned 2-line text bbox extends below anchor");
  assert.equal(hitTestEntity(styledText, { x: 600, y: 1800 }, 10), true);

  assert.equal(resolveCommandAlias("CHA"), "chamfer");
  assert.equal(resolveCommandAlias("EX"), "extend");
  assert.equal(resolveCommandAlias("MI"), "mirror");
  assert.equal(resolveCommandAlias("AR"), "array");
  assert.equal(resolveCommandAlias("XP"), "explode");
  assert.equal(resolveCommandAlias("J"), "join");
  assert.equal(resolveCommandAlias("TX"), "text");

  // Ensure CadEditorClient only uses data-cad-control-input="true" on the 3 HUD/command inputs (4 total with dynDist + dynAngle + offsetInput + commandInput)
  const editorSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/editor/[drawingId]/CadEditorClient.tsx"),
    "utf8"
  );
  const controlAttrMatches = editorSrc.match(/data-cad-control-input="true"/g) || [];
  assert.equal(
    controlAttrMatches.length,
    3,
    "only dynDistInputRef, dynAngleInputRef, and commandInputRef in CadEditorClient (plus CursorDynamicInputOverlay) may carry data-cad-control-input"
  );
  assert.ok(
    editorSrc.includes("<FloatingTextEditorOverlay"),
    "FloatingTextEditorOverlay must be mounted in CadEditorClient"
  );
  const overlaySrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/FloatingTextEditorOverlay.tsx"),
    "utf8"
  );
  assert.equal(
    overlaySrc.includes('data-cad-control-input="true"'),
    false,
    "FloatingTextEditorOverlay inputs must never carry data-cad-control-input"
  );
}

// 23. All-Device Responsive Layout: Category Toolbar, Zero Horizontal Scrollbars, & 100dvh / max-h-[90dvh]
{
  // 23a. Category groups + select + measure cover 100% of CAD_TOOL_DEFINITIONS without duplicates
  const groupedIds: string[] = [];
  for (const grp of CAD_TOOLBAR_CATEGORY_GROUPS) {
    assert.ok(grp.tools.includes(grp.defaultTool), `category ${grp.id} defaultTool must belong to its group`);
    for (const tId of grp.tools) {
      groupedIds.push(tId);
      assert.equal(
        getToolbarCategoryForTool(tId),
        grp.id,
        `getToolbarCategoryForTool(${tId}) must return ${grp.id}`
      );
    }
  }
  assert.equal(
    new Set(groupedIds).size,
    groupedIds.length,
    "toolbar category groups must not duplicate any tool"
  );
  assert.equal(getToolbarCategoryForTool("select"), null);
  assert.equal(getToolbarCategoryForTool("measure"), null);
  assert.equal(getToolbarCategoryForTool("pasteBase"), null);

  const allCovered = new Set(["select", "measure", ...groupedIds]);
  const definedIds = CAD_TOOL_DEFINITIONS.map((d) => d.id);
  assert.equal(allCovered.size, definedIds.length, "category toolbar must cover every defined tool");
  for (const id of definedIds) {
    assert.ok(allCovered.has(id), `tool ${id} must be reachable from CadCategoryToolbar`);
  }

  // 23b. Static layout & scrollbar audit
  const readSrc = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");
  const editorSrc = readSrc("src/app/editor/[drawingId]/CadEditorClient.tsx");
  const toolbarSrc = readSrc("src/components/CadCategoryToolbar.tsx");
  const qrSrc = readSrc("src/app/v/[token]/PublicQrViewerClient.tsx");
  const publicShellSrc = readSrc("src/components/PublicSiteShell.tsx");
  const clashSrc = readSrc("src/app/clash-check/ClashCheckClient.tsx");
  const projectsSrc = readSrc("src/app/projects/ProjectsClient.tsx");
  const overlaySrc = readSrc("src/components/FloatingTextEditorOverlay.tsx");

  assert.equal(editorSrc.includes("overflow-x-auto"), false, "CadEditorClient must not use overflow-x-auto");
  assert.equal(toolbarSrc.includes("overflow-x-auto"), false, "CadCategoryToolbar must not use overflow-x-auto");
  assert.equal(qrSrc.includes("overflow-x-auto"), false, "PublicQrViewerClient must not use overflow-x-auto");
  assert.equal(publicShellSrc.includes("overflow-x-auto"), false, "PublicSiteShell must not use overflow-x-auto");

  assert.ok(editorSrc.includes("h-[100dvh]"), "CadEditorClient root must use h-[100dvh]");
  assert.equal(editorSrc.includes("h-screen"), false, "CadEditorClient must not use h-screen");
  assert.ok(editorSrc.includes("flex-1 min-h-0"), "CadEditorClient workspace must use flex-1 min-h-0");
  assert.ok(editorSrc.includes("<CadCategoryToolbar"), "CadEditorClient must mount CadCategoryToolbar");
  assert.equal(editorSrc.includes("max-h-[92vh]"), false, "CadEditorClient modals must use max-h-[90dvh]");

  assert.ok(qrSrc.includes("h-[100dvh]"), "PublicQrViewerClient root must use h-[100dvh]");
  assert.equal(qrSrc.includes("h-screen"), false, "PublicQrViewerClient must not use h-screen");

  assert.ok(clashSrc.includes("h-[100dvh]"), "ClashCheckClient root must use h-[100dvh]");
  assert.equal(clashSrc.includes("h-screen"), false, "ClashCheckClient must not use h-screen");
  assert.equal(clashSrc.includes("max-h-[88vh]"), false, "ClashCheckClient must use max-h-[90dvh]");

  assert.equal(projectsSrc.includes("max-h-[88vh]"), false, "ProjectsClient must use max-h-[90dvh]");
  assert.equal(projectsSrc.includes("max-h-[90vh]"), false, "ProjectsClient must use max-h-[90dvh]");

  assert.ok(overlaySrc.includes("ResizeObserver") && overlaySrc.includes("barRef"), "FloatingTextEditorOverlay must measure bar size via ResizeObserver");
}

// 24. 3D View Discipline Filter Removal & Slim Side Panes (220px / 240px)
{
  const readSrc = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");
  const clashSrc = readSrc("src/app/clash-check/ClashCheckClient.tsx");
  const viewerSrc = readSrc("src/components/ModelViewer3DCanvas.tsx");

  assert.ok(clashSrc.includes("ALL_DISCIPLINES"), "ClashCheckClient must use ALL_DISCIPLINES");
  assert.ok(clashSrc.includes("lg:w-[220px]"), "Left model list pane must be 220px on desktop");
  assert.ok(clashSrc.includes("lg:w-[240px]"), "Right clash/comment pane must be 240px on desktop");
  assert.ok(clashSrc.includes("toggle-left-pane-btn"), "Left pane toggle button must exist");
  assert.ok(clashSrc.includes("toggle-right-pane-btn"), "Right pane toggle button must exist");
  assert.ok(clashSrc.includes("h-[100dvh]"), "ClashCheckClient root must keep h-[100dvh]");
  assert.ok(clashSrc.includes("flex-1 min-h-0"), "ClashCheckClient layout must keep flex-1 min-h-0");
  assert.equal(clashSrc.includes("discipline-toggle-"), false, "Discipline filter buttons must be removed");
  assert.equal(clashSrc.includes("visibleDisciplines"), false, "visibleDisciplines state must be removed");
  assert.equal(clashSrc.includes("toggleDiscipline"), false, "toggleDiscipline handler must be removed");
  assert.equal(clashSrc.includes("lg:col-span-3"), false, "Old 3-col side panes must be replaced");
  assert.equal(clashSrc.includes("lg:col-span-6"), false, "Old 6-col center pane must be replaced");
  assert.equal(clashSrc.includes("overflow-x-auto"), false, "ClashCheckClient must not use overflow-x-auto");

  assert.ok(viewerSrc.includes("model-3d-topbar"), "ModelViewer3DCanvas must render consolidated top bar");
  assert.ok(viewerSrc.includes("flex-wrap"), "ModelViewer3DCanvas top bar must wrap cleanly");
  assert.ok(viewerSrc.includes("上層階表示"), "Upper floor toggle label must be 上層階表示");
  assert.ok(viewerSrc.includes("2D図面シート"), "2D sheet toggle must be present in top bar");
  assert.ok(viewerSrc.includes("図面切替"), "Sheet panel toggle must be present in top bar");
  assert.ok(viewerSrc.includes("赤: 干渉箇所"), "Legend must include 赤: 干渉箇所");
  assert.ok(viewerSrc.includes("青: 図面確認線"), "Legend must include 青: 図面確認線");
  assert.ok(viewerSrc.includes("黄: 非直交注記"), "Legend must include 黄: 非直交注記");
  assert.equal(viewerSrc.includes("overflow-x-auto"), false, "ModelViewer3DCanvas must not use overflow-x-auto");
}

// 25. Column/Footing 3D Recognition (Hatching Optional), Beam Merge/Dedup, & Pane Toggle Unification
{
  const makeLine25 = (id: string, x1: number, y1: number, x2: number, y2: number, layerId = "l-str"): CadEntity => ({
    id,
    type: "line",
    layerId,
    color: "#f59e0b",
    lineWidth: 1,
    lineStyle: "solid",
    p1: { x: x1, y: y1 },
    p2: { x: x2, y: y2 },
  });

  // 25a & 25b: Columns without hatching (rect, 4-line square, closed polyline) + hatched footing + nested footing/pedestal
  const planEntities25: CadEntity[] = [
    // Column A: rect entity at grid intersection (1000, 1000), NO hatching
    { id: "col-a-rect", type: "rect", layerId: "l-str", color: "#f59e0b", lineWidth: 1, lineStyle: "solid", x: 700, y: 700, width: 600, height: 600 },
    // Column B: 4 individual lines at grid intersection (5000, 1000), NO hatching
    makeLine25("col-b-0", 4700, 700, 5300, 700),
    makeLine25("col-b-1", 5300, 700, 5300, 1300),
    makeLine25("col-b-2", 5300, 1300, 4700, 1300),
    makeLine25("col-b-3", 4700, 1300, 4700, 700),
    // Column C: closed polyline away from grid intersection (3000, 3000), NO hatching
    {
      id: "col-c-poly",
      type: "polyline",
      layerId: "l-str",
      color: "#f59e0b",
      lineWidth: 1,
      lineStyle: "solid",
      closed: true,
      points: [
        { x: 2700, y: 2700 },
        { x: 3300, y: 2700 },
        { x: 3300, y: 3300 },
        { x: 2700, y: 3300 },
      ],
    },
    // Footing D: 4-line 1400x1400 at (1000, 5000) WITH 6 diagonal 45° hatch lines
    makeLine25("ftg-d-0", 300, 4300, 1700, 4300),
    makeLine25("ftg-d-1", 1700, 4300, 1700, 5700),
    makeLine25("ftg-d-2", 1700, 5700, 300, 5700),
    makeLine25("ftg-d-3", 300, 5700, 300, 4300),
    makeLine25("ftg-d-h0", 400, 4400, 800, 4800),
    makeLine25("ftg-d-h1", 400, 4700, 1100, 5400),
    makeLine25("ftg-d-h2", 600, 4400, 1600, 5400),
    makeLine25("ftg-d-h3", 900, 4400, 1600, 5100),
    makeLine25("ftg-d-h4", 1200, 4400, 1600, 4800),
    makeLine25("ftg-d-h5", 400, 5000, 1000, 5600),
    // Nested E: 1600x1600 outer footing + 600x600 inner column pedestal at (5000, 5000)
    { id: "nest-e-ftg", type: "rect", layerId: "l-str", color: "#f59e0b", lineWidth: 1, lineStyle: "solid", x: 4200, y: 4200, width: 1600, height: 1600 },
    { id: "nest-e-col", type: "rect", layerId: "l-str", color: "#f59e0b", lineWidth: 1, lineStyle: "solid", x: 4700, y: 4700, width: 600, height: 600 },
    // 25c: Underground beam along Y1 (y=1000, 400mm wide: y=800 & y=1200) between Col A (x=1300) and Col B (x=4700)
    // Intentionally fragmented & duplicated (5 segments across top/bottom rails) + slight penetration into columns
    makeLine25("bm-top-1", 1260, 1200, 2900, 1200),
    makeLine25("bm-top-2", 2880, 1200, 4740, 1200),
    makeLine25("bm-top-dup", 1300, 1200, 4700, 1200),
    makeLine25("bm-bot-1", 1280, 800, 3050, 800),
    makeLine25("bm-bot-2", 3070, 800, 4730, 800),
  ];

  const planDoc25 = {
    ...makeDoc(planEntities25),
    layers: [
      { id: "l-str", name: "01_構造", color: "#f59e0b", visible: true, locked: false, lineWidth: 1, lineStyle: "solid" },
      { id: "l-grid", name: "02_通り芯", color: "#00ffff", visible: true, locked: false, lineWidth: 1, lineStyle: "center" },
    ],
  } as unknown as CadDocument;

  const planView25: DrawingViewDefinition = {
    id: "vp-plan-25",
    label: "基礎伏図25",
    sourceDrawingId: "d-plan-25",
    kind: "plan",
    discipline: "GROUND",
    cropBounds: { x: 0, y: 0, width: 6500, height: 6500 },
    scale: { scaleDenominator: 100, sourceSheetScaleDenominator: 100, calibrationFactor: 1, calibrationMode: "scale" },
    canvasPosition: { x: 400, y: 300, order: 0 },
    planAnchor: { x: 0, y: 0, gridLabelX: "X1", gridLabelY: "Y1", elevationMm: -1200, extrusionHeightMm: 1200 },
    savedGridLines: [
      { id: "g25-x1", orientation: "vertical", posOnAxis: 1000, x1: 1000, y1: 0, x2: 1000, y2: 6500, midX: 1000, midY: 3250, label: "X1" },
      { id: "g25-x2", orientation: "vertical", posOnAxis: 5000, x1: 5000, y1: 0, x2: 5000, y2: 6500, midX: 5000, midY: 3250, label: "X2" },
      { id: "g25-y1", orientation: "horizontal", posOnAxis: 1000, x1: 0, y1: 1000, x2: 6500, y2: 1000, midX: 3250, midY: 1000, label: "Y1" },
      { id: "g25-y2", orientation: "horizontal", posOnAxis: 5000, x1: 0, y1: 5000, x2: 6500, y2: 5000, midX: 3250, midY: 5000, label: "Y2" },
    ],
    gridConnections: [
      { id: "c25-x1", fromViewId: "vp-plan-25", fromGridId: "g25-x1", toViewId: "vp-sec-25", toGridId: "gs25-x1" },
      { id: "c25-x2", fromViewId: "vp-plan-25", fromGridId: "g25-x2", toViewId: "vp-sec-25", toGridId: "gs25-x2" },
    ],
  };

  const secDoc25 = {
    ...makeDoc([
      makeLine25("s25-bot", 0, 0, 6500, 0),
      makeLine25("s25-top", 0, 1200, 6500, 1200),
    ]),
    layers: planDoc25.layers,
  } as unknown as CadDocument;

  const secView25: DrawingViewDefinition = {
    id: "vp-sec-25",
    label: "基礎断面25",
    sourceDrawingId: "d-sec-25",
    kind: "section",
    discipline: "GROUND",
    cropBounds: { x: 0, y: 0, width: 6500, height: 1500 },
    scale: { scaleDenominator: 100, sourceSheetScaleDenominator: 100, calibrationFactor: 1, calibrationMode: "scale" },
    canvasPosition: { x: 400, y: 560, order: 1 },
    sectionAnchor: { x: 0, y: 1200, gridLabel: "X1", levelLabel: "GL", elevationMm: 0, orientationAxis: "X", planeOffsetMm: 0 },
    savedGridLines: [
      { id: "gs25-x1", orientation: "vertical", posOnAxis: 1000, x1: 1000, y1: 0, x2: 1000, y2: 1500, midX: 1000, midY: 750, label: "X1" },
      { id: "gs25-x2", orientation: "vertical", posOnAxis: 5000, x1: 5000, y1: 0, x2: 5000, y2: 1500, midX: 5000, midY: 750, label: "X2" },
    ],
  };

  // Crossing MECHANICAL pipe intersecting the merged beam at (3000, 1000)
  const mechDoc25 = {
    ...makeDoc([makeLine25("mp-25", 3000, 0, 3000, 2000, "l-mech")]),
    layers: [
      { id: "l-mech", name: "03_設備", color: "#10b981", visible: true, locked: false, lineWidth: 1, lineStyle: "solid" },
    ],
  } as unknown as CadDocument;

  const mechPlan25: DrawingViewDefinition = {
    ...planView25,
    id: "vp-mech-25",
    label: "配管平面25",
    sourceDrawingId: "d-mech-25",
    discipline: "MECHANICAL",
    gridConnections: [
      { id: "cm25-x1", fromViewId: "vp-mech-25", fromGridId: "g25-x1", toViewId: "vp-msec-25", toGridId: "gs25-x1" },
      { id: "cm25-x2", fromViewId: "vp-mech-25", fromGridId: "g25-x2", toViewId: "vp-msec-25", toGridId: "gs25-x2" },
    ],
  };
  const mechSec25: DrawingViewDefinition = {
    ...secView25,
    id: "vp-msec-25",
    label: "配管断面25",
    sourceDrawingId: "d-msec-25",
    discipline: "MECHANICAL",
  };

  const scene25 = build25DScene(
    [
      { ...makeDrawing("d-plan-25", "基礎伏図", "GROUND", planEntities25, [planView25]), cadData: planDoc25 },
      { ...makeDrawing("d-sec-25", "基礎断面", "GROUND", secDoc25.entities, [secView25]), cadData: secDoc25 },
      { ...makeDrawing("d-mech-25", "配管図", "MECHANICAL", mechDoc25.entities, [mechPlan25]), cadData: mechDoc25 },
      { ...makeDrawing("d-msec-25", "配管断面", "MECHANICAL", secDoc25.entities, [mechSec25]), cadData: secDoc25 },
    ],
    ALL_DISC,
    new Set()
  );

  const groundBoxes = scene25.boxes.filter((b) => b.drawingId === "d-plan-25:vp-plan-25" && !b.isInterpolated);
  const cols25 = groundBoxes.filter((b) => b.memberKind === "column");
  const footings25 = groundBoxes.filter((b) => b.memberKind === "footing");
  const beams25 = groundBoxes.filter((b) => b.memberKind === "beam");

  // 4 columns: A (rect, no hatch), B (4 lines, no hatch), C (polyline, no hatch), E-inner (pedestal inside footing)
  assert.equal(cols25.length, 4, `expected 4 columns, got ${cols25.length}`);
  assert.equal(cols25.filter((c) => c.hasHatching === false).length, 4, "columns without hatching must still be recognized");
  for (const col of cols25) {
    assert.equal(col.zMin, -1200);
    assert.equal(col.zMax, 0);
  }

  // 2 footings: D (4 lines + 6 diagonal hatch lines, hasHatching=true) & E-outer (1600x1600 stepped footing)
  assert.equal(footings25.length, 2, `expected 2 footings, got ${footings25.length}`);
  const ftgD = footings25.find((f) => Math.abs(f.cx - 1000) < 50 && Math.abs(f.cy - 5000) < 50);
  assert.ok(ftgD, "hatched 1400x1400 footing D must be recognized");
  assert.equal(ftgD.hasHatching, true);
  assert.equal(ftgD.zMin, -1200);
  assert.equal(ftgD.zMax, 0);
  const ftgE = footings25.find((f) => Math.abs(f.cx - 5000) < 50 && Math.abs(f.cy - 5000) < 50);
  assert.ok(ftgE, "nested 1600x1600 footing E must be preserved alongside inner column");
  assert.ok(ftgE.zMax < 0 && ftgE.zMin === -1200, "outer footing enclosing inner column gets stepped height");

  // 0 diagonal hatch lines should survive as beams!
  assert.equal(beams25.length, 1, `5 fragmented/duplicate beam lines must merge into exactly 1 continuous beam, got ${beams25.length}`);
  assert.ok(Math.abs(beams25[0].width - 400) <= 5, `merged beam width should be 400mm, got ${beams25[0].width}`);
  assert.ok(Math.abs(beams25[0].aabb2D.minX - 1300) <= 5, `beam left end must snap flush to column face 1300, got ${beams25[0].aabb2D.minX}`);
  assert.ok(Math.abs(beams25[0].aabb2D.maxX - 4700) <= 5, `beam right end must snap flush to column face 4700, got ${beams25[0].aabb2D.maxX}`);

  // Direct unit check on pure helpers (extractColumnAndFootingFootprints2D, mergeAndCleanPlanBeams2D, deduplicateBoxes3D)
  assert.equal(typeof extractColumnAndFootingFootprints2D, "function");
  assert.equal(typeof mergeAndCleanPlanBeams2D, "function");
  const dupTestBoxes = deduplicateBoxes3D([
    beams25[0],
    { ...beams25[0], id: `${beams25[0].id}-dup` },
  ]);
  assert.equal(dupTestBoxes.length, 1, "deduplicateBoxes3D must drop near-identical duplicate solids");

  // Exactly 1 clash (merged beam vs crossing pipe), 0 self-clashes
  const clashes25 = detectModelClashes(scene25);
  assert.equal(clashes25.length, 1, `expected exactly 1 clash, got ${clashes25.length}`);
  assert.ok(Math.abs(clashes25[0].x - 3000) < 50);

  // 25d. Left & right pane collapse buttons unified into top header bar only
  const clashSrc25 = fs.readFileSync(
    path.join(process.cwd(), "src/app/clash-check/ClashCheckClient.tsx"),
    "utf8"
  );
  assert.ok(clashSrc25.includes("toggle-left-pane-btn"), "top header left pane toggle must remain");
  assert.ok(clashSrc25.includes("toggle-right-pane-btn"), "top header right pane toggle must remain");
  assert.equal(clashSrc25.includes("btn-collapse-left-pane"), false, "duplicate left pane close button must be removed");
  assert.equal(clashSrc25.includes("btn-collapse-right-pane"), false, "duplicate right pane close button must be removed");
  assert.ok(clashSrc25.includes("lg:w-[220px]"), "left pane must stay 220px");
  assert.ok(clashSrc25.includes("lg:w-[240px]"), "right pane must stay 240px");
  assert.ok(clashSrc25.includes("h-[100dvh]"), "ClashCheckClient root must stay h-[100dvh]");
  assert.ok(clashSrc25.includes("flex-1 min-h-0"), "ClashCheckClient must stay flex-1 min-h-0");
  assert.equal(clashSrc25.includes("overflow-x-auto"), false, "ClashCheckClient must have zero overflow-x-auto");
}

// 26. Drawing-Grouped Model Parts, Multi-Cutout, Flat Model Creation & Cross-Model Isolation
{
  const makePart26 = (id: string, drawingId: string, label: string, placed = true): DrawingViewDefinition => ({
    id,
    label,
    sourceDrawingId: drawingId,
    kind: label.includes("断面") ? "section" : "plan",
    discipline: "GROUND",
    cropBounds: { x: 0, y: 0, width: 4000, height: 3000 },
    scale: { scaleDenominator: 100, sourceSheetScaleDenominator: 100, calibrationFactor: 1, calibrationMode: "scale" },
    partStatus: "done",
    canvasPosition: placed ? { x: 300, y: 200, order: 0 } : null,
    gridConnections: placed
      ? [{ id: `gc-${id}`, fromViewId: id, fromGridId: "g1", toViewId: "other-v", toGridId: "g2" }]
      : [],
    planAnchor: { x: 0, y: 0, gridLabelX: "X1", gridLabelY: "Y1", elevationMm: -500, extrusionHeightMm: 500 },
  });

  // 26a. Drawing-grouped parts list & multi-cutout unique naming from same drawing
  const pA1 = makePart26("p-a1", "d-a", "基礎伏図", true);
  const pA2 = makePart26("p-a2", "d-a", "基礎伏図 2", true);
  const pA3 = makePart26("p-a3", "d-a", "断面図 X1", true);
  const pB1 = makePart26("p-b1", "d-b", "設備平面", true);
  const drawings26 = [
    { id: "d-a", title: "構造図A" },
    { id: "d-b", title: "設備図B" },
    { id: "d-c", title: "未切出図C" },
  ];
  const grouped26 = groupPartsByDrawing(drawings26, {
    "d-a": [pA1, pA2, pA3],
    "d-b": [pB1],
  });
  assert.equal(grouped26.length, 3, "must preserve 0-part drawing group C");
  assert.equal(grouped26[0].drawing.title, "構造図A");
  assert.equal(grouped26[0].parts.length, 3, "same drawing multiple cutouts stay grouped together");
  assert.equal(grouped26[1].parts.length, 1);
  assert.equal(grouped26[2].parts.length, 0);

  assert.equal(buildNextUniquePartLabel([], "基礎伏図"), "基礎伏図");
  assert.equal(buildNextUniquePartLabel([pA1], "基礎伏図"), "基礎伏図 2");
  assert.equal(buildNextUniquePartLabel([pA1, pA2], "基礎伏図"), "基礎伏図 3");

  // 26b. New V2 model with NO checked parts resolves to 0 parts & 0 3D boxes (NO auto-placement)
  const libA = [pA1, pA2, pA3];
  const emptyModelBPayload = serializeModelSetPartsPayload(["d-a"], {});
  const parsedEmptyB = parseModelSetPartsPayload(emptyModelBPayload);
  assert.equal(parsedEmptyB.mode, "scoped");
  const resolvedEmptyB = resolveModelDrawingViews({
    modelSetId: "model-b",
    payload: parsedEmptyB,
    drawingId: "d-a",
    drawingLibraryViews: libA,
    sheetScale: "1:100",
  });
  assert.equal(resolvedEmptyB.length, 0, "new V2 model must NOT auto-import or auto-place drawing parts");

  const metricsEmptyB = computeModelSetMetrics(
    { projectId: null, folderId: null, drawingIdsJson: emptyModelBPayload },
    [{ id: "d-a", projectId: null, folderId: null, partCount: libA.length }]
  );
  assert.equal(metricsEmptyB.drawingCount, 1);
  assert.equal(metricsEmptyB.partCount, 0, "new V2 model with no selected parts reports partCount=0");

  const emptyBScene = build25DScene(
    [{ ...makeDrawing("d-a", "構造図A", "GROUND", [makeLine("l-26", 0, 0, 2000, 0)], resolvedEmptyB) }],
    ALL_DISC,
    new Set()
  );
  assert.equal(emptyBScene.boxes.length, 0);
  assert.equal(emptyBScene.stats.totalPartCount, 0);

  // 26c. Selective clone import + cross-model isolation + non-polluting library registration
  const clonedForB = cloneLibraryPartForModel(pA1, { newId: "mp-b-copy-1" });
  assert.equal(clonedForB.id, "mp-b-copy-1");
  assert.equal(clonedForB.sourceLibraryPartId, "p-a1");
  assert.equal(clonedForB.canvasPosition, null, "cloned candidate must start unplaced");
  assert.deepEqual(clonedForB.gridConnections, [], "cloned candidate must not copy legacy connections");

  // Mutating Model B's copy must NOT affect Model A or Drawing A's library
  clonedForB.label = "案B 基礎伏図";
  clonedForB.excludedEntityIds = ["ent-x"];
  clonedForB.canvasPosition = { x: 500, y: 400, order: 1 };
  assert.equal(pA1.label, "基礎伏図");
  assert.equal(pA1.excludedEntityIds, undefined);
  assert.equal(pA1.canvasPosition?.x, 300);

  // Model B creates a brand-new part and appends it to Drawing A's library
  const newFromB = makePart26("p-b-new", "d-a", "別案 断面", true);
  const tplFromB = buildLibraryTemplateFromPart(newFromB, "model-b");
  assert.equal(tplFromB.createdFromModelId, "model-b");
  assert.equal(tplFromB.canvasPosition, null);
  assert.deepEqual(tplFromB.gridConnections, []);
  const nextLibA = appendUniqueLibraryTemplates(libA, [tplFromB]);
  assert.equal(nextLibA.length, 4);
  assert.equal(appendUniqueLibraryTemplates(nextLibA, [tplFromB]).length, 4, "no duplicate library entries");

  // Legacy Model A (drawingIdsJson = ["d-a"]) retains ALL 3 original placed parts & ignores Model B's new part
  const legacyAPayload = parseModelSetPartsPayload(["d-a"]);
  assert.equal(legacyAPayload.mode, "legacy");
  const resolvedLegacyA = resolveModelDrawingViews({
    modelSetId: "model-a",
    payload: legacyAPayload,
    drawingId: "d-a",
    drawingLibraryViews: nextLibA,
    sheetScale: "1:100",
  });
  assert.deepEqual(
    resolvedLegacyA.map((v) => v.id),
    ["p-a1", "p-a2", "p-a3"],
    "legacy Model A must keep its 3 original parts without pollution from Model B"
  );
  assert.equal(resolvedLegacyA[0].gridConnections?.length, 1);

  const metricsModelB = computeModelSetMetrics(
    {
      projectId: null,
      folderId: null,
      drawingIdsJson: serializeModelSetPartsPayload(["d-a"], { "d-a": [clonedForB, newFromB] }),
    },
    [{ id: "d-a", projectId: null, folderId: null, partCount: nextLibA.length }]
  );
  assert.equal(metricsModelB.partCount, 2, "scoped model metrics count only its own parts");

  // 26d. Static UI checks across Parts Manager, Builder, and Model Creation Modal
  const readSrc26 = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");
  const extSrc26 = readSrc26("src/components/DrawingViewExtractorModal.tsx");
  const preSrc26 = readSrc26("src/components/PreModelLayoutCanvas.tsx");
  const clashSrc26 = readSrc26("src/app/clash-check/ClashCheckClient.tsx");

  assert.ok(extSrc26.includes("extractor-drawing-group-"), "Parts manager must group by drawing");
  assert.ok(extSrc26.includes("extractor-group-add-part-"), "Each drawing group must allow adding cutouts");
  assert.ok(extSrc26.includes("groupPartsByDrawing"));
  assert.ok(extSrc26.includes("buildNextUniquePartLabel"));
  assert.ok(extSrc26.includes("onPersistModelParts"));

  assert.ok(preSrc26.includes("premodel-drawing-group-"), "Builder sidebar must group active parts by drawing");
  assert.ok(preSrc26.includes("premodel-candidate-picker"), "Builder sidebar must show flat candidate picker");
  assert.ok(preSrc26.includes("premodel-import-candidates-btn"));
  assert.ok(preSrc26.includes("cloneLibraryPartForModel"));

  assert.ok(clashSrc26.includes("create-model-parts-picker"), "Create model modal must show optional flat parts picker");
  assert.ok(clashSrc26.includes("selectedParts"));
  assert.ok(clashSrc26.includes("partsByDrawing"));
  assert.ok(clashSrc26.includes("onPersistModelParts"));
}

// 27. Manual 5 internal tabs refresh & global menu rename (干渉チェック -> 3Dモデル)
{
  const readSrc27 = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

  const manualJson = JSON.parse(readSrc27("src/generated/manual-data.json")) as {
    editionNote: string;
    tabs: Array<{ id: string; label: string; description: string }>;
    cadGuides: Array<{ title: string }>;
    drawingManagementItems: Array<{ title: string }>;
    taskManagementItems: Array<{ title: string }>;
    model3dItems: Array<{ title: string }>;
    settingsItems: Array<{ title: string }>;
  };

  assert.deepEqual(
    manualJson.tabs.map((t) => t.label),
    ["CAD機能", "図面管理", "タスク管理", "3Dモデル", "設定"],
    "Manual must define exact 5 tabs in order"
  );
  assert.ok(!manualJson.editionNote.includes("・"), "editionNote must not contain middle dot");
  assert.ok(manualJson.cadGuides.length > 0, "cadGuides must be populated");
  assert.ok(manualJson.drawingManagementItems.length > 0, "drawingManagementItems must be populated");
  assert.ok(manualJson.taskManagementItems.length > 0, "taskManagementItems must be populated");
  assert.ok(manualJson.model3dItems.length > 0, "model3dItems must be populated");
  assert.ok(manualJson.settingsItems.length > 0, "settingsItems must be populated");

  const allTitles = [
    ...manualJson.tabs.map((t) => t.label),
    ...manualJson.cadGuides.map((c) => c.title),
    ...manualJson.drawingManagementItems.map((c) => c.title),
    ...manualJson.taskManagementItems.map((c) => c.title),
    ...manualJson.model3dItems.map((c) => c.title),
    ...manualJson.settingsItems.map((c) => c.title),
  ];
  for (const title of allTitles) {
    assert.ok(!title.includes("・"), `Manual tab/card title must not contain middle dot: ${title}`);
  }

  const manualClient = readSrc27("src/app/manual/ManualClient.tsx");
  assert.deepEqual(
    manualJson.tabs.map((t) => t.id),
    ["cad", "drawings", "tasks", "model3d", "settings"],
    "Manual tab IDs must match exact 5 categories"
  );
  assert.ok(
    manualClient.includes("data-testid={`manual-tab-${tab.id}`}"),
    "ManualClient must render dynamic manual-tab-${tab.id} testids"
  );
  assert.ok(manualClient.includes("manual-cross-tab-results"), "ManualClient must support cross-tab search results");
  assert.ok(
    manualClient.includes('role="tablist"') && manualClient.includes("flex-wrap"),
    "ManualClient tablist must wrap cleanly"
  );
  const tablistMatch = manualClient.match(/role="tablist"[\s\S]{0,200}className="([^"]+)"/);
  assert.ok(tablistMatch && !tablistMatch[1].includes("overflow-x-auto"), "Manual tablist must NOT use overflow-x-auto");

  const headerSrc = readSrc27("src/components/MemberHeader.tsx");
  assert.equal(headerSrc.includes('href="/clash-check"'), false, "Header must no longer show 3D model link");
  assert.ok(headerSrc.includes('href="/shares"'), "Header must include 共有管理 link");
  assert.ok(headerSrc.includes('t("nav.shares")'), "Header nav must use i18n nav.shares");
  assert.ok(!headerSrc.includes("<span>干渉チェック</span>"), "Header nav must no longer display 干渉チェック");

  const dictSrc = readSrc27("src/i18n/dictionaries.ts");
  assert.ok(dictSrc.includes('"nav.model3d": "3Dモデル"'), "ja dictionary must map nav.model3d to 3Dモデル");

  const clashSrc27 = readSrc27("src/app/clash-check/ClashCheckClient.tsx");
  assert.ok(clashSrc27.includes("<span>3Dモデル</span>"), "3D model page heading must be 3Dモデル");
  assert.ok(!clashSrc27.includes("<span>干渉チェック</span>"), "3D model page heading must not remain 干渉チェック");
  assert.ok(clashSrc27.includes("干渉チェック実行 ("), "Clash check action button must be preserved");
  assert.ok(clashSrc27.includes("干渉 ({clashes.length})"), "Clash check result tab must be preserved");
}

// 28. UI minimum font size >= 12px (text-xs) across src/
{
  const srcRoot28 = path.join(process.cwd(), "src");
  const uiFiles28: string[] = [];
  const walk28 = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk28(full);
      else if (/\.(tsx?|css)$/.test(entry.name)) uiFiles28.push(full);
    }
  };
  walk28(srcRoot28);

  const sub12ClassHits: string[] = [];
  const sub12CssHits: string[] = [];

  for (const file of uiFiles28) {
    const text = fs.readFileSync(file, "utf8");
    const rel = path.relative(process.cwd(), file);

    for (const m of text.matchAll(/text-\[(\d+(?:\.\d+)?)(px|rem|em)\]/g)) {
      const val = parseFloat(m[1]);
      const px = m[2] === "px" ? val : val * 16;
      if (px < 12) {
        sub12ClassHits.push(`${rel}: ${m[0]}`);
      }
    }

    for (const m of text.matchAll(/font-size\s*:\s*['"]?(\d+(?:\.\d+)?)(px|rem|em)/gi)) {
      const val = parseFloat(m[1]);
      const px = m[2].toLowerCase() === "px" ? val : val * 16;
      if (px < 12) {
        sub12CssHits.push(`${rel}: ${m[0]}`);
      }
    }
  }

  assert.equal(
    sub12ClassHits.length,
    0,
    `Found sub-12px Tailwind font classes in src/:\n${sub12ClassHits.slice(0, 20).join("\n")}`
  );
  assert.equal(
    sub12CssHits.length,
    0,
    `Found sub-12px CSS font-size declarations in src/:\n${sub12CssHits.slice(0, 20).join("\n")}`
  );

  const globalsCss28 = fs.readFileSync(path.join(srcRoot28, "app/globals.css"), "utf8");
  assert.ok(
    globalsCss28.includes("font-size: var(--fitcad-font-scale, 100%)"),
    "globals.css must preserve 5-stage --fitcad-font-scale root rule"
  );

  const clashSrc28 = fs.readFileSync(path.join(srcRoot28, "app/clash-check/ClashCheckClient.tsx"), "utf8");
  assert.ok(clashSrc28.includes("lg:w-[220px]"), "3D model left pane slim width must be preserved");
  assert.ok(clashSrc28.includes("lg:w-[240px]"), "3D model right pane slim width must be preserved");
  assert.ok(clashSrc28.includes("h-[100dvh]"), "3D model viewport h-[100dvh] invariant must be preserved");
  assert.ok(clashSrc28.includes("flex-1 min-h-0"), "3D model flex-1 min-h-0 invariant must be preserved");
}

// 29. Manual copy audit: zero promotional/evaluative/internal-architecture phrases and zero middle dots
{
  const readSrc29 = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");
  const manualRaw29 = readSrc29("src/generated/manual-data.json");
  const manualClient29 = readSrc29("src/app/manual/ManualClient.tsx");

  const bannedManualPhrases = [
    "快適",
    "滑らか",
    "手早く",
    "便利",
    "完備",
    "最適",
    "直感的",
    "2層キャンバス",
    "空間インデックス",
    "自動生成マニュアル",
    "定義署名",
    "常に最新の単一版",
    "lastTool",
    "Web Worker",
    "サーバー負荷",
    "横スクロールを抑えた",
    "見通しよく",
    "素早く",
    "ひと目で",
    "迷わず",
    "自在に",
    "的確に",
    "1画面で行えます",
    "視認性",
  ];

  for (const phrase of bannedManualPhrases) {
    assert.ok(
      !manualRaw29.includes(phrase),
      `manual-data.json must not contain promotional/internal phrase: ${phrase}`
    );
    assert.ok(
      !manualClient29.includes(phrase),
      `ManualClient.tsx must not contain promotional/internal phrase: ${phrase}`
    );
  }

  assert.ok(
    !manualRaw29.includes("・"),
    "manual-data.json must not contain middle dots (・)"
  );
  assert.ok(
    !manualClient29.includes("・"),
    "ManualClient.tsx must not contain middle dots (・)"
  );
}

// 30. Right-drag 8-direction clock radial menu geometry, cancel zone, clamping, and editor integration
{
  assert.equal(RADIAL_MENU_TRIGGER_PX, 12, "Trigger threshold must be 12px");
  assert.equal(RADIAL_MENU_CANCEL_RADIUS_PX, 10, "Center cancel radius must be 10px");
  assert.deepEqual(
    RADIAL_MENU_ITEMS.map((item) => ({ id: item.id, label: item.label })),
    [
      { id: "zoomFit", label: "全体表示" },
      { id: "copy", label: "複写" },
      { id: "move", label: "移動" },
      { id: "delete", label: "消去" },
      { id: "line", label: "線分" },
      { id: "measure", label: "計測" },
      { id: "select", label: "選択" },
      { id: "trim", label: "トリム" },
    ],
    "Radial menu must map exact 8 clockwise directions starting from 12 o'clock"
  );

  // Cancel radius checks (< 10px cancelled; >= 10px active)
  assert.equal(resolveRadialMenuSelection(0, 0).cancelled, true);
  assert.equal(resolveRadialMenuSelection(9.9, 0).cancelled, true);
  assert.equal(resolveRadialMenuSelection(6, 6).cancelled, true); // hypot ~8.49
  assert.equal(resolveRadialMenuSelection(0, -10).cancelled, false);
  assert.equal(resolveRadialMenuSelection(0, -10).item?.id, "zoomFit");

  // All 8 cardinal/diagonal directions
  const directionCases: Array<[number, number, string]> = [
    [0, -60, "zoomFit"],
    [50, -50, "copy"],
    [60, 0, "move"],
    [50, 50, "delete"],
    [0, 60, "line"],
    [-50, 50, "measure"],
    [-60, 0, "select"],
    [-50, -50, "trim"],
  ];
  for (const [dx, dy, expectedId] of directionCases) {
    const res = resolveRadialMenuSelection(dx, dy);
    assert.equal(res.cancelled, false, `Expected active for (${dx}, ${dy})`);
    assert.equal(res.item?.id, expectedId, `Expected ${expectedId} for (${dx}, ${dy})`);
  }

  // Sector boundary checks (just below / above 22.5 deg)
  const r = 80;
  const justBefore = (22.0 * Math.PI) / 180;
  const justAfter = (23.0 * Math.PI) / 180;
  assert.equal(
    resolveRadialMenuSelection(Math.sin(justBefore) * r, -Math.cos(justBefore) * r).item?.id,
    "zoomFit"
  );
  assert.equal(
    resolveRadialMenuSelection(Math.sin(justAfter) * r, -Math.cos(justAfter) * r).item?.id,
    "copy"
  );

  // Corner clamping checks
  const clampedTL = computeClampedRadialLabelPositions(0, 0, 1200, 800);
  for (const p of clampedTL) {
    assert.ok(p.x >= 44 && p.x <= 1200 - 44, `Top-left clamp X out of bounds: ${p.x}`);
    assert.ok(p.y >= 20 && p.y <= 800 - 20, `Top-left clamp Y out of bounds: ${p.y}`);
  }
  const clampedBR = computeClampedRadialLabelPositions(1200, 800, 1200, 800);
  for (const p of clampedBR) {
    assert.ok(p.x >= 44 && p.x <= 1200 - 44, `Bottom-right clamp X out of bounds: ${p.x}`);
    assert.ok(p.y >= 20 && p.y <= 800 - 20, `Bottom-right clamp Y out of bounds: ${p.y}`);
  }

  const arcPath = buildSectorArcPath(100, 100, 20, 84, -22.5, 22.5);
  assert.ok(arcPath.startsWith("M ") && arcPath.endsWith(" Z"), "Arc path must be valid closed SVG path");

  // UI rules: zero middle dots, zero trademarks, >= 12px text-xs, overlay + editor wiring
  const overlaySrc30 = fs.readFileSync(path.join(process.cwd(), "src/components/CadRadialMenuOverlay.tsx"), "utf8");
  const editorSrc30 = fs.readFileSync(path.join(process.cwd(), "src/app/editor/[drawingId]/CadEditorClient.tsx"), "utf8");

  for (const item of RADIAL_MENU_ITEMS) {
    assert.ok(!item.label.includes("・"), `Radial menu label must not contain middle dot: ${item.label}`);
  }
  assert.ok(!overlaySrc30.includes("・"), "CadRadialMenuOverlay must not contain middle dots");
  assert.ok(overlaySrc30.includes("pointer-events-none"), "CadRadialMenuOverlay must be pointer-events-none");
  assert.ok(overlaySrc30.includes('pointerEvents="none"'), "CadRadialMenuOverlay SVG must set pointerEvents=none");
  assert.ok(
    overlaySrc30.includes("pointer-events-none absolute whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-bold shadow-sm"),
    "Directional labels must be pointer-events-none"
  );
  assert.ok(
    overlaySrc30.includes("pointer-events-none absolute whitespace-nowrap rounded-md border border-amber-400 bg-amber-600"),
    "Cancel badge must be pointer-events-none"
  );
  assert.ok(overlaySrc30.includes("text-xs"), "CadRadialMenuOverlay must use text-xs (>= 12px)");
  assert.ok(overlaySrc30.includes("radial-menu-cancel-badge"), "Overlay must show cancel badge");
  assert.ok(overlaySrc30.includes("キャンセル"), "Overlay cancel badge text must be キャンセル");
  assert.ok(editorSrc30.includes("CadRadialMenuOverlay"), "CadEditorClient must mount CadRadialMenuOverlay");
  assert.ok(editorSrc30.includes("RADIAL_MENU_TRIGGER_PX"), "CadEditorClient must use RADIAL_MENU_TRIGGER_PX");
  assert.ok(editorSrc30.includes("handleRightClickTap"), "CadEditorClient must preserve normal right-click tap behavior");
  assert.ok(editorSrc30.includes("onContextMenu"), "CadEditorClient must suppress browser contextmenu");
}

// 31. Right-drag exclusive capture priority & state machine (compatible / JWW-style and standard modes)
{
  // 31a. Idle baseline
  const idle31 = createIdleRightDragSession();
  assert.equal(idle31.phase, "idle");
  assert.equal(isRightDragSessionActive(idle31), false);
  const idleMove = updateRightDragSession(idle31, 50, 50);
  assert.equal(idleMove.shouldBlockToolHandlers, false);
  assert.equal(idleMove.suppressToolOverlay, false);
  const idleFinish = finishRightDragSession(idle31, 50, 50);
  assert.equal(idleFinish.outcome, "none");
  assert.equal(idleFinish.consumeEvent, false);

  // 31b. Short right-click (< 12px): blocks tool mousemove from pixel 0, falls back to "tap" on release
  const started31 = beginRightDragSession(200, 300, true);
  assert.equal(started31.phase, "pending");
  assert.equal(isRightDragSessionActive(started31), true);
  const subThreshold = updateRightDragSession(started31, 208, 308); // ~11.31px < 12px
  assert.equal(subThreshold.session.phase, "pending");
  assert.equal(subThreshold.justOpened, false);
  assert.equal(subThreshold.shouldBlockToolHandlers, true, "Pending phase must block snap/nearest/tool mousemove");
  assert.equal(subThreshold.suppressToolOverlay, false);
  const tapOut = finishRightDragSession(subThreshold.session, 208, 308);
  assert.equal(tapOut.outcome, "tap", "Sub-threshold release must preserve normal right-click behavior");
  assert.equal(tapOut.consumeEvent, true);
  if (tapOut.outcome === "tap") {
    assert.equal(tapOut.originX, 200);
    assert.equal(tapOut.originY, 300);
    assert.equal(tapOut.shiftKey, true);
  }

  // 31c. Right-drag >= 12px opens menu, suppresses tool overlay, and consumes release exclusively as "select"
  const opened31 = updateRightDragSession(started31, 200, 288); // up exactly 12px -> opens zoomFit
  assert.equal(opened31.session.phase, "open");
  assert.equal(opened31.justOpened, true);
  assert.equal(opened31.shouldBlockToolHandlers, true);
  assert.equal(opened31.suppressToolOverlay, true);
  const moveRight31 = updateRightDragSession(opened31.session, 250, 300); // right 50px -> move
  assert.equal(moveRight31.session.phase, "open");
  assert.equal(moveRight31.justOpened, false);
  const selectOut = finishRightDragSession(moveRight31.session, 250, 300);
  assert.equal(selectOut.outcome, "select");
  assert.equal(selectOut.consumeEvent, true);
  if (selectOut.outcome === "select") {
    assert.equal(selectOut.actionId, "move");
  }

  // 31d. Once opened, returning to 10.5px (>= 10px cancel radius) still selects; returning to 9px (< 10px) cancels (NEVER "tap")
  const nearCenterActive31 = updateRightDragSession(moveRight31.session, 210.5, 300);
  assert.equal(nearCenterActive31.session.phase, "open");
  const nearCenterSelect = finishRightDragSession(nearCenterActive31.session, 210.5, 300);
  assert.equal(nearCenterSelect.outcome, "select", "10.5px (>= 10px cancel radius) must remain selectable");
  if (nearCenterSelect.outcome === "select") {
    assert.equal(nearCenterSelect.actionId, "move");
  }

  const backToCenter31 = updateRightDragSession(moveRight31.session, 205, 305); // ~7.07px < 10px
  assert.equal(backToCenter31.session.phase, "open", "Once opened, session must remain open when returning to center");
  assert.equal(backToCenter31.shouldBlockToolHandlers, true);
  assert.equal(backToCenter31.suppressToolOverlay, true);
  const cancelOut = finishRightDragSession(backToCenter31.session, 205, 305);
  assert.equal(cancelOut.outcome, "cancel", "Returning to center (< 10px) must cancel without falling back to tap");
  assert.equal(cancelOut.consumeEvent, true);

  // 31e. Static integration checks in CadEditorClient.tsx
  const editorSrc31 = fs.readFileSync(path.join(process.cwd(), "src/app/editor/[drawingId]/CadEditorClient.tsx"), "utf8");
  assert.ok(
    editorSrc31.includes('window.addEventListener("mousemove", onWindowMouseMove, true)'),
    "Window mousemove must be registered in capture phase"
  );
  assert.ok(
    editorSrc31.includes('window.addEventListener("mouseup", onWindowMouseUp, true)'),
    "Window mouseup must be registered in capture phase"
  );
  assert.ok(
    editorSrc31.includes('window.addEventListener("pointerdown", onWindowPointerDown, true)'),
    "Window pointerdown must be registered in capture phase"
  );
  assert.ok(
    editorSrc31.includes('window.addEventListener("pointermove", onWindowPointerMove, true)'),
    "Window pointermove must be registered in capture phase"
  );
  assert.ok(
    editorSrc31.includes('window.addEventListener("pointerup", onWindowPointerUp, true)'),
    "Window pointerup must be registered in capture phase"
  );
  assert.ok(
    editorSrc31.includes('window.addEventListener("click", onWindowClick, true)'),
    "Window click must be registered in capture phase"
  );
  assert.ok(
    editorSrc31.includes('window.addEventListener("contextmenu", onWindowContextMenu, true)'),
    "Window contextmenu must be registered in capture phase"
  );
  assert.ok(
    !editorSrc31.includes("(e.buttons & 2) === 0"),
    "onWindowMouseMove must NOT prematurely terminate the radial menu via e.buttons check"
  );
  assert.ok(
    editorSrc31.includes("RADIAL_MENU_CANCEL_RADIUS_PX"),
    "CadEditorClient must pass RADIAL_MENU_CANCEL_RADIUS_PX on mouseup"
  );
  const captureIdx = editorSrc31.indexOf("beginRightDragSession(");
  const bothBtnIdx = editorSrc31.indexOf("bothBtnDragRef.current = {");
  assert.ok(
    captureIdx > -1 && bothBtnIdx > -1 && captureIdx < bothBtnIdx,
    "Right-button menu capture must run before both-button drag handler"
  );
  assert.ok(
    editorSrc31.includes("isRightDragBlocked(\n        rightDragMenuRef.current,\n        lastRadialActionCloseTsRef.current\n      )") ||
      editorSrc31.includes("isRightDragBlocked("),
    "CadEditorClient must gate snap/overlay/click/pointer handlers with isRightDragBlocked"
  );
  assert.ok(
    editorSrc31.includes("activeSnap: suppressToolOverlay ? null : activeSnapRef.current"),
    "activeSnap must be suppressed while radial menu is active or cooling down"
  );

  // 31f. Even with a pre-existing nearest snap candidate, pending/open/cooldown strictly block snap & click overrides
  assert.equal(isRightDragBlocked(idle31, 0, 1000), false);
  assert.equal(isRightDragBlocked(started31, 0, 1000), true, "Pending session blocks nearest snap");
  assert.equal(isRightDragBlocked(opened31.session, 0, 1000), true, "Open session blocks nearest snap");
  assert.equal(
    isRightDragBlocked(idle31, 1000, 1000 + RIGHT_DRAG_COOLDOWN_MS - 1),
    true,
    "Post-action cooldown must block trailing click/pointerup/snap"
  );
  assert.equal(
    isRightDragBlocked(idle31, 1000, 1000 + RIGHT_DRAG_COOLDOWN_MS),
    false,
    "Cooldown expires cleanly after RIGHT_DRAG_COOLDOWN_MS"
  );
  // Ensure computeSnappedWorldPoint explicitly clears activeSnapRef when blocked
  const snapFnIdx = editorSrc31.indexOf("const computeSnappedWorldPoint = useCallback(");
  const findBestSnapIdx = editorSrc31.indexOf("findBestSnapPoint(");
  const snapGuardIdx = editorSrc31.indexOf("isRightDragBlocked(", snapFnIdx);
  assert.ok(
    snapFnIdx > -1 && snapGuardIdx > snapFnIdx && snapGuardIdx < findBestSnapIdx,
    "computeSnappedWorldPoint must short-circuit via isRightDragBlocked before findBestSnapPoint"
  );
  // Ensure mousedown clears stale activeSnapRef BEFORE beginning right-drag session
  const rightDownIdx = editorSrc31.indexOf("// Highest-priority right-button capture");
  const clearSnapDownIdx = editorSrc31.indexOf("activeSnapRef.current = null;", rightDownIdx);
  assert.ok(
    rightDownIdx > -1 && clearSnapDownIdx > rightDownIdx && clearSnapDownIdx < captureIdx,
    "Right-button mousedown must clear stale activeSnapRef immediately before beginRightDragSession"
  );
}

// 32. 5-Tier Plans, Combined 2D+3D Quotas, Role Isolation, Free Gates & Pricing Matrix
{
  // 32a. Initial tenant totals & formula: (editorSeats + extraQuotaUnits) * perEditorFileLimit (viewer does NOT add)
  assert.equal(CANONICAL_PLAN_SPECS.free.initialTenantTotal, 5);
  assert.equal(CANONICAL_PLAN_SPECS.personal.initialTenantTotal, 30);
  assert.equal(CANONICAL_PLAN_SPECS.basic.initialTenantTotal, 200);
  assert.equal(CANONICAL_PLAN_SPECS.team.initialTenantTotal, 2000);
  assert.equal(CANONICAL_PLAN_SPECS.pro.initialTenantTotal, 9000);

  const mkCfg = (
    plan: "free" | "personal" | "basic" | "team" | "pro",
    editorSeats: number,
    viewerSeats: number,
    extraQuotaUnits: number,
    isUnlimitedOverride = false
  ) => ({
    plan,
    editorSeats,
    viewerSeats,
    extraQuotaUnits,
    isUnlimitedOverride,
    memberRoles: {},
    memberFileQuotas: {},
    projectFileLimits: {},
    defaultMemberFileLimit: null,
    defaultProjectFileLimit: null,
    sessionRevokedAfter: {},
    suspendedUserIds: {},
    auditLogs: [],
  });

  assert.equal(calculateTenantFileLimit(mkCfg("free", 1, 0, 0)), 5);
  assert.equal(calculateTenantFileLimit(mkCfg("personal", 1, 0, 0)), 30);
  assert.equal(calculateTenantFileLimit(mkCfg("personal", 5, 2, 1)), 60); // editorSeats fixed to 1 + extra 1 => 2 * 30
  assert.equal(calculateTenantFileLimit(mkCfg("basic", 2, 5, 0)), 200); // viewerSeats ignored
  assert.equal(calculateTenantFileLimit(mkCfg("team", 10, 8, 2)), 2400); // (10 + 2) * 200
  assert.equal(calculateTenantFileLimit(mkCfg("pro", 30, 10, 0)), 9000);
  assert.equal(calculateTenantFileLimit(mkCfg("free", 1, 0, 0, true)), null); // internal unlimited override

  // 32b. Combined 2D+3D quota blocking & Team+ per-user quota
  const mkQuota = (overrides: Partial<EffectiveQuotaSummary>): EffectiveQuotaSummary => ({
    systemMaxDrawings: 5,
    systemMaxDbBytes: 1000,
    tenantMaxDrawings: 5,
    tenantMaxDbBytes: 1000,
    tenantHasCustomOverride: false,
    userEffectiveMaxDrawings: 5,
    userEffectiveMaxDbBytes: 1000,
    userAllocatedMaxDrawings: null,
    userAllocatedMaxDbBytes: null,
    tenantUsedDrawings: 0,
    tenantUsedDrawings2d: 0,
    tenantUsedModels3d: 0,
    tenantUsedFiles: 0,
    tenantMaxFiles: 5,
    tenantUsedDbBytes: 0,
    userUsedDrawings: 0,
    userUsedDrawings2d: 0,
    userUsedModels3d: 0,
    userUsedFiles: 0,
    userAllocatedMaxFiles: null,
    userEffectiveMaxFiles: 5,
    userUsedDbBytes: 0,
    isUnlimitedOverride: false,
    billableSeatCount: 1,
    maxBillableSeats: 1,
    storageLimitMb: 10,
    modelLimit: 3,
    clashCheckMonthlyLimit: 5,
    clashCheckUsedCount: 0,
    clashCheckMonth: "2027-01",
    ...overrides,
  });
  assert.equal(
    evaluateFileCreationQuota(mkQuota({ tenantUsedFiles: 4, tenantMaxFiles: 5 }), 1).allowed,
    true
  );
  const blockedTenant = evaluateFileCreationQuota(
    mkQuota({ tenantUsedDrawings2d: 3, tenantUsedModels3d: 2, tenantUsedFiles: 5, tenantMaxFiles: 5 }),
    1
  );
  assert.equal(blockedTenant.allowed, false);
  if (!blockedTenant.allowed) {
    assert.equal(blockedTenant.reason, "tenant_limit");
  }
  const blockedUser = evaluateFileCreationQuota(
    mkQuota({ tenantUsedFiles: 10, tenantMaxFiles: 2000, userUsedFiles: 50, userAllocatedMaxFiles: 50 }),
    1
  );
  assert.equal(blockedUser.allowed, false);
  if (!blockedUser.allowed) {
    assert.equal(blockedUser.reason, "user_limit");
  }
  assert.equal(
    evaluateFileCreationQuota(
      mkQuota({ tenantUsedFiles: 99999, tenantMaxFiles: null, isUnlimitedOverride: true }),
      10
    ).allowed,
    true
  );

  // Per-user quota ignored on Personal, enabled on Basic/Team/Pro
  assert.equal(
    resolveUserAllocatedFileLimit(
      { featureFlags: { planControl: mkCfg("personal", 1, 0, 0) } },
      { id: "u1", allocatedMaxDrawings: 10 }
    ),
    null
  );
  assert.equal(
    resolveUserAllocatedFileLimit(
      { featureFlags: { planControl: mkCfg("basic", 2, 0, 0) } },
      { id: "u1", allocatedMaxDrawings: 10 }
    ),
    10
  );
  assert.equal(
    resolveUserAllocatedFileLimit(
      { featureFlags: { planControl: { ...mkCfg("team", 10, 0, 0), memberFileQuotas: { u1: 15 } } } },
      { id: "u1" }
    ),
    15
  );

  // 32c. Free / Personal / Basic / Team / Pro entitlements & admin/viewer isolation
  const freeEnt = resolveEffectivePlanEntitlements({ featureFlags: { planControl: mkCfg("free", 1, 0, 0) } });
  assert.equal(freeEnt.bulkExportAllowed, true);
  assert.equal(freeEnt.singleShareAllowed, true);
  assert.equal(freeEnt.multiLanguageAllowed, true);
  assert.equal(freeEnt.foldersAllowed, false);
  assert.equal(freeEnt.memberManageAllowed, false);
  assert.equal(freeEnt.viewerAllowed, false);
  assert.equal(freeEnt.adminOnlyMax, 0);
  assert.equal(freeEnt.forceLogoutFreezeAllowed, false);
  assert.equal(freeEnt.microsoftAuthAllowed, false);
  assert.equal(freeEnt.auditLogAllowed, false);

  const personalEnt = resolveEffectivePlanEntitlements({ featureFlags: { planControl: mkCfg("personal", 1, 0, 0) } });
  assert.equal(personalEnt.foldersAllowed, true);
  assert.equal(personalEnt.extraQuotaAllowed, true);
  assert.equal(personalEnt.memberManageAllowed, false);

  const basicEnt = resolveEffectivePlanEntitlements({ featureFlags: { planControl: mkCfg("basic", 2, 0, 0) } });
  assert.equal(basicEnt.memberManageAllowed, true);
  assert.equal(basicEnt.viewerAllowed, true);
  assert.equal(basicEnt.adminOnlyMax, 0);
  assert.equal(basicEnt.forceLogoutFreezeAllowed, false);

  const teamEnt = resolveEffectivePlanEntitlements({ featureFlags: { planControl: mkCfg("team", 10, 0, 0) } });
  assert.equal(teamEnt.adminOnlyMax, 1);
  assert.equal(teamEnt.perUserQuotaAllowed, true);
  assert.equal(teamEnt.forceLogoutFreezeAllowed, true);
  assert.equal(teamEnt.microsoftAuthAllowed, true);
  assert.equal(teamEnt.auditLogAllowed, false);

  const proEnt = resolveEffectivePlanEntitlements({ featureFlags: { planControl: mkCfg("pro", 30, 0, 0) } });
  assert.equal(proEnt.adminOnlyMax, null);
  assert.equal(proEnt.auditLogAllowed, true);

  // Admin-only strictly blocked from drawings & 3D
  const adminAccess = resolveProjectAccess(
    { isDefaultWork: true, members: [] },
    { id: "admin-u", tenantRole: "ADMIN_ONLY", appRole: "admin" }
  );
  assert.equal(adminAccess.canView, false);
  assert.equal(adminAccess.canEditCad, false);
  assert.equal(adminAccess.effectiveRole, "NONE");

  // Viewer read-only (can view & comment, cannot edit)
  const viewerAccess = resolveProjectAccess(
    { isDefaultWork: true, members: [] },
    { id: "viewer-u", tenantRole: "CAD_USER", appRole: "viewer" }
  );
  assert.equal(viewerAccess.canView, true);
  assert.equal(viewerAccess.canComment, true);
  assert.equal(viewerAccess.canEditCad, false);

  // Session revocation & suspension checks
  const revTenant = {
    featureFlags: {
      planControl: {
        ...mkCfg("team", 10, 0, 0),
        sessionRevokedAfter: { u1: 2000 },
        suspendedUserIds: { u2: true },
        memberRoles: { u3: "admin" as const },
      },
    },
  };
  assert.equal(isSessionRevokedForUser(revTenant, "u1", 1999), true);
  assert.equal(isSessionRevokedForUser(revTenant, "u1", 2000), false);
  assert.equal(isUserSuspendedInTenant(revTenant, { id: "u2" }), true);
  assert.equal(isUserSuspendedInTenant(revTenant, { id: "u1" }), false);
  assert.equal(resolveEffectiveAppRole(revTenant, { id: "u3" }), "admin");

  // 32d. Public pricing page & proxy guard assertions
  const proShowcase = PUBLIC_SHOWCASE_PLANS.find((p) => p.id === "pro");
  assert.equal(proShowcase?.paymentMethodMainLabel, "カード決済 / 請求書払い");
  assert.equal(proShowcase?.paymentMethodSubLabel, "年額一括で対応予定");
  const pricingSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/(public)/pricing/page.tsx"),
    "utf8"
  );
  assert.ok(pricingSrc.includes("年額料金"));
  assert.ok(pricingSrc.includes("お支払い方法"));
  assert.ok(pricingSrc.includes("メンバー管理"));
  assert.ok(pricingSrc.includes("セッション管理、一時停止"));
  assert.ok(pricingSrc.includes("Google認証"));
  assert.ok(pricingSrc.includes("Microsoft認証"));
  assert.equal(pricingSrc.includes("Entra"), false);
  assert.ok(pricingSrc.includes("監査ログ"));
  assert.ok(pricingSrc.includes("フォルダとプロジェクト管理"));
  assert.ok(pricingSrc.includes("QR図面共有"));
  assert.ok(pricingSrc.includes("モデル共有"));
  assert.ok(pricingSrc.includes("一括エクスポート"));
  assert.ok(pricingSrc.includes("多言語対応"));
  assert.ok(pricingSrc.includes('subLabel: "9言語"'));
  assert.ok(pricingSrc.includes("2D施工図CAD"));
  assert.equal(pricingSrc.includes("（2Dと3D統合）"), false);

  const proxySrc32 = fs.readFileSync(
    path.join(process.cwd(), "src/proxy.ts"),
    "utf8"
  );
  assert.ok(proxySrc32.includes('effectiveAppRole === "admin"'));
  assert.ok(proxySrc32.includes("isSessionRevokedForUser"));
  assert.ok(proxySrc32.includes("isUserSuspendedInTenant"));
}

// 33. Mobile responsive layout & overflow guards across public and app pages
{
  const readSrc = (rel: string) =>
    fs.readFileSync(path.join(process.cwd(), rel), "utf8");

  const publicShell = readSrc("src/components/PublicSiteShell.tsx");
  assert.ok(publicShell.includes("overflow-x-clip"));
  assert.ok(publicShell.includes("hidden md:flex items-center gap-2"));
  assert.ok(publicShell.includes("flex flex-wrap items-center gap-1.5 text-xs"));

  const prefsSrc = readSrc("src/components/AppPreferencesProvider.tsx");
  assert.ok(prefsSrc.includes("flex flex-wrap items-center gap-1.5 min-w-0 max-w-full"));

  const lpSrc = readSrc("src/app/(public)/page.tsx");
  assert.ok(lpSrc.includes("overflow-x-clip"));
  assert.ok(lpSrc.includes("lp-hero-site.jpg"));
  assert.ok(lpSrc.includes("LandingFeatureVisuals"));

  const pricingSrc33 = readSrc("src/app/(public)/pricing/page.tsx");
  assert.ok(pricingSrc33.includes("overflow-x-clip"));
  assert.ok(pricingSrc33.includes("min-w-[680px]"));
  assert.ok(pricingSrc33.includes("sticky left-0 z-10"));
  assert.ok(!pricingSrc33.includes("hidden md:block overflow-x-auto"));

  const memberHeader = readSrc("src/components/MemberHeader.tsx");
  assert.ok(memberHeader.includes("overflow-x-clip"));
  assert.ok(memberHeader.includes("order-3 w-full lg:order-none lg:w-auto"));
  assert.ok(memberHeader.includes("max-w-[7rem]"));

  const projectsSrc = readSrc("src/app/projects/ProjectsClient.tsx");
  assert.ok(projectsSrc.includes("overflow-x-clip"));
  assert.ok(projectsSrc.includes("min-w-[620px]"));
  assert.ok(projectsSrc.includes("flex-nowrap sm:flex-wrap items-center gap-1.5 overflow-x-auto"));

  const adminSrc = readSrc("src/app/admin/AdminClient.tsx");
  assert.ok(adminSrc.includes("overflow-x-clip"));
  assert.ok(adminSrc.includes("min-w-[820px]"));
  assert.ok(adminSrc.includes("min-w-[620px]"));
  assert.ok(adminSrc.includes("sticky left-0 z-10"));

  const settingsSrc = readSrc("src/app/settings/SettingsClient.tsx");
  assert.ok(settingsSrc.includes("overflow-x-clip"));
  assert.ok(settingsSrc.includes("min-w-[540px]"));

  const loginSrc = readSrc("src/app/login/LoginClient.tsx");
  assert.ok(loginSrc.includes("overflow-x-clip"));
  assert.ok(loginSrc.includes("flex flex-wrap items-center justify-between gap-2"));
}

// 34. Simplified public plan cards, pricing terminology (no テナント), user role explanation, and cross-project file list search
{
  const readSrc34 = (rel: string) =>
    fs.readFileSync(path.join(process.cwd(), rel), "utf8");

  // 34a. PUBLIC_SHOWCASE_PLANS copy & zero middle dots / zero テナント
  const expectedCards: Record<
    string,
    { users: string; files: string; useCase: string; fileLimit: string }
  > = {
    free: {
      users: "ユーザー数 1名固定",
      files: "ファイル数 5件まで",
      useCase: "機能確認と単体共有の体験向け",
      fileLimit: "5件まで",
    },
    personal: {
      users: "ユーザー数 1名固定",
      files: "ファイル数 30件まで",
      useCase: "個人実務の図面整理とフォルダ管理向け",
      fileLimit: "30件まで",
    },
    basic: {
      users: "ユーザー数 2名〜",
      files: "ファイル数 200件まで（1名追加ごと+100件）",
      useCase: "少人数チームでの図面共有向け",
      fileLimit: "200件まで（1名追加ごと+100件）",
    },
    team: {
      users: "ユーザー数 10名〜",
      files: "ファイル数 2,000件まで（1名追加ごと+200件）",
      useCase: "ワークスペース運用とアカウント管理向け",
      fileLimit: "2,000件まで（1名追加ごと+200件）",
    },
    pro: {
      users: "ユーザー数 30名〜",
      files: "ファイル数 9,000件まで（1名追加ごと+300件）",
      useCase: "大規模運用と監査ログ対応向け",
      fileLimit: "9,000件まで（1名追加ごと+300件）",
    },
  };

  for (const plan of PUBLIC_SHOWCASE_PLANS) {
    const exp = expectedCards[plan.id];
    assert.ok(exp, `missing expected card spec for ${plan.id}`);
    assert.equal(plan.cardUsersLabel, exp.users);
    assert.equal(plan.cardFilesLabel, exp.files);
    assert.equal(plan.cardUseCaseLabel, exp.useCase);
    assert.equal(plan.fileLimitSummaryLabel, exp.fileLimit);
    assert.equal(plan.poolManagementLabel.includes("テナント"), false);
    assert.equal(plan.cardUsersLabel.includes("テナント"), false);
    assert.equal(plan.cardFilesLabel.includes("テナント"), false);
    assert.equal(plan.fileLimitSummaryLabel.includes("テナント"), false);
    for (const [k, v] of Object.entries(plan)) {
      if (typeof v === "string") {
        assert.equal(
          v.includes("・"),
          false,
          `PUBLIC_SHOWCASE_PLANS.${plan.id}.${k} must not contain middle dot: ${v}`
        );
      }
    }
  }

  // 34b. Pricing & LP page assertions
  const pricingSrc34 = readSrc34("src/app/(public)/pricing/page.tsx");
  assert.equal(pricingSrc34.includes("テナント"), false, "pricing page must avoid テナント wording");
  assert.equal(pricingSrc34.includes("クォータ"), false, "pricing page must avoid クォータ wording");
  assert.equal(pricingSrc34.includes("クオータ"), false, "pricing page must avoid クオータ wording");
  assert.ok(pricingSrc34.includes("pricing-user-roles"));
  assert.ok(pricingSrc34.includes("編集ユーザー"));
  assert.ok(pricingSrc34.includes("閲覧ユーザー"));
  assert.ok(pricingSrc34.includes("管理ユーザー"));
  assert.ok(pricingSrc34.includes("ファイル上限"));
  assert.equal(pricingSrc34.includes("（2Dと3D合算）"), false);
  assert.equal(pricingSrc34.includes("（種別フィルタ対応）"), false);
  assert.ok(pricingSrc34.includes("作図、設計、共有"));
  assert.equal(pricingSrc34.includes("（2Dと3D統合）"), false);
  assert.ok(pricingSrc34.includes("text-sm border-collapse"));
  assert.equal(pricingSrc34.includes("（全て編集ユーザー）"), false);
  assert.ok(pricingSrc34.includes("画像挿入"));
  assert.ok(pricingSrc34.includes("個人別上限の割当"));
  assert.ok(pricingSrc34.includes("プロジェクト別上限の割当"));
  assert.ok(pricingSrc34.includes("plan.cardUsersLabel"));
  assert.ok(pricingSrc34.includes("plan.cardUseCaseLabel"));

  const lpSrc34 = readSrc34("src/app/(public)/page.tsx");
  assert.ok(lpSrc34.includes("plan.cardUsersLabel"));
  assert.ok(lpSrc34.includes("plan.cardFilesLabel"));
  assert.ok(lpSrc34.includes("plan.cardUseCaseLabel"));

  // 34c. Cross-project file list filter unit tests
  const projA: FilterableProject = { id: "proj-a", name: "大井町新築工事" };
  const projB: FilterableProject = { id: "proj-b", name: "品川改修工事" };
  const folderA1: FilterableFolder = {
    id: "fol-a1",
    name: "01_構造図",
    projectId: "proj-a",
  };
  const projectMap34 = new Map([
    [projA.id, projA],
    [projB.id, projB],
  ]);
  const folderMap34 = new Map([[folderA1.id, folderA1]]);

  const sampleDrawings34: FilterableDrawing[] = [
    {
      id: "d1",
      title: "平面図.dxf",
      drawingTitle: "1階平面図",
      drawingNumber: "A-001",
      projectId: "proj-a",
      folderId: "fol-a1",
      ownershipKind: "OWNER",
    },
    {
      id: "d2",
      title: "平面図.dxf",
      drawingTitle: "2階平面図",
      drawingNumber: "A-002",
      projectId: "proj-b",
      folderId: null,
      ownershipKind: "OWNER",
    },
    {
      id: "d3",
      title: "断面詳細.jww",
      drawingTitle: "断面詳細図",
      drawingNumber: "S-010",
      projectId: "proj-a",
      folderId: null,
      ownershipKind: "REFERENCE",
      ownerTenantName: "協力会社A",
    },
  ];

  const sampleModels34: FilterableModel[] = [
    { id: "m1", name: "躯体3Dモデル", projectId: "proj-a", folderId: "fol-a1" },
    { id: "m2", name: "躯体3Dモデル", projectId: "proj-b", folderId: null },
  ];

  // Identical filename across projects in all_projects scope returns both with distinct location badges
  const crossNameDrawings = filterDrawingsByScopeAndQuery(sampleDrawings34, {
    scope: "all_projects",
    selectedProjectId: "proj-a",
    selectedFolderId: "fol-a1",
    sharedVirtualProjectId: "__SHARED_WITH_ME__",
    query: "平面図",
    projectMap: projectMap34,
    folderMap: folderMap34,
  });
  assert.deepEqual(crossNameDrawings.map((d) => d.id), ["d1", "d2"]);
  assert.equal(
    resolveFileLocationLabel(crossNameDrawings[0], projectMap34, folderMap34).badgeText,
    "大井町新築工事 / 01_構造図"
  );
  assert.equal(
    resolveFileLocationLabel(crossNameDrawings[1], projectMap34, folderMap34).badgeText,
    "品川改修工事"
  );

  // Project-name keyword matches both drawings & models in that project
  const byProjNameDrawings = filterDrawingsByScopeAndQuery(sampleDrawings34, {
    scope: "all_projects",
    selectedProjectId: null,
    selectedFolderId: null,
    sharedVirtualProjectId: "__SHARED_WITH_ME__",
    query: "品川",
    projectMap: projectMap34,
    folderMap: folderMap34,
  });
  assert.deepEqual(byProjNameDrawings.map((d) => d.id), ["d2"]);
  const byProjNameModels = filterModelsByScopeAndQuery(sampleModels34, {
    scope: "all_projects",
    selectedProjectId: null,
    selectedFolderId: null,
    sharedVirtualProjectId: "__SHARED_WITH_ME__",
    query: "品川",
    projectMap: projectMap34,
    folderMap: folderMap34,
  });
  assert.deepEqual(byProjNameModels.map((m) => m.id), ["m2"]);

  // Folder-name keyword matches files in that folder
  const byFolderModels = filterModelsByScopeAndQuery(sampleModels34, {
    scope: "all_projects",
    selectedProjectId: null,
    selectedFolderId: null,
    sharedVirtualProjectId: "__SHARED_WITH_ME__",
    query: "01_構造",
    projectMap: projectMap34,
    folderMap: folderMap34,
  });
  assert.deepEqual(byFolderModels.map((m) => m.id), ["m1"]);

  // current_project scope restricts to selected project (and searches subfolders when query non-empty)
  const currentProjDrawings = filterDrawingsByScopeAndQuery(sampleDrawings34, {
    scope: "current_project",
    selectedProjectId: "proj-a",
    selectedFolderId: null,
    sharedVirtualProjectId: "__SHARED_WITH_ME__",
    query: "平面図",
    projectMap: projectMap34,
    folderMap: folderMap34,
  });
  assert.deepEqual(currentProjDrawings.map((d) => d.id), ["d1"]);

  const currentFolderModels = filterModelsByScopeAndQuery(sampleModels34, {
    scope: "current_project",
    selectedProjectId: "proj-b",
    selectedFolderId: null,
    sharedVirtualProjectId: "__SHARED_WITH_ME__",
    query: "躯体",
    projectMap: projectMap34,
    folderMap: folderMap34,
  });
  assert.deepEqual(currentFolderModels.map((m) => m.id), ["m2"]);

  // Shared drawing badge
  assert.equal(
    resolveFileLocationLabel(sampleDrawings34[2], projectMap34, folderMap34).badgeText,
    "他者から共有 / 協力会社A"
  );

  // 34d. ProjectsClient UI hooks & admin block preservation
  const projectsSrc34 = readSrc34("src/app/projects/ProjectsClient.tsx");
  assert.ok(projectsSrc34.includes("file-search-scope-toggle"));
  assert.ok(projectsSrc34.includes("search-scope-all"));
  assert.ok(projectsSrc34.includes("search-scope-current"));
  assert.ok(projectsSrc34.includes("file-search-input"));
  assert.ok(projectsSrc34.includes("drawing-location-badge-"));
  assert.ok(projectsSrc34.includes("model-location-badge-"));
  assert.ok(projectsSrc34.includes("filterDrawingsByScopeAndQuery"));
  assert.ok(projectsSrc34.includes("filterModelsByScopeAndQuery"));

  const apiProjectsSrc34 = readSrc34("src/app/api/projects/route.ts");
  assert.ok(apiProjectsSrc34.includes('ctx.appRole === "admin"'));
  assert.ok(apiProjectsSrc34.includes("createStealth404Response()"));
  const adminAccess34 = resolveProjectAccess(
    { isDefaultWork: true, members: [] },
    { id: "admin-34", tenantRole: "ADMIN_ONLY", appRole: "admin" }
  );
  assert.equal(adminAccess34.canView, false);
}

// 35. Image insert plan gate, AND 3-way file limit, discount/wholesale pricing, partner session isolation & crawler defenses
{
  // 35a. Plan gates: imageInsertAllowed, perUserQuotaAllowed (Basic+), perProjectQuotaAllowed (Team+)
  assert.equal(CANONICAL_PLAN_SPECS.free.imageInsertAllowed, false);
  assert.equal(CANONICAL_PLAN_SPECS.personal.imageInsertAllowed, true);
  assert.equal(CANONICAL_PLAN_SPECS.basic.imageInsertAllowed, true);
  assert.equal(CANONICAL_PLAN_SPECS.team.imageInsertAllowed, true);
  assert.equal(CANONICAL_PLAN_SPECS.pro.imageInsertAllowed, true);

  assert.equal(CANONICAL_PLAN_SPECS.free.perUserQuotaAllowed, false);
  assert.equal(CANONICAL_PLAN_SPECS.personal.perUserQuotaAllowed, false);
  assert.equal(CANONICAL_PLAN_SPECS.basic.perUserQuotaAllowed, true);
  assert.equal(CANONICAL_PLAN_SPECS.team.perUserQuotaAllowed, true);
  assert.equal(CANONICAL_PLAN_SPECS.pro.perUserQuotaAllowed, true);

  assert.equal(CANONICAL_PLAN_SPECS.basic.perProjectQuotaAllowed, false);
  assert.equal(CANONICAL_PLAN_SPECS.team.perProjectQuotaAllowed, true);
  assert.equal(CANONICAL_PLAN_SPECS.pro.perProjectQuotaAllowed, true);

  assert.equal(cadDocumentHasImageEntities({ entities: [{ type: "line" }] }), false);
  assert.equal(cadDocumentHasImageEntities({ entities: [{ type: "image", dataUrl: "data:image/jpeg;base64,a" }] }), true);

  // 35b. Strictest AND-condition evaluation (workspace, user, project)
  const baseQ35: EffectiveQuotaSummary = {
    systemMaxDrawings: 2000,
    systemMaxDbBytes: 100000,
    tenantMaxDrawings: 2000,
    tenantMaxDbBytes: 100000,
    tenantHasCustomOverride: false,
    userEffectiveMaxDrawings: 100,
    userEffectiveMaxDbBytes: 100000,
    userAllocatedMaxDrawings: 100,
    userAllocatedMaxDbBytes: null,
    tenantUsedDrawings: 10,
    tenantUsedDrawings2d: 8,
    tenantUsedModels3d: 2,
    tenantUsedFiles: 10,
    tenantMaxFiles: 2000,
    tenantUsedDbBytes: 0,
    userUsedDrawings: 5,
    userUsedDrawings2d: 4,
    userUsedModels3d: 1,
    userUsedFiles: 5,
    userAllocatedMaxFiles: 100,
    userEffectiveMaxFiles: 100,
    userUsedDbBytes: 0,
    isUnlimitedOverride: false,
    billableSeatCount: 2,
    maxBillableSeats: 10,
    storageLimitMb: 100,
    modelLimit: 100,
    clashCheckMonthlyLimit: null,
    clashCheckUsedCount: 0,
    clashCheckMonth: "2027-01",
  };
  const projBlocked = evaluateFileCreationQuota(baseQ35, 1, {
    projectId: "p1",
    projectName: "渋谷工事",
    projectUsedFiles: 20,
    projectMaxFiles: 20,
  });
  assert.equal(projBlocked.allowed, false);
  if (!projBlocked.allowed) {
    assert.equal(projBlocked.reason, "project_limit");
    assert.ok(projBlocked.message.includes("渋谷工事"));
  }
  assert.equal(
    evaluateFileCreationQuota(baseQ35, 1, {
      projectId: "p1",
      projectName: "渋谷工事",
      projectUsedFiles: 19,
      projectMaxFiles: 20,
    }).allowed,
    true
  );

  // 35c. Individual discount & wholesale pricing calculation
  const pctBreakdown = calculateContractPricingBreakdown({
    listPriceYen: 10000,
    discount: {
      kind: "percent",
      value: 20,
      durationType: "forever",
      durationMonths: null,
      startedAt: null,
      expiresAt: null,
      reason: "キャンペーン",
    },
    wholesaleRatePct: 70,
  });
  assert.equal(pctBreakdown.discountAmountYen, 2000);
  assert.equal(pctBreakdown.customerPriceYen, 8000);
  assert.equal(pctBreakdown.wholesaleCostYen, 5600);
  assert.equal(pctBreakdown.grossProfitYen, 2400);

  const overrideBreakdown = calculateContractPricingBreakdown({
    listPriceYen: 10000,
    discount: {
      kind: "amount",
      value: 1500,
      durationType: "until_date",
      durationMonths: null,
      startedAt: null,
      expiresAt: "2099-12-31",
      reason: "個別契約",
    },
    wholesaleRatePct: 70,
    wholesaleOverrideYen: 5000,
  });
  assert.equal(overrideBreakdown.customerPriceYen, 8500);
  assert.equal(overrideBreakdown.wholesaleCostYen, 5000);
  assert.equal(overrideBreakdown.grossProfitYen, 3500);

  assert.equal(
    isDiscountCurrentlyActive(
      {
        kind: "amount",
        value: 500,
        durationType: "until_date",
        durationMonths: null,
        startedAt: null,
        expiresAt: "2020-01-01",
        reason: "期限切れ",
      },
      new Date("2027-01-01T00:00:00Z")
    ),
    false
  );

  // 35d. Partner slug normalization, rate resolution & customer document hides wholesale cost
  assert.equal(normalizePartnerSlug(" My Partner_01! "), "my-partner-01");
  assert.equal(
    resolvePartnerWholesaleRatePct(
      {
        wholesaleRates: {
          mode: "per_plan",
          uniformRatePct: 70,
          planRatesPct: { free: 0, personal: 75, basic: 70, team: 65, pro: 60, enterprise: 55 },
        },
      },
      "pro"
    ),
    60
  );
  const custDoc = buildCustomerFacingPartnerDocument({
    partner: {
      companyName: "株式会社テスト販社",
      address: "東京都品川区",
      invoiceRegistrationNo: "T1234567890123",
      slug: "test-ptn",
    },
    tenantName: "顧客建設",
    tenantCode: "24123456",
    planLabel: "Team",
    sellingPriceYen: 8000,
    billingMonth: "2027-01",
    documentType: "invoice",
  });
  assert.equal(custDoc.sellingPriceYen, 8000);
  assert.equal(custDoc.issuerInvoiceNumber, "T1234567890123");
  assert.equal("wholesaleCostYen" in custDoc, false);
  assert.equal("grossProfitYen" in custDoc, false);

  // 35e. Strict session token separation (member vs sysadmin vs partner)
  const memberTok = signSessionToken({
    userId: "u1",
    tenantId: "t1",
    tenantCode: "24000001",
    email: "user@example.com",
    tenantRole: "ADMIN_AND_USER",
    systemRole: "NONE",
  });
  const sysTok = signSysadminSessionToken({
    email: "ryosuke.kamei@gmail.com",
    googleSub: "sub-sys",
    displayName: "Admin",
  });
  const partnerTok = signPartnerSessionToken({
    email: "user@example.com",
    googleSub: "sub-ptn",
    displayName: "Partner",
  });
  assert.ok(verifyPartnerSessionToken(partnerTok));
  assert.equal(verifySessionToken(partnerTok), null);
  assert.equal(verifyPartnerSessionToken(memberTok), null);
  assert.equal(verifyPartnerSessionToken(sysTok), null);

  // 35f. Crawler defenses: robots.txt, sitemap.xml, noindex headers/meta, zero public links to /partner
  const robots = robotsConfig();
  const firstRule = Array.isArray(robots.rules) ? robots.rules[0] : robots.rules;
  const disallowed = Array.isArray(firstRule.disallow)
    ? firstRule.disallow
    : [firstRule.disallow || ""];
  assert.ok(disallowed.includes("/partner"));
  assert.ok(disallowed.includes("/partner/"));

  const sitemap = sitemapConfig();
  assert.equal(
    sitemap.some((entry) => entry.url.includes("/partner")),
    false
  );

  const read35 = (rel: string) =>
    fs.readFileSync(path.join(process.cwd(), rel), "utf8");
  assert.ok(read35("src/app/partner/layout.tsx").includes("index: false"));
  assert.ok(read35("src/app/partner/layout.tsx").includes("follow: false"));
  assert.ok(
    read35("src/proxy.ts").includes('res.headers.set("x-robots-tag", "noindex, nofollow, noarchive")')
  );
  for (const pubFile of [
    "src/components/PublicSiteShell.tsx",
    "src/app/(public)/page.tsx",
    "src/app/(public)/pricing/page.tsx",
  ]) {
    assert.equal(
      read35(pubFile).includes('href="/partner"'),
      false,
      `${pubFile} must never link to /partner`
    );
  }
}

// 36. Inquiry forwarding/loop guard & customer email hiding, sysadmin 6 plans + zero クォータ wording, and Pro audit log retention/export
{
  // 36a. Customer notification email hides reply body & operator real email
  const notif = buildCustomerReplyNotificationEmail({
    threadUrl: "https://fitcad.app/inquiry/tok_1234567890abcdef123456",
    expiresAt: "2027-02-01T00:00:00.000Z",
    subject: "導入について",
  });
  assert.ok(notif.subject.includes("返信を記載しました"));
  assert.ok(notif.text.includes("https://fitcad.app/inquiry/tok_1234567890abcdef123456"));
  assert.equal(notif.text.includes("SECRET_ANSWER_BODY"), false);
  assert.equal(notif.text.includes("ryosuke.kamei@gmail.com"), false);

  // 36b. Customer thread sanitization omits internal fields
  const sanitized = sanitizeInquiryForCustomer(
    {
      subject: "導入について",
      category: "CORPORATE",
      status: "IN_PROGRESS",
      createdAt: "2027-01-01T00:00:00.000Z",
      body: "質問本文",
      replies: [
        {
          id: "r1",
          subject: "Re: 導入について",
          body: "回答本文",
          sentByEmail: "ryosuke.kamei@gmail.com",
          deliveryStatus: "SENT",
          sentAt: "2027-01-01T01:00:00.000Z",
        },
        {
          id: "r2",
          subject: "お客様からの追加連絡",
          body: "追加質問",
          sentByEmail: "CUSTOMER",
          deliveryStatus: "CUSTOMER_POST",
          sentAt: "2027-01-01T02:00:00.000Z",
        },
      ],
    },
    {
      internalMemo: "社内極秘メモ",
      threadToken: "tok_1234567890abcdef123456",
      threadExpiresAt: "2027-02-01T00:00:00.000Z",
      forwardLogs: [],
    }
  );
  assert.equal("internalMemo" in sanitized, false);
  assert.equal("forwardLogs" in sanitized, false);
  assert.equal(sanitized.messages[0].senderRole, "support");
  assert.equal(sanitized.messages[0].senderLabel, "FitCAD サポート");
  assert.equal(JSON.stringify(sanitized).includes("ryosuke.kamei@gmail.com"), false);
  assert.equal(sanitized.messages[1].senderRole, "customer");
  assert.equal(sanitized.messages[1].senderLabel, "お客様");

  // 36c. Auto-reply / forwarding loop detection
  assert.equal(
    isPotentialAutoReplyOrLoop("質問", "本文", "ops@example.com", "ops@example.com"),
    true
  );
  assert.equal(
    isPotentialAutoReplyOrLoop("[FitCAD-FORWARD] test", "body", "a@example.com", "b@example.com"),
    true
  );
  assert.equal(
    isPotentialAutoReplyOrLoop("自動応答: 不在です", "body", "a@example.com", "b@example.com"),
    true
  );
  assert.equal(
    isPotentialAutoReplyOrLoop("導入相談", "詳細希望", "customer@example.com", "ops@example.com"),
    false
  );

  // 36d. /inquiry/ crawler defenses
  const r36 = robotsConfig();
  const rRule36 = Array.isArray(r36.rules) ? r36.rules[0] : r36.rules;
  const dis36 = Array.isArray(rRule36.disallow) ? rRule36.disallow : [rRule36.disallow || ""];
  assert.ok(dis36.includes("/inquiry/"));
  const proxy36 = fs.readFileSync(path.join(process.cwd(), "src/proxy.ts"), "utf8");
  assert.ok(proxy36.includes("inquiryPageMatch"));
  assert.ok(proxy36.includes("isInquiryThreadExpired"));

  // 36e. /sysadmin 6 plans & legacy mapping (Trial -> Free, Mini -> Personal, PERSONAL_MAX -> Enterprise)
  assert.deepEqual(
    SYSADMIN_PLAN_OPTIONS.map((o) => o.label),
    ["Free", "Personal", "Basic", "Team", "Pro", "Enterprise"]
  );
  assert.equal(normalizeSysadminPlanCode("Trial"), "CORP_FREE");
  assert.equal(normalizeSysadminPlanCode("PERSONAL_FREE"), "CORP_FREE");
  assert.equal(getSysadminPlanLabel("Trial"), "Free");
  assert.equal(normalizeSysadminPlanCode("Mini"), "CORP_MINI");
  assert.equal(normalizeSysadminPlanCode("PERSONAL_MINI"), "CORP_MINI");
  assert.equal(getSysadminPlanLabel("Mini"), "Personal");
  assert.equal(normalizeSysadminPlanCode("CORP_STANDARD"), "CORP_STANDARD");
  assert.equal(getSysadminPlanLabel("CORP_STANDARD"), "Team");
  assert.equal(normalizeSysadminPlanCode("PERSONAL_MAX"), "PERSONAL_MAX");
  assert.equal(getSysadminPlanLabel("PERSONAL_MAX"), "Enterprise");

  // 36f. Zero remaining クォータ / クオータ wording across src/
  const walk36 = (dir: string, out: string[] = []): string[] => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walk36(p, out);
      else if (/\.(ts|tsx)$/.test(entry.name)) out.push(p);
    }
    return out;
  };
  for (const file of walk36(path.join(process.cwd(), "src"))) {
    const content = fs.readFileSync(file, "utf8");
    assert.equal(
      content.includes("クォータ") || content.includes("クオータ"),
      false,
      `Legacy クォータ/クオータ wording found in ${file}`
    );
  }

  // 36g. Pro/Enterprise audit log retention, classification & CSV export
  assert.equal(CANONICAL_PLAN_SPECS.pro.auditLogRetentionDays, 365);
  assert.equal(CANONICAL_PLAN_SPECS.pro.auditLogExportAllowed, true);
  assert.equal(CANONICAL_PLAN_SPECS.enterprise.auditLogRetentionDays, 1095);
  assert.equal(CANONICAL_PLAN_SPECS.enterprise.auditLogExportAllowed, true);
  assert.equal(classifyAuditLogCategory("AUTH_LOGIN"), "auth");
  assert.equal(classifyAuditLogCategory("AUTH_LOGOUT"), "auth");
  assert.equal(classifyAuditLogCategory("MEMBER_ADD"), "members");
  assert.equal(classifyAuditLogCategory("MEMBER_FORCE_LOGOUT"), "security");
  assert.equal(classifyAuditLogCategory("DRAWING_DELETE"), "files");
  assert.equal(classifyAuditLogCategory("SHARE_LINK_ISSUE"), "files");

  const sampleAudit = [
    {
      id: "a1",
      timestamp: "2027-01-01T00:00:00.000Z",
      actorUserId: "u1",
      actorEmail: "a@example.com",
      actorName: "太郎",
      action: "AUTH_LOGIN",
      targetType: "auth",
      summary: "ログイン",
    },
    {
      id: "a2",
      timestamp: "2024-01-01T00:00:00.000Z",
      actorUserId: "u1",
      actorEmail: "a@example.com",
      actorName: "太郎",
      action: "DRAWING_DELETE",
      targetType: "drawing",
      summary: "古い削除",
    },
  ];
  const filtered36 = filterAuditLogs(sampleAudit, {
    retentionDays: 365,
    category: "all",
    now: new Date("2027-01-01T12:00:00.000Z"),
  });
  assert.equal(filtered36.length, 1);
  assert.equal(filtered36[0].id, "a1");
  const csv36 = formatAuditLogsCsv(filtered36);
  assert.ok(csv36.startsWith("\uFEFF日時,"));
  assert.ok(csv36.includes("AUTH_LOGIN"));

  // Verify pricing page shows updated audit log note
  const pricing36 = fs.readFileSync(
    path.join(process.cwd(), "src/app/(public)/pricing/page.tsx"),
    "utf8"
  );
  assert.ok(pricing36.includes("長期保持とCSV/JSON出力"));
}

// 37. Tagline, pricing table overhaul, modelShareAllowed gate & Basic creator-consumption rule
{
  const read37 = (rel: string) =>
    fs.readFileSync(path.join(process.cwd(), rel), "utf8");

  // 37a. Tagline updated across header, layout metadata, and ja dictionary
  assert.ok(read37("src/components/PublicSiteShell.tsx").includes("建築現場での実務特化CAD"));
  assert.equal(read37("src/components/PublicSiteShell.tsx").includes("実務特化 2D CAD"), false);
  assert.ok(read37("src/app/layout.tsx").includes("FitCAD | 建築現場での実務特化CAD"));
  assert.equal(read37("src/app/layout.tsx").includes("実務特化 2D CAD"), false);
  assert.ok(read37("src/i18n/dictionaries.ts").includes('"app.subtitle": "建築現場での実務特化CAD"'));

  // 37b. Pricing lead copy, new rows, removed muted parentheses & Microsoft認証 moved to manual
  const pricing37 = read37("src/app/(public)/pricing/page.tsx");
  assert.ok(
    pricing37.includes("初期ユーザーは全員「編集ユーザー」です。編集ユーザーの人数に応じて、ファイルの保存上限が増えます。")
  );
  assert.ok(pricing37.includes('key: "annual-price"'));
  assert.ok(pricing37.includes('label: "年額料金"'));
  assert.ok(pricing37.includes('key: "payment-method"'));
  assert.ok(pricing37.includes('label: "お支払い方法"'));
  assert.ok(pricing37.includes('key: "cad-2d"'));
  assert.ok(pricing37.includes('label: "2D施工図CAD"'));
  assert.ok(pricing37.includes('key: "drawing-share"'));
  assert.ok(pricing37.includes('label: "QR図面共有"'));
  assert.ok(pricing37.includes('key: "model-share"'));
  assert.ok(pricing37.includes('label: "モデル共有"'));
  assert.ok(pricing37.includes('key: "google-auth"'));
  assert.ok(pricing37.includes('label: "Google認証"'));
  assert.ok(pricing37.includes('key: "microsoft-auth"'));
  assert.ok(pricing37.includes('label: "Microsoft認証"'));
  assert.equal(pricing37.includes("Entra"), false);
  assert.equal(pricing37.includes("請求書払い\","), false);
  assert.equal(pricing37.includes("（課金対象外）"), false);
  assert.equal(pricing37.includes('subLabel: "（無料）"'), false);

  // Plan showcase fields: muted subs have no parentheses, adminOnlyUserLabel keeps （無料） in normal text
  const free37 = PUBLIC_SHOWCASE_PLANS.find((p) => p.id === "free")!;
  const personal37 = PUBLIC_SHOWCASE_PLANS.find((p) => p.id === "personal")!;
  const basic37 = PUBLIC_SHOWCASE_PLANS.find((p) => p.id === "basic")!;
  const team37 = PUBLIC_SHOWCASE_PLANS.find((p) => p.id === "team")!;
  const pro37 = PUBLIC_SHOWCASE_PLANS.find((p) => p.id === "pro")!;

  assert.equal(free37.annualPriceDisplay, "—");
  assert.equal(pro37.annualPriceDisplay, "準備中");
  assert.equal(free37.modelShareLabel, "—");
  assert.equal(personal37.modelShareLabel, "〇");
  assert.equal(basic37.modelShareLabel, "〇");
  assert.equal(team37.modelShareLabel, "〇");
  assert.equal(pro37.modelShareLabel, "〇");
  assert.equal(team37.adminOnlyUserLabel, "1名まで（無料）");
  assert.equal(pro37.adminOnlyUserLabel, "無制限（無料）");
  for (const p of PUBLIC_SHOWCASE_PLANS) {
    assert.equal(p.googleAuthLabel, "〇");
    if (p.fileLimitSubLabel) {
      assert.equal(p.fileLimitSubLabel.includes("（"), false);
      assert.equal(p.fileLimitSubLabel.includes("）"), false);
    }
    if (p.paymentMethodSubLabel) {
      assert.equal(p.paymentMethodSubLabel.includes("（"), false);
      assert.equal(p.paymentMethodSubLabel.includes("）"), false);
    }
  }

  // 37c. modelShareAllowed plan gate & API guard
  assert.equal(CANONICAL_PLAN_SPECS.free.modelShareAllowed, false);
  assert.equal(CANONICAL_PLAN_SPECS.personal.modelShareAllowed, true);
  assert.equal(CANONICAL_PLAN_SPECS.basic.modelShareAllowed, true);
  assert.equal(CANONICAL_PLAN_SPECS.team.modelShareAllowed, true);
  assert.equal(CANONICAL_PLAN_SPECS.pro.modelShareAllowed, true);
  assert.equal(CANONICAL_PLAN_SPECS.enterprise.modelShareAllowed, true);
  assert.equal(
    resolveEffectivePlanEntitlements({
      featureFlags: { planControl: { plan: "free", isUnlimitedOverride: true } },
    }).modelShareAllowed,
    true
  );
  assert.ok(
    read37("src/app/api/models/[modelId]/share/route.ts").includes(
      "ctx.planEntitlements.modelShareAllowed"
    )
  );

  // 37d. Basic plan creator-consumption rule (no project cap, stricter of personal or workspace stops creation)
  const basicTenantWithStaleProjCap = {
    featureFlags: {
      planControl: {
        plan: "basic",
        editorSeats: 2,
        viewerSeats: 0,
        extraQuotaUnits: 0,
        projectFileLimits: { "proj-x": 1 },
      },
    },
  };
  assert.equal(
    resolveProjectAllocatedFileLimit(basicTenantWithStaleProjCap, "proj-x"),
    null
  );
  const basicPersonalStricter: EffectiveQuotaSummary = {
    systemMaxDrawings: 200,
    systemMaxDbBytes: 100000,
    tenantMaxDrawings: 200,
    tenantMaxDbBytes: 100000,
    tenantHasCustomOverride: false,
    userEffectiveMaxDrawings: 10,
    userEffectiveMaxDbBytes: 100000,
    userAllocatedMaxDrawings: 10,
    userAllocatedMaxDbBytes: null,
    tenantUsedDrawings: 50,
    tenantUsedDrawings2d: 40,
    tenantUsedModels3d: 10,
    tenantUsedFiles: 50,
    tenantMaxFiles: 200,
    tenantUsedDbBytes: 0,
    userUsedDrawings: 10,
    userUsedDrawings2d: 8,
    userUsedModels3d: 2,
    userUsedFiles: 10,
    userAllocatedMaxFiles: 10,
    userEffectiveMaxFiles: 10,
    userUsedDbBytes: 0,
    isUnlimitedOverride: false,
    billableSeatCount: 2,
    maxBillableSeats: 2,
    storageLimitMb: 100,
    modelLimit: 100,
    clashCheckMonthlyLimit: null,
    clashCheckUsedCount: 0,
    clashCheckMonth: "2027-01",
  };
  const userStop37 = evaluateFileCreationQuota(basicPersonalStricter, 1);
  assert.equal(userStop37.allowed, false);
  if (!userStop37.allowed) {
    assert.equal(userStop37.reason, "user_limit");
    assert.ok(userStop37.message.includes("作成者の個人別ファイル上限"));
  }
  const basicTenantStricter: EffectiveQuotaSummary = {
    ...basicPersonalStricter,
    tenantUsedFiles: 200,
    userUsedFiles: 5,
    userAllocatedMaxFiles: 100,
  };
  const tenantStop37 = evaluateFileCreationQuota(basicTenantStricter, 1);
  assert.equal(tenantStop37.allowed, false);
  if (!tenantStop37.allowed) {
    assert.equal(tenantStop37.reason, "tenant_limit");
  }

  // Manual documents Microsoft認証（Entra ID） and Basic creator-consumption rule
  const manualRaw37 = read37("src/generated/manual-data.json");
  assert.ok(manualRaw37.includes("Microsoft認証（Entra ID）"));
  assert.ok(manualRaw37.includes("作成者消費型"));
  assert.ok(read37("src/app/admin/AdminClient.tsx").includes("作成者本人の個人別上限枠を消費"));
}

// 38. Top page LP visuals, removed hero badge/clash SVG, 4 feature thumbnails & workspace copy unification
{
  const read38 = (rel: string) =>
    fs.readFileSync(path.join(process.cwd(), rel), "utf8");

  const heroImgPath = path.join(process.cwd(), "public/images/lp-hero-site.jpg");
  assert.ok(fs.existsSync(heroImgPath), "public/images/lp-hero-site.jpg must exist");
  assert.ok(fs.statSync(heroImgPath).size > 10000, "hero image must be non-empty");

  const proxy38 = read38("src/proxy.ts");
  assert.ok(proxy38.includes('"/images/lp-hero-site.jpg"'));

  const lp38 = read38("src/app/(public)/page.tsx");
  assert.equal(lp38.includes("建築現場での実務に特化したクラウド 2D CAD"), false);
  assert.equal(lp38.includes("自動干渉検出"), false);
  assert.equal(lp38.includes("テナント"), false);
  assert.equal(lp38.includes("組織"), false);
  assert.equal(lp38.includes("離脱"), false);
  assert.equal(lp38.includes("アクセス停止"), false);
  assert.ok(lp38.includes("/images/lp-hero-site.jpg"));
  assert.ok(lp38.includes("FeatureThumb2dCad"));
  assert.ok(lp38.includes("FeatureThumb3dClash"));
  assert.ok(lp38.includes("FeatureThumbPinComments"));
  assert.ok(lp38.includes("FeatureThumbQrShare"));
  assert.ok(
    lp38.includes("Googleアカウントでかんたん参加、柔軟なメンバー管理と権限設定")
  );
  assert.ok(
    lp38.includes(
      "個人またはGoogle Workspaceのアカウントのままワークスペースへ参加でき、複数環境の切り替えにも対応しています。データの管理権限はワークスペース側に集約されているため、メンバー構成が変わっても図面や履歴はそのまま引き継がれます。外部共有もアカウント不要で手軽に行え、公開設定も必要に応じて柔軟に切り替えられます。"
    )
  );

  for (const plan of PUBLIC_SHOWCASE_PLANS) {
    assert.equal(plan.cardUseCaseLabel.includes("組織"), false);
    assert.equal(plan.cardUseCaseLabel.includes("テナント"), false);
    assert.equal(plan.useCase.includes("組織"), false);
    assert.equal(plan.useCase.includes("テナント"), false);
  }
}

// 39. Top menu update (remove 3Dモデル, add 共有管理 for Team+), Schedule Memo (bidirectional bar math & QR viewer), and Share Management
{
  const read39 = (rel: string) =>
    fs.readFileSync(path.join(process.cwd(), rel), "utf8");

  // 39a. Header & plan gates & pricing row
  const hdr39 = read39("src/components/MemberHeader.tsx");
  assert.equal(hdr39.includes("nav-clash-check"), false);
  assert.ok(hdr39.includes("nav-shares"));
  assert.ok(hdr39.includes("shareManagementAllowed"));

  assert.equal(CANONICAL_PLAN_SPECS.free.shareManagementAllowed, false);
  assert.equal(CANONICAL_PLAN_SPECS.personal.shareManagementAllowed, false);
  assert.equal(CANONICAL_PLAN_SPECS.basic.shareManagementAllowed, false);
  assert.equal(CANONICAL_PLAN_SPECS.team.shareManagementAllowed, true);
  assert.equal(CANONICAL_PLAN_SPECS.pro.shareManagementAllowed, true);
  assert.equal(CANONICAL_PLAN_SPECS.enterprise.shareManagementAllowed, true);
  assert.equal(
    resolveEffectivePlanEntitlements({
      featureFlags: { planControl: { plan: "free", isUnlimitedOverride: true } },
    }).shareManagementAllowed,
    true
  );

  const pricing39 = read39("src/app/(public)/pricing/page.tsx");
  assert.ok(pricing39.includes('key: "share-management"'));
  assert.ok(pricing39.includes('label: "共有管理"'));
  assert.equal(PUBLIC_SHOWCASE_PLANS.find((p) => p.id === "free")?.shareManagementLabel, "—");
  assert.equal(PUBLIC_SHOWCASE_PLANS.find((p) => p.id === "personal")?.shareManagementLabel, "—");
  assert.equal(PUBLIC_SHOWCASE_PLANS.find((p) => p.id === "basic")?.shareManagementLabel, "—");
  assert.equal(PUBLIC_SHOWCASE_PLANS.find((p) => p.id === "team")?.shareManagementLabel, "〇");
  assert.equal(PUBLIC_SHOWCASE_PLANS.find((p) => p.id === "pro")?.shareManagementLabel, "〇");

  // 39b. Schedule memo date & bar manipulation (pure bidirectional math)
  assert.equal(diffDaysInclusive("2027-01-05", "2027-01-08"), 4);
  const moved = moveBarByDays({ startDate: "2027-01-05", endDate: "2027-01-08" }, 3);
  assert.deepEqual(moved, { startDate: "2027-01-08", endDate: "2027-01-11" });
  assert.equal(diffDaysInclusive(moved.startDate, moved.endDate), 4);

  assert.deepEqual(
    resizeBarByDays({ startDate: "2027-01-05", endDate: "2027-01-08" }, "left", -2),
    { startDate: "2027-01-03", endDate: "2027-01-08" }
  );
  // Clamping prevents startDate > endDate
  assert.deepEqual(
    resizeBarByDays({ startDate: "2027-01-05", endDate: "2027-01-08" }, "left", 10),
    { startDate: "2027-01-08", endDate: "2027-01-08" }
  );
  assert.deepEqual(
    resizeBarByDays({ startDate: "2027-01-05", endDate: "2027-01-08" }, "right", -10),
    { startDate: "2027-01-05", endDate: "2027-01-05" }
  );

  const gIn = computeBarGeometry({ startDate: "2027-01-03", endDate: "2027-01-05" }, "2027-01-01", "2027-01-10");
  assert.deepEqual(gIn, { startIndex: 2, spanDays: 3, clippedLeft: false, clippedRight: false });
  const gClip = computeBarGeometry({ startDate: "2026-12-30", endDate: "2027-01-12" }, "2027-01-01", "2027-01-10");
  assert.deepEqual(gClip, { startIndex: 0, spanDays: 10, clippedLeft: true, clippedRight: true });
  assert.equal(
    computeBarGeometry({ startDate: "2027-02-01", endDate: "2027-02-03" }, "2027-01-01", "2027-01-10"),
    null
  );

  const sanitizedRows = sanitizeScheduleRows([
    { id: "r1", title: "足場", startDate: "2027-01-10", endDate: "2027-01-05", color: "invalid" },
  ]);
  assert.equal(sanitizedRows[0].endDate, "2027-01-10");
  assert.equal(sanitizedRows[0].color, "blue");

  const validSch = {
    id: "sch_1",
    tenantId: "t1",
    projectId: null,
    folderId: null,
    title: "大井町工程メモ",
    authorName: "太郎",
    createdByUserId: "u1",
    startDate: "2027-01-01",
    endDate: "2027-01-31",
    notes: "申し送り",
    rows: sanitizedRows,
    shareToken: "tok_schedule_123456",
    shareActive: true,
    shareExpiresAt: "2099-01-01T00:00:00.000Z",
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
    deletedAt: null,
  };
  assert.equal(isScheduleShareValid(validSch, new Date("2027-01-02T00:00:00.000Z")), true);
  assert.equal(isScheduleShareValid({ ...validSch, shareActive: false }), false);
  assert.equal(isScheduleShareValid({ ...validSch, shareExpiresAt: "2020-01-01T00:00:00.000Z" }), false);
  assert.equal(isScheduleShareValid({ ...validSch, deletedAt: "2027-01-02T00:00:00.000Z" }), false);
  const pubSch = sanitizeScheduleForPublicView(validSch);
  assert.equal("createdByUserId" in pubSch, false);
  assert.equal("tenantId" in pubSch, false);

  // Pointer Events & tablet touch isolation & out-of-scope guards
  const ganttSrc = read39("src/components/ScheduleGanttEditor.tsx");
  assert.ok(ganttSrc.includes("onPointerDown"));
  assert.ok(ganttSrc.includes("setPointerCapture"));
  assert.ok(ganttSrc.includes('touchAction: readOnly ? "pan-x pan-y" : "none"'));
  assert.ok(ganttSrc.includes('touchAction: "pan-x pan-y"'));
  assert.equal(ganttSrc.includes("出来高"), false);
  assert.equal(ganttSrc.includes("クリティカルパス"), false);
  assert.equal(ganttSrc.includes("マスター工程表"), false);

  // 39c. Share management status & filters
  const now39 = new Date("2027-01-02T00:00:00.000Z");
  assert.equal(computeShareStatus(true, null, now39), "active");
  assert.equal(computeShareStatus(true, "2026-12-31T00:00:00.000Z", now39), "expired");
  assert.equal(computeShareStatus(false, "2099-01-01T00:00:00.000Z", now39), "inactive");

  const shareItems39: UnifiedShareItem[] = [
    {
      id: "s1",
      resourceType: "drawing",
      resourceId: "d1",
      resourceName: "1階平面図",
      label: "現場用",
      token: "t1",
      shareUrl: "https://fitcad.app/v/t1",
      authorName: "佐藤",
      expiresAt: null,
      isActive: true,
      status: "active",
      allowComments: true,
      accessCount: 3,
      updatedAt: "2027-01-02T00:00:00.000Z",
    },
    {
      id: "s2",
      resourceType: "schedule",
      resourceId: "sch_1",
      resourceName: "外構工程メモ",
      label: "",
      token: "t2",
      shareUrl: "https://fitcad.app/v/schedule/t2",
      authorName: "鈴木",
      expiresAt: "2026-12-01T00:00:00.000Z",
      isActive: true,
      status: "expired",
      allowComments: null,
      accessCount: null,
      updatedAt: "2027-01-01T00:00:00.000Z",
    },
  ];
  assert.deepEqual(
    filterUnifiedShareItems(shareItems39, { resourceType: "schedule" }).map((i) => i.id),
    ["s2"]
  );
  assert.deepEqual(
    filterUnifiedShareItems(shareItems39, { status: "active" }).map((i) => i.id),
    ["s1"]
  );
  assert.deepEqual(
    filterUnifiedShareItems(shareItems39, { query: "鈴木" }).map((i) => i.id),
    ["s2"]
  );

  // Schedule filter in file-list-filter
  const schFiltered = filterSchedulesByScopeAndQuery(
    [{ id: "sch1", title: "躯体工程", projectId: "p1", folderId: null }],
    {
      scope: "all_projects",
      selectedProjectId: null,
      selectedFolderId: null,
      sharedVirtualProjectId: "__SHARED__",
      query: "躯体",
      projectMap: new Map([["p1", { id: "p1", name: "渋谷新築" }]]),
      folderMap: new Map(),
    }
  );
  assert.deepEqual(schFiltered.map((s) => s.id), ["sch1"]);

  // Proxy stealth guards
  const proxy39 = read39("src/proxy.ts");
  assert.ok(proxy39.includes('"/shares"'));
  assert.ok(proxy39.includes("schedulePageMatch"));
  assert.ok(proxy39.includes("shareManagementAllowed"));

  // Audit log integration in share management API
  const shareApi39 = read39("src/app/api/shares/[resourceType]/[id]/route.ts");
  assert.ok(shareApi39.includes("SHARE_REVOKE"));
  assert.ok(shareApi39.includes("SHARE_EXPIRY_UPDATE"));
  assert.ok(shareApi39.includes("SHARE_PERMISSION_UPDATE"));
}

// 40. Pricing page 4-category grouping, Microsoft auth restored (no Entra), encryption rows & softened wording
{
  const read40 = (rel: string) =>
    fs.readFileSync(path.join(process.cwd(), rel), "utf8");
  const pricing40 = read40("src/app/(public)/pricing/page.tsx");

  // Categories
  assert.ok(pricing40.includes('title: "作図、設計、共有"'));
  assert.ok(pricing40.includes('title: "ワークスペース、運用管理"'));
  assert.ok(pricing40.includes('title: "認証、セキュリティ"'));
  assert.ok(pricing40.includes('title: "基本仕様、サポート"'));

  // Added / updated rows
  assert.ok(pricing40.includes('label: "2D施工図CAD"'));
  assert.ok(pricing40.includes('label: "3Dモデルと干渉チェック"'));
  assert.ok(pricing40.includes('label: "工程メモ"'));
  assert.ok(pricing40.includes('subLabel: "簡易スケジュール"'));
  assert.ok(pricing40.includes('label: "ピン留めコメント"'));
  assert.ok(pricing40.includes('label: "QR図面共有"'));
  assert.ok(pricing40.includes('subLabel: "一覧、公開停止、アクセス制御"'));
  assert.ok(pricing40.includes('label: "メンバー管理"'));
  assert.ok(pricing40.includes('subLabel: "追加、引き継ぎ"'));
  assert.ok(pricing40.includes('label: "セッション管理、一時停止"'));
  assert.ok(pricing40.includes('label: "Microsoft認証"'));
  assert.ok(pricing40.includes('label: "通信暗号化"'));
  assert.ok(pricing40.includes('label: "保存データ暗号化"'));

  // Disallowed direct/technical words absent on /pricing
  assert.equal(pricing40.includes("Entra"), false);
  assert.equal(pricing40.includes("強制ログアウト"), false);
  assert.equal(pricing40.includes("凍結"), false);
  assert.equal(pricing40.includes("削除"), false);
  assert.equal(pricing40.includes("・"), false);

  // Confirm Microsoft auth backend & UI remain active
  assert.ok(read40("src/app/login/LoginClient.tsx").includes("login-microsoft-btn"));
  assert.ok(read40("src/app/api/auth/microsoft/route.ts").includes("verifyFirebaseIdToken"));
  assert.ok(read40("src/lib/firebase-client.ts").includes("signInWithMicrosoftMinimalScope"));
}

console.log("ALL_MODEL_HIERARCHY_3D_TESTS_PASSED");
