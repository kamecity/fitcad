import { notFound } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { validateActiveInvitation } from "@/lib/invitations";
import { InviteAcceptClient } from "./InviteAcceptClient";

export default async function InviteAcceptPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const inv = await validateActiveInvitation(token);
  if (!inv) {
    notFound();
  }

  const ctx = await getAuthenticatedContext();

  return (
    <InviteAcceptClient
      token={token}
      invitation={{
        tenantName: inv.tenant.name,
        tenantNumber: inv.tenant.tenantNumber,
        role: inv.role,
        restrictedEmail: inv.email,
        expiresAt: inv.expiresAt ? inv.expiresAt.toISOString() : null,
      }}
      currentUser={
        ctx
          ? {
              email: ctx.user.email,
              displayName: ctx.user.displayName,
            }
          : null
      }
    />
  );
}
