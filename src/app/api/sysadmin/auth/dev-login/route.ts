import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  countXffEntries,
  evaluateSysadminGate,
  extractProxyDeviceId,
  isAllowedSysadminEmail,
  logSysadminGuardDenied,
  resolveClientIpFromHeaders,
} from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  isLocalDevLoginEnabled,
  SYSADMIN_SESSION_COOKIE_NAME,
  signSysadminSessionToken,
} from "@/lib/session";

export async function POST(request: NextRequest) {
  // 本番環境または無効化時は完全に無効化し 0バイト 404 を返す
  if (!isLocalDevLoginEnabled()) {
    return createStealth404Response();
  }

  const clientIp = resolveClientIpFromHeaders(request.headers);
  const deviceId = extractProxyDeviceId(request);
  const gate = await evaluateSysadminGate(clientIp, deviceId);
  if (!gate.allowed) {
    logSysadminGuardDenied(
      "auth-api",
      "/api/sysadmin/auth/dev-login",
      "ip_or_device_mismatch",
      {
        xffCount: countXffEntries(request.headers),
        hasRealIp: Boolean(request.headers.get("x-real-ip")),
        hasDeviceId: Boolean(deviceId),
      }
    );
    return createStealth404Response();
  }

  const body = (await request.json().catch(() => ({}))) as {
    email?: string;
    displayName?: string;
  };
  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!isAllowedSysadminEmail(email)) {
    logSysadminGuardDenied(
      "auth-api",
      "/api/sysadmin/auth/dev-login",
      "email_mismatch"
    );
    return createStealth404Response();
  }

  const existingUser = await prisma.user
    .findFirst({
      where: { email, isActive: true },
      orderBy: { createdAt: "asc" },
    })
    .catch(() => null);

  const token = signSysadminSessionToken({
    email,
    googleSub: existingUser?.googleSub || "dev-sysadmin-sub",
    displayName:
      (typeof body.displayName === "string" && body.displayName.trim()) ||
      existingUser?.displayName ||
      "システム管理者（ローカル検証）",
    userId: existingUser?.id,
  });

  const response = NextResponse.json({
    ok: true,
    redirectTo: "/sysadmin",
  });
  response.cookies.set(SYSADMIN_SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
    maxAge: 60 * 60 * 12,
  });
  return response;
}
