import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { hasCadLicenseRole } from "@/lib/quota";
import { resolveTargetProjectWithAccess } from "@/lib/projects-access";
import { createStealth404Response } from "@/lib/stealth-404";

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    projectId?: string | null;
    parentId?: string | null;
  };
  const name = (body.name || "").trim();
  if (!name) {
    return NextResponse.json(
      { error: "フォルダ名は必須です" },
      { status: 400 }
    );
  }

  let resolvedProjectId = body.projectId || null;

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
        { error: "親フォルダが見つかりません" },
        { status: 404 }
      );
    }
    resolvedProjectId = parent.projectId;
  }

  const targetProj = await resolveTargetProjectWithAccess(
    ctx.tenant.id,
    resolvedProjectId,
    ctx.user
  );
  if (!targetProj || !targetProj.access.canView) {
    return createStealth404Response();
  }
  if (!targetProj.access.canEditCad) {
    return NextResponse.json(
      { error: "このプロジェクトではフォルダ作成権限がありません。" },
      { status: 403 }
    );
  }

  const folder = await prisma.$transaction(async (tx) => {
    const f = await tx.folder.create({
      data: {
        tenantId: ctx.tenant.id,
        projectId: targetProj.project.id,
        parentId: body.parentId || null,
        name,
      },
    });
    await tx.syncChangeLog.create({
      data: {
        tenantId: ctx.tenant.id,
        entityType: "FOLDER",
        entityId: f.id,
        operation: "UPSERT",
        syncVersion: f.syncVersion,
      },
    });
    return f;
  });

  return NextResponse.json({ ok: true, folder });
}
