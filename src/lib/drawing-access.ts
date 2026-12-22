import type { TenantRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  resolveTargetProjectWithAccess,
  type ResolvedProjectAccess,
} from "@/lib/projects-access";

export type DrawingOwnershipKind = "OWNER" | "SYNCED_COPY" | "SHARED_WITH_ME";

export interface AuthenticatedDrawingAccess {
  drawing: {
    id: string;
    tenantId: string;
    projectId: string | null;
    folderId: string | null;
    sourceDrawingId: string | null;
    title: string;
    drawingTitle: string;
    drawingNumber: string;
    scale: string;
    paperSize: string;
    currentRevisionNo: number;
    dataSizeBytes: number;
    updatedAt: Date;
    cadData: unknown;
    contentHash: string;
    createdBy: { displayName: string } | null;
    tenant: { id: string; name: string; isActive: boolean };
  };
  ownershipKind: DrawingOwnershipKind;
  access: ResolvedProjectAccess;
  projectName: string;
  projectId: string;
  isDefaultWork: boolean;
}

/**
 * ログインユーザーに対する図面アクセス権（自テナント所有／同期共有／他テナント共有コラボレーター）を統一解決する。
 * 権限外・存在しない・削除済・無効テナントの場合は null を返す（呼び出し元で 0バイト 404 を返す）。
 */
export async function resolveAuthenticatedDrawingAccess(
  drawingId: string,
  user: {
    id: string;
    tenantId: string;
    tenantRole: TenantRole;
  }
): Promise<AuthenticatedDrawingAccess | null> {
  const drawing = await prisma.drawing.findFirst({
    where: {
      id: drawingId,
      deletedAt: null,
      tenant: { isActive: true },
    },
    include: {
      createdBy: { select: { displayName: true } },
      tenant: { select: { id: true, name: true, isActive: true } },
    },
  });

  if (!drawing) return null;

  // 1. Same-tenant drawing (OWNER or SYNCED_COPY)
  if (drawing.tenantId === user.tenantId) {
    const projInfo = await resolveTargetProjectWithAccess(
      user.tenantId,
      drawing.projectId,
      user
    );
    if (!projInfo || !projInfo.access.canView) {
      return null;
    }
    return {
      drawing,
      ownershipKind: drawing.sourceDrawingId ? "SYNCED_COPY" : "OWNER",
      access: projInfo.access,
      projectName: projInfo.project.name,
      projectId: projInfo.project.id,
      isDefaultWork: projInfo.project.isDefaultWork,
    };
  }

  // 2. Cross-tenant drawing shared via DrawingCollaborator
  const collab = await prisma.drawingCollaborator.findUnique({
    where: {
      drawingId_userId: {
        drawingId: drawing.id,
        userId: user.id,
      },
    },
  });
  if (!collab) return null;

  const projectRow = drawing.projectId
    ? await prisma.project.findUnique({
        where: { id: drawing.projectId },
        select: { id: true, name: true, isDefaultWork: true },
      })
    : null;

  return {
    drawing,
    ownershipKind: "SHARED_WITH_ME",
    access: {
      canView: true,
      canComment: true,
      canEditCad: false,
      canManageProject: false,
      isExternallyManaged: false,
      effectiveRole: "VIEWER_COMMENTER",
    },
    projectName: projectRow?.name || drawing.tenant.name,
    projectId: projectRow?.id || `shared-${drawing.tenantId}`,
    isDefaultWork: false,
  };
}
