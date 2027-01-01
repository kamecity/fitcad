import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { PlanCode } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  buildTenantUpdateForPlan,
  syncCustomStripePriceForTenant,
} from "@/lib/stripe";
import {
  normalizeSysadminPlanCode,
  type UnifiedPlanCode,
} from "@/lib/sysadmin-plans";
import {
  deriveCanonicalPlanFromPlanCode,
  mergePlanControlIntoFeatureFlags,
} from "@/lib/plan-entitlements";
import {
  isContractPriceIncrease,
  readTenantContractConfig,
  resolveEffectiveMonthlyYen,
  sanitizeDiscountConfig,
  sanitizePartnerContractConfig,
  type ContractApplyTiming,
  type ContractAuditLogEntry,
  type ContractBillingCycle,
  type ContractPaymentMethod,
} from "@/lib/tenant-contract";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ tenantId: string }> }
) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { tenantId } = await context.params;
  const existing = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!existing) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    planCode?: PlanCode | UnifiedPlanCode;
    priceMode?: "standard" | "custom";
    customMonthlyPriceYen?: number | null;
    paymentMethod?: ContractPaymentMethod;
    billingCycle?: ContractBillingCycle;
    applyTiming?: ContractApplyTiming;
    customerNotifiedConfirmed?: boolean;
    memo?: string;
    discount?: unknown;
    partnerContract?: unknown;
  };

  const beforeConfig = readTenantContractConfig(existing.featureFlags);
  const beforePlanCode = normalizeSysadminPlanCode(existing.planCode);
  const beforeMonthlyYen = resolveEffectiveMonthlyYen(
    beforePlanCode,
    beforeConfig.customMonthlyPriceYen
  );

  const nextPlanCode: UnifiedPlanCode = normalizeSysadminPlanCode(
    body.planCode ?? existing.planCode
  );
  const nextCustomPriceYen: number | null =
    body.priceMode === "custom"
      ? typeof body.customMonthlyPriceYen === "number" &&
        Number.isFinite(body.customMonthlyPriceYen) &&
        body.customMonthlyPriceYen >= 0
        ? Math.round(body.customMonthlyPriceYen)
        : null
      : null;

  if (body.priceMode === "custom" && nextCustomPriceYen === null) {
    return NextResponse.json(
      { error: "個別月額料金は0円以上の数値で入力してください。" },
      { status: 400 }
    );
  }

  const nextPaymentMethod: ContractPaymentMethod =
    body.paymentMethod === "invoice" ? "invoice" : "card";
  const nextBillingCycle: ContractBillingCycle =
    body.billingCycle === "day_20" || body.billingCycle === "contract_date"
      ? body.billingCycle
      : "month_end";
  const applyTiming: ContractApplyTiming =
    body.applyTiming === "next_cycle" ? "next_cycle" : "immediate";
  const memo = typeof body.memo === "string" ? body.memo.trim().slice(0, 500) : "";

  const afterMonthlyYen = resolveEffectiveMonthlyYen(
    nextPlanCode,
    nextCustomPriceYen
  );
  const isIncrease = isContractPriceIncrease(beforeMonthlyYen, afterMonthlyYen);
  const customerNotifiedConfirmed = body.customerNotifiedConfirmed === true;

  if (isIncrease && !customerNotifiedConfirmed) {
    return NextResponse.json(
      {
        error:
          "値上げを伴う契約変更では「顧客への事前通知済み」チェックが必須です。",
      },
      { status: 400 }
    );
  }

  let stripeResult: { stripeSynced: boolean; stripePriceId: string | null; note?: string } = {
    stripeSynced: false,
    stripePriceId: null,
  };

  if (
    nextPaymentMethod === "card" &&
    (nextCustomPriceYen !== null ||
      afterMonthlyYen !== beforeMonthlyYen ||
      nextPlanCode !== beforePlanCode)
  ) {
    try {
      stripeResult = await syncCustomStripePriceForTenant({
        tenantId: existing.id,
        tenantName: existing.name,
        stripeSubscriptionId: existing.stripeSubscriptionId,
        monthlyYen: afterMonthlyYen,
        applyTiming,
        planCode: nextPlanCode,
      });
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Stripe カスタム価格の同期に失敗しました。",
        },
        { status: 500 }
      );
    }
  }

  const nowIso = new Date().toISOString();
  const auditEntry: ContractAuditLogEntry = {
    id: crypto.randomUUID(),
    changedAt: nowIso,
    changedBy: ctx.user.email,
    applyTiming,
    customerNotifiedConfirmed,
    memo,
    stripeSynced: stripeResult.stripeSynced,
    stripePriceId: stripeResult.stripePriceId,
    before: {
      planCode: beforePlanCode,
      monthlyPriceYen: beforeMonthlyYen,
      customMonthlyPriceYen: beforeConfig.customMonthlyPriceYen,
      paymentMethod: beforeConfig.paymentMethod,
      billingCycle: beforeConfig.billingCycle,
    },
    after: {
      planCode: nextPlanCode,
      monthlyPriceYen: afterMonthlyYen,
      customMonthlyPriceYen: nextCustomPriceYen,
      paymentMethod: nextPaymentMethod,
      billingCycle: nextBillingCycle,
    },
  };

  const currentFlags =
    existing.featureFlags &&
    typeof existing.featureFlags === "object" &&
    !Array.isArray(existing.featureFlags)
      ? (existing.featureFlags as Record<string, unknown>)
      : {};

  const nextContractBilling =
    applyTiming === "immediate"
      ? {
          customMonthlyPriceYen: nextCustomPriceYen,
          paymentMethod: nextPaymentMethod,
          billingCycle: nextBillingCycle,
          discount:
            body.discount !== undefined
              ? sanitizeDiscountConfig(body.discount)
              : beforeConfig.discount,
          partnerContract:
            body.partnerContract !== undefined
              ? sanitizePartnerContractConfig(body.partnerContract)
              : beforeConfig.partnerContract,
          pendingChange: null,
          auditLogs: [auditEntry, ...beforeConfig.auditLogs].slice(0, 50),
        }
      : {
          customMonthlyPriceYen: beforeConfig.customMonthlyPriceYen,
          paymentMethod: beforeConfig.paymentMethod,
          billingCycle: beforeConfig.billingCycle,
          discount:
            body.discount !== undefined
              ? sanitizeDiscountConfig(body.discount)
              : beforeConfig.discount,
          partnerContract:
            body.partnerContract !== undefined
              ? sanitizePartnerContractConfig(body.partnerContract)
              : beforeConfig.partnerContract,
          pendingChange: {
            requestedAt: nowIso,
            requestedBy: ctx.user.email,
            memo,
            target: auditEntry.after,
          },
          auditLogs: [auditEntry, ...beforeConfig.auditLogs].slice(0, 50),
        };

  const planBaseUpdate =
    applyTiming === "immediate"
      ? buildTenantUpdateForPlan(nextPlanCode, {
          seatLimit: existing.seatLimit,
          preserveCustomOverrides: true,
        })
      : {};

  const updatedFlagsBase =
    applyTiming === "immediate"
      ? mergePlanControlIntoFeatureFlags(currentFlags, {
          plan: deriveCanonicalPlanFromPlanCode(nextPlanCode),
        })
      : currentFlags;

  const updated = await prisma.tenant.update({
    where: { id: tenantId },
    data: {
      ...planBaseUpdate,
      featureFlags: {
        ...updatedFlagsBase,
        contractBilling: nextContractBilling,
      } as object,
      ...(memo
        ? { billingNote: `[${nowIso.slice(0, 10)}] ${memo}` }
        : {}),
    },
  });

  return NextResponse.json({
    ok: true,
    stripeSynced: stripeResult.stripeSynced,
    stripePriceId: stripeResult.stripePriceId,
    stripeNote: stripeResult.note ?? null,
    contractBilling: nextContractBilling,
    tenant: {
      id: updated.id,
      planCode: updated.planCode,
      planType: updated.planType,
      isAdHidden: updated.isAdHidden,
    },
  });
}
