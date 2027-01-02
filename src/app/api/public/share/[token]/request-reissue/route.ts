import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createStealth404Response } from "@/lib/stealth-404";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const share = await prisma.shareLink.findUnique({
    where: { token },
    select: {
      id: true,
      isActive: true,
      drawing: {
        select: { deletedAt: true, tenant: { select: { isActive: true } } },
      },
    },
  });
  if (
    !share ||
    !share.isActive ||
    !share.drawing ||
    share.drawing.deletedAt !== null ||
    !share.drawing.tenant.isActive
  ) {
    return createStealth404Response();
  }

  await prisma.shareLink.update({
    where: { id: share.id },
    data: {
      reissueRequestedAt: new Date(),
      reissueRequestCount: { increment: 1 },
    },
  });

  return NextResponse.json({ ok: true });
}
