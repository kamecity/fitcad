import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { MembershipRole } from "@prisma/client";

export async function validateActiveInvitation(token: string) {
  if (!token || token.length < 12 || token.length > 128) return null;
  const inv = await prisma.invitation.findUnique({
    where: { token },
    include: {
      tenant: {
        select: {
          id: true,
          name: true,
          tenantCode: true,
          tenantNumber: true,
          tenantType: true,
          planCode: true,
          planType: true,
          seatLimit: true,
          maxBillableSeats: true,
          isActive: true,
        },
      },
    },
  });
  if (!inv || !inv.isActive || !inv.tenant.isActive) return null;
  if (inv.expiresAt && inv.expiresAt.getTime() < Date.now()) return null;
  if (inv.maxUses > 0 && inv.usedCount >= inv.maxUses) return null;
  return inv;
}

export async function acceptInvitationForUser(
  token: string,
  user: { id: string; email: string }
): Promise<
  | {
      ok: true;
      tenantId: string;
      tenantCode: string;
      tenantName: string;
      role: MembershipRole;
    }
  | { ok: false; error: string; status: number }
> {
  const inv = await validateActiveInvitation(token);
  if (!inv) {
    return {
      ok: false,
      error: "招待リンクが無効または期限切れです。",
      status: 404,
    };
  }

  if (inv.email && inv.email.toLowerCase() !== user.email.toLowerCase()) {
    return {
      ok: false,
      error: `この招待リンクは指定メールアドレス（${inv.email}）専用です。`,
      status: 403,
    };
  }

  const existing = await prisma.membership.findUnique({
    where: {
      userId_tenantId: {
        userId: user.id,
        tenantId: inv.tenantId,
      },
    },
  });

  if (existing && existing.status === "ACTIVE") {
    return {
      ok: true,
      tenantId: inv.tenant.id,
      tenantCode: inv.tenant.tenantCode,
      tenantName: inv.tenant.name,
      role: existing.role,
    };
  }

  // Enforce corporate seatLimit
  const activeSeats = await prisma.membership.count({
    where: {
      tenantId: inv.tenantId,
      status: "ACTIVE",
      user: { isActive: true, isSuspended: false },
    },
  });
  const seatLimit = Math.max(
    1,
    inv.tenant.seatLimit || inv.tenant.maxBillableSeats || 1
  );
  if (activeSeats >= seatLimit) {
    return {
      ok: false,
      error: `参加先テナントのシート上限（${seatLimit}名）に達しています。法人管理者にシート追加を依頼してください。`,
      status: 400,
    };
  }

  const membership = await prisma.$transaction(async (tx) => {
    const freshInv = await tx.invitation.findUnique({ where: { id: inv.id } });
    if (
      !freshInv ||
      !freshInv.isActive ||
      (freshInv.maxUses > 0 && freshInv.usedCount >= freshInv.maxUses)
    ) {
      throw new Error("INVITE_EXHAUSTED");
    }
    await tx.invitation.update({
      where: { id: inv.id },
      data: { usedCount: { increment: 1 } },
    });
    return tx.membership.upsert({
      where: {
        userId_tenantId: {
          userId: user.id,
          tenantId: inv.tenantId,
        },
      },
      update: {
        status: "ACTIVE",
        role: inv.role,
      },
      create: {
        userId: user.id,
        tenantId: inv.tenantId,
        role: inv.role,
        status: "ACTIVE",
      },
    });
  });

  return {
    ok: true,
    tenantId: inv.tenant.id,
    tenantCode: inv.tenant.tenantCode,
    tenantName: inv.tenant.name,
    role: membership.role,
  };
}

export function generateInviteToken(): string {
  return crypto.randomBytes(20).toString("base64url");
}
