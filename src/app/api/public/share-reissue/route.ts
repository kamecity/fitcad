import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  getScheduleByShareToken,
  updateScheduleMemo,
} from "@/lib/schedule-memos";

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as {
    resourceType?: "drawing" | "model" | "schedule";
    token?: string;
  };
  const token = (body.token || "").trim();
  const resourceType = body.resourceType;
  if (!token || token.length < 8 || token.length > 128) {
    return createStealth404Response();
  }

  if (resourceType === "drawing") {
    const share = await prisma.shareLink.findUnique({
      where: { token },
      select: {
        id: true,
        isActive: true,
        drawing: { select: { deletedAt: true, tenant: { select: { isActive: true } } } },
      },
    });
    if (
      !share ||
      !share.isActive ||
      !share.drawing ||
      share.drawing.deletedAt !== null ||
      !share.drawing.tenant.isActive
    ) {
      return createStealth404Response();
    }
    await prisma.shareLink.update({
      where: { id: share.id },
      data: {
        reissueRequestedAt: new Date(),
        reissueRequestCount: { increment: 1 },
      },
    });
    return NextResponse.json({ ok: true });
  }

  if (resourceType === "model") {
    const model = await prisma.modelSet.findUnique({
      where: { shareToken: token },
      select: {
        id: true,
        shareActive: true,
        deletedAt: true,
        tenant: { select: { isActive: true } },
      },
    });
    if (!model || !model.shareActive || model.deletedAt !== null || !model.tenant.isActive) {
      return createStealth404Response();
    }
    await prisma.modelSet.update({
      where: { id: model.id },
      data: {
        shareReissueRequestedAt: new Date(),
        shareReissueRequestCount: { increment: 1 },
      },
    });
    return NextResponse.json({ ok: true });
  }

  if (resourceType === "schedule") {
    const schedule = await getScheduleByShareToken(token);
    if (!schedule || schedule.deletedAt || !schedule.shareActive) {
      return createStealth404Response();
    }
    await updateScheduleMemo(schedule.tenantId, schedule.id, {
      shareReissueRequestedAt: new Date().toISOString(),
      shareReissueRequestCount: (schedule.shareReissueRequestCount ?? 0) + 1,
    });
    return NextResponse.json({ ok: true });
  }

  return createStealth404Response();
}
