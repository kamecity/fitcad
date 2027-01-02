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
    expiresAt?: string | null;
  };

  const nextActive =
    typeof body.shareActive === "boolean" ? body.shareActive : true;

  let nextExpiresAt = current.shareExpiresAt;
  if (body.expiresInDays === null || body.expiresInDays === 0) {
    nextExpiresAt = null;
  } else if (
    typeof body.expiresInDays === "number" &&
    body.expiresInDays > 0
  ) {
    nextExpiresAt = new Date(
      Date.now() + body.expiresInDays * 86400 * 1000
    ).toISOString();
  } else if (body.expiresAt !== undefined) {
    nextExpiresAt =
      body.expiresAt && !Number.isNaN(new Date(body.expiresAt).getTime())
        ? new Date(body.expiresAt).toISOString()
        : null;
  }

  const nextToken =
    body.rotateToken || !current.shareToken
      ? generateScheduleShareToken()
      : current.shareToken;

  const updated = await updateScheduleMemo(ctx.tenant.id, scheduleId, {
    shareToken: nextToken,
    shareActive: nextActive,
    shareExpiresAt: nextExpiresAt,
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
    summary: `工程メモ「${updated.title}」の共有設定を更新（${updated.shareActive ? "有効" : "停止"}）`,
  });

  return NextResponse.json({
    ok: true,
    shareToken: updated.shareToken,
    shareActive: updated.shareActive,
    shareExpiresAt: updated.shareExpiresAt,
    shareUrl,
    qrDataUrl,
  });
}
