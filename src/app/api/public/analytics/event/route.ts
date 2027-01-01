import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/session";
import { recordAnalyticsEvent } from "@/lib/analytics-store";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const raw = (await request.json().catch(() => null)) as {
    sessionId?: unknown;
    path?: unknown;
    action?: unknown;
    scope?: unknown;
    metadata?: unknown;
  } | null;

  if (!raw || typeof raw.path !== "string") {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  let userId: string | null = null;
  const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (sessionToken) {
    const payload = verifySessionToken(sessionToken);
    if (payload?.userId) {
      userId = payload.userId;
    }
  }

  const scope = raw.scope === "app" || userId ? "app" : "public";
  const sessionId =
    typeof raw.sessionId === "string" && raw.sessionId.trim()
      ? raw.sessionId.trim()
      : "anonymous";
  const action =
    typeof raw.action === "string" && raw.action.trim()
      ? raw.action.trim()
      : "page_view";
  const metadata =
    raw.metadata && typeof raw.metadata === "object" && !Array.isArray(raw.metadata)
      ? (raw.metadata as Record<string, unknown>)
      : null;

  try {
    await recordAnalyticsEvent({
      userId,
      sessionId,
      scope,
      path: raw.path,
      action,
      metadata,
    });
  } catch (err) {
    console.warn("[analytics] record error:", err);
  }

  return NextResponse.json({ ok: true });
}
