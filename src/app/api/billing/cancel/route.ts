import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  PAID_PLANS_COMING_SOON,
  PAID_PLANS_COMING_SOON_MESSAGE,
} from "@/lib/plans";
import { isStripeConfigured, stripeApiRequest } from "@/lib/stripe";

/**
 * サブスクリプションの期間満了解約予約（cancel_at_period_end: true）および解約予約取消（resume: true）
 * 期間満了日（currentPeriodEnd）までは有料機能・広告非表示を維持し、満了時の Webhook (customer.subscription.deleted) で自動的に無料枠へ降格させる。
 */
export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  if (ctx.membershipRole !== "OWNER" && ctx.membershipRole !== "ADMIN") {
    return NextResponse.json(
      { error: "解約手続きはOWNERまたはADMINのみ実行できます。" },
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    resume?: boolean;
  };
  if (PAID_PLANS_COMING_SOON && body.resume === true) {
    return NextResponse.json(
      { error: PAID_PLANS_COMING_SOON_MESSAGE },
      { status: 403 }
    );
  }
  const cancelAtPeriodEnd = !body.resume;

  if (!ctx.tenant.stripeSubscriptionId) {
    return NextResponse.json(
      { error: "現在解約可能な有料サブスクリプション契約がありません。" },
      { status: 400 }
    );
  }

  let periodEnd =
    ctx.tenant.currentPeriodEnd ||
    new Date(Date.now() + 30 * 86400 * 1000);

  if (
    isStripeConfigured() &&
    !ctx.tenant.stripeSubscriptionId.startsWith("sub_sandbox_")
  ) {
    try {
      const sub = await stripeApiRequest<{
        id: string;
        cancel_at_period_end: boolean;
        current_period_end?: number;
      }>(`/subscriptions/${ctx.tenant.stripeSubscriptionId}`, "POST", {
        cancel_at_period_end: cancelAtPeriodEnd,
      });
      if (sub.current_period_end) {
        periodEnd = new Date(sub.current_period_end * 1000);
      }
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Stripe 側の解約予約通信に失敗しました。",
        },
        { status: 500 }
      );
    }
  }

  const nextStatus = cancelAtPeriodEnd ? "CANCEL_AT_PERIOD_END" : "ACTIVE";
  const updated = await prisma.tenant.update({
    where: { id: ctx.tenant.id },
    data: {
      stripeStatus: nextStatus,
      currentPeriodEnd: periodEnd,
    },
  });

  return NextResponse.json({
    ok: true,
    stripeStatus: updated.stripeStatus,
    currentPeriodEnd: updated.currentPeriodEnd,
    message: cancelAtPeriodEnd
      ? "期間満了時の解約を予約しました。現在の契約期間満了日までは有料機能を引き続きご利用いただけます。"
      : "解約予約を取り消し、自動継続へ戻しました。",
  });
}
