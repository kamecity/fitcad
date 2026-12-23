import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { hasTenantAdminRole } from "@/lib/quota";
import { createStealth404Response } from "@/lib/stealth-404";

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (
    !ctx ||
    !hasTenantAdminRole(ctx.user.tenantRole) ||
    (ctx.membershipRole !== "OWNER" && ctx.membershipRole !== "ADMIN")
  ) {
    return createStealth404Response();
  }

  const body = (await request.json()) as {
    name?: string;
    defaultLanguage?: string;
  };

  // OEM productTitle および externalIntegration (ooicp) は /sysadmin 専用管理。
  // 「既定工事名」データは廃止し、図面枠の工事名は所属 Project.name を直接参照する。
  const currentBrand = {
    ...((ctx.tenant.brandSettings as Record<string, unknown> | null) || {}),
  };
  delete currentBrand.defaultProjectName;

  const updated = await prisma.tenant.update({
    where: { id: ctx.tenant.id },
    data: {
      ...(body.name ? { name: body.name.trim() } : {}),
      ...(body.defaultLanguage ? { defaultLanguage: body.defaultLanguage } : {}),
      brandSettings: currentBrand as object,
    },
  });

  return NextResponse.json({
    ok: true,
    tenant: {
      id: updated.id,
      tenantCode: updated.tenantCode,
      name: updated.name,
      defaultLanguage: updated.defaultLanguage,
      brandSettings: updated.brandSettings,
      externalIntegration: updated.externalIntegration,
    },
  });
}
