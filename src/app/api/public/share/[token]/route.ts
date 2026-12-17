import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createStealth404Response } from "@/lib/stealth-404";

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
        include: { tenant: { select: { isActive: true, name: true } } },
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
  let targetCadData = share.drawing.cadData;
  let displayRevNo = share.drawing.currentRevisionNo;
  if (share.pinnedRevisionNo !== null) {
    const rev = await prisma.drawingRevision.findUnique({
      where: {
        drawingId_revisionNo: {
          drawingId: share.drawingId,
          revisionNo: share.pinnedRevisionNo,
        },
      },
    });
    if (rev) {
      targetCadData = rev.cadData;
      displayRevNo = rev.revisionNo;
    }
  }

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
      updatedAt: share.drawing.updatedAt,
      cadData: targetCadData,
    },
  });
}
