import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { hasCadLicenseRole } from "@/lib/quota";
import { resolveTargetProjectWithAccess } from "@/lib/projects-access";
import { createStealth404Response } from "@/lib/stealth-404";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ folderId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }

  const { folderId } = await context.params;
  const folder = await prisma.folder.findFirst({
    where: { id: folderId, tenantId: ctx.tenant.id, deletedAt: null },
  });
  if (!folder) return createStealth404Response();

  const srcProj = await resolveTargetProjectWithAccess(
    ctx.tenant.id,
    folder.projectId,
    ctx.user
  );
  if (!srcProj || !srcProj.access.canEditCad) {
    return createStealth404Response();
  }

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    projectId?: string | null;
    parentId?: string | null;
  };

  if (body.parentId === folder.id) {
    return NextResponse.json(
      { error: "自身のフォルダ配下には移動できません" },
      { status: 400 }
    );
  }

  let nextProjectId =
    body.projectId !== undefined ? body.projectId : folder.projectId;
  if (body.parentId) {
    const parent = await prisma.folder.findFirst({
      where: {
        id: body.parentId,
        tenantId: ctx.tenant.id,
        deletedAt: null,
      },
    });
    if (!parent) {
      return NextResponse.json(
        { error: "移動先の親フォルダが見つかりません" },
        { status: 404 }
      );
    }
    nextProjectId = parent.projectId;
  }

  const dstProj = await resolveTargetProjectWithAccess(
    ctx.tenant.id,
    nextProjectId,
    ctx.user
  );
  if (!dstProj || !dstProj.access.canEditCad) {
    return NextResponse.json(
      { error: "移動先プロジェクトの編集権限がありません。" },
      { status: 403 }
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const f = await tx.folder.update({
      where: { id: folder.id },
      data: {
        ...(body.name ? { name: body.name.trim() } : {}),
        ...(body.parentId !== undefined ? { parentId: body.parentId } : {}),
        projectId: dstProj.project.id,
        syncVersion: { increment: 1 },
      },
    });

    if (folder.projectId !== dstProj.project.id) {
      // 子孫フォルダおよび配下図面の projectId も追従させる
      const allFolders = await tx.folder.findMany({
        where: { tenantId: ctx.tenant.id, deletedAt: null },
        select: { id: true, parentId: true },
      });
      const subtreeIds = new Set<string>([folder.id]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const item of allFolders) {
          if (
            item.parentId &&
            subtreeIds.has(item.parentId) &&
            !subtreeIds.has(item.id)
          ) {
            subtreeIds.add(item.id);
            grew = true;
          }
        }
      }
      const idList = Array.from(subtreeIds);
      await tx.folder.updateMany({
        where: { tenantId: ctx.tenant.id, id: { in: idList } },
        data: { projectId: dstProj.project.id },
      });
      await tx.drawing.updateMany({
        where: {
          tenantId: ctx.tenant.id,
          folderId: { in: idList },
          deletedAt: null,
        },
        data: { projectId: dstProj.project.id },
      });
    }

    return f;
  });

  return NextResponse.json({ ok: true, folder: updated });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ folderId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }

  const { folderId } = await context.params;
  const folder = await prisma.folder.findFirst({
    where: { id: folderId, tenantId: ctx.tenant.id, deletedAt: null },
  });
  if (!folder) return createStealth404Response();

  const srcProj = await resolveTargetProjectWithAccess(
    ctx.tenant.id,
    folder.projectId,
    ctx.user
  );
  if (!srcProj || !srcProj.access.canEditCad) {
    return createStealth404Response();
  }

  await prisma.$transaction([
    // フォルダ削除時は配下の図面を削除せず親プロジェクト直下（folderId = null）へ安全に移動する
    prisma.drawing.updateMany({
      where: {
        tenantId: ctx.tenant.id,
        folderId: folder.id,
        deletedAt: null,
      },
      data: {
        folderId: null,
        projectId: srcProj.project.id,
        syncVersion: { increment: 1 },
      },
    }),
    prisma.folder.updateMany({
      where: { tenantId: ctx.tenant.id, parentId: folder.id, deletedAt: null },
      data: { parentId: folder.parentId },
    }),
    prisma.folder.update({
      where: { id: folder.id },
      data: { deletedAt: new Date(), syncVersion: { increment: 1 } },
    }),
  ]);

  return NextResponse.json({ ok: true });
}
