import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { PlanCode, StripeSubscriptionStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  buildTenantUpdateForPlan,
  getStripeWebhookSecret,
  resolvePlanCodeFromStripePriceId,
  verifyStripeWebhookSignature,
} from "@/lib/stripe";

interface StripeEventPayload {
  id: string;
  type: string;
  data: {
    object: Record<string, unknown>;
  };
}

function extractSubscriptionFields(subObj: Record<string, unknown>) {
  const subId = typeof subObj.id === "string" ? subObj.id : null;
  const customerId =
    typeof subObj.customer === "string" ? subObj.customer : null;
  const metadata = (subObj.metadata as Record<string, string> | undefined) || {};
  const cancelAtPeriodEnd = Boolean(subObj.cancel_at_period_end);
  const rawStatus = typeof subObj.status === "string" ? subObj.status : "";
  const currentPeriodEndSec =
    typeof subObj.current_period_end === "number"
      ? subObj.current_period_end
      : null;

  const itemsObj = subObj.items as
    | {
        data?: Array<{
          quantity?: number;
          price?: { id?: string };
        }>;
      }
    | undefined;
  const firstItem = itemsObj?.data?.[0];
  const priceId = firstItem?.price?.id || null;
  const quantity =
    typeof firstItem?.quantity === "number"
      ? firstItem.quantity
      : Number(metadata.seatLimit || 0) || undefined;

  return {
    subId,
    customerId,
    metadata,
    cancelAtPeriodEnd,
    rawStatus,
    currentPeriodEnd: currentPeriodEndSec
      ? new Date(currentPeriodEndSec * 1000)
      : null,
    priceId,
    quantity,
  };
}

function extractInvoiceSubscriptionId(
  obj: Record<string, unknown>
): string | null {
  if (typeof obj.subscription === "string" && obj.subscription) {
    return obj.subscription;
  }
  const parent = obj.parent as
    | { subscription_details?: { subscription?: unknown } }
    | undefined;
  const nested = parent?.subscription_details?.subscription;
  if (typeof nested === "string" && nested) {
    return nested;
  }
  return null;
}

