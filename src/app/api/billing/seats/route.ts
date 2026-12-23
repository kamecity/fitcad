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
 * 法人プランのシート数（seatLimit）変更と Stripe サブスクリプション quantity 同期（自動日割り proration）
 */
export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  if (PAID_PLANS_COMING_SOON) {
    return NextResponse.json(
      { error: PAID_PLANS_COMING_SOON_MESSAGE },
      { status: 403 }
    );
  }

  if (
    ctx.tenant.tenantType !== "CORPORATE" ||
    (ctx.membershipRole !== "OWNER" && ctx.membershipRole !== "ADMIN")
  ) {
    return NextResponse.json(
      { error: "シート数の変更は法人OWNERまたはADMINのみ実行できます。" },
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    seatLimit?: number;
  };
  const nextSeats =
    typeof body.seatLimit === "number" ? Math.floor(body.seatLimit) : NaN;
  if (!Number.isFinite(nextSeats) || nextSeats < 1 || nextSeats > 2000) {
    return NextResponse.json(
      { error: "シート数は 1〜2,000 の整数で指定してください。" },
      { status: 400 }
    );
  }

  if (ctx.tenant.planCode === "CORP_FREE" && nextSeats > 3) {
    return NextResponse.json(
      {
        error:
          "法人無料トライアルの上限は3シートです。4名以上で利用する場合は法人スタンダードプランへアップグレードしてください。",
      },
      { status: 400 }
    );
  }

  const activeSeatCount = await prisma.membership.count({
    where: {
      tenantId: ctx.tenant.id,
      status: "ACTIVE",
      user: { isActive: true, isSuspended: false },
    },
  });
  if (nextSeats < activeSeatCount) {
    return NextResponse.json(
      {
        error: `現在 ${activeSeatCount} 名の有効メンバーが所属しています。シート数を減らす前に不要なメンバーのアクセスを解除（REVOKED）してください。`,
      },
      { status: 400 }
    );
  }

  // Sync Stripe subscription item quantity with automatic proration
  if (
    ctx.tenant.stripeSubscriptionId &&
    isStripeConfigured() &&
    !ctx.tenant.stripeSubscriptionId.startsWith("sub_sandbox_")
  ) {
    try {
      const sub = await stripeApiRequest<{
        id: string;
        items?: { data?: Array<{ id: string }> };
      }>(`/subscriptions/${ctx.tenant.stripeSubscriptionId}`, "GET");
      const firstItemId = sub.items?.data?.[0]?.id;
      if (firstItemId) {
        await stripeApiRequest(
          `/subscriptions/${ctx.tenant.stripeSubscriptionId}`,
          "POST",
          {
            "items[0][id]": firstItemId,
            "items[0][quantity]": nextSeats,
            proration_behavior: "create_prorations",
            "metadata[seatLimit]": nextSeats,
          }
        );
      }
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Stripe サブスクリプションのシート数更新に失敗しました。",
        },
        { status: 500 }
      );
    }
  }

  const updated = await prisma.tenant.update({
    where: { id: ctx.tenant.id },
    data: {
      seatLimit: nextSeats,
      maxBillableSeats: nextSeats,
    },
  });

  return NextResponse.json({
    ok: true,
    seatLimit: updated.seatLimit,
    activeSeatCount,
    message: `契約シート上限を ${updated.seatLimit} 名に更新しました（Stripe 日割り自動計算連動）。`,
  });
}
