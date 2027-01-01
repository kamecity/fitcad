import { notFound } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { planShowsAds } from "@/lib/quota";
import { isExternalApiEnabledForTenant } from "@/lib/external-api-guard";
import { serializeClientPlanEntitlements } from "@/lib/plan-entitlements";
import { ProjectsClient } from "./ProjectsClient";

export default async function ProjectsPage() {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") {
    notFound();
  }

  const [corpCount, externalApiEnabled] = await Promise.all([
    prisma.membership.count({
      where: {
        userId: ctx.user.id,
        status: "ACTIVE",
        tenant: { isActive: true, tenantType: "CORPORATE" },
      },
    }),
    isExternalApiEnabledForTenant(ctx.tenant),
  ]);

  const showsAds = planShowsAds(ctx.tenant.planType, {
    isAdHidden: ctx.tenant.isAdHidden,
    planCode: ctx.tenant.planCode,
  });

  return (
    <ProjectsClient
      hasCorporateWorkspace={corpCount > 0}
      isPersonalWorkspace={ctx.tenant.tenantType === "PERSONAL"}
      showsAds={showsAds}
      planCode={ctx.tenant.planCode}
      externalApiEnabled={externalApiEnabled}
      initialAppRole={ctx.appRole}
      initialPlanEntitlements={serializeClientPlanEntitlements(
        ctx.planEntitlements
      )}
      navUser={{
        displayName: ctx.user.displayName,
        email: ctx.user.email,
        tenantName: ctx.tenant.name,
        tenantCode: ctx.tenant.tenantCode,
        planType: ctx.tenant.planType,
        systemRole: ctx.user.systemRole,
        appRole: ctx.appRole,
        impersonatedByUserId: ctx.session.impersonatedByUserId ?? null,
      }}
    />
  );
}
