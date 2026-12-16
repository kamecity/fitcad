import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { PlanType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";

export async function POST(request: NextRequest) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json()) as {
    id?: string;
    title?: string;
    sponsorName?: string;
    bannerText?: string;
    targetUrl?: string;
    placement?: string;
    targetPlans?: PlanType[];
    isActive?: boolean;
    priority?: number;
  };

  if (body.id) {
    const updated = await prisma.adCampaign.update({
      where: { id: body.id },
      data: {
        ...(body.title ? { title: body.title.trim() } : {}),
        ...(body.sponsorName ? { sponsorName: body.sponsorName.trim() } : {}),
        ...(body.bannerText ? { bannerText: body.bannerText.trim() } : {}),
        ...(body.targetUrl ? { targetUrl: body.targetUrl.trim() } : {}),
        ...(body.placement ? { placement: body.placement } : {}),
        ...(body.targetPlans ? { targetPlans: body.targetPlans } : {}),
        ...(typeof body.isActive === "boolean"
          ? { isActive: body.isActive }
          : {}),
        ...(typeof body.priority === "number" ? { priority: body.priority } : {}),
      },
    });
    return NextResponse.json({ ok: true, ad: updated });
  }

  const created = await prisma.adCampaign.create({
    data: {
      title: (body.title || "スポンサー広告").trim(),
      sponsorName: (body.sponsorName || "FitCAD Partner").trim(),
      bannerText: (body.bannerText || "").trim(),
      targetUrl: (body.targetUrl || "/settings").trim(),
      placement: body.placement || "DASHBOARD_TOP",
      targetPlans: body.targetPlans || ["PERSONAL_FREE", "CORPORATE_FREE"],
      isActive: body.isActive ?? true,
      priority: body.priority ?? 10,
    },
  });

  return NextResponse.json({ ok: true, ad: created });
}
