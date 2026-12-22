import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createStealth404Response } from "@/lib/stealth-404";
import { verifyExternalApiRequest } from "@/lib/external-api-guard";
import { resolveModelPublicOrigin } from "@/lib/model-set-helper";

export async function POST(request: NextRequest) {
  const tenant = await verifyExternalApiRequest(request);
  if (!tenant) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    targetType?: "drawing" | "model";
    targetId?: string;
    label?: string;
    allowComments?: boolean;
    expiresInDays?: number;
  };

  const targetType = body.targetType === "model" ? "model" : "drawing";
  const targetId = typeof body.targetId === "string" ? body.targetId.trim() : "";
  if (!targetId) {
    return NextResponse.json(
      { error: "targetId を指定してください。" },
      { status: 400 }
    );
  }

  const allowComments = body.allowComments !== false;
  const expiresAt =
    typeof body.expiresInDays === "number" && body.expiresInDays > 0
      ? new Date(Date.now() + body.expiresInDays * 86400 * 1000)
      : null;
  const origin = resolveModelPublicOrigin(request);

  if (targetType === "model") {
    const model = await prisma.modelSet.findFirst({
      where: { id: targetId, tenantId: tenant.id, deletedAt: null },
    });
    if (!model) {
      return NextResponse.json({ error: "対象モデルが見つかりません。" }, { status: 404 });
    }
    const token =
      model.shareToken || crypto.randomBytes(18).toString("base64url");
    const updated = await prisma.modelSet.update({
      where: { id: model.id },
      data: {
        shareToken: token,
        shareActive: true,
        allowComments,
        shareExpiresAt: expiresAt,
      },
    });
    return NextResponse.json({
      ok: true,
      targetType: "model",
      token: updated.shareToken,
      shareUrl: `${origin}/v/model/${updated.shareToken}`,
      allowComments: updated.allowComments,
      expiresAt: updated.shareExpiresAt,
    });
  }

  const drawing = await prisma.drawing.findFirst({
    where: { id: targetId, tenantId: tenant.id, deletedAt: null },
  });
  if (!drawing) {
    return NextResponse.json({ error: "対象図面が見つかりません。" }, { status: 404 });
  }

  const token = crypto.randomBytes(18).toString("base64url");
  const link = await prisma.shareLink.create({
    data: {
      drawingId: drawing.id,
      token,
      label: typeof body.label === "string" ? body.label.slice(0, 100) : "外部API共有",
      isActive: true,
      allowComments,
      expiresAt,
    },
  });

  return NextResponse.json({
    ok: true,
    targetType: "drawing",
    token: link.token,
    shareUrl: `${origin}/v/${link.token}`,
    allowComments: link.allowComments,
    expiresAt: link.expiresAt,
  });
}
