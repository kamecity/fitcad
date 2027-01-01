import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { hasCadLicenseRole } from "@/lib/quota";
import { resolveTargetProjectWithAccess } from "@/lib/projects-access";
import { createStealth404Response } from "@/lib/stealth-404";

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin" || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーはフォルダを作成できません。" },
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

  if (typeof body.parentId === "string" && body.parentId.trim() !== "") {
    return NextResponse.json(
      {
        error:
          "フォルダ配下へのサブフォルダ作成はできません（プロジェクト直下の2階層目のみ作成可能です）。",
      },
      { status: 400 }
    );
  }

  const targetProj = await resolveTargetProjectWithAccess(
    ctx.tenant.id,
    body.projectId || null,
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
        parentId: null,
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