export async function POST(request: NextRequest) {
  const webhookSecret = getStripeWebhookSecret();
  if (!webhookSecret) {
    return createStealth404Response();
  }

  const signature = request.headers.get("stripe-signature");
  const rawBody = await request.text();

  // 署名不正・未付与アクセスはステルス 0バイト 404 で遮断
  if (!verifyStripeWebhookSignature(rawBody, signature, webhookSecret)) {
    return createStealth404Response();
  }

  let event: StripeEventPayload;
  try {
    event = JSON.parse(rawBody) as StripeEventPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!event?.id || !event?.type) {
    return NextResponse.json({ error: "Malformed event" }, { status: 400 });
  }

  // 冪等性チェック（同一イベントIDの重複処理を防止）
  const alreadyProcessed = await prisma.stripeWebhookEvent.findUnique({
    where: { id: event.id },
  });
  if (alreadyProcessed) {
    return NextResponse.json({ received: true, duplicate: true });
  }

  const obj = event.data?.object || {};

  if (event.type === "checkout.session.completed") {
    const metadata = (obj.metadata as Record<string, string> | undefined) || {};
    const customerId = typeof obj.customer === "string" ? obj.customer : null;
    const subscriptionId =
      typeof obj.subscription === "string" ? obj.subscription : null;
    const tenantId = metadata.tenantId || null;

    const tenant = tenantId
      ? await prisma.tenant.findUnique({ where: { id: tenantId } })
      : customerId
        ? await prisma.tenant.findUnique({ where: { stripeCustomerId: customerId } })
        : null;

    if (tenant) {
      const defaultPaidPlan: PlanCode =
        tenant.tenantType === "CORPORATE" ? "CORP_STANDARD" : "PERSONAL_PRO";
      const planCode =
        resolvePlanCodeFromStripePriceId(null, metadata.planCode) ||
        defaultPaidPlan;
      const seatLimit = Number(metadata.seatLimit || tenant.seatLimit || 1);

      await prisma.tenant.update({
        where: { id: tenant.id },
        data: {
          ...buildTenantUpdateForPlan(planCode, {
            seatLimit,
            stripeCustomerId: customerId || tenant.stripeCustomerId,
            stripeSubscriptionId: subscriptionId || tenant.stripeSubscriptionId,
            stripeStatus: "ACTIVE",
            preserveCustomOverrides: true,
          }),
          billingStatus: "PAID",
          lastPaymentConfirmedAt: new Date(),
        },
      });
    }
  } else if (
    event.type === "customer.subscription.created" ||
    event.type === "customer.subscription.updated"
  ) {
    const info = extractSubscriptionFields(obj);
    const tenant =
      (info.metadata.tenantId &&
        (await prisma.tenant.findUnique({
          where: { id: info.metadata.tenantId },
        }))) ||
      (info.subId &&
        (await prisma.tenant.findUnique({
          where: { stripeSubscriptionId: info.subId },
        }))) ||
      (info.customerId &&
        (await prisma.tenant.findUnique({
          where: { stripeCustomerId: info.customerId },
        })));

    if (tenant) {
      let stripeStatus: StripeSubscriptionStatus = "ACTIVE";
      if (info.rawStatus === "canceled" || info.rawStatus === "unpaid") {
        stripeStatus = "CANCELED";
      } else if (info.rawStatus === "past_due") {
        stripeStatus = "PAST_DUE";
      } else if (info.cancelAtPeriodEnd) {
        stripeStatus = "CANCEL_AT_PERIOD_END";
      }

      if (stripeStatus === "CANCELED") {
        const freePlan: PlanCode =
          tenant.tenantType === "CORPORATE" ? "CORP_FREE" : "PERSONAL_FREE";
        await prisma.tenant.update({
          where: { id: tenant.id },
          data: buildTenantUpdateForPlan(freePlan, {
            seatLimit: tenant.tenantType === "CORPORATE" ? 3 : 1,
            stripeStatus: "CANCELED",
            currentPeriodEnd: info.currentPeriodEnd,
          }),
        });
      } else {
        const resolvedPlan =
          resolvePlanCodeFromStripePriceId(
            info.priceId,
            info.metadata.planCode
          ) || tenant.planCode;

        await prisma.tenant.update({
          where: { id: tenant.id },
          data: buildTenantUpdateForPlan(resolvedPlan, {
            seatLimit: info.quantity ?? tenant.seatLimit,
            stripeCustomerId: info.customerId || tenant.stripeCustomerId,
            stripeSubscriptionId: info.subId || tenant.stripeSubscriptionId,
            stripeStatus,
            currentPeriodEnd: info.currentPeriodEnd ?? tenant.currentPeriodEnd,
            preserveCustomOverrides: true,
          }),
        });
      }
    }
  } else if (event.type === "customer.subscription.deleted") {
    // 期間満了または即時解約による無料枠への自動降格
    const info = extractSubscriptionFields(obj);
    const tenant =
      (info.metadata.tenantId &&
        (await prisma.tenant.findUnique({
          where: { id: info.metadata.tenantId },
        }))) ||
      (info.subId &&
        (await prisma.tenant.findUnique({
          where: { stripeSubscriptionId: info.subId },
        }))) ||
      (info.customerId &&
        (await prisma.tenant.findUnique({
          where: { stripeCustomerId: info.customerId },
        })));

    if (tenant) {
      const freePlan: PlanCode =
        tenant.tenantType === "CORPORATE" ? "CORP_FREE" : "PERSONAL_FREE";
      await prisma.tenant.update({
        where: { id: tenant.id },
        data: buildTenantUpdateForPlan(freePlan, {
          seatLimit:
            tenant.tenantType === "CORPORATE"
              ? Math.max(3, tenant.seatLimit)
              : 1,
          stripeSubscriptionId: null,
          stripeStatus: "CANCELED",
          currentPeriodEnd: info.currentPeriodEnd,
        }),
      });
    }
  } else if (event.type === "invoice.payment_failed") {
    const customerId = typeof obj.customer === "string" ? obj.customer : null;
    const subId = extractInvoiceSubscriptionId(obj);
    const tenant =
      (subId &&
        (await prisma.tenant.findUnique({
          where: { stripeSubscriptionId: subId },
        }))) ||
      (customerId &&
        (await prisma.tenant.findUnique({
          where: { stripeCustomerId: customerId },
        })));

    if (tenant) {
      await prisma.tenant.update({
        where: { id: tenant.id },
        data: {
          stripeStatus: "PAST_DUE",
          billingStatus: "OVERDUE",
        },
      });
    }
  } else if (
    event.type === "invoice.paid" ||
    event.type === "invoice.payment_succeeded"
  ) {
    const customerId = typeof obj.customer === "string" ? obj.customer : null;
    const subId = extractInvoiceSubscriptionId(obj);
    const tenant =
      (subId &&
        (await prisma.tenant.findUnique({
          where: { stripeSubscriptionId: subId },
        }))) ||
      (customerId &&
        (await prisma.tenant.findUnique({
          where: { stripeCustomerId: customerId },
        })));

    if (tenant) {
      await prisma.tenant.update({
        where: { id: tenant.id },
        data: {
          billingStatus: "PAID",
          lastPaymentConfirmedAt: new Date(),
          ...(tenant.stripeStatus === "PAST_DUE"
            ? { stripeStatus: "ACTIVE" }
            : {}),
        },
      });
    }
  }

  await prisma.stripeWebhookEvent.create({
    data: {
      id: event.id,
      eventType: event.type,
    },
  });

  return NextResponse.json({ received: true });
}
