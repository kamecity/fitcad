import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  buildQuotaExceededMessage,
  computeEffectiveQuota,
  hasCadLicenseRole,
  recalculateTenantAndUserUsage,
} from "@/lib/quota";
import { parseImportedCadBuffer } from "@/lib/cad/jww-dxf";
import { resolveTargetProjectWithAccess } from "@/lib/projects-access";
import { createStealth404Response } from "@/lib/stealth-404";

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }

  const quota = await computeEffectiveQuota(ctx.tenant, ctx.user);
  if (
    quota.tenantUsedDrawings >= quota.tenantMaxDrawings ||
    quota.userUsedDrawings >= quota.userEffectiveMaxDrawings
  ) {
    return NextResponse.json(
      {
        error: buildQuotaExceededMessage(
          "drawings",
          `${quota.userEffectiveMaxDrawings}枚`
        ),
      },
      { status: 400 }
    );
  }

  const formData = await request.formData();
  const file = formData.get("file");
  const folderIdRaw = formData.get("folderId");
  const projectIdRaw = formData.get("projectId");
  let folderId =
    typeof folderIdRaw === "string" && folderIdRaw.trim()
      ? folderIdRaw.trim()
      : null;
  let requestedProjectId =
    typeof projectIdRaw === "string" && projectIdRaw.trim()
      ? projectIdRaw.trim()
      : null;

  if (folderId) {
    const folder = await prisma.folder.findFirst({
      where: { id: folderId, tenantId: ctx.tenant.id, deletedAt: null },
      select: { id: true, projectId: true },
    });
    if (!folder) {
      folderId = null;
    } else {
      requestedProjectId = folder.projectId;
    }
  }

  const targetProj = await resolveTargetProjectWithAccess(
    ctx.tenant.id,
    requestedProjectId,
    ctx.user
  );
  if (!targetProj || !targetProj.access.canEditCad) {
    return NextResponse.json(
      { error: "選択中のプロジェクトへ図面を取り込む権限がありません。" },
      { status: 403 }
    );
  }

  if (!file || !(file instanceof File)) {
    return NextResponse.json(
      { error: "DXF形式またはJWW形式のファイルを選択してください" },
      { status: 400 }
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const cadDoc = parseImportedCadBuffer(file.name, buffer);
  cadDoc.titleBlock.companyName = ctx.tenant.name;
  cadDoc.titleBlock.authorName = ctx.user.displayName;
  cadDoc.titleBlock.projectName = targetProj.project.name;

  const dataSizeBytes = Buffer.byteLength(JSON.stringify(cadDoc), "utf8");
  if (
    quota.tenantUsedDbBytes + dataSizeBytes * 2 > quota.tenantMaxDbBytes ||
    quota.userUsedDbBytes + dataSizeBytes * 2 > quota.userEffectiveMaxDbBytes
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
  const contentHash = crypto
    .createHash("sha256")
    .update(JSON.stringify(cadDoc))
    .digest("hex");

  const created = await prisma.$transaction(async (tx) => {
    const d = await tx.drawing.create({
      data: {
        tenantId: ctx.tenant.id,
        projectId: targetProj.project.id,
        folderId,
        createdByUserId: ctx.user.id,
        title: cadDoc.titleBlock.drawingTitle,
        drawingTitle: "",
        drawingNumber: cadDoc.titleBlock.drawingNumber,
        scale: cadDoc.titleBlock.scale,
        paperSize: cadDoc.titleBlock.paperSize,
        currentRevisionNo: 1,
        cadData: cadDoc as unknown as object,
        dataSizeBytes,
        contentHash,
      },
    });
    await tx.drawingRevision.create({
      data: {
        drawingId: d.id,
        revisionNo: 1,
        comment: `${file.name} からインポート（CP932・建築記号正規化済）`,
        cadData: cadDoc as unknown as object,
        dataSizeBytes,
        createdById: ctx.user.id,
      },
    });
    return d;
  });

  await recalculateTenantAndUserUsage(ctx.tenant.id, ctx.user.id);

  return NextResponse.json({
    ok: true,
    drawingId: created.id,
    projectId: created.projectId,
    importedEntities: cadDoc.entities.length,
  });
}
