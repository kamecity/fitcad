import { notFound } from "next/navigation";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { SysadminClient } from "./SysadminClient";

export default async function SysadminPage() {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) {
    // 固定IP (43.244.58.126) または承認端末 ＋ SYSADMIN 権限を満たさない場合は 0バイト 404
    notFound();
  }

  return (
    <SysadminClient
      navUser={{
        displayName: ctx.user.displayName,
        email: ctx.user.email,
        tenantName: ctx.tenant.name,
        tenantCode: ctx.tenant.tenantCode,
        planType: ctx.tenant.planType,
        systemRole: ctx.user.systemRole,
        impersonatedByUserId: ctx.session.impersonatedByUserId ?? null,
      }}
    />
  );
}
