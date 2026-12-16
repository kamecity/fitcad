import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";

export async function POST(request: NextRequest) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json()) as {
    deviceId?: string;
    label?: string;
    isActive?: boolean;
  };

  const deviceId = (body.deviceId || "").trim();
  if (!deviceId) {
    return NextResponse.json(
      { error: "端末識別IDは必須です" },
      { status: 400 }
    );
  }

  const device = await prisma.adminApprovedDevice.upsert({
    where: { deviceId },
    update: {
      ...(body.label ? { label: body.label.trim() } : {}),
      isActive: body.isActive ?? true,
      approvedBy: ctx.user.email,
    },
    create: {
      deviceId,
      label: (body.label || "承認済み管理端末").trim(),
      approvedBy: ctx.user.email,
      isActive: body.isActive ?? true,
    },
  });

  return NextResponse.json({ ok: true, device });
}
