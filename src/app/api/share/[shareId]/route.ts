import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { resolveAuthenticatedDrawingAccess } from "@/lib/drawing-access";
import { createStealth404Response } from "@/lib/stealth-404";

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
    select: {
      id: true,
      drawingId: true,
      isActive: true,
      allowComments: true,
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
  };
  const updated = await prisma.shareLink.update({
    where: { id: link.id },
    data: {
      isActive:
        typeof body.isActive === "boolean" ? body.isActive : link.isActive,
      allowComments:
        typeof body.allowComments === "boolean"
          ? body.allowComments
          : link.allowComments,
    },
  });

  return NextResponse.json({
    ok: true,
    isActive: updated.isActive,
    allowComments: updated.allowComments,
  });
}
