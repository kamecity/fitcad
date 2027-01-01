import crypto from "node:crypto";
import QRCode from "qrcode";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { resolveAuthenticatedDrawingAccess } from "@/lib/drawing-access";
import { createStealth404Response } from "@/lib/stealth-404";
import { appendTenantAuditLog } from "@/lib/plan-entitlements";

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
        isActive: s.isActive,
        allowComments: s.allowComments,
        accessCount: s.accessCount,
      };
    })
  );

  return NextResponse.json({
    currentRevisionNo: accessInfo.drawing.currentRevisionNo,
    canManageShare: accessInfo.access.canEditCad,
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
  const body = (await request.json().catch(() => ({}))) as {
    label?: string;
    passcode?: string;
    expiresInDays?: number | null;
    allowComments?: boolean;
  };

  const token = crypto.randomBytes(16).toString("base64url");
  const expiresAt =
    typeof body.expiresInDays === "number" && body.expiresInDays > 0
      ? new Date(Date.now() + body.expiresInDays * 24 * 60 * 60 * 1000)
      : null;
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
      pinnedRevisionNo: null,
      passcodeHash,
      expiresAt,
      isActive: true,
      allowComments,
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
    summary: `2D図面「${drawing.title}」の共有リンクを発行`,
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
      isActive: created.isActive,
      allowComments: created.allowComments,
      accessCount: created.accessCount,
    },
  });
}
