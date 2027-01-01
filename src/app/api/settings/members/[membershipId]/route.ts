import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { MembershipRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { mapMembershipRoleToTenantRole } from "@/lib/plans";
import { appendTenantAuditLog, type AppMemberRole } from "@/lib/plan-entitlements";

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
  return ctx.planEntitlements.memberManageAllowed && ctx.appRole === "editor";
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ membershipId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !canManageMembers(ctx)) {
    return createStealth404Response();
  }
  if (!ctx.planEntitlements.memberManageAllowed) {
    return NextResponse.json(
      { error: "メンバー管理はベーシック以上のプランで利用できます。" },
      { status: 403 }
    );
  }

  const { membershipId } = await context.params;
  const target = await prisma.membership.findFirst({
    where: { id: membershipId, tenantId: ctx.tenant.id },
    include: { user: { select: { id: true, tenantId: true } } },
  });
  if (!target || target.status === "REVOKED") {
    return createStealth404Response();
  }

  const body = (await request.json().catch(() => ({}))) as {
    role?: MembershipRole;
  };
  if (
    body.role !== "OWNER" &&
    body.role !== "ADMIN" &&
    body.role !== "MEMBER"
  ) {
    return NextResponse.json(
      { error: "有効なロールを指定してください。" },
      { status: 400 }
    );
  }

  if (
    ctx.membershipRole !== "OWNER" &&
    (target.role === "OWNER" || body.role === "OWNER")
  ) {
    return NextResponse.json(
      { error: "OWNER権限の変更はOWNERのみ実行できます。" },
      { status: 403 }
    );
  }

  if (target.role === "OWNER" && body.role !== "OWNER") {
    const activeOwnerCount = await prisma.membership.count({
      where: {
        tenantId: ctx.tenant.id,
        role: "OWNER",
        status: "ACTIVE",
      },
    });
    if (activeOwnerCount <= 1) {
      return NextResponse.json(
        { error: "最後のOWNERを降格することはできません。" },
        { status: 400 }
      );
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.membership.update({
      where: { id: target.id },
      data: { role: body.role },
    });
    if (target.user.tenantId === ctx.tenant.id && body.role) {
      await tx.user.update({
        where: { id: target.user.id },
        data: { tenantRole: mapMembershipRoleToTenantRole(body.role) },
      });
    }
    return next;
  });

  return NextResponse.json({
    ok: true,
    membership: {
      id: updated.id,
      role: updated.role,
    },
  });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ membershipId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !canManageMembers(ctx)) {
    return createStealth404Response();
  }
  if (!ctx.planEntitlements.memberManageAllowed) {
    return NextResponse.json(
      { error: "メンバーの追加と削除はベーシック以上のプランで利用できます。" },
      { status: 403 }
    );
  }

  const { membershipId } = await context.params;
  const target = await prisma.membership.findFirst({
    where: { id: membershipId, tenantId: ctx.tenant.id },
  });
  if (!target || target.status === "REVOKED") {
    return createStealth404Response();
  }

  if (target.userId === ctx.user.id && target.role === "OWNER") {
    return NextResponse.json(
      { error: "OWNER自身を削除することはできません。" },
      { status: 400 }
    );
  }

  if (ctx.membershipRole !== "OWNER" && target.role === "OWNER") {
    return NextResponse.json(
      { error: "OWNERの削除はOWNERのみ実行できます。" },
      { status: 403 }
    );
  }

  if (target.role === "OWNER" && target.status === "ACTIVE") {
    const activeOwnerCount = await prisma.membership.count({
      where: {
        tenantId: ctx.tenant.id,
        role: "OWNER",
        status: "ACTIVE",
      },
    });
    if (activeOwnerCount <= 1) {
      return NextResponse.json(
        { error: "最後のOWNERを削除することはできません。" },
        { status: 400 }
      );
    }
  }

  await prisma.membership.update({
    where: { id: target.id },
    data: { status: "REVOKED" },
  });

  await appendTenantAuditLog(ctx.tenant.id, {
    actorUserId: ctx.user.id,
    actorEmail: ctx.user.email,
    actorName: ctx.user.displayName,
    action: "MEMBER_REMOVE",
    targetType: "user",
    targetId: target.userId,
    summary: `メンバー（ID:${target.userId}）をワークスペースから削除`,
  });

  return NextResponse.json({ ok: true });
}
