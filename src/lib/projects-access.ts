import type { ProjectMemberRole, TenantRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hasCadLicenseRole, hasTenantAdminRole } from "@/lib/quota";
import type { AppMemberRole } from "@/lib/plan-entitlements";

export interface ProjectWithMembersForAccess {
  id: string;
  tenantId: string;
  name: string;
  isDefaultWork: boolean;
  externalProjectId: string | null;
  externalSiteCode: string | null;
  externalSyncedAt: Date | null;
  sortOrder: number;
  members: {
    userId: string;
    role: ProjectMemberRole;
  }[];
}

export interface ResolvedProjectAccess {
  canView: boolean;
  canComment: boolean;
  canEditCad: boolean;
  canManageProject: boolean;
  isExternallyManaged: boolean;
  effectiveRole: "EDITOR" | "VIEWER_COMMENTER" | "NONE";
}

export function isProjectExternallyManaged(project: {
  externalProjectId?: string | null;
  externalSiteCode?: string | null;
}): boolean {
  return Boolean(
    (project.externalProjectId && project.externalProjectId.trim().length > 0) ||
      (project.externalSiteCode && project.externalSiteCode.trim().length > 0)
  );
}

/**
 * テナントごとの既定プロジェクト「作業用」（外部連携なし・削除および名称変更不可）を保証し、
 * projectId 未割当の既存フォルダ・図面を安全に作業用（または親フォルダのプロジェクト）へ紐付ける。
 */
