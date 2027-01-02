import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  attachGuestCookie,
  findGuestDeviceByToken,
  getOrCreateGuestDevice,
  GUEST_COOKIE_NAME,
} from "@/lib/guest-device";
import {
  getScheduleByShareToken,
  sanitizeScheduleForPublicView,
} from "@/lib/schedule-memos";
import { evaluateShareAccessState } from "@/lib/share-policy";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const schedule = await getScheduleByShareToken(token);
  if (!schedule || schedule.deletedAt || !schedule.shareActive) {
    return createStealth404Response();
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: schedule.tenantId },
    select: { isActive: true, name: true },
  });
  if (!tenant || !tenant.isActive) {
    return createStealth404Response();
  }

  const ctx = await getAuthenticatedContext();
  const accessState = evaluateShareAccessState({
    isActive: schedule.shareActive,
    expiresAt: schedule.shareExpiresAt,
    guestExpiresAt: schedule.shareGuestExpiresAt,
    createdAt: schedule.createdAt,
    isAuthenticated: Boolean(ctx),
  });
  if (accessState === "not_found") {
    return createStealth404Response();
  }
  if (accessState !== "active") {
    return NextResponse.json(
      {
        expired: true,
        canExtendWithFreeAccount: accessState === "guest_expired_can_extend",
      },
      { status: 410 }
    );
  }

  const existingGuestToken = request.cookies.get(GUEST_COOKIE_NAME)?.value;
  let guest = await findGuestDeviceByToken(existingGuestToken);
  let issuedNewCookie = false;
  if (!ctx) {
    if (!guest) {
      guest = await getOrCreateGuestDevice(existingGuestToken);
      issuedNewCookie = true;
    }
    await prisma.guestSharedSchedule.upsert({
      where: {
        guestDeviceId_scheduleId: {
          guestDeviceId: guest.id,
          scheduleId: schedule.id,
        },
      },
      update: {
        shareToken: token,
        lastViewedAt: new Date(),
      },
      create: {
        guestDeviceId: guest.id,
        scheduleId: schedule.id,
        shareToken: token,
        lastViewedAt: new Date(),
      },
    });
  }

  const res = NextResponse.json({
    schedule: sanitizeScheduleForPublicView(schedule),
    workspaceName: tenant.name,
    shareControls: {
      disableDownload: Boolean(schedule.shareDisableDownload),
      disableCopy: Boolean(schedule.shareDisableCopy),
      disableReshare: Boolean(schedule.shareDisableReshare),
      expiresAt: schedule.shareExpiresAt,
      guestExpiresAt: schedule.shareGuestExpiresAt ?? null,
    },
  });
  if (issuedNewCookie && guest) {
    attachGuestCookie(res, guest.token);
  }
  return res;
}
