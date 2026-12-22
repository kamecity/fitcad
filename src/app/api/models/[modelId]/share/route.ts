import crypto from "node:crypto";
import QRCode from "qrcode";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { resolveModelPublicOrigin } from "@/lib/model-set-helper";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ modelId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { modelId } = await context.params;
  const modelSet = await prisma.modelSet.findFirst({
    where: { id: modelId, tenantId: ctx.tenant.id, deletedAt: null },
  });
  if (!modelSet) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    shareActive?: boolean;
    allowComments?: boolean;
    rotateToken?: boolean;
  };

  const nextActive =
    typeof body.shareActive === "boolean" ? body.shareActive : true;
  const nextAllowComments =
    typeof body.allowComments === "boolean"
      ? body.allowComments
      : modelSet.allowComments;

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
    },
  });

  const origin = resolveModelPublicOrigin(request);
  const shareUrl = `${origin}/v/model/${updated.shareToken}`;
  const qrDataUrl = updated.shareActive
    ? await QRCode.toDataURL(shareUrl, { margin: 2, width: 320 })
    : "";

  return NextResponse.json({
    ok: true,
    shareToken: updated.shareToken,
    shareActive: updated.shareActive,
    allowComments: updated.allowComments,
    shareUrl,
    qrDataUrl,
  });
}
