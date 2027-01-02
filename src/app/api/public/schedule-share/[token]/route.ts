import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  getScheduleByShareToken,
  isScheduleShareValid,
  sanitizeScheduleForPublicView,
} from "@/lib/schedule-memos";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const schedule = await getScheduleByShareToken(token);
  if (!schedule || !isScheduleShareValid(schedule)) {
    return createStealth404Response();
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: schedule.tenantId },
    select: { isActive: true, name: true },
  });
  if (!tenant || !tenant.isActive) {
    return createStealth404Response();
  }

  return NextResponse.json({
    schedule: sanitizeScheduleForPublicView(schedule),
    workspaceName: tenant.name,
  });
}
