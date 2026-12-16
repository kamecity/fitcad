import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { hasCadLicenseRole } from "@/lib/quota";
import { createStealth404Response } from "@/lib/stealth-404";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ shareId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }

  const { shareId } = await context.params;
  const link = await prisma.shareLink.findFirst({
    where: {
      id: shareId,
      drawing: { tenantId: ctx.tenant.id, deletedAt: null },
    },
  });
  if (!link) return createStealth404Response();

  const body = (await request.json()) as { isActive?: boolean };
  const updated = await prisma.shareLink.update({
    where: { id: link.id },
    data: {
      isActive: body.isActive ?? !link.isActive,
    },
  });

  return NextResponse.json({ ok: true, isActive: updated.isActive });
}
