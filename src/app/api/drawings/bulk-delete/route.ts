import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  computeEffectiveQuota,
  hasCadLicenseRole,
  recalculateTenantAndUserUsage,
} from "@/lib/quota";
import {
  ensureTenantWorkProject,
  resolveProjectAccess,
} from "@/lib/projects-access";
import { createStealth404Response } from "@/lib/stealth-404";
import { appendTenantAuditLog } from "@/lib/plan-entitlements";

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin" || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーはファイルを削除できません。" },
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    drawingIds?: unknown;
  };

  if (!Array.isArray(body.drawingIds) || body.drawingIds.length === 0) {
    return NextResponse.json(
      { error: "削除する図面を選択してください。" },
      { status: 400 }
    );
  }

  const requestedIds = Array.from(
    new Set(
      body.drawingIds
        .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
        .map((v) => v.trim())
    )
  );

  if (requestedIds.length === 0) {
    return NextResponse.json(
      { error: "削除する図面を選択してください。" },
      { status: 400 }
    );
  }

  const workProject = await ensureTenantWorkProject(ctx.tenant.id);

  // Strictly scope lookup to the authenticated user's tenantId so cross-tenant IDs can never be touched
  const targetsRaw = await prisma.drawing.findMany({
    where: {
      id: { in: requestedIds },
      tenantId: ctx.tenant.id,
      deletedAt: null,
    },
    select: {
      id: true,
      isProtected: true,
      createdByUserId: true,
      project: {
        include: {
          members: { select: { userId: true, role: true } },
        },
      },
    },
  });

  const editableTargets = targetsRaw.filter((t) => {
    const access = resolveProjectAccess(t.project || workProject, ctx.user);
    return access.canEditCad;
  });

  const protectedTargets = editableTargets.filter((t) => t.isProtected);
  const targets = editableTargets.filter((t) => !t.isProtected);

  if (targets.length === 0) {
    if (protectedTargets.length > 0) {
      return NextResponse.json(
        {
          error:
            "選択した図面は保護（ロック）中のため削除できません。先に保護を解除してください。",
        },
        { status: 403 }
      );
    }
    return NextResponse.json(
      { error: "削除可能（編集権限あり）な図面が見つかりません。" },
      { status: 400 }
    );
  }

  const validIds = targets.map((t) => t.id);
  const affectedUserIds = Array.from(
    new Set([...targets.map((t) => t.createdByUserId), ctx.user.id])
  );
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.drawingRevision.deleteMany({
      where: { drawingId: { in: validIds } },
    });
    await tx.shareLink.deleteMany({
      where: { drawingId: { in: validIds } },
    });
    await tx.drawingCollaborator.deleteMany({
      where: { drawingId: { in: validIds }, isSynced: false },
    });

    for (const target of targets) {
      const syncedCount = await tx.drawingCollaborator.count({
        where: { drawingId: target.id, isSynced: true },
      });
      if (syncedCount > 0) {
        await tx.drawingCollaborator.updateMany({
          where: { drawingId: target.id, isSynced: true },
          data: { sourceDeleted: true },
        });
      } else {
        await tx.drawingComment.deleteMany({
          where: { drawingId: target.id },
        });
      }

      const updated = await tx.drawing.update({
        where: { id: target.id },
        data: {
          deletedAt: now,
          dataSizeBytes: 0,
          cadData: {},
          syncVersion: { increment: 1 },
        },
      });
      await tx.syncChangeLog.create({
        data: {
          tenantId: ctx.tenant.id,
          entityType: "DRAWING",
          entityId: updated.id,
          operation: "DELETE",
          syncVersion: updated.syncVersion,
        },
      });
    }
  });

  for (const uid of affectedUserIds) {
    await recalculateTenantAndUserUsage(ctx.tenant.id, uid);
  }

  const [freshTenant, freshUser] = await Promise.all([
    prisma.tenant.findUniqueOrThrow({ where: { id: ctx.tenant.id } }),
    prisma.user.findUniqueOrThrow({ where: { id: ctx.user.id } }),
  ]);
  const quota = await computeEffectiveQuota(freshTenant, freshUser);

  await appendTenantAuditLog(ctx.tenant.id, {
    actorUserId: ctx.user.id,
    actorEmail: ctx.user.email,
    actorName: ctx.user.displayName,
    action: "DRAWING_DELETE",
    targetType: "drawing",
    targetId: validIds[0],
    summary: `2D図面 ${validIds.length}件を一括削除`,
  });

  return NextResponse.json({
    ok: true,
    deletedCount: validIds.length,
    deletedIds: validIds,
    skippedProtectedCount: protectedTargets.length,
    quota,
  });
}
