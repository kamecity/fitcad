import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  ensureTenantWorkProject,
  resolveProjectAccess,
} from "@/lib/projects-access";
import { createStealth404Response } from "@/lib/stealth-404";

/**
 * 図面横断タスク（ピン留めコメント）集計API
 * - 自テナントで閲覧可能な図面＋DrawingCollaborator 共有図面の全コメントを返す
 */
export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();

  const workProject = await ensureTenantWorkProject(ctx.tenant.id);

  const [ownProjects, collabs] = await Promise.all([
    prisma.project.findMany({
      where: { tenantId: ctx.tenant.id, deletedAt: null },
      include: {
        members: { select: { userId: true, role: true } },
      },
    }),
    prisma.drawingCollaborator.findMany({
      where: {
        userId: ctx.user.id,
        OR: [
          {
            drawing: {
              deletedAt: null,
              tenant: { isActive: true },
            },
          },
          { isSynced: true },
        ],
      },
      select: {
        drawingId: true,
        isSynced: true,
        syncedTitle: true,
        syncedDrawingNumber: true,
      },
    }),
  ]);

  const viewableProjectMap = new Map<
    string,
    { name: string; canEditCad: boolean }
  >();
  for (const p of ownProjects) {
    const access = resolveProjectAccess(p, ctx.user);
    if (access.canView) {
      viewableProjectMap.set(p.id, {
        name: p.name,
        canEditCad: access.canEditCad,
      });
    }
  }

  const sharedCollabMap = new Map(collabs.map((c) => [c.drawingId, c]));
  const sharedDrawingIds = collabs.map((c) => c.drawingId);

  const comments = await prisma.drawingComment.findMany({
    where: {
      OR: [
        {
          tenantId: ctx.tenant.id,
          drawing: { deletedAt: null, tenant: { isActive: true } },
        },
        ...(sharedDrawingIds.length > 0
          ? [{ drawingId: { in: sharedDrawingIds } }]
          : []),
      ],
    },
    include: {
      drawing: {
        select: {
          id: true,
          tenantId: true,
          projectId: true,
          sourceDrawingId: true,
          title: true,
          drawingNumber: true,
          project: { select: { name: true } },
          tenant: { select: { name: true } },
        },
      },
      replies: {
        select: { id: true },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  const tasks = comments
    .filter((c) => {
      if (c.drawing.tenantId === ctx.tenant.id) {
        return viewableProjectMap.has(c.drawing.projectId || workProject.id);
      }
      return true;
    })
    .map((c) => {
      const isOwnTenant = c.drawing.tenantId === ctx.tenant.id;
      const projMeta = isOwnTenant
        ? viewableProjectMap.get(c.drawing.projectId || workProject.id)
        : undefined;
      const collabMeta = !isOwnTenant
        ? sharedCollabMap.get(c.drawing.id)
        : undefined;
      const ownershipKind = !isOwnTenant
        ? collabMeta?.isSynced
          ? "SYNCED"
          : "REFERENCE"
        : c.drawing.sourceDrawingId
          ? "DUPLICATED"
          : "OWNER";

      return {
        id: c.id,
        drawingId: c.drawing.id,
        projectName: isOwnTenant
          ? projMeta?.name || c.drawing.project?.name || "作業用"
          : `${c.drawing.project?.name || c.drawing.tenant.name}（共有）`,
        drawingNumber:
          !isOwnTenant && collabMeta?.syncedDrawingNumber
            ? collabMeta.syncedDrawingNumber
            : c.drawing.drawingNumber,
        drawingTitle:
          !isOwnTenant && collabMeta?.syncedTitle
            ? collabMeta.syncedTitle
            : c.drawing.title,
        ownershipKind,
        pinNo: c.pinNo,
        worldX: c.worldX,
        worldY: c.worldY,
        body: c.body,
        status: c.status,
        authorName: c.authorName,
        isGuestAuthor: Boolean(c.guestDeviceId && !c.authorId),
        replyCount: c.replies.length,
        canClose: Boolean(projMeta?.canEditCad || c.authorId === ctx.user.id),
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      };
    });

  return NextResponse.json({
    tasks,
    counts: {
      all: tasks.length,
      OPEN: tasks.filter((t) => t.status === "OPEN").length,
      ANSWERED: tasks.filter((t) => t.status === "ANSWERED").length,
      RESOLVED: tasks.filter((t) => t.status === "RESOLVED").length,
    },
  });
}
