import crypto from "node:crypto";
import QRCode from "qrcode";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { hasCadLicenseRole } from "@/lib/quota";
import { createStealth404Response } from "@/lib/stealth-404";

function hashPasscode(passcode: string): string {
  return crypto
    .createHash("sha256")
    .update(`fitcad-qr:${passcode}`)
    .digest("hex");
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { drawingId } = await context.params;
  const drawing = await prisma.drawing.findFirst({
    where: { id: drawingId, tenantId: ctx.tenant.id, deletedAt: null },
    include: { shareLinks: { orderBy: { createdAt: "desc" } } },
  });
  if (!drawing) return createStealth404Response();

  const origin = request.nextUrl.origin;

  const links = await Promise.all(
    drawing.shareLinks.map(async (s) => {
      const url = `${origin}/v/${s.token}`;
      const qrDataUrl = await QRCode.toDataURL(url, {
        margin: 1,
        width: 240,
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
        accessCount: s.accessCount,
      };
    })
  );

  return NextResponse.json({
    currentRevisionNo: drawing.currentRevisionNo,
    links,
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }

  const { drawingId } = await context.params;
  const drawing = await prisma.drawing.findFirst({
    where: { id: drawingId, tenantId: ctx.tenant.id, deletedAt: null },
  });
  if (!drawing) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    label?: string;
    passcode?: string;
    expiresInDays?: number | null;
    revisionMode?: "latest" | "pinned";
    pinnedRevisionNo?: number | null;
  };

  let pinnedRevisionNo: number | null = null;
  if (body.revisionMode === "pinned") {
    const targetRev =
      typeof body.pinnedRevisionNo === "number" && body.pinnedRevisionNo > 0
        ? body.pinnedRevisionNo
        : drawing.currentRevisionNo;

    const revExists = await prisma.drawingRevision.findUnique({
      where: {
        drawingId_revisionNo: {
          drawingId: drawing.id,
          revisionNo: targetRev,
        },
      },
      select: { id: true },
    });
    pinnedRevisionNo = revExists ? targetRev : drawing.currentRevisionNo;
  }

  const token = crypto.randomBytes(16).toString("base64url");
  const expiresAt =
    typeof body.expiresInDays === "number" && body.expiresInDays > 0
      ? new Date(Date.now() + body.expiresInDays * 24 * 60 * 60 * 1000)
      : null;
  const passcodeHash = body.passcode?.trim()
    ? hashPasscode(body.passcode.trim())
    : null;

  const defaultLabel =
    pinnedRevisionNo !== null
      ? `${drawing.title} (Rev.${pinnedRevisionNo} 版固定)`
      : `${drawing.title} (最新版追従)`;

  const created = await prisma.shareLink.create({
    data: {
      drawingId: drawing.id,
      token,
      label: (body.label || defaultLabel).trim(),
      pinnedRevisionNo,
      passcodeHash,
      expiresAt,
      isActive: true,
    },
  });

  const url = `${request.nextUrl.origin}/v/${created.token}`;
  const qrDataUrl = await QRCode.toDataURL(url, { margin: 1, width: 240 });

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
      accessCount: created.accessCount,
    },
  });
}
