import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { MembershipRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { generateInviteToken } from "@/lib/invitations";
import { resolveModelPublicOrigin } from "@/lib/model-set-helper";

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();
  if (
    ctx.appRole !== "admin" &&
    ctx.membershipRole !== "OWNER" &&
    ctx.membershipRole !== "ADMIN" &&
    !(ctx.planEntitlements.memberManageAllowed && ctx.appRole === "editor")
  ) {
    return createStealth404Response();
  }

  const origin = resolveModelPublicOrigin(request);
  const invitations = await prisma.invitation.findMany({
    where: { tenantId: ctx.tenant.id },
    include: { createdBy: { select: { displayName: true } } },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({
    invitations: invitations.map((inv) => ({
      id: inv.id,
      token: inv.token,
      inviteUrl: `${origin}/invite/${inv.token}`,
      email: inv.email,
      role: inv.role,
      maxUses: inv.maxUses,
      usedCount: inv.usedCount,
      expiresAt: inv.expiresAt,
      isActive: inv.isActive,
      createdByName: inv.createdBy.displayName,
      createdAt: inv.createdAt,
    })),
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();
  if (
    ctx.appRole !== "admin" &&
    ctx.membershipRole !== "OWNER" &&
    ctx.membershipRole !== "ADMIN" &&
    !(ctx.planEntitlements.memberManageAllowed && ctx.appRole === "editor")
  ) {
    return createStealth404Response();
  }
  if (!ctx.planEntitlements.memberManageAllowed) {
    return NextResponse.json(
      { error: "メンバーの追加と削除はベーシック以上のプランで利用できます。" },
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    email?: string;
    role?: MembershipRole;
    maxUses?: number;
    expiresInDays?: number;
  };

  const role: MembershipRole =
    body.role === "ADMIN" ? "ADMIN" : "MEMBER";
  const email =
    typeof body.email === "string" && body.email.trim()
      ? body.email.trim().toLowerCase()
      : null;
  const maxUses =
    typeof body.maxUses === "number" && body.maxUses >= 1
      ? Math.min(500, Math.floor(body.maxUses))
      : 10;
  const expiresInDays =
    typeof body.expiresInDays === "number" && body.expiresInDays > 0
      ? Math.min(365, Math.floor(body.expiresInDays))
      : 7;

  const expiresAt = new Date(Date.now() + expiresInDays * 86400 * 1000);
  const token = generateInviteToken();

  const created = await prisma.invitation.create({
    data: {
      tenantId: ctx.tenant.id,
      token,
      email,
      role,
      maxUses,
      expiresAt,
      isActive: true,
      createdById: ctx.user.id,
    },
  });

  const origin = resolveModelPublicOrigin(request);
  return NextResponse.json({
    ok: true,
    invitation: {
      id: created.id,
      token: created.token,
      inviteUrl: `${origin}/invite/${created.token}`,
      email: created.email,
      role: created.role,
      maxUses: created.maxUses,
      usedCount: created.usedCount,
      expiresAt: created.expiresAt,
      isActive: created.isActive,
    },
  });
}
