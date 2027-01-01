import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  buildQuotaExceededMessage,
  evaluateFileCreationQuotaForProject,
  hasCadLicenseRole,
  recalculateTenantAndUserUsage,
} from "@/lib/quota";
import {
  ensureTenantWorkProject,
  resolveProjectAccess,
  resolveTargetProjectWithAccess,
} from "@/lib/projects-access";
import { createStealth404Response } from "@/lib/stealth-404";

/**
 * 図面のドラッグ＆ドロップ（単体・複数一括）による移動（move）および複製（copy）API
 * - 別フォルダ・別プロジェクトへの移動および Ctrl/Alt+D&D での複製をアトミックに処理する
 */
export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin" || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーはファイルの移動と複製ができません。" },
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    mode?: "move" | "copy";
    drawingIds?: unknown;
    targetProjectId?: string | null;
    targetFolderId?: string | null;
  };

  const mode: "move" | "copy" = body.mode === "copy" ? "copy" : "move";
  if (!Array.isArray(body.drawingIds) || body.drawingIds.length === 0) {
    return NextResponse.json(
      { error: "対象の図面を選択してください。" },
      { status: 400 }
    );
  }

  const requestedIds = Array.from(
    new Set(
      body.drawingIds
        .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
        .map((v) => v.trim())
    )
  );
  if (requestedIds.length === 0) {
    return NextResponse.json(
      { error: "対象の図面を選択してください。" },
      { status: 400 }
    );
  }

  const workProject = await ensureTenantWorkProject(ctx.tenant.id);
  const targetFolderId = body.targetFolderId ? body.targetFolderId.trim() : null;
  let targetProjectId = body.targetProjectId
    ? body.targetProjectId.trim()
    : null;

  if (targetFolderId) {
    const folder = await prisma.folder.findFirst({
      where: {
        id: targetFolderId,
        tenantId: ctx.tenant.id,
        deletedAt: null,
      },
      select: { id: true, projectId: true },
    });
    if (!folder) {
      return NextResponse.json(
        { error: "移動先フォルダが見つかりません。" },
        { status: 404 }
      );
    }
    targetProjectId = folder.projectId || workProject.id;
  }

  const dstProj = await resolveTargetProjectWithAccess(
    ctx.tenant.id,
    targetProjectId || workProject.id,
    ctx.user
  );
  if (!dstProj || !dstProj.access.canEditCad) {
    return NextResponse.json(
      { error: "移動先プロジェクトの編集権限がありません。" },
      { status: 403 }
    );
  }

  const sources = await prisma.drawing.findMany({
    where: {
      id: { in: requestedIds },
      tenantId: ctx.tenant.id,
      deletedAt: null,
    },
    include: {
      project: {
        include: {
          members: { select: { userId: true, role: true } },
        },
      },
    },
  });

  if (sources.length === 0) {
    return NextResponse.json(
      { error: "対象の図面が見つかりません。" },
      { status: 404 }
    );
  }

  // 元プロジェクトに対する権限チェック（move は編集権限必須、copy は閲覧権限必須）
  for (const src of sources) {
    const proj = src.project || workProject;
    const srcAccess = resolveProjectAccess(proj, ctx.user);
    if (mode === "move" && !srcAccess.canEditCad) {
      return NextResponse.json(
        { error: "移動元プロジェクトの編集権限がない図面が含まれています。" },
        { status: 403 }
      );
    }
    if (mode === "move" && src.isProtected) {
      return NextResponse.json(
        {
          error:
            "保護（ロック）中の図面は移動できません。移動するには先に保護を解除してください。",
        },
        { status: 403 }
      );
    }
    if (mode === "copy" && !srcAccess.canView) {
      return createStealth404Response();
    }
  }

  if (mode === "move") {
    await prisma.$transaction(async (tx) => {
      for (const src of sources) {
        const updated = await tx.drawing.update({
          where: { id: src.id },
          data: {
            projectId: dstProj.project.id,
            folderId: targetFolderId,
            syncVersion: { increment: 1 },
          },
        });
        await tx.syncChangeLog.create({
          data: {
            tenantId: ctx.tenant.id,
            entityType: "DRAWING",
            entityId: updated.id,
            operation: "UPSERT",
            syncVersion: updated.syncVersion,
          },
        });
      }
    });

    return NextResponse.json({
      ok: true,
      mode: "move",
      count: sources.length,
      targetProjectId: dstProj.project.id,
      targetFolderId,
    });
  }

  // mode === "copy"
  const fileLimitCheck = await evaluateFileCreationQuotaForProject(
    ctx.tenant,
    ctx.user,
    dstProj.project.id,
    sources.length
  );
  if (!fileLimitCheck.allowed) {
    return NextResponse.json(
      { error: fileLimitCheck.message },
      { status: 400 }
    );
  }
  const quota = fileLimitCheck.quota;

  const totalCopyBytes = sources.reduce(
    (sum, s) => sum + s.dataSizeBytes * 2,
    0
  );
  if (
    quota.tenantUsedDbBytes + totalCopyBytes > quota.tenantMaxDbBytes ||
    quota.userUsedDbBytes + totalCopyBytes > quota.userEffectiveMaxDbBytes
  ) {
    return NextResponse.json(
      {
        error: buildQuotaExceededMessage(
          "storage",
          `${quota.storageLimitMb}MB`
        ),
      },
      { status: 400 }
    );
  }

  const createdIds = await prisma.$transaction(async (tx) => {
    const ids: string[] = [];
    for (const src of sources) {
      const sameContainer =
        (src.projectId || workProject.id) === dstProj.project.id &&
        (src.folderId || null) === targetFolderId;
      const copiedTitle = sameContainer
        ? `${src.title} (コピー)`
        : src.title;
      const contentHash =
        src.contentHash ||
        crypto
          .createHash("sha256")
          .update(JSON.stringify(src.cadData))
          .digest("hex");

      const d = await tx.drawing.create({
        data: {
          tenantId: ctx.tenant.id,
          projectId: dstProj.project.id,
          folderId: targetFolderId,
          createdByUserId: ctx.user.id,
          title: copiedTitle,
          drawingTitle: src.drawingTitle || "",
          drawingNumber: src.drawingNumber,
          scale: src.scale,
          paperSize: src.paperSize,
          currentRevisionNo: 1,
          cadData: src.cadData as object,
          dataSizeBytes: src.dataSizeBytes,
          contentHash,
        },
      });

      await tx.drawingRevision.create({
        data: {
          drawingId: d.id,
          revisionNo: 1,
          comment: `「${src.title}」から複製`,
          cadData: src.cadData as object,
          dataSizeBytes: src.dataSizeBytes,
          createdById: ctx.user.id,
        },
      });

      await tx.syncChangeLog.create({
        data: {
          tenantId: ctx.tenant.id,
          entityType: "DRAWING",
          entityId: d.id,
          operation: "UPSERT",
          syncVersion: d.syncVersion,
        },
      });

      ids.push(d.id);
    }
    return ids;
  });

  await recalculateTenantAndUserUsage(ctx.tenant.id, ctx.user.id);

  return NextResponse.json({
    ok: true,
    mode: "copy",
    count: createdIds.length,
    createdIds,
    targetProjectId: dstProj.project.id,
    targetFolderId,
  });
}
