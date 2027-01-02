import assert from "node:assert/strict";
import {
  compressRevisionPayload,
  decompressRevisionPayload,
} from "../src/lib/revision-storage";
import {
  selectRevisionIdsToPrune,
  AUTO_BACKUP_RETENTION_DAYS,
} from "../src/lib/cad/revisions";
import {
  DAY_MS,
  GUEST_SHARE_DAYS,
  evaluateShareAccessState,
  readTenantExternalSharePolicy,
  resolveEffectiveShareSettings,
} from "../src/lib/share-policy";
import {
  attachSourceGeometryHashToView,
  computePartSourceGeometryHash,
  detectSourceLineChangesForViews,
} from "../src/lib/cad/source-line-hash";
import { CANONICAL_PLAN_SPECS } from "../src/lib/plan-entitlements";
import type { CadDocument } from "../src/lib/cad/types";
import type { DrawingViewDefinition } from "../src/lib/cad/drawing-views";

function makeSampleDoc(lineX2: number): CadDocument {
  return {
    unit: "mm",
    layers: [{ id: "L0", name: "0", color: "#ffffff", lineStyle: "solid", lineWidth: 1, visible: true, locked: false }],
    entities: [
      {
        id: "e1",
        type: "line",
        layerId: "L0",
        color: "BYLAYER",
        lineStyle: "BYLAYER",
        lineWidth: 1,
        p1: { x: 0, y: 0 },
        p2: { x: lineX2, y: 0 },
      },
    ],
    titleBlock: {
      projectName: "テスト",
      drawingTitle: "テスト図面",
      drawingNumber: "A-01",
      scale: "1:100",
      paperSize: "A3",
      orientation: "landscape",
      companyName: "大井企画",
      authorName: "担当",
      updatedAt: "2027-01-02",
    },
  } as unknown as CadDocument;
}

// 1. gzip compression/decompression roundtrip
{
  const doc = makeSampleDoc(5000);
  const views = [{ id: "v1", label: "平面" }];
  const gz = compressRevisionPayload(doc, views);
  assert.ok(gz.byteLength > 0);
  const restored = decompressRevisionPayload(gz);
  assert.equal(restored.v, 1);
  assert.equal(restored.cadData.entities.length, 1);
  assert.equal(
    (restored.drawingViewsJson as Array<{ id: string }>)[0].id,
    "v1"
  );
  console.log("PASS: gzip roundtrip", { compressedBytes: gz.byteLength });
}

// 2. Plan limits verification
{
  assert.equal(CANONICAL_PLAN_SPECS.free.revisionNormalMaxCount, 3);
  assert.equal(CANONICAL_PLAN_SPECS.free.revisionNormalRetentionDays, 7);
  assert.equal(CANONICAL_PLAN_SPECS.free.revisionProtectedMaxCount, 0);
  assert.equal(CANONICAL_PLAN_SPECS.personal.revisionNormalMaxCount, 5);
  assert.equal(CANONICAL_PLAN_SPECS.personal.revisionProtectedMaxCount, 1);
  assert.equal(CANONICAL_PLAN_SPECS.basic.revisionNormalMaxCount, 10);
  assert.equal(CANONICAL_PLAN_SPECS.basic.revisionProtectedMaxCount, 2);
  assert.equal(CANONICAL_PLAN_SPECS.team.revisionNormalMaxCount, 20);
  assert.equal(CANONICAL_PLAN_SPECS.team.revisionNormalRetentionDays, 90);
  assert.equal(CANONICAL_PLAN_SPECS.team.revisionProtectedMaxCount, 5);
  assert.equal(CANONICAL_PLAN_SPECS.pro.revisionNormalMaxCount, 30);
  assert.equal(CANONICAL_PLAN_SPECS.pro.revisionNormalRetentionDays, 180);
  assert.equal(CANONICAL_PLAN_SPECS.pro.revisionProtectedMaxCount, 10);
  console.log("PASS: plan revision limits");
}

