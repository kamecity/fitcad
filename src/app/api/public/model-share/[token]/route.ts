import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createStealth404Response } from "@/lib/stealth-404";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  attachGuestCookie,
  findGuestDeviceByToken,
  getOrCreateGuestDevice,
  GUEST_COOKIE_NAME,
} from "@/lib/guest-device";
import {
  loadModelDrawingsForSet,
  normalizeStringArray,
  serializeModelComment,
} from "@/lib/model-set-helper";
import { evaluateShareAccessState } from "@/lib/share-policy";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const modelSet = await prisma.modelSet.findUnique({
    where: { shareToken: token },
    include: {
      tenant: { select: { isActive: true, name: true } },
      comments: {
        include: { replies: { orderBy: { createdAt: "asc" } } },
        orderBy: { pinNo: "asc" },
      },
    },
  });

  if (
    !modelSet ||
    !modelSet.shareActive ||
    modelSet.deletedAt !== null ||
    !modelSet.tenant.isActive
  ) {
    return createStealth404Response();
  }

  const ctx = await getAuthenticatedContext();
  const accessState = evaluateShareAccessState({
    isActive: modelSet.shareActive,
    expiresAt: modelSet.shareExpiresAt,
    guestExpiresAt: modelSet.shareGuestExpiresAt,
    createdAt: modelSet.createdAt,
    isAuthenticated: Boolean(ctx),
  });
  if (accessState === "not_found") {
    return createStealth404Response();
  }
  if (accessState !== "active") {
    return NextResponse.json(
      {
        expired: true,
        canExtendWithFreeAccount: accessState === "guest_expired_can_extend",
      },
      { status: 410 }
    );
  }

  const drawings = await loadModelDrawingsForSet(modelSet.tenantId, modelSet);
  const existingGuestToken = request.cookies.get(GUEST_COOKIE_NAME)?.value;
  let guest = await findGuestDeviceByToken(existingGuestToken);
  let issuedNewCookie = false;
  if (!ctx) {
    if (!guest) {
      guest = await getOrCreateGuestDevice(existingGuestToken);
      issuedNewCookie = true;
    }
    await prisma.guestSharedModel.upsert({
      where: {
        guestDeviceId_modelSetId: {
          guestDeviceId: guest.id,
          modelSetId: modelSet.id,
        },
      },
      update: {
        shareToken: token,
        lastViewedAt: new Date(),
      },
      create: {
        guestDeviceId: guest.id,
        modelSetId: modelSet.id,
        shareToken: token,
        lastViewedAt: new Date(),
      },
    });
  }

  const authLabel = ctx ? ctx.commentAuthorName : "";

  const res = NextResponse.json({
    modelSet: {
      id: modelSet.id,
      name: modelSet.name,
      tenantName: modelSet.tenant.name,
      excludedDrawingIds: normalizeStringArray(modelSet.excludedDrawingIdsJson),
      isProtected: modelSet.isProtected,
      allowComments: modelSet.allowComments,
      shareExpiresAt: modelSet.shareExpiresAt,
      shareGuestExpiresAt: modelSet.shareGuestExpiresAt,
      updatedAt: modelSet.updatedAt,
    },
    shareControls: {
      disableDownload: modelSet.shareDisableDownload,
      disableCopy: modelSet.shareDisableCopy,
      disableReshare: modelSet.shareDisableReshare,
      expiresAt: modelSet.shareExpiresAt,
      guestExpiresAt: modelSet.shareGuestExpiresAt,
    },
    drawings,
    comments: modelSet.comments.map(serializeModelComment),
    isAuthenticated: Boolean(ctx),
    authenticatedAuthorLabel: ctx ? ctx.commentAuthorName : null,
    guestDisplayName: authLabel || guest?.displayName || "",
    guestRawName: guest?.displayName || "",
    guestTitle: guest?.guestTitle || "",
  });
  if (issuedNewCookie && guest) {
    attachGuestCookie(res, guest.token);
  }
  return res;
}
