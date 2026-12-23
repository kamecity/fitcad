import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  countXffEntries,
  evaluateSysadminGate,
  extractProxyDeviceId,
  logSysadminGuardDenied,
  resolveClientIpFromHeaders,
} from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { SYSADMIN_SESSION_COOKIE_NAME } from "@/lib/session";

export async function POST(request: NextRequest) {
  const clientIp = resolveClientIpFromHeaders(request.headers);
  const deviceId = extractProxyDeviceId(request);
  const gate = await evaluateSysadminGate(clientIp, deviceId);
  if (!gate.allowed) {
    logSysadminGuardDenied(
      "auth-api",
      "/api/sysadmin/auth/logout",
      "ip_or_device_mismatch",
      {
        xffCount: countXffEntries(request.headers),
        hasRealIp: Boolean(request.headers.get("x-real-ip")),
        hasDeviceId: Boolean(deviceId),
      }
    );
    return createStealth404Response();
  }

  const response = NextResponse.json({
    ok: true,
    redirectTo: "/sysadmin/login",
  });
  // Clear ONLY the dedicated sysadmin session cookie; regular fitcad_session remains untouched
  response.cookies.set(SYSADMIN_SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}
