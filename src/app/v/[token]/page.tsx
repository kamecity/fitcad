import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PublicQrViewerClient } from "./PublicQrViewerClient";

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
        include: { tenant: { select: { isActive: true, name: true } } },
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

  let targetCadData = share.drawing.cadData as Record<string, unknown>;
  let displayRevNo = share.drawing.currentRevisionNo;

  if (!share.passcodeHash && share.pinnedRevisionNo !== null) {
    const rev = await prisma.drawingRevision.findUnique({
      where: {
        drawingId_revisionNo: {
          drawingId: share.drawingId,
          revisionNo: share.pinnedRevisionNo,
        },
      },
    });
    if (rev) {
      targetCadData = rev.cadData as Record<string, unknown>;
      displayRevNo = rev.revisionNo;
    }
  }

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
