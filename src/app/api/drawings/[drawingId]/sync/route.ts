import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  buildQuotaExceededMessage,
  computeEffectiveQuota,
  hasCadLicenseRole,
  recalculateTenantAndUserUsage,
} from "@/lib/quota";
import { createStealth404Response } from "@/lib/stealth-404";

/**
 * 参照（REFERENCE）図面を「同期（SYNCED）」へ切り替える／解除するAPI
 * - POST: 同じ行のまま isSynced=true へ遷移し、スナップショットを保持＋DB容量・図面枠を消費
 * - DELETE: 同期解除（元図面が存在すれば REFERENCE へ復帰、元図面が削除済みならコラボレーター行を削除）
 */
export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }

  const { drawingId } = await context.params;
  const collab = await prisma.drawingCollaborator.findUnique({
    where: {
      drawingId_userId: {
        drawingId,
        userId: ctx.user.id,
      },
    },
    include: {
      drawing: {
        include: {
          tenant: { select: { isActive: true } },
        },
      },
    },
  });

  if (!collab || !collab.drawing || collab.drawing.tenantId === ctx.tenant.id) {
    return createStealth404Response();
  }

  if (collab.isSynced) {
    return NextResponse.json({ ok: true, ownershipKind: "SYNCED" });
  }

  if (collab.drawing.deletedAt !== null || !collab.drawing.tenant.isActive) {
    return NextResponse.json(
      { error: "共有元の図面が削除または無効化されているため同期できません。" },
      { status: 400 }
    );
  }

  const addBytes = collab.drawing.dataSizeBytes || 0;
  const quota = await computeEffectiveQuota(ctx.tenant, ctx.user);

  if (
    quota.tenantUsedDrawings >= quota.tenantMaxDrawings ||
    quota.userUsedDrawings >= quota.userEffectiveMaxDrawings
  ) {
    return NextResponse.json(
      {
        error: buildQuotaExceededMessage(
          "drawings",
          `${quota.userEffectiveMaxDrawings}枚`
        ),
      },
      { status: 400 }
    );
  }
  if (
    quota.tenantUsedDbBytes + addBytes > quota.tenantMaxDbBytes ||
    quota.userUsedDbBytes + addBytes > quota.userEffectiveMaxDbBytes
  ) {
    return NextResponse.json(
      {
        error: buildQuotaExceededMessage(
          "storage",
          `${quota.storageLimitMb}MB`
        ),
      },
      { status: 400 }
    );
  }

  const now = new Date();
  await prisma.drawingCollaborator.update({
    where: { id: collab.id },
    data: {
      isSynced: true,
      syncedTitle: collab.drawing.title,
      syncedDrawingTitle: collab.drawing.drawingTitle,
      syncedDrawingNumber: collab.drawing.drawingNumber,
      syncedScale: collab.drawing.scale,
      syncedPaperSize: collab.drawing.paperSize,
      syncedRevisionNo: collab.drawing.currentRevisionNo,
      syncedCadData: collab.drawing.cadData as unknown as Prisma.InputJsonValue,
      syncedDataSizeBytes: addBytes,
      syncedAt: now,
      sourceDeleted: false,
    },
  });

  await recalculateTenantAndUserUsage(ctx.tenant.id, ctx.user.id);

  return NextResponse.json({
    ok: true,
    ownershipKind: "SYNCED",
    syncedAt: now,
    dataSizeBytes: addBytes,
  });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }

  const { drawingId } = await context.params;
  const collab = await prisma.drawingCollaborator.findUnique({
    where: {
      drawingId_userId: {
        drawingId,
        userId: ctx.user.id,
      },
    },
    include: {
      drawing: {
        select: { deletedAt: true, tenant: { select: { isActive: true } } },
      },
    },
  });

  if (!collab) return createStealth404Response();

  const sourceGone =
    collab.sourceDeleted ||
    !collab.drawing ||
    collab.drawing.deletedAt !== null ||
    !collab.drawing.tenant.isActive;

  if (sourceGone) {
    await prisma.drawingCollaborator.delete({ where: { id: collab.id } });
  } else {
    await prisma.drawingCollaborator.update({
      where: { id: collab.id },
      data: {
        isSynced: false,
        syncedTitle: null,
        syncedDrawingTitle: null,
        syncedDrawingNumber: null,
        syncedScale: null,
        syncedPaperSize: null,
        syncedRevisionNo: null,
        syncedCadData: Prisma.DbNull,
        syncedDataSizeBytes: 0,
        syncedAt: null,
      },
    });
  }

  await recalculateTenantAndUserUsage(ctx.tenant.id, ctx.user.id);

  return NextResponse.json({
    ok: true,
    removed: sourceGone,
    ownershipKind: sourceGone ? null : "REFERENCE",
  });
}
