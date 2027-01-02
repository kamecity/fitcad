import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { CadDocument } from "@/lib/cad/types";
import type { EffectivePlanEntitlements } from "@/lib/plan-entitlements";
import {
  deleteRevisionBlob,
  storeRevisionBlob,
} from "@/lib/revision-storage";
import { DAY_MS } from "@/lib/share-policy";

export const AUTO_BACKUP_INTERVAL_MS = 60 * 60 * 1000; // 1時間
export const AUTO_BACKUP_RETENTION_DAYS = 7;

export type RevisionKind = "AUTO_BACKUP" | "MILESTONE" | "MANUAL_SNAPSHOT";
export type RevisionTriggerType =
  | "AUTO_HOURLY"
  | "BEFORE_SHARE"
  | "BEFORE_EXPORT"
  | "MANUAL"
  | "BEFORE_RESTORE";

export function computeDrawingRevisionHash(
  cadData: unknown,
  drawingViewsJson: unknown
): string {
  return crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        cadData: cadData ?? null,
        drawingViewsJson: Array.isArray(drawingViewsJson)
          ? drawingViewsJson
          : [],
      })
    )
    .digest("hex");
}

export interface PruneCandidate {
  id: string;
  revisionNo: number;
  kind: string;
  isProtected: boolean;
  createdAt: Date;
}

/**
 * 3区分リビジョンの自動整理対象IDを純粋関数で算出する（単体テスト容易化のため分離）。
 * - AUTO_BACKUP: 作成から7日経過で削除
 * - 通常履歴（非保護の MILESTONE / MANUAL_SNAPSHOT）:
 *   有効な共有リンクが参照する版を除外したうえで、
 *   「世代数上限以内 かつ 保持期間上限以内」のみ保持し、超過した古い版を削除
 */
export function selectRevisionIdsToPrune(params: {
  revisions: PruneCandidate[];
  normalMaxCount: number;
  normalRetentionDays: number;
  pinnedActiveShareRevNos: Set<number>;
  now?: Date;
}): string[] {
  const nowMs = (params.now || new Date()).getTime();
  const autoCutoffMs = nowMs - AUTO_BACKUP_RETENTION_DAYS * DAY_MS;
  const normalCutoffMs = nowMs - Math.max(1, params.normalRetentionDays) * DAY_MS;
  const maxCount = Math.max(0, params.normalMaxCount);

  const toDelete: string[] = [];
  const normalPool: PruneCandidate[] = [];

  for (const rev of params.revisions) {
    if (rev.kind === "AUTO_BACKUP") {
      if (rev.createdAt.getTime() < autoCutoffMs) {
        toDelete.push(rev.id);
      }
      continue;
    }
    if (rev.isProtected) continue;
    if (params.pinnedActiveShareRevNos.has(rev.revisionNo)) continue;
    normalPool.push(rev);
  }

  // 新しい順に並べて、「世代数上限以内 かつ 保持期間内」のみ残す
  normalPool.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.revisionNo - a.revisionNo);
  for (let i = 0; i < normalPool.length; i++) {
    const rev = normalPool[i];
    const withinCount = i < maxCount;
    const withinDays = rev.createdAt.getTime() >= normalCutoffMs;
    if (!withinCount || !withinDays) {
      toDelete.push(rev.id);
    }
  }

  return toDelete;
}

