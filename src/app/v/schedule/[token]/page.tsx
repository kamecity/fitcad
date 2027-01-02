import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  getScheduleByShareToken,
  sanitizeScheduleForPublicView,
} from "@/lib/schedule-memos";
import { evaluateShareAccessState } from "@/lib/share-policy";
import { ExpiredShareView } from "@/components/ExpiredShareView";
import { PublicScheduleViewerClient } from "./PublicScheduleViewerClient";

export const metadata: Metadata = {
  title: "工程メモ（閲覧専用） | FitCAD",
  robots: { index: false, follow: false, noarchive: true },
};

export default async function PublicScheduleViewerPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const schedule = await getScheduleByShareToken(token);
  if (!schedule || schedule.deletedAt || !schedule.shareActive) {
    notFound();
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: schedule.tenantId },
    select: { isActive: true, name: true },
  });
  if (!tenant || !tenant.isActive) {
    notFound();
  }

  const ctx = await getAuthenticatedContext();
  const accessState = evaluateShareAccessState({
    isActive: schedule.shareActive,
    expiresAt: schedule.shareExpiresAt,
    guestExpiresAt: schedule.shareGuestExpiresAt,
    createdAt: schedule.createdAt,
    isAuthenticated: Boolean(ctx),
  });
  if (accessState === "not_found") {
    notFound();
  }
  if (accessState !== "active") {
    return (
      <ExpiredShareView
        resourceType="schedule"
        token={token}
        canExtendWithFreeAccount={accessState === "guest_expired_can_extend"}
        returnPath={`/v/schedule/${token}`}
      />
    );
  }

  return (
    <PublicScheduleViewerClient
      shareToken={token}
      schedule={sanitizeScheduleForPublicView(schedule)}
      workspaceName={tenant.name}
    />
  );
}
