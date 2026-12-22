import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { getOrCreateSystemConfig } from "@/lib/quota";

export async function PATCH(request: NextRequest) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  await getOrCreateSystemConfig();
  const body = (await request.json().catch(() => ({}))) as {
    externalApiEnabled?: boolean;
  };

  if (typeof body.externalApiEnabled !== "boolean") {
    return NextResponse.json(
      { error: "externalApiEnabled (boolean) を指定してください。" },
      { status: 400 }
    );
  }

  const updated = await prisma.systemConfig.update({
    where: { id: "default" },
    data: { externalApiEnabled: body.externalApiEnabled },
  });

  return NextResponse.json({
    ok: true,
    externalApiEnabled: updated.externalApiEnabled,
  });
}
