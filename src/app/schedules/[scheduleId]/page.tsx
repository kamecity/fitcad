import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { getScheduleByIdForTenant } from "@/lib/schedule-memos";
import { ScheduleEditorClient } from "./ScheduleEditorClient";

export const metadata: Metadata = {
  title: "工程メモ | FitCAD",
};

export default async function ScheduleEditorPage({
  params,
}: {
  params: Promise<{ scheduleId: string }>;
}) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") {
    notFound();
  }
  const { scheduleId } = await params;
  const schedule = await getScheduleByIdForTenant(ctx.tenant.id, scheduleId);
  if (!schedule) {
    notFound();
  }

  return (
    <ScheduleEditorClient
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
      initialSchedule={schedule}
      canEdit={ctx.appRole !== "viewer"}
    />
  );
}
