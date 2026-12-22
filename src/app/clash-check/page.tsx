import { notFound } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { ClashCheckClient } from "./ClashCheckClient";

export default async function ClashCheckPage({
  searchParams,
}: {
  searchParams: Promise<{ projectId?: string; folderId?: string; modelId?: string }>;
}) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    notFound();
  }
  const sp = await searchParams;

  return (
    <ClashCheckClient
      user={{
        displayName: ctx.user.displayName,
        email: ctx.user.email,
        tenantName: ctx.tenant.name,
        tenantCode: ctx.tenant.tenantCode,
        planType: ctx.tenant.planType,
        systemRole: ctx.user.systemRole,
        impersonatedByUserId: ctx.session.impersonatedByUserId ?? null,
      }}
      currentUserId={ctx.user.id}
      initialProjectId={sp.projectId || null}
      initialFolderId={sp.folderId || null}
      initialModelId={sp.modelId || null}
    />
  );
}
