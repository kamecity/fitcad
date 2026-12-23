import { NextResponse } from "next/server";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { SESSION_COOKIE_NAME } from "@/lib/session";

export async function POST() {
  const ctx = await getSysadminAuthenticatedContext(
    "/api/sysadmin/stop-impersonate"
  );
  if (!ctx) {
    return createStealth404Response();
  }

  const response = NextResponse.json({
    ok: true,
    redirectTo: "/sysadmin",
  });
  // Clear only the impersonated regular user session cookie; dedicated sysadmin cookie stays active
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });

  return response;
}
