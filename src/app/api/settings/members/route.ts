import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { MembershipRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { mapMembershipRoleToTenantRole } from "@/lib/plans";
import {
  appendTenantAuditLog,
  isAppMemberRole,
  mergePlanControlIntoFeatureFlags,
  resolveEffectiveAppRole,
  type AppMemberRole,
} from "@/lib/plan-entitlements";

function canManageMembers(ctx: {
  membershipRole: MembershipRole;
  appRole: AppMemberRole;
  planEntitlements: { memberManageAllowed: boolean };
}): boolean {
  if (
    ctx.membershipRole === "OWNER" ||
    ctx.membershipRole === "ADMIN" ||
    ctx.appRole === "admin"
  ) {
    return true;
  }
  // Basic以上では編集ユーザーによるメンバー追加・削除を許可
  return ctx.planEntitlements.memberManageAllowed && ctx.appRole === "editor";
}

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !canManageMembers(ctx)) {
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
          tenantRole: true,
        },
      },
    },
    orderBy: [{ createdAt: "asc" }],
  });

  const ent = ctx.planEntitlements;
  const seatLimit = ent.isUnlimitedOverride
    ? 999999
    : ent.spec.fixedEditorSeats
      ? 1
      : Math.max(1, ent.config.editorSeats || ctx.tenant.seatLimit || 1);
  const memberRows = memberships.map((m) => ({
    membershipId: m.id,
    userId: m.user.id,
    displayName: m.user.displayName,
    email: m.user.email,
    role: m.role,
    appRole: resolveEffectiveAppRole(ctx.tenant, {
      id: m.user.id,
      tenantRole: m.user.tenantRole,
    }),
    status: m.status,
    isSuspended: m.user.isSuspended || !m.user.isActive,
    lastLoginAt: m.user.lastLoginAt,
  }));

  const activeSeatCount = memberRows.filter(
    (m) => m.status === "ACTIVE" && !m.isSuspended && m.appRole === "editor"
  ).length;

  return NextResponse.json({
    seatLimit,
    activeSeatCount,
    memberManageAllowed: ent.memberManageAllowed,
    viewerAllowed: ent.viewerAllowed,
    adminOnlyMax: ent.adminOnlyMax,
    currentUserId: ctx.user.id,
    currentRole: ctx.membershipRole,
    members: memberRows,
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !canManageMembers(ctx)) {
    return createStealth404Response();
  }

  const ent = ctx.planEntitlements;
  if (!ent.memberManageAllowed) {
    return NextResponse.json(
      {
        error: "メンバーの追加と削除はベーシック以上のプランで利用できます。",
        code: "PLAN_MEMBER_MANAGE_RESTRICTED",
      },
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    displayName?: string;
    email?: string;
    role?: MembershipRole;
    appRole?: AppMemberRole;
  };

  const displayName = (body.displayName || "").trim().slice(0, 80);
  const email = (body.email || "").trim().toLowerCase();
  const role: MembershipRole =
    body.role === "OWNER" || body.role === "ADMIN" || body.role === "MEMBER"
      ? body.role
      : "MEMBER";
  const appRole: AppMemberRole = isAppMemberRole(body.appRole)
    ? body.appRole
    : "editor";

  if (!displayName) {
    return NextResponse.json(
      { error: "表示名を入力してください。" },
      { status: 400 }
    );
  }
  if (!email || !email.includes("@")) {
    return NextResponse.json(
      { error: "有効なメールアドレスを入力してください。" },
      { status: 400 }
    );
  }
  if (ctx.membershipRole !== "OWNER" && ctx.appRole !== "admin" && role === "OWNER") {
    return NextResponse.json(
      { error: "OWNER権限の付与はOWNERのみ実行できます。" },
      { status: 403 }
    );
  }
  if (appRole === "viewer" && !ent.viewerAllowed) {
    return NextResponse.json(
      { error: "閲覧ユーザーはベーシック以上のプランで利用できます。" },
      { status: 403 }
    );
  }
  if (appRole === "admin") {
    if (ent.adminOnlyMax === 0) {
      return NextResponse.json(
        { error: "管理専用ユーザーはチーム以上のプランで利用できます。" },
        { status: 403 }
      );
    }
    if (ent.adminOnlyMax !== null) {
      const activeMembers = await prisma.membership.findMany({
        where: { tenantId: ctx.tenant.id, status: "ACTIVE" },
        include: { user: { select: { id: true, tenantRole: true } } },
      });
      const adminCount = activeMembers.filter(
        (m) =>
          resolveEffectiveAppRole(ctx.tenant, {
            id: m.user.id,
            tenantRole: m.user.tenantRole,
          }) === "admin"
      ).length;
      if (adminCount >= ent.adminOnlyMax) {
        return NextResponse.json(
          { error: `管理専用ユーザーは最大${ent.adminOnlyMax}名までです。` },
          { status: 400 }
        );
      }
    }
  }

  // 編集シート上限チェック（閲覧ユーザー・管理専用ユーザーは編集シート枠を消費しない）
  if (appRole === "editor" && !ent.isUnlimitedOverride) {
    const activeMembers = await prisma.membership.findMany({
      where: {
        tenantId: ctx.tenant.id,
        status: "ACTIVE",
        user: { isActive: true, isSuspended: false },
      },
      include: { user: { select: { id: true, tenantRole: true } } },
    });
    const activeEditorCount = activeMembers.filter(
      (m) =>
        resolveEffectiveAppRole(ctx.tenant, {
          id: m.user.id,
          tenantRole: m.user.tenantRole,
        }) === "editor"
    ).length;
    const seatLimit = ent.spec.fixedEditorSeats
      ? 1
      : Math.max(1, ent.config.editorSeats || ctx.tenant.seatLimit || 1);
    if (activeEditorCount >= seatLimit) {
      return NextResponse.json(
        {
          error: `編集ユーザーの上限（${seatLimit}名）に達しています。不要なメンバーを削除するか、管理者へ上限変更をご依頼ください。`,
        },
        { status: 400 }
      );
    }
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
          tenantRole:
            appRole === "admin"
              ? "ADMIN_ONLY"
              : mapMembershipRoleToTenantRole(role),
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

    const freshTenant = await tx.tenant.findUniqueOrThrow({
      where: { id: ctx.tenant.id },
      select: { featureFlags: true },
    });
    const nextMemberFileQuotas = { ...ent.config.memberFileQuotas };
    if (
      ent.perUserQuotaAllowed &&
      ent.config.defaultMemberFileLimit !== null &&
      nextMemberFileQuotas[targetUser.id] === undefined
    ) {
      nextMemberFileQuotas[targetUser.id] = ent.config.defaultMemberFileLimit;
    }
    const nextFlags = mergePlanControlIntoFeatureFlags(freshTenant.featureFlags, {
      memberRoles: {
        ...ent.config.memberRoles,
        [targetUser.id]: appRole,
      },
      memberFileQuotas: nextMemberFileQuotas,
    });
    await tx.tenant.update({
      where: { id: ctx.tenant.id },
      data: { featureFlags: nextFlags as object },
    });

    return { targetUser, membership };
  });

  await appendTenantAuditLog(ctx.tenant.id, {
    actorUserId: ctx.user.id,
    actorEmail: ctx.user.email,
    actorName: ctx.user.displayName,
    action: "MEMBER_ADD",
    targetType: "user",
    targetId: created.targetUser.id,
    summary: `メンバー「${created.targetUser.displayName}（${created.targetUser.email}）」を追加（区分:${appRole}）`,
  });

  return NextResponse.json({
    ok: true,
    member: {
      membershipId: created.membership.id,
      userId: created.targetUser.id,
      displayName: created.targetUser.displayName,
      email: created.targetUser.email,
      role: created.membership.role,
      appRole,
      status: created.membership.status,
      isSuspended: false,
      lastLoginAt: created.targetUser.lastLoginAt,
    },
  });
}
