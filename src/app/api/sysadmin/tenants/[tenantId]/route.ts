import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { PlanType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { MB_BYTES } from "@/lib/quota";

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
    maxBillableSeats?: number;
    isActive?: boolean;
    quotaMaxDrawings?: number | null;
    quotaMaxDbMb?: number | null;
    brandProductTitle?: string;
    ooicpTenantRef?: string;
  };

  const curBrand =
    (existing.brandSettings as Record<string, unknown> | null) || {};
  const curExt =
    (existing.externalIntegration as Record<string, unknown> | null) || {};

  const updated = await prisma.tenant.update({
    where: { id: tenantId },
    data: {
      ...(body.name ? { name: body.name.trim() } : {}),
      ...(body.planType ? { planType: body.planType } : {}),
      ...(typeof body.maxBillableSeats === "number"
        ? { maxBillableSeats: Math.max(1, body.maxBillableSeats) }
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
    tenant: {
      id: updated.id,
      tenantCode: updated.tenantCode,
      planType: updated.planType,
      isActive: updated.isActive,
    },
  });
}
