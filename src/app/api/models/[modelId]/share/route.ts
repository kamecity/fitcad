import crypto from "node:crypto";
import QRCode from "qrcode";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { resolveModelPublicOrigin } from "@/lib/model-set-helper";
import { appendTenantAuditLog } from "@/lib/plan-entitlements";
import {
  GUEST_SHARE_DAYS,
  readTenantExternalSharePolicy,
  resolveEffectiveShareSettings,
} from "@/lib/share-policy";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ modelId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーは共有リンクを発行できません。" },
      { status: 403 }
    );
  }
  if (!ctx.planEntitlements.modelShareAllowed) {
    return NextResponse.json(
      { error: "3Dモデルの共有機能はPersonal以上のプランでご利用いただけます。" },
      { status: 403 }
    );
  }

  const { modelId } = await context.params;
  const modelSet = await prisma.modelSet.findFirst({
    where: { id: modelId, tenantId: ctx.tenant.id, deletedAt: null },
  });
  if (!modelSet) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    shareActive?: boolean;
    allowComments?: boolean;
    rotateToken?: boolean;
    expiresInDays?: number | null;
    disableDownload?: boolean;
    disableCopy?: boolean;
    disableReshare?: boolean;
  };

  const nextActive =
    typeof body.shareActive === "boolean" ? body.shareActive : true;
  const nextAllowComments =
    typeof body.allowComments === "boolean"
      ? body.allowComments
      : modelSet.allowComments;

  const policy = readTenantExternalSharePolicy(
    ctx.tenant.featureFlags,
    ctx.planEntitlements
  );
  const effective = resolveEffectiveShareSettings({
    requested: {
      disableDownload:
        typeof body.disableDownload === "boolean"
          ? body.disableDownload
          : modelSet.shareDisableDownload,
      disableCopy:
        typeof body.disableCopy === "boolean"
          ? body.disableCopy
          : modelSet.shareDisableCopy,
      disableReshare:
        typeof body.disableReshare === "boolean"
          ? body.disableReshare
          : modelSet.shareDisableReshare,
      expiresInDays: body.expiresInDays,
    },
    policy,
    entitlements: ctx.planEntitlements,
  });

  const nextToken =
    body.rotateToken || !modelSet.shareToken
      ? crypto.randomBytes(18).toString("base64url")
      : modelSet.shareToken;

  const updated = await prisma.modelSet.update({
    where: { id: modelSet.id },
    data: {
      shareToken: nextToken,
      shareActive: nextActive,
      allowComments: nextAllowComments,
      shareExpiresAt: nextActive ? effective.expiresAt : modelSet.shareExpiresAt,
      shareGuestExpiresAt: nextActive
        ? effective.guestExpiresAt
        : modelSet.shareGuestExpiresAt,
      shareDisableDownload: effective.disableDownload,
      shareDisableCopy: effective.disableCopy,
      shareDisableReshare: effective.disableReshare,
      ...(nextActive ? { shareReissueRequestedAt: null } : {}),
    },
  });

  const origin = resolveModelPublicOrigin(request);
  const shareUrl = `${origin}/v/model/${updated.shareToken}`;
  const qrDataUrl = updated.shareActive
    ? await QRCode.toDataURL(shareUrl, { margin: 2, width: 320 })
    : "";

  await appendTenantAuditLog(ctx.tenant.id, {
    actorUserId: ctx.user.id,
    actorEmail: ctx.user.email,
    actorName: ctx.user.displayName,
    action: "SHARE_LINK_ISSUE",
    targetType: "model",
    targetId: modelSet.id,
    summary: `3Dモデル「${modelSet.name}」の共有設定を更新（${updated.shareActive ? `有効 期限:${effective.expiresInDays}日 ゲスト:${GUEST_SHARE_DAYS}日` : "停止"}）`,
  });

  return NextResponse.json({
    ok: true,
    shareToken: updated.shareToken,
    shareActive: updated.shareActive,
    allowComments: updated.allowComments,
    shareExpiresAt: updated.shareExpiresAt,
    shareGuestExpiresAt: updated.shareGuestExpiresAt,
    shareDisableDownload: updated.shareDisableDownload,
    shareDisableCopy: updated.shareDisableCopy,
    shareDisableReshare: updated.shareDisableReshare,
    sharePolicyAllowed: ctx.planEntitlements.sharePolicyAllowed,
    sharePolicy: policy,
    shareUrl,
    qrDataUrl,
  });
}
