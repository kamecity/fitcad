import { notFound } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { computeEffectiveQuota } from "@/lib/quota";
import { AdminClient } from "./AdminClient";

export default async function CorporateAdminPage() {
  const ctx = await getAuthenticatedContext();
  if (
    !ctx ||
    ctx.tenant.tenantType !== "CORPORATE" ||
    (ctx.membershipRole !== "OWNER" && ctx.membershipRole !== "ADMIN")
  ) {
    notFound();
  }

  const quota = await computeEffectiveQuota(ctx.tenant, ctx.user);

  return (
    <AdminClient
      navUser={{
        displayName: ctx.user.displayName,
        email: ctx.user.email,
        tenantName: ctx.tenant.name,
        tenantCode: ctx.tenant.tenantCode,
        planType: ctx.tenant.planType,
        systemRole: ctx.user.systemRole,
        impersonatedByUserId: ctx.session.impersonatedByUserId ?? null,
      }}
      currentRole={ctx.membershipRole}
      tenant={{
        id: ctx.tenant.id,
        name: ctx.tenant.name,
        tenantNumber: ctx.tenant.tenantNumber,
        tenantCode: ctx.tenant.tenantCode,
        planCode: ctx.tenant.planCode,
        seatLimit: Math.max(
          1,
          ctx.tenant.seatLimit || ctx.tenant.maxBillableSeats || 1
        ),
        storageLimitMb: ctx.tenant.storageLimitMb,
        clashCheckMonthlyLimit: ctx.tenant.clashCheckMonthlyLimit,
        stripeStatus: ctx.tenant.stripeStatus,
        stripeCustomerId: ctx.tenant.stripeCustomerId,
        stripeSubscriptionId: ctx.tenant.stripeSubscriptionId,
        currentPeriodEnd: ctx.tenant.currentPeriodEnd
          ? ctx.tenant.currentPeriodEnd.toISOString()
          : null,
        defaultLanguage: ctx.tenant.defaultLanguage,
      }}
      quota={quota}
    />
  );
}
