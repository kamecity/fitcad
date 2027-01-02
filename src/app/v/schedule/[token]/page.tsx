import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import {
  getScheduleByShareToken,
  isScheduleShareValid,
  sanitizeScheduleForPublicView,
} from "@/lib/schedule-memos";
import { PublicScheduleViewerClient } from "./PublicScheduleViewerClient";

export const metadata: Metadata = {
  title: "工程メモ（閲覧専用） | FitCAD",
  robots: { index: false, follow: false },
};

export default async function PublicScheduleViewerPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const schedule = await getScheduleByShareToken(token);
  if (!schedule || !isScheduleShareValid(schedule)) {
    notFound();
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: schedule.tenantId },
    select: { isActive: true, name: true },
  });
  if (!tenant || !tenant.isActive) {
    notFound();
  }

  return (
    <PublicScheduleViewerClient
      schedule={sanitizeScheduleForPublicView(schedule)}
      workspaceName={tenant.name}
    />
  );
}
