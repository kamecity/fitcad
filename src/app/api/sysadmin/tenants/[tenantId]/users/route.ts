import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { MembershipRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { mapMembershipRoleToTenantRole } from "@/lib/plans";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ tenantId: string }> }
) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { tenantId } = await context.params;
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    displayName?: string;
    email?: string;
    role?: MembershipRole;
    allowOverLimit?: boolean;
  };

  const displayName = (body.displayName || "").trim().slice(0, 80);
  const email = (body.email || "").trim().toLowerCase();
  const role: MembershipRole =
    body.role === "OWNER" || body.role === "ADMIN" || body.role === "MEMBER"
      ? body.role
      : "MEMBER";

  if (!displayName) {
    return NextResponse.json(
      { error: "表示名を入力してください。" },
      { status: 400 }
    );
  }
  if (!email || !email.includes("@")) {
    return NextResponse.json(
      { error: "有効なGoogleメールアドレスを入力してください。" },
      { status: 400 }
    );
  }

  const existingUser = await prisma.user.findFirst({
    where: { email },
    orderBy: { createdAt: "asc" },
  });

  if (existingUser) {
    const existingMbr = await prisma.membership.findUnique({
      where: {
        userId_tenantId: {
          userId: existingUser.id,
          tenantId: tenant.id,
        },
      },
    });
    if (existingMbr && existingMbr.status === "ACTIVE") {
      return NextResponse.json(
        { error: "このメールアドレスは既に対象テナントへ所属しています。" },
        { status: 400 }
      );
    }
  }

  const activeSeats = await prisma.membership.count({
    where: {
      tenantId: tenant.id,
      status: "ACTIVE",
      user: { isActive: true, isSuspended: false },
    },
  });
  const seatLimit = Math.max(1, tenant.seatLimit || tenant.maxBillableSeats || 1);
  if (activeSeats >= seatLimit && !body.allowOverLimit) {
    return NextResponse.json(
      {
        error: `最大ユーザー数上限（${seatLimit}名）に達しています。上限超過を確認の上で追加してください。`,
        overLimit: true,
        activeSeats,
        seatLimit,
      },
      { status: 400 }
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const targetUser =
      existingUser ||
      (await tx.user.create({
        data: {
          tenantId: tenant.id,
          email,
          displayName,
          tenantRole: mapMembershipRoleToTenantRole(role),
          preferredLanguage: tenant.defaultLanguage || "ja",
        },
      }));

    const membership = await tx.membership.upsert({
      where: {
        userId_tenantId: {
          userId: targetUser.id,
          tenantId: tenant.id,
        },
      },
      update: {
        role,
        status: "ACTIVE",
      },
      create: {
        userId: targetUser.id,
        tenantId: tenant.id,
        role,
        status: "ACTIVE",
      },
    });

    return { targetUser, membership };
  });

  return NextResponse.json({
    ok: true,
    member: {
      membershipId: result.membership.id,
      userId: result.targetUser.id,
      displayName: result.targetUser.displayName,
      email: result.targetUser.email,
      role: result.membership.role,
      status: result.membership.status,
    },
  });
}
