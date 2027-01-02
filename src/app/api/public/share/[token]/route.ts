import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createStealth404Response } from "@/lib/stealth-404";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  applyDynamicFrameMetadata,
  type CadDocument,
  type PaperSize,
} from "@/lib/cad/types";
import { readRevisionPayload } from "@/lib/revision-storage";
import { evaluateShareAccessState } from "@/lib/share-policy";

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
          project: { select: { name: true } },
          tenant: {
            select: { isActive: true, name: true },
          },
        },
      },
    },
  });

  // 無効・手動停止・削除済トークンはステルス0バイト404応答
  if (
    !share ||
    !share.isActive ||
    !share.drawing ||
    share.drawing.deletedAt !== null ||
    !share.drawing.tenant.isActive
  ) {
    return createStealth404Response();
  }

  const ctx = await getAuthenticatedContext();
  const accessState = evaluateShareAccessState({
    isActive: share.isActive,
    expiresAt: share.expiresAt,
    guestExpiresAt: share.guestExpiresAt,
    createdAt: share.createdAt,
    isAuthenticated: Boolean(ctx),
  });
  if (accessState === "not_found") {
    return createStealth404Response();
  }
  if (accessState !== "active") {
    // 機密情報（図面名・会社名・本体データ）を一切返さない最小レスポンス
    return NextResponse.json(
      {
        expired: true,
        canExtendWithFreeAccount: accessState === "guest_expired_can_extend",
      },
      { status: 410 }
    );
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

  // 版固定QRの場合は該当リビジョン（gzip圧縮含む）を展開して参照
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
      const payload = await readRevisionPayload(rev);
      if (payload?.cadData) {
        rawCadData = payload.cadData;
      }
      displayRevNo = rev.revisionNo;
      effectiveDate = rev.createdAt;
      effectiveAuthor = rev.createdBy?.displayName || effectiveAuthor;
    }
  }

  const targetCadData = applyDynamicFrameMetadata(rawCadData, {
    fileName: share.drawing.title,
    drawingTitle: share.drawing.drawingTitle,
    drawingNumber: share.drawing.drawingNumber,
    scale: share.drawing.scale,
    paperSize: (share.drawing.paperSize as PaperSize) || "A3",
    companyName: share.drawing.tenant.name,
    projectName: share.drawing.project?.name || "作業用",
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
    shareControls: {
      disableDownload: share.disableDownload,
      disableCopy: share.disableCopy,
      disableReshare: share.disableReshare,
      expiresAt: share.expiresAt,
      guestExpiresAt: share.guestExpiresAt,
    },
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
