import QRCode from "qrcode";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { resolveModelPublicOrigin } from "@/lib/model-set-helper";
import {
  generateScheduleShareToken,
  getScheduleByIdForTenant,
  updateScheduleMemo,
} from "@/lib/schedule-memos";
import { appendTenantAuditLog } from "@/lib/plan-entitlements";
import {
  GUEST_SHARE_DAYS,
  readTenantExternalSharePolicy,
  resolveEffectiveShareSettings,
} from "@/lib/share-policy";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ scheduleId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーは共有リンクを発行できません。" },
      { status: 403 }
    );
  }

  const { scheduleId } = await context.params;
  const current = await getScheduleByIdForTenant(ctx.tenant.id, scheduleId);
  if (!current) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    shareActive?: boolean;
    rotateToken?: boolean;
    expiresInDays?: number | null;
    disableDownload?: boolean;
    disableCopy?: boolean;
    disableReshare?: boolean;
  };

  const nextActive =
    typeof body.shareActive === "boolean" ? body.shareActive : true;

  const policy = readTenantExternalSharePolicy(
    ctx.tenant.featureFlags,
    ctx.planEntitlements
  );
  const effective = resolveEffectiveShareSettings({
    requested: {
      disableDownload:
        typeof body.disableDownload === "boolean"
          ? body.disableDownload
          : Boolean(current.shareDisableDownload),
      disableCopy:
        typeof body.disableCopy === "boolean"
          ? body.disableCopy
          : Boolean(current.shareDisableCopy),
      disableReshare:
        typeof body.disableReshare === "boolean"
          ? body.disableReshare
          : Boolean(current.shareDisableReshare),
      expiresInDays: body.expiresInDays,
    },
    policy,
    entitlements: ctx.planEntitlements,
  });

  const nextToken =
    body.rotateToken || !current.shareToken
      ? generateScheduleShareToken()
      : current.shareToken;

  const updated = await updateScheduleMemo(ctx.tenant.id, scheduleId, {
    shareToken: nextToken,
    shareActive: nextActive,
    shareExpiresAt: nextActive
      ? effective.expiresAt.toISOString()
      : current.shareExpiresAt,
    shareGuestExpiresAt: nextActive
      ? effective.guestExpiresAt.toISOString()
      : (current.shareGuestExpiresAt ?? null),
    shareDisableDownload: effective.disableDownload,
    shareDisableCopy: effective.disableCopy,
    shareDisableReshare: effective.disableReshare,
    ...(nextActive ? { shareReissueRequestedAt: null } : {}),
  });
  if (!updated) return createStealth404Response();

  const origin = resolveModelPublicOrigin(request);
  const shareUrl = `${origin}/v/schedule/${updated.shareToken}`;
  const qrDataUrl = updated.shareActive
    ? await QRCode.toDataURL(shareUrl, { margin: 2, width: 320 })
    : "";

  await appendTenantAuditLog(ctx.tenant.id, {
    actorUserId: ctx.user.id,
    actorEmail: ctx.user.email,
    actorName: ctx.user.displayName,
    action: updated.shareActive ? "SHARE_LINK_ISSUE" : "SHARE_REVOKE",
    targetType: "schedule",
    targetId: scheduleId,
    summary: `工程メモ「${updated.title}」の共有設定を更新（${updated.shareActive ? `有効 期限:${effective.expiresInDays}日 ゲスト:${GUEST_SHARE_DAYS}日` : "停止"}）`,
  });

  return NextResponse.json({
    ok: true,
    shareToken: updated.shareToken,
    shareActive: updated.shareActive,
    shareExpiresAt: updated.shareExpiresAt,
    shareGuestExpiresAt: updated.shareGuestExpiresAt ?? null,
    shareDisableDownload: Boolean(updated.shareDisableDownload),
    shareDisableCopy: Boolean(updated.shareDisableCopy),
    shareDisableReshare: Boolean(updated.shareDisableReshare),
    sharePolicyAllowed: ctx.planEntitlements.sharePolicyAllowed,
    sharePolicy: policy,
    shareUrl,
    qrDataUrl,
  });
}
