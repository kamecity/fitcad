import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json()) as {
    displayName?: string;
    preferredLanguage?: string;
    preferredTheme?: string;
  };

  const updated = await prisma.user.update({
    where: { id: ctx.user.id },
    data: {
      ...(body.displayName ? { displayName: body.displayName.trim() } : {}),
      ...(body.preferredLanguage
        ? { preferredLanguage: body.preferredLanguage }
        : {}),
      ...(body.preferredTheme ? { preferredTheme: body.preferredTheme } : {}),
    },
  });

  return NextResponse.json({
    ok: true,
    user: {
      id: updated.id,
      displayName: updated.displayName,
      preferredLanguage: updated.preferredLanguage,
      preferredTheme: updated.preferredTheme,
    },
  });
}
