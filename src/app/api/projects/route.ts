import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { ProjectMemberRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { computeEffectiveQuota, hasCadLicenseRole } from "@/lib/quota";
import {
  ensureTenantWorkProject,
  resolveProjectAccess,
} from "@/lib/projects-access";
import { isExternalApiEnabledForTenant } from "@/lib/external-api-guard";
import { getMaxNonWorkProjectsForPlan } from "@/lib/plans";
import {
  mergePlanControlIntoFeatureFlags,
  resolveDefaultProjectFileLimit,
  resolveProjectAllocatedFileLimit,
  serializeClientPlanEntitlements,
} from "@/lib/plan-entitlements";
import { computeModelSetMetrics } from "@/lib/model-set-helper";
import { listSchedulesForTenant } from "@/lib/schedule-memos";
import { createStealth404Response } from "@/lib/stealth-404";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();

  const workProject = await ensureTenantWorkProject(ctx.tenant.id);

  const [projectsRaw, foldersRaw, drawingsRaw, modelSetsRaw, sharedCollabsRaw, tenantUsers, quota, externalApiEnabled, schedulesRaw] =
    await Promise.all([
      prisma.project.findMany({
        where: { tenantId: ctx.tenant.id, deletedAt: null },
        include: {
          members: {
            include: {
              user: {
                select: {
                  id: true,
                  displayName: true,
                  email: true,
                  tenantRole: true,
                },
              },
            },
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: [
          { isDefaultWork: "desc" },
          { sortOrder: "asc" },
          { createdAt: "asc" },
        ],
      }),
      prisma.folder.findMany({
        where: { tenantId: ctx.tenant.id, deletedAt: null },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      }),
      prisma.drawing.findMany({
        where: { tenantId: ctx.tenant.id, deletedAt: null },
        include: {
          createdBy: { select: { displayName: true } },
          _count: {
            select: {
              revisions: true,
              shareLinks: true,
              comments: { where: { status: { in: ["OPEN", "ANSWERED"] } } },
            },
          },
        },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.modelSet.findMany({
        where: { tenantId: ctx.tenant.id, deletedAt: null },
        include: {
          createdBy: { select: { displayName: true } },
          _count: {
            select: {
              comments: { where: { status: { in: ["OPEN", "ANSWERED"] } } },
            },
          },
        },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.drawingCollaborator.findMany({
        where: {
          userId: ctx.user.id,
          drawing: {
            tenantId: { not: ctx.tenant.id },
          },
          OR: [
            {
              drawing: {
                deletedAt: null,
                tenant: { isActive: true },
              },
            },
            {
              isSynced: true,
            },
          ],
        },
        include: {
          drawing: {
            include: {
              createdBy: { select: { displayName: true } },
              tenant: { select: { name: true, isActive: true } },
              project: { select: { name: true } },
              _count: {
                select: {
                  revisions: true,
                  shareLinks: true,
                  comments: { where: { status: { in: ["OPEN", "ANSWERED"] } } },
                },
              },
            },
          },
        },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.user.findMany({
        where: { tenantId: ctx.tenant.id, isActive: true },
        select: {
          id: true,
          displayName: true,
          email: true,
          tenantRole: true,
        },
        orderBy: { createdAt: "asc" },
      }),
      computeEffectiveQuota(ctx.tenant, ctx.user),
      isExternalApiEnabledForTenant(ctx.tenant),
      listSchedulesForTenant(ctx.tenant.id),
    ]);

  const accessibleProjectIds = new Set<string>();
  const projectAccessMap = new Map<
    string,
    ReturnType<typeof resolveProjectAccess>
  >();

  const projectUsedCountMap = new Map<string, number>();
  for (const d of drawingsRaw) {
    const pid = d.projectId || workProject.id;
    projectUsedCountMap.set(pid, (projectUsedCountMap.get(pid) ?? 0) + 1);
  }
  for (const m of modelSetsRaw) {
    if (m.projectId) {
      projectUsedCountMap.set(
        m.projectId,
        (projectUsedCountMap.get(m.projectId) ?? 0) + 1
      );
    }
  }

  const projects = projectsRaw
    .map((p) => {
      const access = resolveProjectAccess(p, {
        ...ctx.user,
        appRole: ctx.appRole,
      });
      projectAccessMap.set(p.id, access);
      if (!access.canView) return null;
      accessibleProjectIds.add(p.id);
      return {
        id: p.id,
        name: p.name,
        externalCode: p.externalSiteCode || p.externalProjectId || "",
        isDefaultWork: p.isDefaultWork,
        isExternallyManaged: access.isExternallyManaged,
        externalSyncedAt: p.externalSyncedAt,
        fileLimit: resolveProjectAllocatedFileLimit(ctx.tenant, p.id),
        usedFileCount: projectUsedCountMap.get(p.id) ?? 0,
        canEditCad: access.canEditCad,
        canComment: access.canComment,
        canManageProject: access.canManageProject,
        effectiveRole: access.effectiveRole,
        members: p.members.map((m) => ({
          userId: m.userId,
          role: m.role,
          displayName: m.user.displayName,
          email: m.user.email,
        })),
      };
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);

  const folders = foldersRaw
    .filter((f) =>
      accessibleProjectIds.has(f.projectId || workProject.id)
    )
    .map((f) => ({
      id: f.id,
      projectId: f.projectId || workProject.id,
      parentId: null,
      name: f.name,
      sortOrder: f.sortOrder,
    }));

  const ownDrawings = drawingsRaw
    .filter((d) =>
      accessibleProjectIds.has(d.projectId || workProject.id)
    )
    .map((d) => {
      const pid = d.projectId || workProject.id;
      const pAccess = projectAccessMap.get(pid);
      return {
        id: d.id,
        projectId: pid,
        folderId: d.folderId,
        ownershipKind: (d.sourceDrawingId ? "DUPLICATED" : "OWNER") as
          | "OWNER"
          | "REFERENCE"
          | "SYNCED"
          | "DUPLICATED",
        ownerTenantName: ctx.tenant.name,
        sourceDeleted: false,
        title: d.title,
        drawingTitle: d.drawingTitle || "",
        drawingNumber: d.drawingNumber,
        scale: d.scale,
        paperSize: d.paperSize,
        currentRevisionNo: d.currentRevisionNo,
        isProtected: d.isProtected,
        canToggleProtect:
          ctx.user.tenantRole === "ADMIN_AND_USER" ||
          ctx.user.tenantRole === "ADMIN_ONLY" ||
          d.createdByUserId === ctx.user.id ||
          Boolean(pAccess?.canManageProject),
        dataSizeBytes: d.dataSizeBytes,
        authorName: d.createdBy.displayName,
        revisionCount: d._count.revisions,
        shareCount: d._count.shareLinks,
        openCommentCount: d._count.comments,
        canEditCad: pAccess?.canEditCad ?? hasCadLicenseRole(ctx.user.tenantRole),
        updatedAt: d.updatedAt,
      };
    });

  const sharedDrawings = sharedCollabsRaw.map((sc) => {
    const d = sc.drawing;
    const isSourceDeleted = Boolean(
      sc.sourceDeleted || d.deletedAt !== null || !d.tenant.isActive
    );
    const useSnapshot = sc.isSynced && isSourceDeleted;
    return {
      id: d.id,
      projectId: `shared-${d.tenantId}`,
      folderId: null as string | null,
      ownershipKind: (sc.isSynced ? "SYNCED" : "REFERENCE") as
        | "REFERENCE"
        | "SYNCED",
      ownerTenantName: d.tenant.name,
      sharedProjectName: d.project?.name || d.tenant.name,
      sourceDeleted: isSourceDeleted,
      title: useSnapshot ? sc.syncedTitle || d.title : d.title,
      drawingTitle: useSnapshot
        ? sc.syncedDrawingTitle ?? d.drawingTitle ?? ""
        : d.drawingTitle || "",
      drawingNumber: useSnapshot
        ? sc.syncedDrawingNumber || d.drawingNumber
        : d.drawingNumber,
      scale: useSnapshot ? sc.syncedScale || d.scale : d.scale,
      paperSize: useSnapshot ? sc.syncedPaperSize || d.paperSize : d.paperSize,
      currentRevisionNo: useSnapshot
        ? sc.syncedRevisionNo ?? d.currentRevisionNo
        : d.currentRevisionNo,
      isProtected: Boolean(d.isProtected),
      canToggleProtect: false,
      dataSizeBytes: sc.isSynced
        ? sc.syncedDataSizeBytes || d.dataSizeBytes
        : d.dataSizeBytes,
      authorName: d.createdBy.displayName,
      revisionCount: d._count.revisions,
      shareCount: d._count.shareLinks,
      openCommentCount: d._count.comments,
      canEditCad: false,
      updatedAt: useSnapshot && sc.syncedAt ? sc.syncedAt : d.updatedAt,
    };
  });

  const catalogForMetrics = drawingsRaw.map((d) => ({
    id: d.id,
    projectId: d.projectId,
    folderId: d.folderId,
    partCount: 0,
  }));

  const models = modelSetsRaw
    .filter((m) =>
      accessibleProjectIds.has(m.projectId || workProject.id)
    )
    .map((m) => {
      const pid = m.projectId || workProject.id;
      const pAccess = projectAccessMap.get(pid);
      const metrics = computeModelSetMetrics(m, catalogForMetrics);
      return {
        id: m.id,
        projectId: pid,
        folderId: m.folderId,
        name: m.name,
        drawingCount: metrics.drawingCount,
        partCount: metrics.partCount,
        clashCount: metrics.clashCount,
        isProtected: m.isProtected,
        shareToken: m.shareToken,
        shareActive: m.shareActive,
        authorName: m.createdBy.displayName,
        openCommentCount: m._count.comments,
        canEditCad:
          ctx.appRole !== "viewer" &&
          Boolean(pAccess?.canEditCad ?? hasCadLicenseRole(ctx.user.tenantRole)),
        updatedAt: m.updatedAt,
      };
    });

  const nonWorkProjectCount = projectsRaw.filter((p) => !p.isDefaultWork).length;
  const maxNonWorkProjects = getMaxNonWorkProjectsForPlan(
    ctx.tenant.planCode,
    ctx.tenant
  );

  const schedules = schedulesRaw
    .filter((s) => accessibleProjectIds.has(s.projectId || workProject.id))
    .map((s) => {
      const pid = s.projectId || workProject.id;
      const pAccess = projectAccessMap.get(pid);
      return {
        id: s.id,
        projectId: pid,
        folderId: s.folderId,
        title: s.title,
        startDate: s.startDate,
        endDate: s.endDate,
        rowCount: s.rows.length,
        shareToken: s.shareToken,
        shareActive: s.shareActive,
        authorName: s.authorName,
        canEditCad:
          ctx.appRole !== "viewer" &&
          Boolean(pAccess?.canEditCad ?? hasCadLicenseRole(ctx.user.tenantRole)),
        updatedAt: s.updatedAt,
      };
    });

  return NextResponse.json({
    hasCadAccess:
      ctx.appRole !== "viewer" && hasCadLicenseRole(ctx.user.tenantRole),
    appRole: ctx.appRole,
    planEntitlements: serializeClientPlanEntitlements(ctx.planEntitlements),
    externalApiEnabled,
    workProjectId: workProject.id,
    nonWorkProjectCount,
    maxNonWorkProjects,
    userOutputDefaults: {
      paperSize: ctx.user.defaultOutputPaperSize || "A3",
      scale: ctx.user.defaultOutputScale || "1:100",
    },
    projects,
    folders,
    drawings: [...ownDrawings, ...sharedDrawings],
    models,
    schedules,
    sharedWithMeCount: sharedDrawings.length,
    tenantUsers,
    quota,
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin" || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーはプロジェクトを作成できません。" },
      { status: 403 }
    );
  }
  if (!ctx.planEntitlements.foldersAllowed) {
    return NextResponse.json(
      {
        error: "フォルダとプロジェクト管理はパーソナル以上のプランで利用できます。",
        code: "PLAN_FOLDERS_RESTRICTED",
      },
      { status: 403 }
    );
  }

  await ensureTenantWorkProject(ctx.tenant.id);

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    externalCode?: string | null;
    members?: { userId?: string; role?: ProjectMemberRole }[];
  };

  const name = (body.name || "").trim();
  const externalCode =
    typeof body.externalCode === "string" ? body.externalCode.trim() : "";

  if (!name) {
    return NextResponse.json(
      { error: "プロジェクト名を入力してください。" },
      { status: 400 }
    );
  }
  if (name === "作業用") {
    return NextResponse.json(
      { error: "「作業用」は既定プロジェクト専用名のため新規作成できません。" },
      { status: 400 }
    );
  }

  const maxNonWorkProjects = getMaxNonWorkProjectsForPlan(ctx.tenant.planCode);
  if (maxNonWorkProjects !== null) {
    const currentNonWorkCount = await prisma.project.count({
      where: {
        tenantId: ctx.tenant.id,
        deletedAt: null,
        isDefaultWork: false,
      },
    });
    if (currentNonWorkCount >= maxNonWorkProjects) {
      return NextResponse.json(
        {
          error: `現在のプランでは「作業用」を除くプロジェクトは最大${maxNonWorkProjects}件まで作成できます。複数プロジェクトを利用する場合は料金ページをご確認ください。`,
          code: "PROJECT_LIMIT_REACHED",
          limit: maxNonWorkProjects,
          current: currentNonWorkCount,
        },
        { status: 403 }
      );
    }
  }

  const externalApiEnabled = await isExternalApiEnabledForTenant(ctx.tenant);
  if (!externalApiEnabled && externalCode) {
    return NextResponse.json(
      { error: "外部API連携が無効のため外部コードは設定できません。" },
      { status: 400 }
    );
  }

  let externalProjectIdToSet: string | null = null;
  if (externalCode) {
    const duplicateActive = await prisma.project.findFirst({
      where: {
        tenantId: ctx.tenant.id,
        deletedAt: null,
        OR: [
          { externalProjectId: externalCode },
          { externalSiteCode: externalCode },
        ],
      },
      select: { id: true },
    });
    if (duplicateActive) {
      return NextResponse.json(
        { error: "指定された外部コードは既に別のプロジェクトに登録されています。" },
        { status: 400 }
      );
    }
    const existingAny = await prisma.project.findUnique({
      where: {
        tenantId_externalProjectId: {
          tenantId: ctx.tenant.id,
          externalProjectId: externalCode,
        },
      },
      select: { id: true },
    });
    if (!existingAny) {
      externalProjectIdToSet = externalCode;
    }
  }

  const validMemberInputs: { userId: string; role: ProjectMemberRole }[] = [];
  if (Array.isArray(body.members) && body.members.length > 0) {
    const requestedIds = Array.from(
      new Set(
        body.members
          .map((m) => (typeof m?.userId === "string" ? m.userId.trim() : ""))
          .filter(Boolean)
      )
    );
    const tenantUsers = await prisma.user.findMany({
      where: {
        tenantId: ctx.tenant.id,
        id: { in: requestedIds },
        isActive: true,
      },
      select: { id: true },
    });
    const validIdSet = new Set(tenantUsers.map((u) => u.id));
    for (const item of body.members) {
      const uid = typeof item?.userId === "string" ? item.userId.trim() : "";
      if (!uid || !validIdSet.has(uid)) continue;
      const role: ProjectMemberRole =
        item.role === "VIEWER_COMMENTER" ? "VIEWER_COMMENTER" : "EDITOR";
      if (!validMemberInputs.some((x) => x.userId === uid)) {
        validMemberInputs.push({ userId: uid, role });
      }
    }
    // 作成者自身が含まれていなければ EDITOR として必ず含める
    if (
      validMemberInputs.length > 0 &&
      !validMemberInputs.some((x) => x.userId === ctx.user.id)
    ) {
      validMemberInputs.unshift({ userId: ctx.user.id, role: "EDITOR" });
    }
  }

  const created = await prisma.project.create({
    data: {
      tenantId: ctx.tenant.id,
      name,
      isDefaultWork: false,
      ...(externalCode
        ? {
            externalSiteCode: externalCode,
            ...(externalProjectIdToSet
              ? { externalProjectId: externalProjectIdToSet }
              : {}),
          }
        : {}),
      ...(validMemberInputs.length > 0
        ? {
            members: {
              create: validMemberInputs.map((m) => ({
                userId: m.userId,
                role: m.role,
              })),
            },
          }
        : {}),
    },
    include: {
      members: {
        include: {
          user: {
            select: { id: true, displayName: true, email: true },
          },
        },
      },
    },
  });

  const defaultProjLimit = resolveDefaultProjectFileLimit(ctx.tenant);
  const explicitFileLimit =
    ctx.planEntitlements.perProjectQuotaAllowed &&
    typeof (body as { fileLimit?: unknown }).fileLimit === "number" &&
    Number.isFinite((body as { fileLimit?: number }).fileLimit) &&
    (body as { fileLimit: number }).fileLimit > 0
      ? Math.floor((body as { fileLimit: number }).fileLimit)
      : null;
  const initialProjectLimit = explicitFileLimit ?? defaultProjLimit;
  if (initialProjectLimit !== null) {
    const nextFlags = mergePlanControlIntoFeatureFlags(ctx.tenant.featureFlags, {
      projectFileLimits: {
        ...ctx.planEntitlements.config.projectFileLimits,
        [created.id]: initialProjectLimit,
      },
    });
    await prisma.tenant.update({
      where: { id: ctx.tenant.id },
      data: { featureFlags: nextFlags as object },
    });
  }

  return NextResponse.json({
    ok: true,
    project: {
      id: created.id,
      name: created.name,
      externalCode: created.externalSiteCode || created.externalProjectId || "",
      isDefaultWork: created.isDefaultWork,
      isExternallyManaged: Boolean(externalCode),
      fileLimit: initialProjectLimit,
      usedFileCount: 0,
      members: created.members.map((m) => ({
        userId: m.userId,
        role: m.role,
        displayName: m.user.displayName,
        email: m.user.email,
      })),
    },
  });
}
