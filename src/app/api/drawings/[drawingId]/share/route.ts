import crypto from "node:crypto";
import QRCode from "qrcode";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { resolveAuthenticatedDrawingAccess } from "@/lib/drawing-access";
import { createStealth404Response } from "@/lib/stealth-404";
import { appendTenantAuditLog } from "@/lib/plan-entitlements";
import type { CadDocument } from "@/lib/cad/types";
import { createDrawingRevisionRecord } from "@/lib/cad/revisions";
import {
  GUEST_SHARE_DAYS,
  readTenantExternalSharePolicy,
  resolveEffectiveShareSettings,
} from "@/lib/share-policy";

function hashPasscode(passcode: string): string {
  return crypto
    .createHash("sha256")
    .update(`fitcad-qr:${passcode}`)
    .digest("hex");
}

function resolvePublicOrigin(request: NextRequest): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host")?.trim();
  if (host) {
    const safeHost = host.replace(/^0\.0\.0\.0(?=:|$)/, "localhost");
    const protoHeader = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const proto = protoHeader || request.nextUrl.protocol.replace(":", "") || "http";
    return `${proto}://${safeHost}`;
  }
  return request.nextUrl.origin.replace("://0.0.0.0", "://localhost");
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();

  const { drawingId } = await context.params;
  const accessInfo = await resolveAuthenticatedDrawingAccess(drawingId, {
    ...ctx.user,
    appRole: ctx.appRole,
  });
  if (!accessInfo || !accessInfo.access.canView) {
    return createStealth404Response();
  }

  const shareLinks = await prisma.shareLink.findMany({
    where: { drawingId: accessInfo.drawing.id },
    orderBy: { createdAt: "desc" },
  });

  const origin = resolvePublicOrigin(request);
  const policy = readTenantExternalSharePolicy(
    ctx.tenant.featureFlags,
    ctx.planEntitlements
  );

  const links = await Promise.all(
    shareLinks.map(async (s) => {
      const url = `${origin}/v/${s.token}`;
      const qrDataUrl = await QRCode.toDataURL(url, {
        margin: 2,
        width: 320,
      });
      return {
        id: s.id,
        token: s.token,
        label: s.label,
        pinnedRevisionNo: s.pinnedRevisionNo,
        url,
        qrDataUrl,
        hasPasscode: Boolean(s.passcodeHash),
        expiresAt: s.expiresAt,
        guestExpiresAt: s.guestExpiresAt,
        isActive: s.isActive,
        allowComments: s.allowComments,
        disableDownload: s.disableDownload,
        disableCopy: s.disableCopy,
        disableReshare: s.disableReshare,
        reissueRequestedAt: s.reissueRequestedAt,
        reissueRequestCount: s.reissueRequestCount,
        accessCount: s.accessCount,
      };
    })
  );

  return NextResponse.json({
    currentRevisionNo: accessInfo.drawing.currentRevisionNo,
    canManageShare: accessInfo.access.canEditCad,
    sharePolicyAllowed: ctx.planEntitlements.sharePolicyAllowed,
    sharePolicy: policy,
    guestShareDays: GUEST_SHARE_DAYS,
    links,
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーは共有リンクを発行できません。" },
      { status: 403 }
    );
  }

  const { drawingId } = await context.params;
  const accessInfo = await resolveAuthenticatedDrawingAccess(drawingId, {
    ...ctx.user,
    appRole: ctx.appRole,
  });
  if (!accessInfo || !accessInfo.access.canEditCad) {
    return createStealth404Response();
  }

  const drawing = accessInfo.drawing;

  // 元共有図面が再共有禁止で複製されたファイルの場合、再共有をブロック
  if (drawing.sourceDrawingId) {
    const blockedSourceShare = await prisma.shareLink.findFirst({
      where: {
        drawingId: drawing.sourceDrawingId,
        disableReshare: true,
      },
      select: { id: true },
    });
    if (blockedSourceShare) {
      return NextResponse.json(
        { error: "このファイルは共有元の設定により再共有が禁止されています。" },
        { status: 403 }
      );
    }
  }

  const body = (await request.json().catch(() => ({}))) as {
    label?: string;
    passcode?: string;
    expiresInDays?: number | null;
    allowComments?: boolean;
    disableDownload?: boolean;
    disableCopy?: boolean;
    disableReshare?: boolean;
    pinCurrentRevision?: boolean;
  };

  // ワークスペースの外部共有ポリシーを適用（強制ロック項目は上書き不可）
  const policy = readTenantExternalSharePolicy(
    ctx.tenant.featureFlags,
    ctx.planEntitlements
  );
  const effective = resolveEffectiveShareSettings({
    requested: {
      disableDownload: body.disableDownload,
      disableCopy: body.disableCopy,
      disableReshare: body.disableReshare,
      expiresInDays: body.expiresInDays,
    },
    policy,
    entitlements: ctx.planEntitlements,
  });

  // 外部共有発行直前に節目保存（MILESTONE）を作成し、共有有効期間中は自動削除から連動保護
  const viewsRow = await prisma.drawing.findUnique({
    where: { id: drawing.id },
    select: { drawingViewsJson: true },
  });
  const milestoneResult = await createDrawingRevisionRecord({
    tenantId: ctx.tenant.id,
    drawingId: drawing.id,
    createdById: ctx.user.id,
    kind: "MILESTONE",
    triggerType: "BEFORE_SHARE",
    label: "共有発行前",
    comment: "外部共有リンク発行前の節目保存",
    isProtected: false,
    cadData: drawing.cadData as unknown as CadDocument,
    drawingViewsJson: viewsRow?.drawingViewsJson ?? [],
    entitlements: ctx.planEntitlements,
  }).catch((err) => {
    console.warn("[share POST] milestone revision warning:", err);
    return null;
  });

  const pinnedRevisionNo =
    body.pinCurrentRevision === true && milestoneResult && milestoneResult.ok
      ? milestoneResult.revision.revisionNo
      : milestoneResult && milestoneResult.ok
        ? milestoneResult.revision.revisionNo
        : null;

  const token = crypto.randomBytes(16).toString("base64url");
  const passcodeHash = body.passcode?.trim()
    ? hashPasscode(body.passcode.trim())
    : null;
  const allowComments =
    typeof body.allowComments === "boolean" ? body.allowComments : true;

  const created = await prisma.shareLink.create({
    data: {
      drawingId: drawing.id,
      token,
      label: (body.label || `${drawing.title} 共有QR`).trim(),
      pinnedRevisionNo: body.pinCurrentRevision === false ? null : pinnedRevisionNo,
      passcodeHash,
      expiresAt: effective.expiresAt,
      guestExpiresAt: effective.guestExpiresAt,
      isActive: true,
      allowComments,
      disableDownload: effective.disableDownload,
      disableCopy: effective.disableCopy,
      disableReshare: effective.disableReshare,
      createdByUserId: ctx.user.id,
    },
  });

  const url = `${resolvePublicOrigin(request)}/v/${created.token}`;
  const qrDataUrl = await QRCode.toDataURL(url, { margin: 2, width: 320 });

  await appendTenantAuditLog(ctx.tenant.id, {
    actorUserId: ctx.user.id,
    actorEmail: ctx.user.email,
    actorName: ctx.user.displayName,
    action: "SHARE_LINK_ISSUE",
    targetType: "drawing",
    targetId: drawing.id,
    summary: `2D図面「${drawing.title}」の共有リンクを発行（期限:${effective.expiresInDays}日 / ゲスト:${GUEST_SHARE_DAYS}日）`,
  });

  return NextResponse.json({
    ok: true,
    link: {
      id: created.id,
      token: created.token,
      label: created.label,
      pinnedRevisionNo: created.pinnedRevisionNo,
      url,
      qrDataUrl,
      hasPasscode: Boolean(created.passcodeHash),
      expiresAt: created.expiresAt,
      guestExpiresAt: created.guestExpiresAt,
      isActive: created.isActive,
      allowComments: created.allowComments,
      disableDownload: created.disableDownload,
      disableCopy: created.disableCopy,
      disableReshare: created.disableReshare,
      reissueRequestedAt: created.reissueRequestedAt,
      reissueRequestCount: created.reissueRequestCount,
      accessCount: created.accessCount,
    },
  });
}
