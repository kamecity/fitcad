import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { hasTenantAdminRole } from "@/lib/quota";
import { createStealth404Response } from "@/lib/stealth-404";

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !hasTenantAdminRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }

  const body = (await request.json()) as {
    name?: string;
    defaultLanguage?: string;
    defaultProjectName?: string;
    brandSettings?: Record<string, unknown>;
  };

  // Preserve OEM productTitle & externalIntegration (ooicp) managed exclusively via /sysadmin
  const currentBrand =
    (ctx.tenant.brandSettings as Record<string, unknown> | null) || {};
  const nextDefaultProjectName =
    body.defaultProjectName !== undefined
      ? body.defaultProjectName.trim()
      : body.brandSettings?.defaultProjectName !== undefined
        ? String(body.brandSettings.defaultProjectName || "").trim()
        : undefined;

  const updated = await prisma.tenant.update({
    where: { id: ctx.tenant.id },
    data: {
      ...(body.name ? { name: body.name.trim() } : {}),
      ...(body.defaultLanguage ? { defaultLanguage: body.defaultLanguage } : {}),
      ...(nextDefaultProjectName !== undefined
        ? {
            brandSettings: {
              ...currentBrand,
              defaultProjectName: nextDefaultProjectName,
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
      name: updated.name,
      defaultLanguage: updated.defaultLanguage,
      brandSettings: updated.brandSettings,
      externalIntegration: updated.externalIntegration,
    },
  });
}
