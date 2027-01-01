import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  isUserSuspendedInTenant,
  resolveEffectiveAppRole,
  resolveUserAllocatedFileLimit,
  serializeClientPlanEntitlements,
} from "@/lib/plan-entitlements";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();
  if (
    ctx.appRole !== "admin" &&
    ctx.membershipRole !== "OWNER" &&
    ctx.membershipRole !== "ADMIN"
  ) {
    return createStealth404Response();
  }

  const memberships = await prisma.membership.findMany({
    where: { tenantId: ctx.tenant.id },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          displayName: true,
          avatarUrl: true,
          lastLoginAt: true,
          isSuspended: true,
          isActive: true,
          tenantRole: true,
          allocatedMaxDrawings: true,
          usedDrawingCount: true,
          usedDbBytes: true,
        },
      },
    },
    orderBy: [{ status: "asc" }, { createdAt: "asc" }],
  });

  const [drawingsByUser, syncedByUser, modelsByUser] = await Promise.all([
    prisma.drawing.groupBy({
      by: ["createdByUserId"],
      where: { tenantId: ctx.tenant.id, deletedAt: null },
      _count: { _all: true },
    }),
    prisma.drawingCollaborator.groupBy({
      by: ["userId"],
      where: { isSynced: true, user: { tenantId: ctx.tenant.id } },
      _count: { _all: true },
    }),
    prisma.modelSet.groupBy({
      by: ["createdByUserId"],
      where: { tenantId: ctx.tenant.id, deletedAt: null },
      _count: { _all: true },
    }),
  ]);

  const drawingCountMap = new Map(
    drawingsByUser.map((r) => [r.createdByUserId, r._count._all])
  );
  const syncedCountMap = new Map(
    syncedByUser.map((r) => [r.userId, r._count._all])
  );
  const modelCountMap = new Map(
    modelsByUser.map((r) => [r.createdByUserId, r._count._all])
  );

  const ent = ctx.planEntitlements;
  const memberRows = memberships.map((m) => {
    const appRole = resolveEffectiveAppRole(ctx.tenant, {
      id: m.user.id,
      tenantRole: m.user.tenantRole,
    });
    const allocatedMaxFiles = resolveUserAllocatedFileLimit(ctx.tenant, m.user);
    const usedDrawings2d =
      (drawingCountMap.get(m.user.id) ?? 0) +
      (syncedCountMap.get(m.user.id) ?? 0);
    const usedModels3d = modelCountMap.get(m.user.id) ?? 0;
    const usedFileCount = usedDrawings2d + usedModels3d;
    const suspended = isUserSuspendedInTenant(ctx.tenant, m.user);
    return {
      membershipId: m.id,
      userId: m.user.id,
      email: m.user.email,
      displayName: m.user.displayName,
      role: m.role,
      appRole,
      status: m.status,
      lastLoginAt: m.user.lastLoginAt,
      isSuspended: suspended,
      allocatedMaxFiles,
      usedDrawingCount: usedFileCount,
      usedDrawings2d,
      usedModels3d,
      usedFileCount,
      usedDbMb: Number((Number(m.user.usedDbBytes) / (1024 * 1024)).toFixed(2)),
      createdAt: m.createdAt,
    };
  });

  const activeEditorCount = memberRows.filter(
    (m) => m.status === "ACTIVE" && !m.isSuspended && m.appRole === "editor"
  ).length;
  const activeViewerCount = memberRows.filter(
    (m) => m.status === "ACTIVE" && !m.isSuspended && m.appRole === "viewer"
  ).length;
  const activeAdminCount = memberRows.filter(
    (m) => m.status === "ACTIVE" && !m.isSuspended && m.appRole === "admin"
  ).length;

  return NextResponse.json({
    seatLimit: Math.max(
      1,
      ent.spec.fixedEditorSeats ? 1 : ent.config.editorSeats || ctx.tenant.seatLimit || 1
    ),
    activeSeatCount: activeEditorCount,
    activeEditorCount,
    activeViewerCount,
    activeAdminCount,
    planEntitlements: serializeClientPlanEntitlements(ent),
    members: memberRows,
  });
}
