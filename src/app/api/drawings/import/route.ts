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

function isSupportedCadFileName(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.endsWith(".dxf") || lower.endsWith(".jww");
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }

  const quota = await computeEffectiveQuota(ctx.tenant, ctx.user);
  let remainingDrawings = Math.min(
    quota.tenantMaxDrawings - quota.tenantUsedDrawings,
    quota.userEffectiveMaxDrawings - quota.userUsedDrawings
  );
  let remainingDbBytes = Math.min(
    quota.tenantMaxDbBytes - quota.tenantUsedDbBytes,
    quota.userEffectiveMaxDbBytes - quota.userUsedDbBytes
  );

  if (remainingDrawings <= 0) {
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
  const multiFiles = formData
    .getAll("files")
    .filter((item): item is File => item instanceof File);
  const singleFile = formData.get("file");
  const uploadedFiles: File[] =
    multiFiles.length > 0
      ? multiFiles
      : singleFile instanceof File
        ? [singleFile]
        : [];

  if (uploadedFiles.length === 0) {
    return NextResponse.json(
      { error: "DXF形式またはJWW形式のファイルを選択してください" },
      { status: 400 }
    );
  }

  const folderIdRaw = formData.get("folderId");
  const projectIdRaw = formData.get("projectId");
  let baseFolderId =
    typeof folderIdRaw === "string" && folderIdRaw.trim()
      ? folderIdRaw.trim()
      : null;
  let requestedProjectId =
    typeof projectIdRaw === "string" && projectIdRaw.trim()
      ? projectIdRaw.trim()
      : null;

  if (baseFolderId) {
    const folder = await prisma.folder.findFirst({
      where: { id: baseFolderId, tenantId: ctx.tenant.id, deletedAt: null },
      select: { id: true, projectId: true },
    });
    if (!folder) {
      baseFolderId = null;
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

  let importedCount = 0;
  let skippedCount = 0;
  let quotaStopped = false;
  let lastDrawingId: string | null = null;
  let lastImportedEntities = 0;
  const warnings: string[] = [];

  for (const file of uploadedFiles) {
    if (quotaStopped) {
      skippedCount += 1;
      continue;
    }
    if (!isSupportedCadFileName(file.name)) {
      skippedCount += 1;
      continue;
    }
    if (remainingDrawings <= 0) {
      quotaStopped = true;
      skippedCount += 1;
      warnings.push(
        buildQuotaExceededMessage(
          "drawings",
          `${quota.userEffectiveMaxDrawings}枚`
        )
      );
      continue;
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    let cadDoc;
    try {
      cadDoc = parseImportedCadBuffer(file.name, buffer);
    } catch {
      skippedCount += 1;
      warnings.push(`「${file.name}」の解析に失敗しました`);
      continue;
    }

    cadDoc.titleBlock.companyName = ctx.tenant.name;
    cadDoc.titleBlock.authorName = ctx.user.displayName;
    cadDoc.titleBlock.projectName = targetProj.project.name;

    const jsonText = JSON.stringify(cadDoc);
    const dataSizeBytes = Buffer.byteLength(jsonText, "utf8");
    const estimatedDbCost = dataSizeBytes * 2;
    if (estimatedDbCost > remainingDbBytes) {
      quotaStopped = true;
      skippedCount += 1;
      warnings.push(
        buildQuotaExceededMessage("storage", `${quota.storageLimitMb}MB`)
      );
      continue;
    }

    const contentHash = crypto
      .createHash("sha256")
      .update(jsonText)
      .digest("hex");

    const created = await prisma.$transaction(async (tx) => {
      const d = await tx.drawing.create({
        data: {
          tenantId: ctx.tenant.id,
          projectId: targetProj.project.id,
          folderId: baseFolderId,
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
          comment: `${file.name} からインポート（CP932と建築記号正規化済）`,
          cadData: cadDoc as unknown as object,
          dataSizeBytes,
          createdById: ctx.user.id,
        },
      });
      return d;
    });

    remainingDrawings -= 1;
    remainingDbBytes -= estimatedDbCost;
    importedCount += 1;
    lastDrawingId = created.id;
    lastImportedEntities = cadDoc.entities.length;
  }

  if (importedCount > 0) {
    await recalculateTenantAndUserUsage(ctx.tenant.id, ctx.user.id);
  }

  if (importedCount === 0 && warnings.length > 0 && quotaStopped) {
    return NextResponse.json({ error: warnings[0] }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    drawingId: lastDrawingId,
    projectId: targetProj.project.id,
    importedEntities: lastImportedEntities,
    importedCount,
    skippedCount,
    quotaStopped,
    warnings,
  });
}
