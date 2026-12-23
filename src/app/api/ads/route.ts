import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { planShowsAds } from "@/lib/quota";
import { createStealth404Response } from "@/lib/stealth-404";

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const adsEnabled = process.env.NEXT_PUBLIC_ENABLE_ADS === "true";
  if (
    !adsEnabled ||
    !planShowsAds(ctx.tenant.planType, {
      isAdHidden: ctx.tenant.isAdHidden,
      planCode: ctx.tenant.planCode,
    })
  ) {
    return NextResponse.json({ showAds: false, ads: [] });
  }

  const placement = request.nextUrl.searchParams.get("placement") || undefined;
  const ads = await prisma.adCampaign.findMany({
    where: {
      isActive: true,
      targetPlans: { has: ctx.tenant.planType },
      ...(placement ? { placement } : {}),
    },
    orderBy: [{ priority: "desc" }, { updatedAt: "desc" }],
  });

  return NextResponse.json({
    showAds: true,
    ads: ads.map((a) => ({
      id: a.id,
      title: a.title,
      sponsorName: a.sponsorName,
      bannerText: a.bannerText,
      targetUrl: a.targetUrl,
      placement: a.placement,
    })),
  });
}
