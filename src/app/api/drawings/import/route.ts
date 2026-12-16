import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  computeEffectiveQuota,
  hasCadLicenseRole,
  recalculateTenantAndUserUsage,
} from "@/lib/quota";
import { parseImportedCadBuffer } from "@/lib/cad/jww-dxf";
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
      { error: "図面登録数の上限に達しています。" },
      { status: 400 }
    );
  }

  const formData = await request.formData();
  const file = formData.get("file");
  const folderIdRaw = formData.get("folderId");
  const folderId =
    typeof folderIdRaw === "string" && folderIdRaw.trim()
      ? folderIdRaw.trim()
      : null;

  if (!file || !(file instanceof File)) {
    return NextResponse.json(
      { error: "JWWまたはDXFファイルを選択してください" },
      { status: 400 }
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const cadDoc = parseImportedCadBuffer(file.name, buffer);
  cadDoc.titleBlock.companyName = ctx.tenant.name;
  cadDoc.titleBlock.authorName = ctx.user.displayName;

  const dataSizeBytes = Buffer.byteLength(JSON.stringify(cadDoc), "utf8");
  const contentHash = crypto
    .createHash("sha256")
    .update(JSON.stringify(cadDoc))
    .digest("hex");

  const created = await prisma.$transaction(async (tx) => {
    const d = await tx.drawing.create({
      data: {
        tenantId: ctx.tenant.id,
        folderId,
        createdByUserId: ctx.user.id,
        title: cadDoc.titleBlock.drawingTitle,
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
    importedEntities: cadDoc.entities.length,
  });
}
