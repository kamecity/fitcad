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
import {
  deriveZipFolderName,
  extractCadFilesFromZip,
  MAX_ZIP_CAD_FILES,
} from "@/lib/cad/zip-import";
import { resolveTargetProjectWithAccess } from "@/lib/projects-access";
import { createStealth404Response } from "@/lib/stealth-404";

function isSupportedCadFileName(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.endsWith(".dxf") || lower.endsWith(".jww");
}

function isZipFileName(name: string): boolean {
  return name.toLowerCase().endsWith(".zip");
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
      { error: "ZIP形式、DXF形式、またはJWW形式のファイルを選択してください" },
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
  const createdFolders: { id: string; name: string; projectId: string }[] = [];
  const warnings: string[] = [];

  const saveSingleCadBuffer = async (
    fileName: string,
    buffer: Buffer,
    targetFolderId: string | null
  ): Promise<"ok" | "quota_drawings" | "quota_storage" | "error"> => {
    if (remainingDrawings <= 0) return "quota_drawings";

    let cadDoc;
    try {
      cadDoc = parseImportedCadBuffer(fileName, buffer);
    } catch {
      warnings.push(`「${fileName}」の解析に失敗しました`);
      return "error";
    }

    cadDoc.titleBlock.companyName = ctx.tenant.name;
    cadDoc.titleBlock.authorName = ctx.user.displayName;
    cadDoc.titleBlock.projectName = targetProj.project.name;

    const jsonText = JSON.stringify(cadDoc);
    const dataSizeBytes = Buffer.byteLength(jsonText, "utf8");
    const estimatedDbCost = dataSizeBytes * 2;
    if (estimatedDbCost > remainingDbBytes) {
      return "quota_storage";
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
          folderId: targetFolderId,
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
          comment: `${fileName} からインポート（CP932・建築記号正規化済）`,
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
    return "ok";
  };

  for (const file of uploadedFiles) {
    if (quotaStopped) {
      skippedCount += 1;
      continue;
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (isZipFileName(file.name)) {
      const extracted = await extractCadFilesFromZip(buffer, {
        maxFiles: MAX_ZIP_CAD_FILES,
      });
      if (!extracted.ok) {
        return NextResponse.json({ error: extracted.error }, { status: 400 });
      }
      skippedCount += extracted.skippedCount;
      if (extracted.limitReached) {
        warnings.push(
          `ZIP内の取込上限（${MAX_ZIP_CAD_FILES}件）を超えたファイルはスキップしました`
        );
      }
      if (extracted.files.length === 0) {
        warnings.push(`「${file.name}」内に取込可能なDXF/JWW図面がありません`);
        continue;
      }

      const folderName = deriveZipFolderName(file.name);
      const existingFolder = await prisma.folder.findFirst({
        where: {
          tenantId: ctx.tenant.id,
          projectId: targetProj.project.id,
          parentId: null,
          name: folderName,
          deletedAt: null,
        },
        select: { id: true, name: true, projectId: true },
      });

      const targetFolder =
        existingFolder ||
        (await prisma.folder.create({
          data: {
            tenantId: ctx.tenant.id,
            projectId: targetProj.project.id,
            parentId: null,
            name: folderName,
            sortOrder: 0,
          },
          select: { id: true, name: true, projectId: true },
        }));

      const folderEntry = {
        id: targetFolder.id,
        name: targetFolder.name,
        projectId: targetFolder.projectId || targetProj.project.id,
      };
      if (!existingFolder || !createdFolders.some((f) => f.id === targetFolder.id)) {
        createdFolders.push(folderEntry);
      }

      for (let i = 0; i < extracted.files.length; i += 1) {
        const entry = extracted.files[i];
        const result = await saveSingleCadBuffer(
          entry.fileName,
          entry.buffer,
          targetFolder.id
        );
        if (result === "quota_drawings" || result === "quota_storage") {
          quotaStopped = true;
          skippedCount += extracted.files.length - i;
          warnings.push(
            result === "quota_drawings"
              ? buildQuotaExceededMessage(
                  "drawings",
                  `${quota.userEffectiveMaxDrawings}枚`
                )
              : buildQuotaExceededMessage("storage", `${quota.storageLimitMb}MB`)
          );
          break;
        }
        if (result === "error") {
          skippedCount += 1;
        }
      }
    } else if (isSupportedCadFileName(file.name)) {
      const result = await saveSingleCadBuffer(file.name, buffer, baseFolderId);
      if (result === "quota_drawings" || result === "quota_storage") {
        quotaStopped = true;
        skippedCount += 1;
        warnings.push(
          result === "quota_drawings"
            ? buildQuotaExceededMessage(
                "drawings",
                `${quota.userEffectiveMaxDrawings}枚`
              )
            : buildQuotaExceededMessage("storage", `${quota.storageLimitMb}MB`)
        );
      } else if (result === "error") {
        skippedCount += 1;
      }
    } else {
      skippedCount += 1;
    }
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
    createdFolders,
    quotaStopped,
    warnings,
  });
}
