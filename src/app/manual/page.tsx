import { notFound } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import manualData from "@/generated/manual-data.json";
import { ManualClient } from "./ManualClient";

export default async function ManualPage() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    // 未認証アクセスは 0バイト空応答 HTTP 404
    notFound();
  }

  return (
    <ManualClient
      navUser={{
        displayName: ctx.user.displayName,
        email: ctx.user.email,
        tenantName: ctx.tenant.name,
        tenantCode: ctx.tenant.tenantCode,
        planType: ctx.tenant.planType,
        systemRole: ctx.user.systemRole,
        impersonatedByUserId: ctx.session.impersonatedByUserId ?? null,
      }}
      manual={manualData}
    />
  );
}
