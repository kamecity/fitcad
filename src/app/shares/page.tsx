import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { SharesClient } from "./SharesClient";

export const metadata: Metadata = {
  title: "共有管理 | FitCAD",
};

export default async function SharesPage() {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !ctx.planEntitlements.shareManagementAllowed) {
    notFound();
  }

  return (
    <SharesClient
      user={{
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
