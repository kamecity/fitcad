import type { Viewport } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import {
  applyDynamicFrameMetadata,
  type CadDocument,
  type PaperSize,
} from "@/lib/cad/types";
import { PublicQrViewerClient } from "./PublicQrViewerClient";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default async function PublicShareViewerPage(context: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await context.params;

  const share = await prisma.shareLink.findFirst({
    where: {
      token,
      isActive: true,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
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

  // 無効トークン・有効期限切れ・削除済図面は、ログイン画面やHTMLエラーを出さず 0バイト 404 を返す
  if (
    !share ||
    !share.drawing ||
    share.drawing.deletedAt !== null ||
    !share.drawing.tenant.isActive
  ) {
    notFound();
  }

  let rawCadData = share.drawing.cadData as unknown as CadDocument;
  let displayRevNo = share.drawing.currentRevisionNo;
  let effectiveDate: Date = share.drawing.updatedAt;
  let effectiveAuthor = share.drawing.createdBy?.displayName || "";

  if (!share.passcodeHash && share.pinnedRevisionNo !== null) {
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
  }) as unknown as Record<string, unknown>;

  if (!share.passcodeHash) {
    await prisma.shareLink.update({
      where: { id: share.id },
      data: {
        accessCount: { increment: 1 },
        lastAccessedAt: new Date(),
      },
    });
  }

  return (
    <PublicQrViewerClient
      token={token}
      requiresPasscode={Boolean(share.passcodeHash)}
      initialDrawing={
        share.passcodeHash
          ? null
          : {
              title: share.drawing.title,
              drawingNumber: share.drawing.drawingNumber,
              scale: share.drawing.scale,
              paperSize: share.drawing.paperSize,
              currentRevisionNo: displayRevNo,
              isPinnedRevision: share.pinnedRevisionNo !== null,
              pinnedRevisionNo: share.pinnedRevisionNo,
              companyName: share.drawing.tenant.name,
              cadData: targetCadData,
            }
      }
    />
  );
}
