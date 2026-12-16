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
import { createDefaultCadDocument } from "@/lib/cad/types";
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
        error: `図面登録数の上限（${quota.userEffectiveMaxDrawings}枚）に達しています。`,
      },
      { status: 400 }
    );
  }

  const body = (await request.json()) as {
    title?: string;
    drawingNumber?: string;
    scale?: string;
    paperSize?: "A1" | "A2" | "A3" | "A4";
    folderId?: string | null;
    emptyTemplate?: boolean;
  };

  const title = (body.title || "新規施工図").trim();
  const drawingNumber = (body.drawingNumber || "A-01").trim();
  const scale = body.scale || "1:50";
  const paperSize = body.paperSize || "A3";

  const cadDoc = createDefaultCadDocument(title, drawingNumber);
  cadDoc.titleBlock.scale = scale;
  cadDoc.titleBlock.paperSize = paperSize;
  cadDoc.titleBlock.companyName = ctx.tenant.name;
  cadDoc.titleBlock.authorName = ctx.user.displayName;
  if (body.emptyTemplate) {
    cadDoc.entities = [];
  }

  const dataSizeBytes = Buffer.byteLength(JSON.stringify(cadDoc), "utf8");
  if (
    quota.tenantUsedDbBytes + dataSizeBytes * 2 > quota.tenantMaxDbBytes ||
    quota.userUsedDbBytes + dataSizeBytes * 2 > quota.userEffectiveMaxDbBytes
  ) {
    return NextResponse.json(
      { error: "DB保存容量のクォータ上限を超過します。" },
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
        folderId: body.folderId || null,
        createdByUserId: ctx.user.id,
        title,
        drawingNumber,
        scale,
        paperSize,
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
        comment: "初版作成",
        cadData: cadDoc as unknown as object,
        dataSizeBytes,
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

    return d;
  });

  await recalculateTenantAndUserUsage(ctx.tenant.id, ctx.user.id);

  return NextResponse.json({
    ok: true,
    drawing: {
      id: created.id,
      title: created.title,
      drawingNumber: created.drawingNumber,
    },
  });
}
