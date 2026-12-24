import crypto from "node:crypto";
import type { PlanCode, Prisma, StripeSubscriptionStatus } from "@prisma/client";
import { getPlanDefinition, PLAN_DEFINITIONS } from "@/lib/plans";
import { MB_BYTES } from "@/lib/quota";

const STRIPE_API_BASE = "https://api.stripe.com/v1";

export function isStripeConfigured(): boolean {
  const key = (process.env.STRIPE_SECRET_KEY || "").trim();
  return key.startsWith("sk_test_") || key.startsWith("sk_live_");
}

export function getStripeWebhookSecret(): string {
  return (
    process.env.STRIPE_WEBHOOK_SECRET ||
    (process.env.NODE_ENV !== "production"
      ? "whsec_fitcad_local_dev_test_secret"
      : "")
  ).trim();
}

export function resolveStripePriceIdForPlan(
  planCode: PlanCode,
  billingInterval: "monthly" | "annual" = "monthly"
): string | null {
  const def = getPlanDefinition(planCode);
  if (billingInterval === "annual" && def.stripeAnnualPriceEnvKey) {
    return (process.env[def.stripeAnnualPriceEnvKey] || "").trim() || null;
  }
  if (def.stripePriceEnvKey) {
    return (process.env[def.stripePriceEnvKey] || "").trim() || null;
  }
  return null;
}

export function resolvePlanCodeFromStripePriceId(
  priceId: string | null | undefined,
  fallbackMetadataPlan?: string | null
): PlanCode | null {
  if (
    fallbackMetadataPlan &&
    fallbackMetadataPlan in PLAN_DEFINITIONS
  ) {
    return fallbackMetadataPlan as PlanCode;
  }
  if (!priceId) return null;
  for (const def of Object.values(PLAN_DEFINITIONS)) {
    if (
      def.stripePriceEnvKey &&
      process.env[def.stripePriceEnvKey]?.trim() === priceId
    ) {
      return def.code;
    }
    if (
      def.stripeAnnualPriceEnvKey &&
      process.env[def.stripeAnnualPriceEnvKey]?.trim() === priceId
    ) {
      return def.code;
    }
  }
  return null;
}

/**
 * Stripe API v1 REST リクエストヘルパー（外部SDK不要・エッジ/Node互換）
 */
export async function stripeApiRequest<T = Record<string, unknown>>(
  path: string,
  method: "GET" | "POST" | "DELETE" = "POST",
  formParams?: Record<string, string | number | boolean | undefined | null>
): Promise<T> {
  const secretKey = (process.env.STRIPE_SECRET_KEY || "").trim();
  if (!secretKey) {
    throw new Error("STRIPE_SECRET_KEY is not configured");
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${secretKey}`,
  };
  let body: string | undefined;
  if (formParams && method !== "GET") {
    const usp = new URLSearchParams();
    for (const [k, v] of Object.entries(formParams)) {
      if (v !== undefined && v !== null) {
        usp.append(k, String(v));
      }
    }
    body = usp.toString();
    headers["Content-Type"] = "application/x-www-form-urlencoded";
  }

  const res = await fetch(`${STRIPE_API_BASE}${path}`, {
    method,
    headers,
    body,
  });
  const json = (await res.json()) as T & {
    error?: { message?: string; code?: string };
  };
  if (!res.ok) {
    throw new Error(
      json?.error?.message || `Stripe API error (${res.status}) on ${path}`
    );
  }
  return json;
}

/**
 * Stripe Webhook 署名検証（t=...,v1=... HMAC-SHA256 + タイミング攻撃耐性 + リプレイ防止）
 * Stripe CLI (`stripe listen --forward-to localhost:3020/api/stripe/webhook` および互換 `/api/webhooks/stripe`) 完全互換
 */
export function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret: string,
  toleranceSec = 300
): boolean {
  if (!signatureHeader || !webhookSecret) return false;

  const parts = signatureHeader.split(",").map((s) => s.trim());
  let timestampStr = "";
  const v1Sigs: string[] = [];

  for (const part of parts) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    const k = part.slice(0, eqIdx);
    const v = part.slice(eqIdx + 1);
    if (k === "t") timestampStr = v;
    else if (k === "v1" && v) v1Sigs.push(v);
  }

  const timestamp = Number(timestampStr);
  if (!Number.isFinite(timestamp) || timestamp <= 0 || v1Sigs.length === 0) {
    return false;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (toleranceSec > 0 && Math.abs(nowSec - timestamp) > toleranceSec) {
    return false;
  }

  const signedPayload = `${timestamp}.${rawBody}`;
  const expectedHex = crypto
    .createHmac("sha256", webhookSecret)
    .update(signedPayload, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "utf8");

  for (const sig of v1Sigs) {
    const sigBuf = Buffer.from(sig, "utf8");
    if (
      sigBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(sigBuf, expectedBuf)
    ) {
      return true;
    }
  }
  return false;
}

export function computeStripeSignatureForTest(
  rawBody: string,
  secret: string,
  timestampSec = Math.floor(Date.now() / 1000)
): string {
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${timestampSec}.${rawBody}`, "utf8")
    .digest("hex");
  return `t=${timestampSec},v1=${sig}`;
}

