import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";

const VALID_OUTPUT_PAPERS = new Set(["A1", "A2", "A3", "A4"]);
const VALID_OUTPUT_SCALES = new Set([
  "1:10",
  "1:20",
  "1:30",
  "1:50",
  "1:100",
  "1:200",
  "1:500",
]);

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    displayName?: string;
    personalTitle?: string;
    corporateTitles?: Record<string, string>;
    preferredLanguage?: string;
    preferredTheme?: string;
    showCanvasGrid?: boolean;
    defaultOutputPaperSize?: string;
    defaultOutputScale?: string;
  };

  const nextPaper =
    body.defaultOutputPaperSize &&
    VALID_OUTPUT_PAPERS.has(body.defaultOutputPaperSize.trim())
      ? body.defaultOutputPaperSize.trim()
      : undefined;

  const nextScale =
    body.defaultOutputScale &&
    (VALID_OUTPUT_SCALES.has(body.defaultOutputScale.trim()) ||
      /^1:\d{1,4}$/.test(body.defaultOutputScale.trim()))
      ? body.defaultOutputScale.trim()
      : undefined;

  const nextPersonalTitle =
    typeof body.personalTitle === "string"
      ? body.personalTitle.trim().slice(0, 60)
      : undefined;

  const updated = await prisma.user.update({
    where: { id: ctx.user.id },
    data: {
      ...(body.displayName && body.displayName.trim()
        ? { displayName: body.displayName.trim().slice(0, 80) }
        : {}),
      ...(nextPersonalTitle !== undefined
        ? { personalTitle: nextPersonalTitle }
        : {}),
      ...(body.preferredLanguage
        ? { preferredLanguage: body.preferredLanguage }
        : {}),
      ...(body.preferredTheme ? { preferredTheme: body.preferredTheme } : {}),
      ...(typeof body.showCanvasGrid === "boolean"
        ? { showCanvasGrid: body.showCanvasGrid }
        : {}),
      ...(nextPaper ? { defaultOutputPaperSize: nextPaper } : {}),
      ...(nextScale ? { defaultOutputScale: nextScale } : {}),
    },
  });

  // Update per-corporate-tenant commentTitle on active Membership rows owned by this user
  if (body.corporateTitles && typeof body.corporateTitles === "object") {
    const entries = Object.entries(body.corporateTitles);
    for (const [key, rawTitle] of entries) {
      if (typeof rawTitle !== "string") continue;
      const cleanTitle = rawTitle.trim().slice(0, 60);
      await prisma.membership.updateMany({
        where: {
          userId: ctx.user.id,
          OR: [{ id: key }, { tenantId: key }],
          tenant: { tenantType: "CORPORATE" },
        },
        data: { commentTitle: cleanTitle },
      });
    }
  }

  return NextResponse.json({
    ok: true,
    user: {
      id: updated.id,
      displayName: updated.displayName,
      personalTitle: updated.personalTitle,
      preferredLanguage: updated.preferredLanguage,
      preferredTheme: updated.preferredTheme,
      showCanvasGrid: updated.showCanvasGrid,
      defaultOutputPaperSize: updated.defaultOutputPaperSize,
      defaultOutputScale: updated.defaultOutputScale,
    },
  });
}
