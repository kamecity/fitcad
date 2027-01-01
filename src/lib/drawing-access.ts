import type { TenantRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { AppMemberRole } from "@/lib/plan-entitlements";
import {
  resolveTargetProjectWithAccess,
  type ResolvedProjectAccess,
} from "@/lib/projects-access";

export type DrawingOwnershipKind = "OWNER" | "REFERENCE" | "SYNCED" | "DUPLICATED";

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
    isProtected: boolean;
    dataSizeBytes: number;
    updatedAt: Date;
    cadData: unknown;
    contentHash: string;
    createdBy: { displayName: string } | null;
    tenant: { id: string; name: string; isActive: boolean };
  };
  ownershipKind: DrawingOwnershipKind;
  access: ResolvedProjectAccess;
  canToggleProtect: boolean;
  projectName: string;
  projectId: string;
  isDefaultWork: boolean;
  sourceDeleted: boolean;
}

/**
 * ログインユーザーに対する図面アクセス権（オーナー / 参照 / 同期 / 複製）を統一解決する。
 * - 参照（REFERENCE）: 元図面が削除されるとアクセス不可（0バイト 404）
 * - 同期（SYNCED）: 元図面が削除されても保持スナップショットを閲覧・コメント可能
 * - 複製（DUPLICATED）: 独立コピー・編集可能
 */
export async function resolveAuthenticatedDrawingAccess(
  drawingId: string,
  user: {
    id: string;
    tenantId: string;
    tenantRole: TenantRole;
    appRole?: AppMemberRole;
  }
): Promise<AuthenticatedDrawingAccess | null> {
  // 管理専用（admin / ADMIN_ONLY）ロールは図面・3Dモデルの閲覧権限を持たない
  if (user.appRole === "admin" || user.tenantRole === "ADMIN_ONLY") {
    return null;
  }

  const drawing = await prisma.drawing.findFirst({
    where: {
      id: drawingId,
    },
    include: {
      createdBy: { select: { displayName: true } },
      tenant: { select: { id: true, name: true, isActive: true } },
    },
  });

  if (!drawing) return null;

  // 1. Same-tenant drawing (OWNER or DUPLICATED)
  if (drawing.tenantId === user.tenantId) {
    if (drawing.deletedAt !== null || !drawing.tenant.isActive) {
      return null;
    }
    const projInfo = await resolveTargetProjectWithAccess(
      user.tenantId,
      drawing.projectId,
      user
    );
    if (!projInfo || !projInfo.access.canView) {
      return null;
    }
    const canToggleProtect =
      user.appRole !== "viewer" &&
      (user.tenantRole === "ADMIN_AND_USER" ||
        drawing.createdByUserId === user.id ||
        projInfo.access.canManageProject);
    return {
      drawing,
      ownershipKind: drawing.sourceDrawingId ? "DUPLICATED" : "OWNER",
      access: projInfo.access,
      canToggleProtect,
      projectName: projInfo.project.name,
      projectId: projInfo.project.id,
      isDefaultWork: projInfo.project.isDefaultWork,
      sourceDeleted: false,
    };
  }

  // 2. Cross-tenant drawing shared via DrawingCollaborator (REFERENCE or SYNCED)
  const collab = await prisma.drawingCollaborator.findUnique({
    where: {
      drawingId_userId: {
        drawingId: drawing.id,
        userId: user.id,
      },
    },
  });
  if (!collab) return null;

  const isSourceDeleted = Boolean(
    collab.sourceDeleted || drawing.deletedAt !== null || !drawing.tenant.isActive
  );

  // Reference-only collaborators lose access when the source drawing is deleted or tenant deactivated
  if (isSourceDeleted && !collab.isSynced) {
    return null;
  }

  const projectRow = drawing.projectId
    ? await prisma.project.findUnique({
        where: { id: drawing.projectId },
        select: { id: true, name: true, isDefaultWork: true },
      })
    : null;

  const useSnapshot = collab.isSynced && isSourceDeleted;

  return {
    drawing: {
      ...drawing,
      title: useSnapshot ? collab.syncedTitle || drawing.title : drawing.title,
      drawingTitle: useSnapshot
        ? collab.syncedDrawingTitle ?? drawing.drawingTitle
        : drawing.drawingTitle,
      drawingNumber: useSnapshot
        ? collab.syncedDrawingNumber || drawing.drawingNumber
        : drawing.drawingNumber,
      scale: useSnapshot ? collab.syncedScale || drawing.scale : drawing.scale,
      paperSize: useSnapshot
        ? collab.syncedPaperSize || drawing.paperSize
        : drawing.paperSize,
      currentRevisionNo: useSnapshot
        ? collab.syncedRevisionNo ?? drawing.currentRevisionNo
        : drawing.currentRevisionNo,
      isProtected: false,
      cadData: useSnapshot ? collab.syncedCadData ?? drawing.cadData : drawing.cadData,
      dataSizeBytes: collab.isSynced
        ? collab.syncedDataSizeBytes || drawing.dataSizeBytes
        : drawing.dataSizeBytes,
      updatedAt:
        useSnapshot && collab.syncedAt ? collab.syncedAt : drawing.updatedAt,
    },
    ownershipKind: collab.isSynced ? "SYNCED" : "REFERENCE",
    access: {
      canView: true,
      canComment: true,
      canEditCad: false,
      canManageProject: false,
      isExternallyManaged: false,
      effectiveRole: "VIEWER_COMMENTER",
    },
    canToggleProtect: false,
    projectName: projectRow?.name || drawing.tenant.name,
    projectId: projectRow?.id || `shared-${drawing.tenantId}`,
    isDefaultWork: false,
    sourceDeleted: isSourceDeleted,
  };
}