export async function ensureTenantWorkProject(tenantId: string) {
  let work = await prisma.project.findFirst({
    where: {
      tenantId,
      isDefaultWork: true,
      deletedAt: null,
    },
    include: {
      members: {
        select: { userId: true, role: true },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  if (!work) {
    work = await prisma.project.create({
      data: {
        tenantId,
        name: "作業用",
        isDefaultWork: true,
        sortOrder: -100,
      },
      include: {
        members: {
          select: { userId: true, role: true },
        },
      },
    });
  }

  // 未割当フォルダ・図面があれば作業用（または所属フォルダの projectId）へバックフィル
  const [unassignedFolderCount, unassignedDrawingCount] = await Promise.all([
    prisma.folder.count({
      where: { tenantId, projectId: null, deletedAt: null },
    }),
    prisma.drawing.count({
      where: { tenantId, projectId: null, deletedAt: null },
    }),
  ]);

  if (unassignedFolderCount > 0) {
    await prisma.folder.updateMany({
      where: { tenantId, projectId: null, deletedAt: null },
      data: { projectId: work.id },
    });
  }

  if (unassignedDrawingCount > 0) {
    const orphanDrawings = await prisma.drawing.findMany({
      where: { tenantId, projectId: null, deletedAt: null },
      select: {
        id: true,
        folder: { select: { projectId: true } },
      },
    });
    for (const d of orphanDrawings) {
      const targetProjId = d.folder?.projectId || work.id;
      await prisma.drawing.update({
        where: { id: d.id },
        data: { projectId: targetProjId },
      });
    }
  }

  return work;
}

export function resolveProjectAccess(
  project: {
    isDefaultWork: boolean;
    externalProjectId?: string | null;
    externalSiteCode?: string | null;
    members: { userId: string; role: ProjectMemberRole }[];
  },
  user: {
    id: string;
    tenantRole: TenantRole;
    appRole?: AppMemberRole;
  }
): ResolvedProjectAccess {
  // 管理専用（admin / ADMIN_ONLY）ロールは図面・3Dモデルの閲覧権限を一切持たない
  if (user.appRole === "admin" || user.tenantRole === "ADMIN_ONLY") {
    return {
      canView: false,
      canComment: false,
      canEditCad: false,
      canManageProject: false,
      isExternallyManaged: isProjectExternallyManaged(project),
      effectiveRole: "NONE",
    };
  }

  const externallyManaged = isProjectExternallyManaged(project);
  const isViewerOnly = user.appRole === "viewer";
  const hasCadLicense = !isViewerOnly && hasCadLicenseRole(user.tenantRole);
  const isTenantAdmin = !isViewerOnly && hasTenantAdminRole(user.tenantRole);

  // 1. 既定の作業用プロジェクト: テナント内の有効メンバー全員が利用可能（削除・名称変更・共有制限は不可）
  if (project.isDefaultWork) {
    return {
      canView: true,
      canComment: true,
      canEditCad: hasCadLicense,
      canManageProject: false,
      isExternallyManaged: false,
      effectiveRole: hasCadLicense ? "EDITOR" : "VIEWER_COMMENTER",
    };
  }

  const membership = project.members.find((m) => m.userId === user.id);

  // 2. 外部連携プロジェクト（社内ポータル側が正本。FitCAD上での名前・メンバー・権限の手動変更はロック）
  if (externallyManaged) {
    if (project.members.length === 0) {
      return {
        canView: true,
        canComment: true,
        canEditCad: hasCadLicense,
        canManageProject: false,
        isExternallyManaged: true,
        effectiveRole: hasCadLicense ? "EDITOR" : "VIEWER_COMMENTER",
      };
    }
    if (membership) {
      const canEdit = membership.role === "EDITOR" && hasCadLicense;
      return {
        canView: true,
        canComment: true,
        canEditCad: canEdit,
        canManageProject: false,
        isExternallyManaged: true,
        effectiveRole: canEdit ? "EDITOR" : "VIEWER_COMMENTER",
      };
    }
    if (isTenantAdmin) {
      return {
        canView: true,
        canComment: true,
        canEditCad: false,
        canManageProject: false,
        isExternallyManaged: true,
        effectiveRole: "VIEWER_COMMENTER",
      };
    }
    return {
      canView: false,
      canComment: false,
      canEditCad: false,
      canManageProject: false,
      isExternallyManaged: true,
      effectiveRole: "NONE",
    };
  }

  // 3. 通常の非連携プロジェクト
  if (project.members.length === 0) {
    return {
      canView: true,
      canComment: true,
      canEditCad: hasCadLicense,
      canManageProject: isTenantAdmin || hasCadLicense,
      isExternallyManaged: false,
      effectiveRole: hasCadLicense ? "EDITOR" : "VIEWER_COMMENTER",
    };
  }

  if (membership) {
    const canEdit = membership.role === "EDITOR" && hasCadLicense;
    return {
      canView: true,
      canComment: true,
      canEditCad: canEdit,
      canManageProject: isTenantAdmin || canEdit,
      isExternallyManaged: false,
      effectiveRole: canEdit ? "EDITOR" : "VIEWER_COMMENTER",
    };
  }

  if (isTenantAdmin) {
    return {
      canView: true,
      canComment: true,
      canEditCad: hasCadLicense,
      canManageProject: true,
      isExternallyManaged: false,
      effectiveRole: hasCadLicense ? "EDITOR" : "VIEWER_COMMENTER",
    };
  }

  return {
    canView: false,
    canComment: false,
    canEditCad: false,
    canManageProject: false,
    isExternallyManaged: false,
    effectiveRole: "NONE",
  };
}

export async function resolveTargetProjectWithAccess(
  tenantId: string,
  requestedProjectId: string | null | undefined,
  user: { id: string; tenantRole: TenantRole; appRole?: AppMemberRole }
): Promise<{
  project: ProjectWithMembersForAccess;
  access: ResolvedProjectAccess;
} | null> {
  const work = await ensureTenantWorkProject(tenantId);
  const targetId =
    requestedProjectId && requestedProjectId.trim().length > 0
      ? requestedProjectId.trim()
      : work.id;

  const project = await prisma.project.findFirst({
    where: {
      id: targetId,
      tenantId,
      deletedAt: null,
    },
    include: {
      members: {
        select: { userId: true, role: true },
      },
    },
  });

  if (!project) return null;
  const access = resolveProjectAccess(project, user);
  return { project, access };
}