export async function getActiveSharedRevisionNumbers(
  drawingId: string,
  now = new Date()
): Promise<Set<number>> {
  const activeLinks = await prisma.shareLink.findMany({
    where: {
      drawingId,
      isActive: true,
      pinnedRevisionNo: { not: null },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    select: { pinnedRevisionNo: true },
  });
  const out = new Set<number>();
  for (const l of activeLinks) {
    if (typeof l.pinnedRevisionNo === "number") {
      out.add(l.pinnedRevisionNo);
    }
  }
  return out;
}

export async function pruneDrawingRevisions(
  drawingId: string,
  entitlements: Pick<
    EffectivePlanEntitlements,
    "revisionNormalMaxCount" | "revisionNormalRetentionDays"
  >
): Promise<number> {
  const [revs, pinnedSet] = await Promise.all([
    prisma.drawingRevision.findMany({
      where: { drawingId },
      select: {
        id: true,
        revisionNo: true,
        kind: true,
        isProtected: true,
        createdAt: true,
        storageBackend: true,
        storageKey: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    getActiveSharedRevisionNumbers(drawingId),
  ]);

  const deleteIds = selectRevisionIdsToPrune({
    revisions: revs,
    normalMaxCount: entitlements.revisionNormalMaxCount,
    normalRetentionDays: entitlements.revisionNormalRetentionDays,
    pinnedActiveShareRevNos: pinnedSet,
  });

  if (deleteIds.length === 0) return 0;

  const delSet = new Set(deleteIds);
  const blobTargets = revs.filter((r) => delSet.has(r.id));
  await prisma.drawingRevision.deleteMany({
    where: { id: { in: deleteIds } },
  });
  await Promise.allSettled(blobTargets.map((b) => deleteRevisionBlob(b)));
  return deleteIds.length;
}

export async function countProtectedRevisions(drawingId: string): Promise<number> {
  return prisma.drawingRevision.count({
    where: { drawingId, isProtected: true },
  });
}

async function allocateNextRevisionNo(drawingId: string): Promise<number> {
  const [drawing, latestRev] = await Promise.all([
    prisma.drawing.findUnique({
      where: { id: drawingId },
      select: { currentRevisionNo: true },
    }),
    prisma.drawingRevision.findFirst({
      where: { drawingId },
      orderBy: { revisionNo: "desc" },
      select: { revisionNo: true },
    }),
  ]);
  const base = Math.max(
    drawing?.currentRevisionNo ?? 1,
    latestRev?.revisionNo ?? 0
  );
  return base + 1;
}

export async function createDrawingRevisionRecord(params: {
  tenantId: string;
  drawingId: string;
  createdById: string | null;
  kind: RevisionKind;
  triggerType: RevisionTriggerType;
  label?: string;
  comment?: string;
  isProtected?: boolean;
  cadData: CadDocument;
  drawingViewsJson: unknown;
  entitlements: Pick<
    EffectivePlanEntitlements,
    | "revisionNormalMaxCount"
    | "revisionNormalRetentionDays"
    | "revisionProtectedMaxCount"
  >;
}): Promise<
  | {
      ok: true;
      skipped?: boolean;
      revision: {
        id: string;
        revisionNo: number;
        kind: string;
        triggerType: string;
        label: string;
        isProtected: boolean;
        compressedBytes: number;
        storageBackend: string;
        createdAt: Date;
      };
    }
  | {
      ok: false;
      code: "PROTECTED_LIMIT_REACHED";
      limit: number;
      currentCount: number;
    }
> {
  const now = new Date();
  const contentHash = computeDrawingRevisionHash(
    params.cadData,
    params.drawingViewsJson
  );

  // 保護上限チェック（MANUAL_SNAPSHOT は作成時自動保護）
  const isProtected =
    params.kind === "AUTO_BACKUP"
      ? false
      : params.kind === "MANUAL_SNAPSHOT"
        ? true
        : Boolean(params.isProtected);

  if (isProtected && params.entitlements.revisionProtectedMaxCount !== null) {
    const limit = params.entitlements.revisionProtectedMaxCount;
    const currentCount = await countProtectedRevisions(params.drawingId);
    if (currentCount >= limit) {
      return {
        ok: false,
        code: "PROTECTED_LIMIT_REACHED",
        limit,
        currentCount,
      };
    }
  }

  // AUTO_BACKUP: 前回から1時間経過かつ差分ありの場合のみ作成
  if (params.kind === "AUTO_BACKUP") {
    const lastAuto = await prisma.drawingRevision.findFirst({
      where: { drawingId: params.drawingId, kind: "AUTO_BACKUP" },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        revisionNo: true,
        kind: true,
        triggerType: true,
        label: true,
        isProtected: true,
        compressedBytes: true,
        storageBackend: true,
        contentHash: true,
        createdAt: true,
      },
    });
    if (lastAuto) {
      const elapsed = now.getTime() - lastAuto.createdAt.getTime();
      if (elapsed < AUTO_BACKUP_INTERVAL_MS || lastAuto.contentHash === contentHash) {
        return { ok: true, skipped: true, revision: lastAuto };
      }
    }
  }

  // MILESTONE: 直近の節目と内容が同一なら重複作成せず既存版を返す
  if (params.kind === "MILESTONE") {
    const lastMilestone = await prisma.drawingRevision.findFirst({
      where: {
        drawingId: params.drawingId,
        kind: "MILESTONE",
        contentHash,
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        revisionNo: true,
        kind: true,
        triggerType: true,
        label: true,
        isProtected: true,
        compressedBytes: true,
        storageBackend: true,
        createdAt: true,
      },
    });
    if (lastMilestone && now.getTime() - lastMilestone.createdAt.getTime() < 5 * 60 * 1000) {
      return { ok: true, skipped: true, revision: lastMilestone };
    }
  }

  const nextRevNo = await allocateNextRevisionNo(params.drawingId);
  const revisionKey = `rev-${nextRevNo}-${crypto.randomBytes(4).toString("hex")}`;
  const rawBytes = Buffer.byteLength(
    JSON.stringify({
      cadData: params.cadData,
      drawingViewsJson: params.drawingViewsJson ?? [],
    }),
    "utf8"
  );

  const blob = await storeRevisionBlob({
    tenantId: params.tenantId,
    drawingId: params.drawingId,
    revisionKey,
    cadData: params.cadData,
    drawingViewsJson: params.drawingViewsJson,
  });

  const label = (params.label || "").trim().slice(0, 80);
  const comment = (
    params.comment ||
    label ||
    (params.kind === "AUTO_BACKUP"
      ? "自動退避（保険）"
      : params.kind === "MILESTONE"
        ? params.triggerType === "BEFORE_SHARE"
          ? "外部共有前の節目保存"
          : params.triggerType === "BEFORE_EXPORT"
            ? "ファイル出力前の節目保存"
            : params.triggerType === "BEFORE_RESTORE"
              ? "復元前の節目退避"
              : "節目保存"
        : `第${nextRevNo}版 スナップショット`)
  ).trim();

  const expiresAt =
    params.kind === "AUTO_BACKUP"
      ? new Date(now.getTime() + AUTO_BACKUP_RETENTION_DAYS * DAY_MS)
      : null;

  const created = await prisma.drawingRevision.create({
    data: {
      drawingId: params.drawingId,
      revisionNo: nextRevNo,
      kind: params.kind,
      triggerType: params.triggerType,
      label,
      comment,
      isProtected,
      contentHash,
      cadData: undefined, // gzip 圧縮格納へ一本化（DB肥大化防止）
      compressedCadData: blob.compressedCadData
        ? new Uint8Array(blob.compressedCadData)
        : null,
      storageBackend: blob.storageBackend,
      storageKey: blob.storageKey,
      compressedBytes: blob.compressedBytes,
      dataSizeBytes: rawBytes,
      expiresAt,
      createdById: params.createdById,
    },
    select: {
      id: true,
      revisionNo: true,
      kind: true,
      triggerType: true,
      label: true,
      isProtected: true,
      compressedBytes: true,
      storageBackend: true,
      createdAt: true,
    },
  });

  // Drawing の currentRevisionNo を同期（常に最大値へ）
  await prisma.drawing.update({
    where: { id: params.drawingId },
    data: { currentRevisionNo: nextRevNo },
  });

  // 作成後に自動整理を実行（非保護の超過分および7日経過 AUTO_BACKUP を削除）
  await pruneDrawingRevisions(params.drawingId, params.entitlements).catch(
    (err) => {
      console.warn("[revisions] prune failed:", err);
    }
  );

  return { ok: true, revision: created };
}

export async function maybeCreateAutoBackupRevision(params: {
  tenantId: string;
  drawingId: string;
  createdById: string | null;
  cadData: CadDocument;
  drawingViewsJson: unknown;
  entitlements: Pick<
    EffectivePlanEntitlements,
    | "revisionNormalMaxCount"
    | "revisionNormalRetentionDays"
    | "revisionProtectedMaxCount"
  >;
}): Promise<void> {
  try {
    await createDrawingRevisionRecord({
      tenantId: params.tenantId,
      drawingId: params.drawingId,
      createdById: params.createdById,
      kind: "AUTO_BACKUP",
      triggerType: "AUTO_HOURLY",
      cadData: params.cadData,
      drawingViewsJson: params.drawingViewsJson,
      entitlements: params.entitlements,
    });
  } catch (err) {
    console.warn("[revisions] auto backup failed:", err);
  }
}
