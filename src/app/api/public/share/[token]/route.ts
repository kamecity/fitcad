import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  applyDynamicFrameMetadata,
  type CadDocument,
  type PaperSize,
} from "@/lib/cad/types";

function hashPasscode(passcode: string): string {
  return crypto
    .createHash("sha256")
    .update(`fitcad-qr:${passcode}`)
    .digest("hex");
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const share = await prisma.shareLink.findUnique({
    where: { token },
    include: {
      drawing: {
        include: {
          createdBy: { select: { displayName: true } },
          tenant: {
            select: { isActive: true, name: true, brandSettings: true },
          },
        },
      },
    },
  });

  // 無効・期限切れ・削除済トークンはステルス0バイト404応答
  if (
    !share ||
    !share.isActive ||
    !share.drawing ||
    share.drawing.deletedAt !== null ||
    !share.drawing.tenant.isActive ||
    (share.expiresAt && share.expiresAt.getTime() < Date.now())
  ) {
    return createStealth404Response();
  }

  const body = (await request.json().catch(() => ({}))) as {
    passcode?: string;
  };

  if (share.passcodeHash) {
    const provided = (body.passcode || "").trim();
    if (!provided || hashPasscode(provided) !== share.passcodeHash) {
      return NextResponse.json(
        { requiresPasscode: true, validPasscode: false },
        { status: 200 }
      );
    }
  }

  // 版固定QRの場合は該当リビジョンのcadDataを参照、最新版追従の場合は現在のdrawing.cadDataを参照
  let rawCadData = share.drawing.cadData as unknown as CadDocument;
  let displayRevNo = share.drawing.currentRevisionNo;
  let effectiveDate: Date = share.drawing.updatedAt;
  let effectiveAuthor = share.drawing.createdBy?.displayName || "";

  if (share.pinnedRevisionNo !== null) {
    const rev = await prisma.drawingRevision.findUnique({
      where: {
        drawingId_revisionNo: {
          drawingId: share.drawingId,
          revisionNo: share.pinnedRevisionNo,
        },
      },
      include: { createdBy: { select: { displayName: true } } },
    });
    if (rev) {
      rawCadData = rev.cadData as unknown as CadDocument;
      displayRevNo = rev.revisionNo;
      effectiveDate = rev.createdAt;
      effectiveAuthor = rev.createdBy?.displayName || effectiveAuthor;
    }
  }

  const brand =
    (share.drawing.tenant.brandSettings as Record<string, unknown>) || {};
  const targetCadData = applyDynamicFrameMetadata(rawCadData, {
    drawingTitle: share.drawing.title,
    drawingNumber: share.drawing.drawingNumber,
    scale: share.drawing.scale,
    paperSize: (share.drawing.paperSize as PaperSize) || "A3",
    companyName: share.drawing.tenant.name,
    defaultProjectName: String(brand.defaultProjectName || "").trim(),
    authorName: effectiveAuthor,
    updatedAt: effectiveDate,
  });

  await prisma.shareLink.update({
    where: { id: share.id },
    data: {
      accessCount: { increment: 1 },
      lastAccessedAt: new Date(),
    },
  });

  return NextResponse.json({
    requiresPasscode: false,
    validPasscode: true,
    drawing: {
      title: share.drawing.title,
      drawingNumber: share.drawing.drawingNumber,
      scale: share.drawing.scale,
      paperSize: share.drawing.paperSize,
      currentRevisionNo: displayRevNo,
      isPinnedRevision: share.pinnedRevisionNo !== null,
      pinnedRevisionNo: share.pinnedRevisionNo,
      companyName: share.drawing.tenant.name,
      updatedAt: effectiveDate,
      cadData: targetCadData,
    },
  });
}
