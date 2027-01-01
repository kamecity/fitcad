import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { MembershipRole, MembershipStatus, TenantRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  appendTenantAuditLog,
  isAppMemberRole,
  mergePlanControlIntoFeatureFlags,
  resolveEffectiveAppRole,
  type AppMemberRole,
} from "@/lib/plan-entitlements";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ membershipId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();
  if (
    ctx.appRole !== "admin" &&
    ctx.membershipRole !== "OWNER" &&
    ctx.membershipRole !== "ADMIN"
  ) {
    return createStealth404Response();
  }

  const { membershipId } = await context.params;
  const target = await prisma.membership.findFirst({
    where: { id: membershipId, tenantId: ctx.tenant.id },
    include: {
      user: {
        select: { id: true, email: true, displayName: true, tenantRole: true, tenantId: true },
      },
    },
  });
  if (!target) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    role?: MembershipRole;
    appRole?: AppMemberRole;
    allocatedMaxFiles?: number | null;
    status?: MembershipStatus;
  };

  const ent = ctx.planEntitlements;

  // ADMIN cannot modify OWNER or promote someone to OWNER
  if (
    ctx.membershipRole !== "OWNER" &&
    ctx.appRole !== "admin" &&
    (target.role === "OWNER" || body.role === "OWNER")
  ) {
    return NextResponse.json(
      { error: "OWNER権限の変更はOWNERのみ実行できます。" },
      { status: 403 }
    );
  }

  // Prevent revoking or demoting the last active OWNER
  if (
    target.role === "OWNER" &&
    target.status === "ACTIVE" &&
    ((body.role && body.role !== "OWNER") ||
      (body.status && body.status !== "ACTIVE"))
  ) {
    const activeOwnerCount = await prisma.membership.count({
      where: {
        tenantId: ctx.tenant.id,
        role: "OWNER",
        status: "ACTIVE",
      },
    });
    if (activeOwnerCount <= 1) {
      return NextResponse.json(
        { error: "最後のOWNERを解除または降格することはできません。" },
        { status: 400 }
      );
    }
  }

  // Validate appRole changes against plan entitlements
  if (body.appRole !== undefined) {
    if (!isAppMemberRole(body.appRole)) {
      return NextResponse.json(
        { error: "有効な権限ロールを指定してください。" },
        { status: 400 }
      );
    }
    if (body.appRole === "viewer" && !ent.viewerAllowed) {
      return NextResponse.json(
        { error: "閲覧ユーザーはベーシック以上のプランで利用できます。" },
        { status: 403 }
      );
    }
    if (body.appRole === "admin") {
      if (ent.adminOnlyMax === 0) {
        return NextResponse.json(
          { error: "管理専用ユーザーはチーム以上のプランで利用できます。" },
          { status: 403 }
        );
      }
      if (ent.adminOnlyMax !== null) {
        const allMembers = await prisma.membership.findMany({
          where: {
            tenantId: ctx.tenant.id,
            status: "ACTIVE",
            userId: { not: target.userId },
          },
          include: { user: { select: { id: true, tenantRole: true } } },
        });
        const otherAdmins = allMembers.filter(
          (m) =>
            resolveEffectiveAppRole(ctx.tenant, {
              id: m.user.id,
              tenantRole: m.user.tenantRole,
            }) === "admin"
        ).length;
        if (otherAdmins >= ent.adminOnlyMax) {
          return NextResponse.json(
            {
              error: `管理専用ユーザーは最大${ent.adminOnlyMax}名までです。`,
            },
            { status: 400 }
          );
        }
      }
    }
  }

  // Validate per-user file quota allocation (Basic+)
  if (body.allocatedMaxFiles !== undefined) {
    if (!ent.perUserQuotaAllowed) {
      return NextResponse.json(
        {
          error: "個人別ファイル上限の割当はBasic以上のプランで利用できます。",
        },
        { status: 403 }
      );
    }
    if (
      body.allocatedMaxFiles !== null &&
      (typeof body.allocatedMaxFiles !== "number" ||
        !Number.isFinite(body.allocatedMaxFiles) ||
        body.allocatedMaxFiles < 1)
    ) {
      return NextResponse.json(
        { error: "個別ファイル上限は1以上の整数、または空欄（共有）で指定してください。" },
        { status: 400 }
      );
    }
  }

  // If re-activating a REVOKED member, check editor seat limit for editor role
  if (body.status === "ACTIVE" && target.status !== "ACTIVE") {
    const nextAppRole =
      body.appRole ??
      resolveEffectiveAppRole(ctx.tenant, {
        id: target.user.id,
        tenantRole: target.user.tenantRole,
      });
    if (nextAppRole === "editor") {
      const activeMembers = await prisma.membership.findMany({
        where: {
          tenantId: ctx.tenant.id,
          status: "ACTIVE",
          user: { isActive: true, isSuspended: false },
        },
        include: { user: { select: { id: true, tenantRole: true } } },
      });
      const activeEditors = activeMembers.filter(
        (m) =>
          resolveEffectiveAppRole(ctx.tenant, {
            id: m.user.id,
            tenantRole: m.user.tenantRole,
          }) === "editor"
      ).length;
      const seatLimit = ent.isUnlimitedOverride
        ? 999999
        : ent.spec.fixedEditorSeats
          ? 1
          : Math.max(1, ent.config.editorSeats || ctx.tenant.seatLimit || 1);
      if (activeEditors >= seatLimit) {
        return NextResponse.json(
          {
            error: `契約編集シート上限（${seatLimit}名）に達しています。先に編集シート数を増やしてください。`,
          },
          { status: 400 }
        );
      }
    }
  }

  const nextData: { role?: MembershipRole; status?: MembershipStatus } = {};
  if (
    body.role === "OWNER" ||
    body.role === "ADMIN" ||
    body.role === "MEMBER"
  ) {
    nextData.role = body.role;
  }
  if (
    body.status === "ACTIVE" ||
    body.status === "INVITED" ||
    body.status === "REVOKED"
  ) {
    nextData.status = body.status;
  }

  const updated = await prisma.membership.update({
    where: { id: target.id },
    data: nextData,
  });

  // Persist appRole & allocatedMaxFiles in Tenant.featureFlags.planControl (and mirror to User columns)
  if (body.appRole !== undefined || body.allocatedMaxFiles !== undefined) {
    const freshTenant = await prisma.tenant.findUniqueOrThrow({
      where: { id: ctx.tenant.id },
      select: { featureFlags: true },
    });
    const nextMemberRoles = { ...ent.config.memberRoles };
    if (body.appRole !== undefined) {
      nextMemberRoles[target.userId] = body.appRole;
    }
    const nextMemberQuotas = { ...ent.config.memberFileQuotas };
    if (body.allocatedMaxFiles !== undefined) {
      nextMemberQuotas[target.userId] =
        body.allocatedMaxFiles === null
          ? null
          : Math.floor(body.allocatedMaxFiles);
    }

    const nextFlags = mergePlanControlIntoFeatureFlags(freshTenant.featureFlags, {
      memberRoles: nextMemberRoles,
      memberFileQuotas: nextMemberQuotas,
    });

    await prisma.tenant.update({
      where: { id: ctx.tenant.id },
      data: { featureFlags: nextFlags as object },
    });

    const userPatch: { tenantRole?: TenantRole; allocatedMaxDrawings?: number | null } = {};
    if (body.appRole !== undefined && target.user.tenantId === ctx.tenant.id) {
      userPatch.tenantRole =
        body.appRole === "admin"
          ? "ADMIN_ONLY"
          : body.appRole === "viewer"
            ? "CAD_USER"
            : updated.role === "MEMBER"
              ? "CAD_USER"
              : "ADMIN_AND_USER";
    }
    if (body.allocatedMaxFiles !== undefined) {
      userPatch.allocatedMaxDrawings =
        body.allocatedMaxFiles === null ? null : Math.floor(body.allocatedMaxFiles);
    }
    if (Object.keys(userPatch).length > 0) {
      await prisma.user.update({
        where: { id: target.userId },
        data: userPatch,
      });
    }
  }

  const auditParts: string[] = [];
  if (body.role) auditParts.push(`ロール:${body.role}`);
  if (body.appRole) auditParts.push(`利用区分:${body.appRole}`);
  if (body.allocatedMaxFiles !== undefined) {
    auditParts.push(
      body.allocatedMaxFiles === null
        ? "個別上限:共有"
        : `個別上限:${Math.floor(body.allocatedMaxFiles)}件`
    );
  }
  if (body.status) auditParts.push(`状態:${body.status}`);

  await appendTenantAuditLog(ctx.tenant.id, {
    actorUserId: ctx.user.id,
    actorEmail: ctx.user.email,
    actorName: ctx.user.displayName,
    action: "MEMBER_UPDATE",
    targetType: "user",
    targetId: target.userId,
    summary: `${target.user.displayName}（${target.user.email}）を更新: ${auditParts.join(", ")}`,
  });

  return NextResponse.json({
    ok: true,
    membership: {
      id: updated.id,
      role: updated.role,
      appRole: body.appRole,
      allocatedMaxFiles:
        body.allocatedMaxFiles === undefined
          ? undefined
          : body.allocatedMaxFiles === null
            ? null
            : Math.floor(body.allocatedMaxFiles),
      status: updated.status,
    },
  });
}
