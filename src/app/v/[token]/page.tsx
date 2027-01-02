import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  applyDynamicFrameMetadata,
  type CadDocument,
  type PaperSize,
} from "@/lib/cad/types";
import { readRevisionPayload } from "@/lib/revision-storage";
import { evaluateShareAccessState } from "@/lib/share-policy";
import { ExpiredShareView } from "@/components/ExpiredShareView";
import { PublicQrViewerClient } from "./PublicQrViewerClient";

export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default async function PublicShareViewerPage(context: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ commentId?: string }>;
}) {
  const [{ token }, sp] = await Promise.all([
    context.params,
    context.searchParams,
  ]);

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

  // 存在しない・手動停止・削除済図面・非アクティブワークスペースは 0バイト 404
  if (
    !share ||
    !share.isActive ||
    !share.drawing ||
    share.drawing.deletedAt !== null ||
    !share.drawing.tenant.isActive
  ) {
    notFound();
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
    notFound();
  }
  if (accessState !== "active") {
    return (
      <ExpiredShareView
        resourceType="drawing"
        token={token}
        canExtendWithFreeAccount={accessState === "guest_expired_can_extend"}
        returnPath={`/v/${token}`}
      />
    );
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
      initialFocusCommentId={
        typeof sp.commentId === "string" ? sp.commentId : undefined
      }
      initialShareControls={{
        disableDownload: share.disableDownload,
        disableCopy: share.disableCopy,
        disableReshare: share.disableReshare,
        expiresAt: share.expiresAt ? share.expiresAt.toISOString() : null,
        guestExpiresAt: share.guestExpiresAt
          ? share.guestExpiresAt.toISOString()
          : null,
      }}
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
