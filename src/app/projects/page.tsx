import { notFound } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { ProjectsClient } from "./ProjectsClient";

export default async function ProjectsPage() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    notFound();
  }

  return (
    <ProjectsClient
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
