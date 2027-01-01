import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getPartnerSessionContext } from "@/lib/partner-auth";
import { createStealth404Response } from "@/lib/stealth-404";
import { readTenantContractConfig } from "@/lib/tenant-contract";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ tenantId: string }> }
) {
  const ctx = await getPartnerSessionContext();
  if (!ctx || !ctx.partner || ctx.partner.status !== "ACTIVE") {
    return createStealth404Response();
  }

  const { tenantId } = await context.params;
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) return createStealth404Response();

  const cb = readTenantContractConfig(tenant.featureFlags);
  // 自社に紐付く顧客以外は厳格に 0バイト 404
  if (cb.partnerContract.partnerId !== ctx.partner.id) {
    return createStealth404Response();
  }

  const body = (await request.json().catch(() => ({}))) as {
    invoiceIssuanceEnabled?: boolean;
  };
  const nextVal = body.invoiceIssuanceEnabled === true;

  const root =
    tenant.featureFlags &&
    typeof tenant.featureFlags === "object" &&
    !Array.isArray(tenant.featureFlags)
      ? (tenant.featureFlags as Record<string, unknown>)
      : {};

  await prisma.tenant.update({
    where: { id: tenant.id },
    data: {
      featureFlags: {
        ...root,
        contractBilling: {
          ...cb,
          partnerContract: {
            ...cb.partnerContract,
            invoiceIssuanceEnabled: nextVal,
          },
        },
      } as object,
    },
  });

  const res = NextResponse.json({
    ok: true,
    tenantId: tenant.id,
    invoiceIssuanceEnabled: nextVal,
  });
  res.headers.set("x-robots-tag", "noindex, nofollow, noarchive");
  res.headers.set("cache-control", "no-store");
  return res;
}
