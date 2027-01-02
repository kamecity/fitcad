import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  claimLocalShareTokensForUser,
  GUEST_COOKIE_NAME,
  mergeGuestDeviceIntoUser,
} from "@/lib/guest-device";

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    drawingTokens?: string[];
    modelTokens?: string[];
    scheduleTokens?: string[];
  };

  const guestToken = request.cookies.get(GUEST_COOKIE_NAME)?.value;
  const cookieMerged = guestToken
    ? await mergeGuestDeviceIntoUser(guestToken, ctx.user)
    : {
        mergedComments: 0,
        mergedReplies: 0,
        mergedDrawings: 0,
        mergedModels: 0,
        mergedSchedules: 0,
      };

  const localClaimed = await claimLocalShareTokensForUser(
    ctx.user.id,
    ctx.tenant.id,
    {
      drawingTokens: Array.isArray(body.drawingTokens) ? body.drawingTokens : [],
      modelTokens: Array.isArray(body.modelTokens) ? body.modelTokens : [],
      scheduleTokens: Array.isArray(body.scheduleTokens)
        ? body.scheduleTokens
        : [],
    }
  );

  return NextResponse.json({
    ok: true,
    mergedComments: cookieMerged.mergedComments,
    mergedDrawings: cookieMerged.mergedDrawings + localClaimed.claimedDrawings,
    mergedModels: cookieMerged.mergedModels + localClaimed.claimedModels,
    mergedSchedules:
      cookieMerged.mergedSchedules + localClaimed.claimedSchedules,
  });
}
