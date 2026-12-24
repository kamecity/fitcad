import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { PlanCode } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  getPlanDefinition,
  PAID_PLANS_COMING_SOON,
  PAID_PLANS_COMING_SOON_MESSAGE,
  PLAN_DEFINITIONS,
} from "@/lib/plans";
import { resolveModelPublicOrigin } from "@/lib/model-set-helper";
import {
  buildTenantUpdateForPlan,
  isStripeConfigured,
  resolveStripePriceIdForPlan,
  stripeApiRequest,
} from "@/lib/stripe";

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  if (PAID_PLANS_COMING_SOON) {
    return NextResponse.json(
      { error: PAID_PLANS_COMING_SOON_MESSAGE },
      { status: 403 }
    );
  }

  if (ctx.membershipRole !== "OWNER" && ctx.membershipRole !== "ADMIN") {
    return NextResponse.json(
      { error: "プラン変更はワークスペースのOWNERまたはADMINのみ実行できます。" },
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    planCode?: PlanCode;
    billingInterval?: "monthly" | "annual";
    paymentMethod?: "card" | "bank_transfer";
    seatCount?: number;
  };

  if (!body.planCode || !(body.planCode in PLAN_DEFINITIONS)) {
    return NextResponse.json(
      { error: "有効なプランコードを指定してください。" },
      { status: 400 }
    );
  }

  const planDef = getPlanDefinition(body.planCode);
  if (!planDef.isPublic || planDef.hiddenFromTenantAdmin) {
    return NextResponse.json(
      { error: "このプランはセルフサービス画面からは選択できません。" },
      { status: 403 }
    );
  }
  if (planDef.tenantType !== ctx.tenant.tenantType) {
    return NextResponse.json(
      {
        error:
          ctx.tenant.tenantType === "PERSONAL"
            ? "個人ワークスペースでは個人プランのみ選択できます（法人プランをご利用の場合は先に法人ワークスペースを開設してください）。"
            : "法人ワークスペースでは法人プランのみ選択できます。",
      },
      { status: 400 }
    );
  }

  if (!planDef.isPaid) {
    return NextResponse.json(
      { error: "無料プランへの変更は「解約する（期間満了で無料枠へ移行）」から実行してください。" },
      { status: 400 }
    );
  }

  const interval = body.billingInterval === "annual" ? "annual" : "monthly";
  const wantBankTransfer =
    body.paymentMethod === "bank_transfer" &&
    planDef.allowsBankTransferAnnual &&
    interval === "annual";

  const quantity =
    ctx.tenant.tenantType === "CORPORATE"
      ? Math.max(1, Math.min(1000, Math.floor(body.seatCount || ctx.tenant.seatLimit || 5)))
      : 1;

  const origin = resolveModelPublicOrigin(request);
  const returnPath =
    ctx.tenant.tenantType === "CORPORATE" ? "/admin" : "/settings";

  // Production / Test Stripe API Mode (when sk_test_... / sk_live_... is configured)
  if (isStripeConfigured()) {
    try {
      let customerId = ctx.tenant.stripeCustomerId;
      if (!customerId) {
        const customer = await stripeApiRequest<{ id: string }>("/customers", "POST", {
          email: ctx.user.email,
          name: ctx.tenant.name,
          "metadata[tenantId]": ctx.tenant.id,
          "metadata[tenantCode]": ctx.tenant.tenantCode,
          "metadata[tenantNumber]": ctx.tenant.tenantNumber,
        });
        customerId = customer.id;
        await prisma.tenant.update({
          where: { id: ctx.tenant.id },
          data: { stripeCustomerId: customerId },
        });
      }

      const configuredPriceId = resolveStripePriceIdForPlan(planDef.code, interval);
      const unitAmountYen =
        interval === "annual" && planDef.annualPriceYen
          ? planDef.annualPriceYen
          : planDef.monthlyPriceYen;

      const params: Record<string, string | number | boolean> = {
        mode: "subscription",
        customer: customerId,
        success_url: `${origin}${returnPath}?billing=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}${returnPath}?billing=cancel`,
        "metadata[tenantId]": ctx.tenant.id,
        "metadata[planCode]": planDef.code,
        "metadata[seatLimit]": quantity,
        "subscription_data[metadata][tenantId]": ctx.tenant.id,
        "subscription_data[metadata][planCode]": planDef.code,
        "subscription_data[metadata][seatLimit]": quantity,
        "line_items[0][quantity]": quantity,
      };

      if (configuredPriceId) {
        params["line_items[0][price]"] = configuredPriceId;
      } else {
        params["line_items[0][price_data][currency]"] = "jpy";
        params["line_items[0][price_data][unit_amount]"] = unitAmountYen;
        params["line_items[0][price_data][tax_behavior]"] = "inclusive";
        params["line_items[0][price_data][recurring][interval]"] =
          interval === "annual" ? "year" : "month";
        params["line_items[0][price_data][product_data][name]"] = `FitCAD ${planDef.name}`;
      }

      if (wantBankTransfer) {
        // 法人年額契約向け 銀行振込（自動入金消込）＋カード併用
        params["payment_method_types[0]"] = "card";
        params["payment_method_types[1]"] = "customer_balance";
        params["payment_method_options[customer_balance][funding_type]"] =
          "bank_transfer";
        params["payment_method_options[customer_balance][bank_transfer][type]"] =
          "jp_bank_transfer";
      } else {
        params["payment_method_types[0]"] = "card";
      }

      const session = await stripeApiRequest<{ id: string; url: string }>(
        "/checkout/sessions",
        "POST",
        params
      );

      return NextResponse.json({
        ok: true,
        mode: "stripe_live_or_test",
        checkoutUrl: session.url,
        sessionId: session.id,
      });
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Stripe Checkout セッションの作成に失敗しました。",
        },
        { status: 500 }
      );
    }
  }

  // Development Sandbox Fallback (when STRIPE_SECRET_KEY is not yet set in local .env)
  if (process.env.NODE_ENV !== "production") {
    const periodEnd = new Date(
      Date.now() + (interval === "annual" ? 365 : 30) * 86400 * 1000
    );
    const updated = await prisma.tenant.update({
      where: { id: ctx.tenant.id },
      data: {
        ...buildTenantUpdateForPlan(planDef.code, {
          seatLimit: quantity,
          stripeCustomerId:
            ctx.tenant.stripeCustomerId || `cus_sandbox_${ctx.tenant.tenantNumber}`,
          stripeSubscriptionId:
            ctx.tenant.stripeSubscriptionId ||
            `sub_sandbox_${ctx.tenant.tenantNumber}`,
          stripeStatus: "ACTIVE",
          currentPeriodEnd: periodEnd,
        }),
        billingStatus: "PAID",
        lastPaymentConfirmedAt: new Date(),
      },
    });

    return NextResponse.json({
      ok: true,
      mode: "local_sandbox_simulated",
      checkoutUrl: `${origin}${returnPath}?billing=sandbox_activated&plan=${updated.planCode}`,
      planCode: updated.planCode,
      stripeStatus: updated.stripeStatus,
    });
  }

  return NextResponse.json(
    { error: "決済設定（STRIPE_SECRET_KEY）が未構成です。" },
    { status: 503 }
  );
}