// 3. 3-class pruning logic (AUTO_BACKUP 7d, normal AND count+days, protected & active share exempt)
{
  const now = new Date("2027-01-10T00:00:00Z");
  const d = (daysAgo: number) => new Date(now.getTime() - daysAgo * DAY_MS);

  const revs = [
    { id: "auto-old", revisionNo: 1, kind: "AUTO_BACKUP", isProtected: false, createdAt: d(AUTO_BACKUP_RETENTION_DAYS + 1) },
    { id: "auto-fresh", revisionNo: 2, kind: "AUTO_BACKUP", isProtected: false, createdAt: d(3) },
    { id: "manual-prot", revisionNo: 3, kind: "MANUAL_SNAPSHOT", isProtected: true, createdAt: d(200) },
    { id: "share-pinned", revisionNo: 4, kind: "MILESTONE", isProtected: false, createdAt: d(200) },
    { id: "m-new-1", revisionNo: 5, kind: "MILESTONE", isProtected: false, createdAt: d(1) },
    { id: "m-new-2", revisionNo: 6, kind: "MILESTONE", isProtected: false, createdAt: d(2) },
    { id: "m-new-3", revisionNo: 7, kind: "MILESTONE", isProtected: false, createdAt: d(5) },
    { id: "m-count-over", revisionNo: 8, kind: "MILESTONE", isProtected: false, createdAt: d(6) },
    { id: "m-days-over", revisionNo: 9, kind: "MILESTONE", isProtected: false, createdAt: d(40) },
  ];
  const del = selectRevisionIdsToPrune({
    revisions: revs,
    normalMaxCount: 3,
    normalRetentionDays: 30,
    pinnedActiveShareRevNos: new Set([4]),
    now,
  }).sort();
  assert.deepEqual(del, ["auto-old", "m-count-over", "m-days-over"].sort());
  console.log("PASS: 3-class pruning AND condition + share pin protection");
}

// 4. External share policy default vs forced lock + guest 7-day window
{
  const ent = { sharePolicyAllowed: true, shareMaxExpiresDays: 90 };
  const policy = readTenantExternalSharePolicy(
    {
      externalSharePolicy: {
        disableDownload: { value: true, locked: true },
        disableCopy: { value: true, locked: false },
        disableReshare: { value: true, locked: true },
        maxExpiresDays: { defaultDays: 14, maxDays: 60, locked: false },
      },
    },
    ent
  );
  const now = new Date("2027-01-01T00:00:00Z");
  const eff = resolveEffectiveShareSettings({
    requested: {
      disableDownload: false, // locked -> forced true
      disableCopy: false, // unlocked -> allowed override false
      disableReshare: false, // locked -> forced true
      expiresInDays: 120, // capped to maxDays 60
    },
    policy,
    entitlements: ent,
    now,
  });
  assert.equal(eff.disableDownload, true);
  assert.equal(eff.disableCopy, false);
  assert.equal(eff.disableReshare, true);
  assert.equal(eff.expiresInDays, 60);
  assert.equal(
    eff.guestExpiresAt.getTime(),
    now.getTime() + GUEST_SHARE_DAYS * DAY_MS
  );
  assert.equal(
    evaluateShareAccessState({
      isActive: true,
      expiresAt: eff.expiresAt,
      guestExpiresAt: eff.guestExpiresAt,
      isAuthenticated: false,
      now: new Date(now.getTime() + 10 * DAY_MS),
    }),
    "guest_expired_can_extend"
  );
  assert.equal(
    evaluateShareAccessState({
      isActive: true,
      expiresAt: eff.expiresAt,
      guestExpiresAt: eff.guestExpiresAt,
      isAuthenticated: true,
      now: new Date(now.getTime() + 10 * DAY_MS),
    }),
    "active"
  );
  assert.equal(
    evaluateShareAccessState({
      isActive: false,
      expiresAt: eff.expiresAt,
      guestExpiresAt: eff.guestExpiresAt,
      isAuthenticated: true,
      now,
    }),
    "not_found"
  );
  console.log("PASS: share policy lock & guest/account expiry transitions");
}

// 5. Source line change detection hash
{
  const docA = makeSampleDoc(5000);
  const docB = makeSampleDoc(5200);
  const view = attachSourceGeometryHashToView(
    {
      id: "vp-1",
      label: "1F平面",
      sourceDrawingId: "d1",
      kind: "plan",
      discipline: "STRUCTURAL",
      cropBounds: { x: -100, y: -100, width: 10000, height: 10000 },
      scale: {
        scaleDenominator: 100,
        sourceSheetScaleDenominator: 100,
        calibrationFactor: 1,
        calibrationMode: "scale",
      },
    } as DrawingViewDefinition,
    docA
  );
  assert.equal(
    computePartSourceGeometryHash(docA, view.cropBounds),
    view.sourceGeometryHash
  );
  assert.equal(
    detectSourceLineChangesForViews([view], { d1: docA }).length,
    0
  );
  const diffs = detectSourceLineChangesForViews([view], { d1: docB });
  assert.equal(diffs.length, 1);
  assert.equal(diffs[0].viewId, "vp-1");
  console.log("PASS: source line change hash detection");
}

console.log("ALL VERIFICATIONS PASSED!");
