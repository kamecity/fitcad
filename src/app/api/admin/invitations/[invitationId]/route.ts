import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ invitationId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();
  if (
    ctx.tenant.tenantType !== "CORPORATE" ||
    (ctx.membershipRole !== "OWNER" && ctx.membershipRole !== "ADMIN")
  ) {
    return createStealth404Response();
  }

  const { invitationId } = await context.params;
  const inv = await prisma.invitation.findFirst({
    where: { id: invitationId, tenantId: ctx.tenant.id },
  });
  if (!inv) return createStealth404Response();

  await prisma.invitation.update({
    where: { id: inv.id },
    data: { isActive: false },
  });

  return NextResponse.json({ ok: true });
}
