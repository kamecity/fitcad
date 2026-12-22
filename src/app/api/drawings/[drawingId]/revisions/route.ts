import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { hasCadLicenseRole, recalculateTenantAndUserUsage } from "@/lib/quota";
import { createStealth404Response } from "@/lib/stealth-404";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { drawingId } = await context.params;
  const drawing = await prisma.drawing.findFirst({
    where: { id: drawingId, tenantId: ctx.tenant.id, deletedAt: null },
  });
  if (!drawing) return createStealth404Response();

  const revisions = await prisma.drawingRevision.findMany({
    where: { drawingId: drawing.id },
    include: { createdBy: { select: { displayName: true } } },
    orderBy: { revisionNo: "desc" },
  });

  return NextResponse.json({
    currentRevisionNo: drawing.currentRevisionNo,
    revisions: revisions.map((r) => ({
      id: r.id,
      revisionNo: r.revisionNo,
      comment: r.comment,
      dataSizeBytes: r.dataSizeBytes,
      authorName: r.createdBy?.displayName ?? "",
      createdAt: r.createdAt,
    })),
  });
}

// Switch / restore a specific revision
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }

  const { drawingId } = await context.params;
  const drawing = await prisma.drawing.findFirst({
    where: { id: drawingId, tenantId: ctx.tenant.id, deletedAt: null },
  });
  if (!drawing) return createStealth404Response();

  if (drawing.isProtected) {
    return NextResponse.json(
      { error: "この図面は保護（ロック）中のため復元できません。" },
      { status: 403 }
    );
  }

  const body = (await request.json()) as { revisionNo?: number };
  if (typeof body.revisionNo !== "number") {
    return NextResponse.json(
      { error: "revisionNo は必須です" },
      { status: 400 }
    );
  }

  const targetRev = await prisma.drawingRevision.findUnique({
    where: {
      drawingId_revisionNo: {
        drawingId: drawing.id,
        revisionNo: body.revisionNo,
      },
    },
  });
  if (!targetRev) {
    return NextResponse.json(
      { error: "指定されたリビジョンが存在しません" },
      { status: 404 }
    );
  }

  const nextRevNo = drawing.currentRevisionNo + 1;
  const hash = crypto
    .createHash("sha256")
    .update(JSON.stringify(targetRev.cadData))
    .digest("hex");

  await prisma.$transaction(async (tx) => {
    await tx.drawing.update({
      where: { id: drawing.id },
      data: {
        cadData: targetRev.cadData as object,
        dataSizeBytes: targetRev.dataSizeBytes,
        currentRevisionNo: nextRevNo,
        contentHash: hash,
        syncVersion: { increment: 1 },
      },
    });
    await tx.drawingRevision.create({
      data: {
        drawingId: drawing.id,
        revisionNo: nextRevNo,
        comment: `第${targetRev.revisionNo}版 から復元切替`,
        cadData: targetRev.cadData as object,
        dataSizeBytes: targetRev.dataSizeBytes,
        createdById: ctx.user.id,
      },
    });
  });

  await recalculateTenantAndUserUsage(ctx.tenant.id, ctx.user.id);

  return NextResponse.json({
    ok: true,
    restoredFrom: targetRev.revisionNo,
    currentRevisionNo: nextRevNo,
    cadData: targetRev.cadData,
  });
}
