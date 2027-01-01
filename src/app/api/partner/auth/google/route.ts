import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  PARTNER_SESSION_COOKIE_NAME,
  signPartnerSessionToken,
  verifyFirebaseIdToken,
} from "@/lib/session";

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as {
    idToken?: string;
  };
  if (!body?.idToken || typeof body.idToken !== "string") {
    return NextResponse.json(
      { error: "認証トークンが不足しています。" },
      { status: 400 }
    );
  }

  const verified = await verifyFirebaseIdToken(body.idToken);
  if (!verified) {
    return NextResponse.json(
      { error: "Googleアカウント認証に失敗しました。" },
      { status: 401 }
    );
  }

  const email = verified.email.trim().toLowerCase();
  const displayName = verified.name || email.split("@")[0] || "販売パートナー";

  // サービス本体（fitcad_session / User テーブル）には一切触れず、専用Cookieのみ発行
  const token = signPartnerSessionToken({
    email,
    googleSub: verified.uid,
    displayName,
  });

  const response = NextResponse.json({
    ok: true,
    partnerUser: { email, displayName },
  });
  response.headers.set("x-robots-tag", "noindex, nofollow, noarchive");
  response.headers.set("cache-control", "no-store");
  response.cookies.set(PARTNER_SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return response;
}
