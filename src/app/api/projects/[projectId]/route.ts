import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { ProjectMemberRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  ensureTenantWorkProject,
  isProjectExternallyManaged,
  resolveProjectAccess,
} from "@/lib/projects-access";
import { isExternalApiEnabledForTenant } from "@/lib/external-api-guard";
import { mergePlanControlIntoFeatureFlags } from "@/lib/plan-entitlements";
import { createStealth404Response } from "@/lib/stealth-404";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーはプロジェクトを編集できません。" },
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

  const { projectId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId: ctx.tenant.id, deletedAt: null },
    include: {
      members: { select: { userId: true, role: true } },
    },
  });
  if (!project) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    externalCode?: string | null;
    members?: { userId?: string; role?: ProjectMemberRole }[] | null;
    fileLimit?: number | null;
  };

  const isFileLimitOnly =
    body.fileLimit !== undefined &&
    body.name === undefined &&
    body.externalCode === undefined &&
    body.members === undefined;

  if (body.fileLimit !== undefined) {
    if (!ctx.planEntitlements.perProjectQuotaAllowed) {
      return NextResponse.json(
        { error: "プロジェクト別ファイル上限の割当はTeam以上のプランで利用できます。" },
        { status: 403 }
      );
    }
    const nextVal =
      body.fileLimit === null
        ? null
        : typeof body.fileLimit === "number" &&
            Number.isFinite(body.fileLimit) &&
            body.fileLimit >= 1
          ? Math.floor(body.fileLimit)
          : undefined;
    if (nextVal === undefined) {
      return NextResponse.json(
        { error: "プロジェクト別上限は1以上の整数、または空欄（上限なし）で指定してください。" },
        { status: 400 }
      );
    }
    const nextFlags = mergePlanControlIntoFeatureFlags(ctx.tenant.featureFlags, {
      projectFileLimits: {
        ...ctx.planEntitlements.config.projectFileLimits,
        [project.id]: nextVal,
      },
    });
    await prisma.tenant.update({
      where: { id: ctx.tenant.id },
      data: { featureFlags: nextFlags as object },
    });
    if (isFileLimitOnly) {
      return NextResponse.json({ ok: true, fileLimit: nextVal });
    }
  }

  if (project.isDefaultWork) {
    return NextResponse.json(
      { error: "既定の「作業用」プロジェクトは名称変更・外部コード紐付け・共有制限できません。" },
      { status: 400 }
    );
  }
  if (isProjectExternallyManaged(project)) {
    return NextResponse.json(
      { error: "外部連携により同期管理されているプロジェクトのため手動変更できません。" },
      { status: 400 }
    );
  }

  const access = resolveProjectAccess(project, ctx.user);
  if (!access.canManageProject) {
    return createStealth404Response();
  }

  if (body.name !== undefined) {
    const trimmed = body.name.trim();
    if (!trimmed) {
      return NextResponse.json(
        { error: "プロジェクト名を入力してください。" },
        { status: 400 }
      );
    }
    if (trimmed === "作業用") {
      return NextResponse.json(
        { error: "「作業用」は既定プロジェクト専用名のため使用できません。" },
        { status: 400 }
      );
    }
  }

  const externalApiEnabled = await isExternalApiEnabledForTenant(ctx.tenant);
  let nextExternalCode: string | null | undefined = undefined;
  let nextExternalProjectId: string | null | undefined = undefined;
  if (body.externalCode !== undefined) {
    const ext = typeof body.externalCode === "string" ? body.externalCode.trim() : "";
    if (!externalApiEnabled) {
      if (ext) {
        return NextResponse.json(
          { error: "外部API連携が無効のため外部コードは設定できません。" },
          { status: 400 }
        );
      }
    } else if (ext) {
      const duplicateActive = await prisma.project.findFirst({
        where: {
          tenantId: ctx.tenant.id,
          id: { not: project.id },
          deletedAt: null,
          OR: [{ externalProjectId: ext }, { externalSiteCode: ext }],
        },
        select: { id: true },
      });
      if (duplicateActive) {
        return NextResponse.json(
          { error: "指定された外部コードは既に別のプロジェクトに登録されています。" },
          { status: 400 }
        );
      }
      const existingUnique = await prisma.project.findUnique({
        where: {
          tenantId_externalProjectId: {
            tenantId: ctx.tenant.id,
            externalProjectId: ext,
          },
        },
        select: { id: true },
      });
      nextExternalCode = ext;
      nextExternalProjectId =
        !existingUnique || existingUnique.id === project.id ? ext : undefined;
    } else {
      nextExternalCode = null;
      nextExternalProjectId = null;
    }
  }

  let normalizedMembers: { userId: string; role: ProjectMemberRole }[] | null =
    null;
  if (body.members !== undefined) {
    normalizedMembers = [];
    if (Array.isArray(body.members) && body.members.length > 0) {
      const requestedIds = Array.from(
        new Set(
          body.members
            .map((m) => (typeof m?.userId === "string" ? m.userId.trim() : ""))
            .filter(Boolean)
        )
      );
      const validUsers = await prisma.user.findMany({
        where: {
          tenantId: ctx.tenant.id,
          id: { in: requestedIds },
          isActive: true,
        },
        select: { id: true },
      });
      const validIdSet = new Set(validUsers.map((u) => u.id));
      for (const item of body.members) {
        const uid = typeof item?.userId === "string" ? item.userId.trim() : "";
        if (!uid || !validIdSet.has(uid)) continue;
        const role: ProjectMemberRole =
          item.role === "VIEWER_COMMENTER" ? "VIEWER_COMMENTER" : "EDITOR";
        if (!normalizedMembers.some((x) => x.userId === uid)) {
          normalizedMembers.push({ userId: uid, role });
        }
      }
      if (
        normalizedMembers.length > 0 &&
        !normalizedMembers.some((x) => x.userId === ctx.user.id)
      ) {
        normalizedMembers.unshift({ userId: ctx.user.id, role: "EDITOR" });
      }
    }
  }

  await prisma.$transaction(async (tx) => {
    if (body.name !== undefined || nextExternalCode !== undefined) {
      await tx.project.update({
        where: { id: project.id },
        data: {
          ...(body.name !== undefined ? { name: body.name.trim() } : {}),
          ...(nextExternalCode !== undefined
            ? { externalSiteCode: nextExternalCode }
            : {}),
          ...(nextExternalProjectId !== undefined
            ? { externalProjectId: nextExternalProjectId }
            : {}),
        },
      });
    }
    if (normalizedMembers !== null) {
      await tx.projectMember.deleteMany({
        where: { projectId: project.id },
      });
      if (normalizedMembers.length > 0) {
        await tx.projectMember.createMany({
          data: normalizedMembers.map((m) => ({
            projectId: project.id,
            userId: m.userId,
            role: m.role,
          })),
        });
      }
    }
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーはプロジェクトを削除できません。" },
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

  const { projectId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId: ctx.tenant.id, deletedAt: null },
    include: {
      members: { select: { userId: true, role: true } },
    },
  });
  if (!project) return createStealth404Response();

  if (project.isDefaultWork) {
    return NextResponse.json(
      { error: "既定の「作業用」プロジェクトは削除できません。" },
      { status: 400 }
    );
  }
  if (isProjectExternallyManaged(project)) {
    return NextResponse.json(
      { error: "外部連携により同期管理されているプロジェクトは削除できません。" },
      { status: 400 }
    );
  }

  const access = resolveProjectAccess(project, ctx.user);
  if (!access.canManageProject) {
    return createStealth404Response();
  }

  const workProject = await ensureTenantWorkProject(ctx.tenant.id);
  const now = new Date();

  await prisma.$transaction([
    // プロジェクト配下に残っている未削除図面は安全に作業用直下へ退避する
    prisma.drawing.updateMany({
      where: {
        tenantId: ctx.tenant.id,
        projectId: project.id,
        deletedAt: null,
      },
      data: {
        projectId: workProject.id,
        folderId: null,
        syncVersion: { increment: 1 },
      },
    }),
    prisma.folder.updateMany({
      where: {
        tenantId: ctx.tenant.id,
        projectId: project.id,
        deletedAt: null,
      },
      data: {
        deletedAt: now,
        syncVersion: { increment: 1 },
      },
    }),
    prisma.project.update({
      where: { id: project.id },
      data: { deletedAt: now },
    }),
  ]);

  return NextResponse.json({ ok: true, movedToProjectId: workProject.id });
}
