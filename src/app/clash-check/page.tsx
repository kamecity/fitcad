import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { ClashCheckClient } from "./ClashCheckClient";

export const metadata: Metadata = {
  title: "3Dモデル | FitCAD",
};

export default async function ClashCheckPage({
  searchParams,
}: {
  searchParams: Promise<{
    projectId?: string;
    folderId?: string;
    modelId?: string;
    view?: string;
    drawingId?: string;
  }>;
}) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") {
    notFound();
  }
  const sp = await searchParams;
  const initialView =
    sp.view === "layout" || sp.view === "parts" ? sp.view : null;

  return (
    <ClashCheckClient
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
      currentUserId={ctx.user.id}
      modelShareAllowed={ctx.planEntitlements.modelShareAllowed}
      initialProjectId={sp.projectId || null}
      initialFolderId={sp.folderId || null}
      initialModelId={sp.modelId || null}
      initialView={initialView}
      initialDrawingId={sp.drawingId || null}
    />
  );
}
