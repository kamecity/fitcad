import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { resolveAuthenticatedDrawingAccess } from "@/lib/drawing-access";
import { createStealth404Response } from "@/lib/stealth-404";
import type { CadDocument } from "@/lib/cad/types";
import { createDrawingRevisionRecord } from "@/lib/cad/revisions";
import {
  readTenantExternalSharePolicy,
  resolveEffectiveShareSettings,
} from "@/lib/share-policy";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ shareId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { shareId } = await context.params;
  const link = await prisma.shareLink.findFirst({
    where: {
      id: shareId,
      drawing: { deletedAt: null },
    },
    include: {
      drawing: {
        select: {
          id: true,
          tenantId: true,
          cadData: true,
          drawingViewsJson: true,
        },
      },
    },
  });
  if (!link) return createStealth404Response();

  const accessInfo = await resolveAuthenticatedDrawingAccess(
    link.drawingId,
    ctx.user
  );
  if (!accessInfo || !accessInfo.access.canEditCad) {
    return createStealth404Response();
  }

  const body = (await request.json().catch(() => ({}))) as {
    isActive?: boolean;
    allowComments?: boolean;
    disableDownload?: boolean;
    disableCopy?: boolean;
    disableReshare?: boolean;
    expiresInDays?: number | null;
    extendFromNow?: boolean;
  };

  const policy = readTenantExternalSharePolicy(
    ctx.tenant.featureFlags,
    ctx.planEntitlements
  );

  const shouldReissueExpiry =
    Boolean(body.extendFromNow) || typeof body.expiresInDays === "number";

  const effective = resolveEffectiveShareSettings({
    requested: {
      disableDownload:
        typeof body.disableDownload === "boolean"
          ? body.disableDownload
          : link.disableDownload,
      disableCopy:
        typeof body.disableCopy === "boolean"
          ? body.disableCopy
          : link.disableCopy,
      disableReshare:
        typeof body.disableReshare === "boolean"
          ? body.disableReshare
          : link.disableReshare,
      expiresInDays:
        typeof body.expiresInDays === "number" ? body.expiresInDays : null,
    },
    policy,
    entitlements: ctx.planEntitlements,
  });

  if (shouldReissueExpiry || (body.isActive === true && !link.isActive)) {
    await createDrawingRevisionRecord({
      tenantId: ctx.tenant.id,
      drawingId: link.drawing.id,
      createdById: ctx.user.id,
      kind: "MILESTONE",
      triggerType: "BEFORE_SHARE",
      label: "共有更新前",
      comment: "外部共有リンク更新前の節目保存",
      isProtected: false,
      cadData: link.drawing.cadData as unknown as CadDocument,
      drawingViewsJson: link.drawing.drawingViewsJson,
      entitlements: ctx.planEntitlements,
    }).catch(() => {});
  }

  const updated = await prisma.shareLink.update({
    where: { id: link.id },
    data: {
      isActive:
        typeof body.isActive === "boolean" ? body.isActive : link.isActive,
      allowComments:
        typeof body.allowComments === "boolean"
          ? body.allowComments
          : link.allowComments,
      disableDownload: effective.disableDownload,
      disableCopy: effective.disableCopy,
      disableReshare: effective.disableReshare,
      ...(shouldReissueExpiry
        ? {
            expiresAt: effective.expiresAt,
            guestExpiresAt: effective.guestExpiresAt,
            reissueRequestedAt: null,
          }
        : {}),
    },
  });

  return NextResponse.json({
    ok: true,
    isActive: updated.isActive,
    allowComments: updated.allowComments,
    disableDownload: updated.disableDownload,
    disableCopy: updated.disableCopy,
    disableReshare: updated.disableReshare,
    expiresAt: updated.expiresAt,
    guestExpiresAt: updated.guestExpiresAt,
  });
}
