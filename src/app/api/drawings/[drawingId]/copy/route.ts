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
import { createStealth404Response } from "@/lib/stealth-404";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }

  const { drawingId } = await context.params;
  const source = await prisma.drawing.findFirst({
    where: { id: drawingId, tenantId: ctx.tenant.id, deletedAt: null },
  });
  if (!source) return createStealth404Response();

  const quota = await computeEffectiveQuota(ctx.tenant, ctx.user);
  if (
    quota.tenantUsedDrawings >= quota.tenantMaxDrawings ||
    quota.userUsedDrawings >= quota.userEffectiveMaxDrawings
  ) {
    return NextResponse.json(
      { error: "図面登録数の上限に達しているため複製できません。" },
      { status: 400 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    targetFolderId?: string | null;
    newTitle?: string;
  };

  const targetFolderId =
    body.targetFolderId !== undefined ? body.targetFolderId : source.folderId;
  const newTitle = (body.newTitle || `${source.title} (コピー)`).trim();

  const dataSizeBytes = source.dataSizeBytes;
  const contentHash =
    source.contentHash ||
    crypto
      .createHash("sha256")
      .update(JSON.stringify(source.cadData))
      .digest("hex");

  const copied = await prisma.$transaction(async (tx) => {
    const d = await tx.drawing.create({
      data: {
        tenantId: ctx.tenant.id,
        folderId: targetFolderId,
        createdByUserId: ctx.user.id,
        title: newTitle,
        drawingNumber: source.drawingNumber,
        scale: source.scale,
        paperSize: source.paperSize,
        currentRevisionNo: 1,
        cadData: source.cadData as object,
        dataSizeBytes,
        contentHash,
      },
    });
    await tx.drawingRevision.create({
      data: {
        drawingId: d.id,
        revisionNo: 1,
        comment: `「${source.title}」からコピー作成`,
        cadData: source.cadData as object,
        dataSizeBytes,
        createdById: ctx.user.id,
      },
    });
    return d;
  });

  await recalculateTenantAndUserUsage(ctx.tenant.id, ctx.user.id);

  return NextResponse.json({
    ok: true,
    drawing: {
      id: copied.id,
      title: copied.title,
      folderId: copied.folderId,
    },
  });
}
