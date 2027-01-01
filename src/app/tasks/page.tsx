import { notFound } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { TasksClient } from "./TasksClient";

export default async function TasksPage() {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") {
    notFound();
  }

  return (
    <TasksClient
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
