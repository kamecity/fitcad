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
  SYSADMIN_SESSION_COOKIE_NAME,
  signSysadminSessionToken,
  verifyFirebaseIdToken,
} from "@/lib/session";

export async function POST(request: NextRequest) {
  const clientIp = resolveClientIpFromHeaders(request.headers);
  const deviceId = extractProxyDeviceId(request);
  const gate = await evaluateSysadminGate(clientIp, deviceId);
  if (!gate.allowed) {
    logSysadminGuardDenied(
      "auth-api",
      "/api/sysadmin/auth/google",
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
    idToken?: string;
  };
  if (!body?.idToken || typeof body.idToken !== "string") {
    logSysadminGuardDenied(
      "auth-api",
      "/api/sysadmin/auth/google",
      "invalid_firebase_token"
    );
    return createStealth404Response();
  }

  const verified = await verifyFirebaseIdToken(body.idToken);
  if (!verified) {
    logSysadminGuardDenied(
      "auth-api",
      "/api/sysadmin/auth/google",
      "invalid_firebase_token"
    );
    return createStealth404Response();
  }

  const email = verified.email.trim().toLowerCase();
  if (!isAllowedSysadminEmail(email)) {
    logSysadminGuardDenied(
      "auth-api",
      "/api/sysadmin/auth/google",
      "email_mismatch"
    );
    return createStealth404Response();
  }

  // Optional sync with existing User row; sysadmin login does NOT depend on regular account existence
  const existingUser = await prisma.user
    .findFirst({
      where: { email, isActive: true },
      orderBy: { createdAt: "asc" },
    })
    .catch(() => null);

  if (existingUser) {
    await prisma.user
      .update({
        where: { id: existingUser.id },
        data: {
          googleSub: existingUser.googleSub || verified.uid,
          firebaseUid: verified.uid,
          lastLoginAt: new Date(),
          systemRole: "SYSADMIN",
        },
      })
      .catch(() => {});
  }

  const token = signSysadminSessionToken({
    email,
    googleSub: verified.uid,
    displayName: verified.name || email.split("@")[0] || "システム管理者",
    userId: existingUser?.id,
  });

  const response = NextResponse.json({
    ok: true,
    redirectTo: "/sysadmin",
  });
  response.cookies.set(SYSADMIN_SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
  return response;
}
