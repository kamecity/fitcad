import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { resolveModelPublicOrigin } from "@/lib/model-set-helper";
import { isStripeConfigured, stripeApiRequest } from "@/lib/stripe";

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  if (ctx.membershipRole !== "OWNER" && ctx.membershipRole !== "ADMIN") {
    return NextResponse.json(
      { error: "請求管理ポータルはOWNERまたはADMINのみ開けます。" },
      { status: 403 }
    );
  }

  if (!ctx.tenant.stripeCustomerId) {
    return NextResponse.json(
      { error: "有効なStripe顧客情報が存在しません（有料プラン契約後に利用可能です）。" },
      { status: 400 }
    );
  }

  const origin = resolveModelPublicOrigin(request);
  const returnPath =
    ctx.tenant.tenantType === "CORPORATE" ? "/tenant-admin" : "/settings";

  if (isStripeConfigured()) {
    try {
      const portal = await stripeApiRequest<{ url: string }>(
        "/billing_portal/sessions",
        "POST",
        {
          customer: ctx.tenant.stripeCustomerId,
          return_url: `${origin}${returnPath}`,
        }
      );
      return NextResponse.json({
        ok: true,
        portalUrl: portal.url,
      });
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Stripe Customer Portal の起動に失敗しました。",
        },
        { status: 500 }
      );
    }
  }

  if (process.env.NODE_ENV !== "production") {
    return NextResponse.json({
      ok: true,
      mode: "local_sandbox_simulated",
      portalUrl: `${origin}${returnPath}?portal=sandbox`,
    });
  }

  return NextResponse.json(
    { error: "STRIPE_SECRET_KEY が未設定です。" },
    { status: 503 }
  );
}
