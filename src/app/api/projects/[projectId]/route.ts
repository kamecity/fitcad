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
import { createStealth404Response } from "@/lib/stealth-404";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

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
      { error: "既定の「work」プロジェクトは名称変更および共有制限できません。" },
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

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    members?: { userId?: string; role?: ProjectMemberRole }[] | null;
  };

  if (body.name !== undefined) {
    const trimmed = body.name.trim();
    if (!trimmed) {
      return NextResponse.json(
        { error: "プロジェクト名を入力してください。" },
        { status: 400 }
      );
    }
    if (trimmed.toLowerCase() === "work") {
      return NextResponse.json(
        { error: "「work」は既定プロジェクト専用名のため使用できません。" },
        { status: 400 }
      );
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
    if (body.name !== undefined) {
      await tx.project.update({
        where: { id: project.id },
        data: { name: body.name.trim() },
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
  if (!ctx) return createStealth404Response();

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
      { error: "既定の「work」プロジェクトは削除できません。" },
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
    // プロジェクト配下に残っている未削除図面は安全に work 直下へ退避する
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
