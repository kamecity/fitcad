import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { PlanCode, PlanType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext, normalizeIp } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { MB_BYTES } from "@/lib/quota";
import { PLAN_DEFINITIONS } from "@/lib/plans";
import { buildTenantUpdateForPlan } from "@/lib/stripe";
import { generateExternalApiKey } from "@/lib/external-api-guard";
import {
  CANONICAL_PLAN_SPECS,
  isCanonicalPlanId,
  mapCanonicalPlanToLegacyPlanCode,
  mergePlanControlIntoFeatureFlags,
  readTenantPlanControl,
  type CanonicalPlanId,
} from "@/lib/plan-entitlements";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ tenantId: string }> }
) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { tenantId } = await context.params;
  const existing = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!existing) return createStealth404Response();

  const body = (await request.json()) as {
    name?: string;
    planType?: PlanType;
    planCode?: PlanCode;
    seatLimit?: number;
    maxBillableSeats?: number;
    storageLimitMb?: number;
    clashCheckMonthlyLimit?: number | null;
    isActive?: boolean;
    quotaMaxDrawings?: number | null;
    quotaMaxDbMb?: number | null;
    brandProductTitle?: string;
    ooicpTenantRef?: string;
    apiEnabled?: boolean;
    apiAllowedIps?: string[];
    apiKeyAction?: "issue" | "revoke";
    planControl?: {
      plan?: CanonicalPlanId;
      editorSeats?: number;
      viewerSeats?: number;
      extraQuotaUnits?: number;
      isUnlimitedOverride?: boolean;
    };
  };

  const curBrand =
    (existing.brandSettings as Record<string, unknown> | null) || {};
  const curExt =
    (existing.externalIntegration as Record<string, unknown> | null) || {};

  let issuedRawApiKey: string | null = null;
  let apiKeyPatch: {
    apiKeyHash?: string | null;
    apiKeyPrefix?: string | null;
  } = {};

  if (body.apiKeyAction === "issue") {
    const generated = generateExternalApiKey();
    issuedRawApiKey = generated.rawKey;
    apiKeyPatch = {
      apiKeyHash: generated.hash,
      apiKeyPrefix: generated.prefix,
    };
  } else if (body.apiKeyAction === "revoke") {
    apiKeyPatch = {
      apiKeyHash: null,
      apiKeyPrefix: null,
    };
  }

  const planBaseUpdate =
    body.planCode && body.planCode in PLAN_DEFINITIONS
      ? buildTenantUpdateForPlan(body.planCode, {
          seatLimit: body.seatLimit ?? body.maxBillableSeats ?? existing.seatLimit,
          preserveCustomOverrides: true,
        })
      : {};

  const nextSeatLimit =
    typeof body.seatLimit === "number"
      ? Math.max(1, Math.floor(body.seatLimit))
      : typeof body.maxBillableSeats === "number"
        ? Math.max(1, Math.floor(body.maxBillableSeats))
        : undefined;

  let nextFeatureFlags: Record<string, unknown> | undefined;
  let planControlPlanCode: PlanCode | undefined;
  let planControlSeatLimit: number | undefined;
  if (body.planControl && typeof body.planControl === "object") {
    const prevPc = readTenantPlanControl(existing);
    const nextPlan: CanonicalPlanId = isCanonicalPlanId(body.planControl.plan)
      ? body.planControl.plan
      : prevPc.plan;
    const spec = CANONICAL_PLAN_SPECS[nextPlan];
    const nextEditorSeats = spec.fixedEditorSeats
      ? 1
      : typeof body.planControl.editorSeats === "number" &&
          Number.isFinite(body.planControl.editorSeats)
        ? Math.max(1, Math.floor(body.planControl.editorSeats))
        : prevPc.plan !== nextPlan
          ? spec.initialEditorSeats
          : prevPc.editorSeats;
    const nextViewerSeats =
      typeof body.planControl.viewerSeats === "number" &&
      Number.isFinite(body.planControl.viewerSeats)
        ? Math.max(0, Math.floor(body.planControl.viewerSeats))
        : prevPc.viewerSeats;
    const nextExtraUnits =
      typeof body.planControl.extraQuotaUnits === "number" &&
      Number.isFinite(body.planControl.extraQuotaUnits)
        ? Math.max(0, Math.floor(body.planControl.extraQuotaUnits))
        : prevPc.extraQuotaUnits;
    const nextUnlimited =
      typeof body.planControl.isUnlimitedOverride === "boolean"
        ? body.planControl.isUnlimitedOverride
        : prevPc.isUnlimitedOverride;

    nextFeatureFlags = mergePlanControlIntoFeatureFlags(existing.featureFlags, {
      plan: nextPlan,
      editorSeats: nextEditorSeats,
      viewerSeats: nextViewerSeats,
      extraQuotaUnits: nextExtraUnits,
      isUnlimitedOverride: nextUnlimited,
    });
    planControlPlanCode = mapCanonicalPlanToLegacyPlanCode(nextPlan);
    planControlSeatLimit = nextEditorSeats;
  }

  const effectiveSeatUpdate = planControlSeatLimit ?? nextSeatLimit;

  const updated = await prisma.tenant.update({
    where: { id: tenantId },
    data: {
      ...planBaseUpdate,
      ...(planControlPlanCode ? { planCode: planControlPlanCode } : {}),
      ...(nextFeatureFlags ? { featureFlags: nextFeatureFlags as object } : {}),
      ...(body.name ? { name: body.name.trim() } : {}),
      ...(body.planType && !body.planCode ? { planType: body.planType } : {}),
      ...(effectiveSeatUpdate !== undefined
        ? { seatLimit: effectiveSeatUpdate, maxBillableSeats: effectiveSeatUpdate }
        : {}),
      ...(typeof body.storageLimitMb === "number" && body.storageLimitMb > 0
        ? { storageLimitMb: Math.round(body.storageLimitMb) }
        : {}),
      ...(body.clashCheckMonthlyLimit !== undefined
        ? {
            clashCheckMonthlyLimit:
              typeof body.clashCheckMonthlyLimit === "number" &&
              body.clashCheckMonthlyLimit >= 0
                ? Math.floor(body.clashCheckMonthlyLimit)
                : null,
          }
        : {}),
      ...(typeof body.isActive === "boolean" ? { isActive: body.isActive } : {}),
      ...(body.quotaMaxDrawings !== undefined
        ? {
            quotaMaxDrawings:
              typeof body.quotaMaxDrawings === "number" &&
              body.quotaMaxDrawings > 0
                ? body.quotaMaxDrawings
                : null,
          }
        : {}),
      ...(body.quotaMaxDbMb !== undefined
        ? {
            quotaMaxDbBytes:
              typeof body.quotaMaxDbMb === "number" && body.quotaMaxDbMb > 0
                ? BigInt(Math.round(body.quotaMaxDbMb * MB_BYTES))
                : null,
          }
        : {}),
      ...(typeof body.apiEnabled === "boolean"
        ? { apiEnabled: body.apiEnabled }
        : {}),
      ...(Array.isArray(body.apiAllowedIps)
        ? {
            apiAllowedIps: body.apiAllowedIps
              .map((ip) => (ip.trim() === "*" ? "*" : normalizeIp(ip)))
              .filter(Boolean),
          }
        : {}),
      ...apiKeyPatch,
      ...(body.brandProductTitle !== undefined
        ? {
            brandSettings: {
              ...curBrand,
              productTitle: body.brandProductTitle.trim() || "FitCAD",
            } as object,
          }
        : {}),
      ...(body.ooicpTenantRef !== undefined
        ? {
            externalIntegration: {
              ...curExt,
              ooicpPortalLinked: Boolean(body.ooicpTenantRef.trim()),
              ooicpTenantRef: body.ooicpTenantRef.trim(),
            } as object,
          }
        : {}),
    },
  });

  return NextResponse.json({
    ok: true,
    issuedApiKey: issuedRawApiKey,
    tenant: {
      id: updated.id,
      tenantCode: updated.tenantCode,
      planType: updated.planType,
      planCode: updated.planCode,
      isActive: updated.isActive,
      apiEnabled: updated.apiEnabled,
      apiKeyPrefix: updated.apiKeyPrefix,
      apiAllowedIps: updated.apiAllowedIps,
      clashCheckMonthlyLimit: updated.clashCheckMonthlyLimit,
    },
  });
}
