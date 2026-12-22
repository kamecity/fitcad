import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createStealth404Response } from "@/lib/stealth-404";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { findGuestDeviceByToken, GUEST_COOKIE_NAME } from "@/lib/guest-device";
import {
  loadModelDrawingsForSet,
  normalizeStringArray,
  serializeModelComment,
} from "@/lib/model-set-helper";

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
    !modelSet.tenant.isActive ||
    (modelSet.shareExpiresAt && modelSet.shareExpiresAt.getTime() < Date.now())
  ) {
    return createStealth404Response();
  }

  const drawings = await loadModelDrawingsForSet(modelSet.tenantId, modelSet);
  const ctx = await getAuthenticatedContext();
  const guestToken = request.cookies.get(GUEST_COOKIE_NAME)?.value;
  const guest = await findGuestDeviceByToken(guestToken);
  const authLabel = ctx ? ctx.commentAuthorName : "";

  return NextResponse.json({
    modelSet: {
      id: modelSet.id,
      name: modelSet.name,
      tenantName: modelSet.tenant.name,
      excludedDrawingIds: normalizeStringArray(modelSet.excludedDrawingIdsJson),
      isProtected: modelSet.isProtected,
      allowComments: modelSet.allowComments,
      shareExpiresAt: modelSet.shareExpiresAt,
      updatedAt: modelSet.updatedAt,
    },
    drawings,
    comments: modelSet.comments.map(serializeModelComment),
    isAuthenticated: Boolean(ctx),
    authenticatedAuthorLabel: ctx ? ctx.commentAuthorName : null,
    guestDisplayName: authLabel || guest?.displayName || "",
    guestRawName: guest?.displayName || "",
    guestTitle: guest?.guestTitle || "",
  });
}