/**
 * プランコードに基づき Tenant の DB 更新ペイロードを生成
 */
export function buildTenantUpdateForPlan(
  planCode: PlanCode,
  opts?: {
    seatLimit?: number;
    stripeCustomerId?: string | null;
    stripeSubscriptionId?: string | null;
    stripeStatus?: StripeSubscriptionStatus;
    currentPeriodEnd?: Date | null;
    preserveCustomOverrides?: boolean;
  }
): Prisma.TenantUpdateInput {
  const def = getPlanDefinition(planCode);
  const nextSeats =
    def.tenantType === "PERSONAL" && def.defaultSeatLimit <= 1
      ? 1
      : Math.max(1, opts?.seatLimit ?? def.defaultSeatLimit);

  const data: Prisma.TenantUpdateInput = {
    planCode: def.code,
    planType: def.legacyPlanType,
    isAdHidden: def.isAdHidden,
    seatLimit: nextSeats,
    maxBillableSeats: nextSeats,
    storageLimitMb: def.defaultStorageLimitMb,
    modelLimit: def.defaultModelLimit,
    clashCheckMonthlyLimit: def.clashCheckMonthlyLimit,
  };

  if (!opts?.preserveCustomOverrides) {
    data.quotaMaxDrawings = def.defaultMaxDrawings;
    data.quotaMaxDbBytes = BigInt(def.defaultStorageLimitMb) * BigInt(MB_BYTES);
  }
  if (opts?.stripeCustomerId !== undefined) {
    data.stripeCustomerId = opts.stripeCustomerId;
  }
  if (opts?.stripeSubscriptionId !== undefined) {
    data.stripeSubscriptionId = opts.stripeSubscriptionId;
  }
  if (opts?.stripeStatus !== undefined) {
    data.stripeStatus = opts.stripeStatus;
  }
  if (opts?.currentPeriodEnd !== undefined) {
    data.currentPeriodEnd = opts.currentPeriodEnd;
  }

  return data;
}

/**
 * 個別料金・プラン変更時に Stripe の非公開 Price を動的発行してサブスクリプションを差し替える。
 * Stripe 未設定または未契約（ローカル/請求書払い/サンドボックス仮ID）の場合はスキップする。
 */
export async function syncCustomStripePriceForTenant(params: {
  tenantId: string;
  tenantName: string;
  stripeSubscriptionId: string | null | undefined;
  monthlyYen: number;
  applyTiming: "immediate" | "next_cycle";
  planCode: PlanCode;
}): Promise<{ stripeSynced: boolean; stripePriceId: string | null; note?: string }> {
  const subId = (params.stripeSubscriptionId || "").trim();
  if (!subId || subId.startsWith("sub_sandbox_")) {
    return {
      stripeSynced: false,
      stripePriceId: null,
      note: "Stripe サブスクリプション未契約のためDB側のみ更新しました",
    };
  }
  if (!isStripeConfigured()) {
    return {
      stripeSynced: false,
      stripePriceId: null,
      note: "STRIPE_SECRET_KEY 未設定のためDB側のみ更新しました",
    };
  }

  const sub = await stripeApiRequest<{
    id: string;
    items?: { data?: Array<{ id?: string; price?: { product?: string } }> };
  }>(`/subscriptions/${subId}`, "GET");
  const firstItem = sub.items?.data?.[0];
  const itemId = firstItem?.id;
  if (!itemId) {
    throw new Error("Stripe サブスクリプションの明細IDを取得できませんでした。");
  }

  const existingProductId =
    typeof firstItem?.price?.product === "string"
      ? firstItem.price.product
      : undefined;

  const priceParams: Record<string, string | number | boolean | undefined> = {
    currency: "jpy",
    unit_amount: Math.max(0, Math.round(params.monthlyYen)),
    tax_behavior: "inclusive",
    "recurring[interval]": "month",
    "metadata[private_custom_price]": "true",
    "metadata[tenant_id]": params.tenantId,
    "metadata[plan_code]": params.planCode,
    nickname: `FitCAD Custom (${params.tenantId.slice(0, 8)})`,
  };
  if (existingProductId) {
    priceParams.product = existingProductId;
  } else {
    priceParams["product_data[name]"] = `FitCAD 個別契約 (${params.tenantName.slice(0, 40)})`;
  }

  const createdPrice = await stripeApiRequest<{ id: string }>(
    "/prices",
    "POST",
    priceParams
  );

  await stripeApiRequest(`/subscriptions/${subId}`, "POST", {
    "items[0][id]": itemId,
    "items[0][price]": createdPrice.id,
    proration_behavior:
      params.applyTiming === "immediate" ? "create_prorations" : "none",
  });

  return {
    stripeSynced: true,
    stripePriceId: createdPrice.id,
  };
}
