import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { MembershipRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { mapMembershipRoleToTenantRole } from "@/lib/plans";

function isOwnerOrAdmin(role: MembershipRole): boolean {
  return role === "OWNER" || role === "ADMIN";
}

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !isOwnerOrAdmin(ctx.membershipRole)) {
    return createStealth404Response();
  }

  const memberships = await prisma.membership.findMany({
    where: {
      tenantId: ctx.tenant.id,
      status: { not: "REVOKED" },
    },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          displayName: true,
          lastLoginAt: true,
          isSuspended: true,
          isActive: true,
        },
      },
    },
    orderBy: [{ createdAt: "asc" }],
  });

  const seatLimit = Math.max(
    1,
    ctx.tenant.seatLimit || ctx.tenant.maxBillableSeats || 1
  );
  const activeSeatCount = memberships.filter(
    (m) => m.status === "ACTIVE" && m.user.isActive && !m.user.isSuspended
  ).length;

  return NextResponse.json({
    seatLimit,
    activeSeatCount,
    currentUserId: ctx.user.id,
    currentRole: ctx.membershipRole,
    members: memberships.map((m) => ({
      membershipId: m.id,
      userId: m.user.id,
      displayName: m.user.displayName,
      email: m.user.email,
      role: m.role,
      status: m.status,
      isSuspended: m.user.isSuspended || !m.user.isActive,
      lastLoginAt: m.user.lastLoginAt,
    })),
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !isOwnerOrAdmin(ctx.membershipRole)) {
    return createStealth404Response();
  }

  const body = (await request.json().catch(() => ({}))) as {
    displayName?: string;
    email?: string;
    role?: MembershipRole;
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
  if (ctx.membershipRole !== "OWNER" && role === "OWNER") {
    return NextResponse.json(
      { error: "OWNER権限の付与はOWNERのみ実行できます。" },
      { status: 403 }
    );
  }

  const activeSeatCount = await prisma.membership.count({
    where: {
      tenantId: ctx.tenant.id,
      status: "ACTIVE",
      user: { isActive: true, isSuspended: false },
    },
  });
  const seatLimit = Math.max(
    1,
    ctx.tenant.seatLimit || ctx.tenant.maxBillableSeats || 1
  );
  if (activeSeatCount >= seatLimit) {
    return NextResponse.json(
      {
        error: `プランの最大ユーザー数（${seatLimit}名）に達しています。不要なメンバーを削除するか、管理者へ上限変更をご依頼ください。`,
      },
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
          tenantId: ctx.tenant.id,
        },
      },
    });
    if (existingMbr && existingMbr.status === "ACTIVE") {
      return NextResponse.json(
        { error: "このメールアドレスは既にこのワークスペースへ登録されています。" },
        { status: 400 }
      );
    }
  }

  const created = await prisma.$transaction(async (tx) => {
    const targetUser =
      existingUser ||
      (await tx.user.create({
        data: {
          tenantId: ctx.tenant.id,
          email,
          displayName,
          tenantRole: mapMembershipRoleToTenantRole(role),
          preferredLanguage: ctx.tenant.defaultLanguage || "ja",
        },
      }));

    const membership = await tx.membership.upsert({
      where: {
        userId_tenantId: {
          userId: targetUser.id,
          tenantId: ctx.tenant.id,
        },
      },
      update: {
        role,
        status: "ACTIVE",
      },
      create: {
        userId: targetUser.id,
        tenantId: ctx.tenant.id,
        role,
        status: "ACTIVE",
      },
    });

    return { targetUser, membership };
  });

  return NextResponse.json({
    ok: true,
    member: {
      membershipId: created.membership.id,
      userId: created.targetUser.id,
      displayName: created.targetUser.displayName,
      email: created.targetUser.email,
      role: created.membership.role,
      status: created.membership.status,
      isSuspended: false,
      lastLoginAt: created.targetUser.lastLoginAt,
    },
  });
}
