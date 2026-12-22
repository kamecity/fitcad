import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { normalizeUserDeviceSettings } from "@/lib/device-settings";
import { createStealth404Response } from "@/lib/stealth-404";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const deviceSettings = normalizeUserDeviceSettings(ctx.user.deviceSettings, {
    preferredTheme: ctx.user.preferredTheme,
    showCanvasGrid: ctx.user.showCanvasGrid,
  });

  return NextResponse.json({ deviceSettings });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    deviceSettings?: unknown;
  };

  const normalized = normalizeUserDeviceSettings(body.deviceSettings, {
    preferredTheme: ctx.user.preferredTheme,
    showCanvasGrid: ctx.user.showCanvasGrid,
  });

  await prisma.user.update({
    where: { id: ctx.user.id },
    data: {
      deviceSettings: normalized as unknown as object,
      preferredTheme: normalized.profiles.pc.theme,
      showCanvasGrid: normalized.profiles.pc.showGrid,
    },
  });

  return NextResponse.json({
    ok: true,
    deviceSettings: normalized,
  });
}
