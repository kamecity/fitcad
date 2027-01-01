import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  buildQuotaExceededMessage,
  computeEffectiveQuota,
  computeProjectFileUsage,
  evaluateFileCreationQuota,
  hasCadLicenseRole,
  recalculateTenantAndUserUsage,
} from "@/lib/quota";
import {
  appendTenantAuditLog,
  resolveProjectAllocatedFileLimit,
} from "@/lib/plan-entitlements";
import { parseImportedCadBuffer } from "@/lib/cad/jww-dxf";
import { resolveTargetProjectWithAccess } from "@/lib/projects-access";
import { createStealth404Response } from "@/lib/stealth-404";

const MAX_IMPORT_FILE_BYTES = 30 * 1024 * 1024;

function isSupportedCadFileName(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.endsWith(".dxf") || lower.endsWith(".jww");
}

async function parseFileToCadDoc(file: File) {
  const buffer = Buffer.from(await file.arrayBuffer());
  return parseImportedCadBuffer(file.name, buffer);
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx || ctx.appRole === "admin" || !hasCadLicenseRole(ctx.user.tenantRole)) {
      return createStealth404Response();
    }
    if (ctx.appRole === "viewer") {
      return NextResponse.json(
        { error: "閲覧ユーザーはファイルを取り込めません。" },
        { status: 403 }
      );
    }

    const quota = await computeEffectiveQuota(ctx.tenant, ctx.user);
    const initialQuotaCheck = evaluateFileCreationQuota(quota, 1);
    if (!initialQuotaCheck.allowed) {
      return NextResponse.json(
        { error: initialQuotaCheck.message },
        { status: 400 }
      );
    }
    const tenantRemaining = quota.isUnlimitedOverride
      ? Number.MAX_SAFE_INTEGER
      : (quota.tenantMaxFiles ?? Number.MAX_SAFE_INTEGER) - quota.tenantUsedFiles;
    const userRemaining = quota.isUnlimitedOverride
      ? Number.MAX_SAFE_INTEGER
      : quota.userAllocatedMaxFiles !== null
        ? quota.userAllocatedMaxFiles - quota.userUsedFiles
        : Number.MAX_SAFE_INTEGER;
    let remainingDrawings = Math.min(tenantRemaining, userRemaining);
    let stopReasonMessage =
      userRemaining <= tenantRemaining && quota.userAllocatedMaxFiles !== null
        ? `作成者の個人別ファイル上限（${quota.userAllocatedMaxFiles.toLocaleString()}件、全プロジェクトの2D図面と3Dモデル合算）に達しています。`
        : quota.tenantMaxFiles !== null
          ? `ワークスペース全体のファイル上限（${quota.tenantMaxFiles.toLocaleString()}件、2D図面と3Dモデル合算）に達しています。`
          : "ファイル上限に達しています。";
    let remainingDbBytes = Math.min(
      quota.tenantMaxDbBytes - quota.tenantUsedDbBytes,
      quota.userEffectiveMaxDbBytes - quota.userUsedDbBytes
    );

    if (remainingDrawings <= 0) {
      return NextResponse.json(
        {
          error: buildQuotaExceededMessage(
            "drawings",
            quota.tenantMaxFiles !== null ? `${quota.tenantMaxFiles}件` : undefined
          ),
        },
        { status: 400 }
      );
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "送信データの読み込みに失敗しました。" },
        { status: 400 }
      );
    }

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

    const projectMaxFiles = resolveProjectAllocatedFileLimit(
      ctx.tenant,
      targetProj.project.id
    );
    if (projectMaxFiles !== null) {
      const projectUsedFiles = await computeProjectFileUsage(
        ctx.tenant.id,
        targetProj.project.id
      );
      const projRemaining = projectMaxFiles - projectUsedFiles;
      if (projRemaining <= 0) {
        return NextResponse.json(
          {
            error: `「${targetProj.project.name}」のプロジェクト別ファイル上限（${projectMaxFiles.toLocaleString()}件、2D図面と3Dモデル合算）に達しています。`,
          },
          { status: 400 }
        );
      }
      if (projRemaining < remainingDrawings) {
        remainingDrawings = projRemaining;
        stopReasonMessage = `「${targetProj.project.name}」のプロジェクト別ファイル上限（${projectMaxFiles.toLocaleString()}件、2D図面と3Dモデル合算）に達しています。`;
      }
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
      if (file.size > MAX_IMPORT_FILE_BYTES) {
        skippedCount += 1;
        warnings.push(
          `「${file.name}」はファイルサイズ上限（30MB）を超えているため取り込めません`
        );
        continue;
      }
      if (remainingDrawings <= 0) {
        quotaStopped = true;
        skippedCount += 1;
        warnings.push(stopReasonMessage);
        continue;
      }

      let cadDoc;
      try {
        cadDoc = await parseFileToCadDoc(file);
      } catch (parseErr) {
        console.error("[api/drawings/import] parse error:", file.name, parseErr);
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
      await appendTenantAuditLog(ctx.tenant.id, {
        actorUserId: ctx.user.id,
        actorEmail: ctx.user.email,
        actorName: ctx.user.displayName,
        action: "DRAWING_IMPORT",
        targetType: "drawing",
        targetId: lastDrawingId || undefined,
        summary: `2D図面を ${importedCount}件 取り込み`,
      });
    }

    if (importedCount === 0 && warnings.length > 0) {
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
  } catch (err) {
    console.error("[api/drawings/import] unexpected error:", err);
    return NextResponse.json(
      {
        error:
          "図面の取り込み処理中にエラーが発生しました。時間をおいて再度お試しください。",
      },
      { status: 500 }
    );
  }
}
