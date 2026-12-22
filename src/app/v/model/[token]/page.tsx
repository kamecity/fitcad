import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PublicModelViewerClient } from "./PublicModelViewerClient";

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

  return <PublicModelViewerClient token={token} />;
}
