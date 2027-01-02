import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { appendTenantAuditLog } from "@/lib/plan-entitlements";
import {
  getScheduleByIdForTenant,
  updateScheduleMemo,
} from "@/lib/schedule-memos";
import { computeShareStatus } from "@/lib/share-management";
import { DAY_MS, GUEST_SHARE_DAYS } from "@/lib/share-policy";

function computeGuestExpiresAtFromAccountExpiry(
  accountExpiry: Date | null,
  now = new Date()
): Date {
  const guestCap = new Date(now.getTime() + GUEST_SHARE_DAYS * DAY_MS);
  if (!accountExpiry) return guestCap;
  return accountExpiry.getTime() < guestCap.getTime() ? accountExpiry : guestCap;
}

function parseNextExpiry(
  body: { expiresAt?: string | null; expiresInDays?: number | null },
  fallback: Date | string | null
): Date | null | "invalid" {
  if (body.expiresInDays === null || body.expiresInDays === 0) {
    return null;
  }
  if (
    typeof body.expiresInDays === "number" &&
    Number.isFinite(body.expiresInDays) &&
    body.expiresInDays > 0
  ) {
    return new Date(Date.now() + Math.floor(body.expiresInDays) * 86400 * 1000);
  }
  if (body.expiresAt !== undefined) {
    if (body.expiresAt === null || body.expiresAt === "") return null;
    const dt = new Date(body.expiresAt);
    if (Number.isNaN(dt.getTime())) return "invalid";
    return dt;
  }
  if (!fallback) return null;
  return fallback instanceof Date ? fallback : new Date(fallback);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ resourceType: string; id: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();
  if (!ctx.planEntitlements.shareManagementAllowed) {
    return NextResponse.json(
      { error: "共有管理はTeam以上のプランでご利用いただけます。" },
      { status: 403 }
    );
  }
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーは共有設定を変更できません。" },
      { status: 403 }
    );
  }

  const { resourceType, id } = await context.params;
  if (
    resourceType !== "drawing" &&
    resourceType !== "model" &&
    resourceType !== "schedule"
  ) {
    return createStealth404Response();
  }

  const body = (await request.json().catch(() => ({}))) as {
    isActive?: boolean;
    expiresAt?: string | null;
    expiresInDays?: number | null;
    allowComments?: boolean;
  };

  if (resourceType === "drawing") {
    const link = await prisma.shareLink.findFirst({
      where: {
        id,
        drawing: { tenantId: ctx.tenant.id, deletedAt: null },
      },
      include: { drawing: { select: { title: true } } },
    });
    if (!link) return createStealth404Response();

    const parsedExpiry = parseNextExpiry(body, link.expiresAt);
    if (parsedExpiry === "invalid") {
      return NextResponse.json(
        { error: "有効期限の日時形式が不正です。" },
        { status: 400 }
      );
    }

    const nextActive =
      typeof body.isActive === "boolean" ? body.isActive : link.isActive;
    const nextAllowComments =
      typeof body.allowComments === "boolean"
        ? body.allowComments
        : link.allowComments;

    const expiryUpdated =
      (link.expiresAt?.toISOString() ?? null) !==
      (parsedExpiry?.toISOString() ?? null);
    const reactivated = !link.isActive && nextActive;

    const updated = await prisma.shareLink.update({
      where: { id: link.id },
      data: {
        isActive: nextActive,
        expiresAt: parsedExpiry,
        allowComments: nextAllowComments,
        ...(expiryUpdated || reactivated
          ? {
              guestExpiresAt: computeGuestExpiresAtFromAccountExpiry(parsedExpiry),
              reissueRequestedAt: null,
            }
          : {}),
      },
    });

    const expiryChanged =
      (link.expiresAt?.toISOString() ?? null) !==
      (updated.expiresAt?.toISOString() ?? null);
    const activeChanged = link.isActive !== updated.isActive;
    const permChanged = link.allowComments !== updated.allowComments;

    if (activeChanged) {
      await appendTenantAuditLog(ctx.tenant.id, {
        actorUserId: ctx.user.id,
        actorEmail: ctx.user.email,
        actorName: ctx.user.displayName,
        action: updated.isActive ? "SHARE_UPDATE" : "SHARE_REVOKE",
        targetType: "drawing",
        targetId: link.drawingId,
        summary: `共有管理: 図面「${link.drawing.title}」の共有リンクを${updated.isActive ? "再有効化" : "公開停止"}`,
      });
    }
    if (expiryChanged) {
      await appendTenantAuditLog(ctx.tenant.id, {
        actorUserId: ctx.user.id,
        actorEmail: ctx.user.email,
        actorName: ctx.user.displayName,
        action: "SHARE_EXPIRY_UPDATE",
        targetType: "drawing",
        targetId: link.drawingId,
        summary: `共有管理: 図面「${link.drawing.title}」の有効期限を${updated.expiresAt ? updated.expiresAt.toISOString().slice(0, 10) : "無期限"}に変更`,
      });
    }
    if (permChanged) {
      await appendTenantAuditLog(ctx.tenant.id, {
        actorUserId: ctx.user.id,
        actorEmail: ctx.user.email,
        actorName: ctx.user.displayName,
        action: "SHARE_PERMISSION_UPDATE",
        targetType: "drawing",
        targetId: link.drawingId,
        summary: `共有管理: 図面「${link.drawing.title}」のコメント権限を${updated.allowComments ? "コメント可" : "閲覧のみ"}に変更`,
      });
    }

    const expIso = updated.expiresAt ? updated.expiresAt.toISOString() : null;
    return NextResponse.json({
      ok: true,
      isActive: updated.isActive,
      expiresAt: expIso,
      allowComments: updated.allowComments,
      status: computeShareStatus(updated.isActive, expIso),
    });
  }

  if (resourceType === "model") {
    const model = await prisma.modelSet.findFirst({
      where: {
        id,
        tenantId: ctx.tenant.id,
        deletedAt: null,
        shareToken: { not: null },
      },
    });
    if (!model) return createStealth404Response();

    const parsedExpiry = parseNextExpiry(body, model.shareExpiresAt);
    if (parsedExpiry === "invalid") {
      return NextResponse.json(
        { error: "有効期限の日時形式が不正です。" },
        { status: 400 }
      );
    }

    const nextActive =
      typeof body.isActive === "boolean" ? body.isActive : model.shareActive;
    const nextAllowComments =
      typeof body.allowComments === "boolean"
        ? body.allowComments
        : model.allowComments;

    const expiryUpdated =
      (model.shareExpiresAt?.toISOString() ?? null) !==
      (parsedExpiry?.toISOString() ?? null);
    const reactivated = !model.shareActive && nextActive;

    const updated = await prisma.modelSet.update({
      where: { id: model.id },
      data: {
        shareActive: nextActive,
        shareExpiresAt: parsedExpiry,
        allowComments: nextAllowComments,
        ...(expiryUpdated || reactivated
          ? {
              shareGuestExpiresAt: computeGuestExpiresAtFromAccountExpiry(parsedExpiry),
              shareReissueRequestedAt: null,
            }
          : {}),
      },
    });

    if (model.shareActive !== updated.shareActive) {
      await appendTenantAuditLog(ctx.tenant.id, {
        actorUserId: ctx.user.id,
        actorEmail: ctx.user.email,
        actorName: ctx.user.displayName,
        action: updated.shareActive ? "SHARE_UPDATE" : "SHARE_REVOKE",
        targetType: "model",
        targetId: model.id,
        summary: `共有管理: 3Dモデル「${model.name}」の共有リンクを${updated.shareActive ? "再有効化" : "公開停止"}`,
      });
    }
    if (
      (model.shareExpiresAt?.toISOString() ?? null) !==
      (updated.shareExpiresAt?.toISOString() ?? null)
    ) {
      await appendTenantAuditLog(ctx.tenant.id, {
        actorUserId: ctx.user.id,
        actorEmail: ctx.user.email,
        actorName: ctx.user.displayName,
        action: "SHARE_EXPIRY_UPDATE",
        targetType: "model",
        targetId: model.id,
        summary: `共有管理: 3Dモデル「${model.name}」の有効期限を${updated.shareExpiresAt ? updated.shareExpiresAt.toISOString().slice(0, 10) : "無期限"}に変更`,
      });
    }
    if (model.allowComments !== updated.allowComments) {
      await appendTenantAuditLog(ctx.tenant.id, {
        actorUserId: ctx.user.id,
        actorEmail: ctx.user.email,
        actorName: ctx.user.displayName,
        action: "SHARE_PERMISSION_UPDATE",
        targetType: "model",
        targetId: model.id,
        summary: `共有管理: 3Dモデル「${model.name}」のコメント権限を${updated.allowComments ? "コメント可" : "閲覧のみ"}に変更`,
      });
    }

    const expIso = updated.shareExpiresAt
      ? updated.shareExpiresAt.toISOString()
      : null;
    return NextResponse.json({
      ok: true,
      isActive: updated.shareActive,
      expiresAt: expIso,
      allowComments: updated.allowComments,
      status: computeShareStatus(updated.shareActive, expIso),
    });
  }

  // resourceType === "schedule"
  const schedule = await getScheduleByIdForTenant(ctx.tenant.id, id);
  if (!schedule || !schedule.shareToken) return createStealth404Response();

  const parsedExpiry = parseNextExpiry(body, schedule.shareExpiresAt);
  if (parsedExpiry === "invalid") {
    return NextResponse.json(
      { error: "有効期限の日時形式が不正です。" },
      { status: 400 }
    );
  }
  const nextActive =
    typeof body.isActive === "boolean" ? body.isActive : schedule.shareActive;
  const nextExpiryIso = parsedExpiry ? parsedExpiry.toISOString() : null;
  const expiryUpdated = schedule.shareExpiresAt !== nextExpiryIso;
  const reactivated = !schedule.shareActive && nextActive;

  const updated = await updateScheduleMemo(ctx.tenant.id, schedule.id, {
    shareActive: nextActive,
    shareExpiresAt: nextExpiryIso,
    ...(expiryUpdated || reactivated
      ? {
          shareGuestExpiresAt: computeGuestExpiresAtFromAccountExpiry(
            parsedExpiry
          ).toISOString(),
          shareReissueRequestedAt: null,
        }
      : {}),
  });
  if (!updated) return createStealth404Response();

  if (schedule.shareActive !== updated.shareActive) {
    await appendTenantAuditLog(ctx.tenant.id, {
      actorUserId: ctx.user.id,
      actorEmail: ctx.user.email,
      actorName: ctx.user.displayName,
      action: updated.shareActive ? "SHARE_UPDATE" : "SHARE_REVOKE",
      targetType: "schedule",
      targetId: schedule.id,
      summary: `共有管理: 工程メモ「${schedule.title}」の共有リンクを${updated.shareActive ? "再有効化" : "公開停止"}`,
    });
  }
  if (schedule.shareExpiresAt !== updated.shareExpiresAt) {
    await appendTenantAuditLog(ctx.tenant.id, {
      actorUserId: ctx.user.id,
      actorEmail: ctx.user.email,
      actorName: ctx.user.displayName,
      action: "SHARE_EXPIRY_UPDATE",
      targetType: "schedule",
      targetId: schedule.id,
      summary: `共有管理: 工程メモ「${schedule.title}」の有効期限を${updated.shareExpiresAt ? updated.shareExpiresAt.slice(0, 10) : "無期限"}に変更`,
    });
  }

  return NextResponse.json({
    ok: true,
    isActive: updated.shareActive,
    expiresAt: updated.shareExpiresAt,
    allowComments: null,
    status: computeShareStatus(updated.shareActive, updated.shareExpiresAt),
  });
}
