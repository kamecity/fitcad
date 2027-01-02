import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { evaluateShareAccessState } from "@/lib/share-policy";
import { ExpiredShareView } from "@/components/ExpiredShareView";
import { PublicModelViewerClient } from "./PublicModelViewerClient";

export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true },
};

export default async function PublicModelViewerPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const modelSet = await prisma.modelSet.findUnique({
    where: { shareToken: token },
    select: {
      shareActive: true,
      shareExpiresAt: true,
      shareGuestExpiresAt: true,
      createdAt: true,
      deletedAt: true,
      tenant: { select: { isActive: true } },
    },
  });

  if (
    !modelSet ||
    !modelSet.shareActive ||
    modelSet.deletedAt !== null ||
    !modelSet.tenant.isActive
  ) {
    notFound();
  }

  const ctx = await getAuthenticatedContext();
  const accessState = evaluateShareAccessState({
    isActive: modelSet.shareActive,
    expiresAt: modelSet.shareExpiresAt,
    guestExpiresAt: modelSet.shareGuestExpiresAt,
    createdAt: modelSet.createdAt,
    isAuthenticated: Boolean(ctx),
  });
  if (accessState === "not_found") {
    notFound();
  }
  if (accessState !== "active") {
    return (
      <ExpiredShareView
        resourceType="model"
        token={token}
        canExtendWithFreeAccount={accessState === "guest_expired_can_extend"}
        returnPath={`/v/model/${token}`}
      />
    );
  }

  return <PublicModelViewerClient token={token} />;
}
