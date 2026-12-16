import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { hasCadLicenseRole, planShowsAds } from "@/lib/quota";
import type { CadDocument } from "@/lib/cad/types";
import { CadEditorClient } from "./CadEditorClient";

export default async function EditorPage(context: {
  params: Promise<{ drawingId: string }>;
}) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !hasCadLicenseRole(ctx.user.tenantRole)) {
    // 未認可またはCAD利用権なしロールからの直接URLアクセスは 0バイト 404
    notFound();
  }

  const { drawingId } = await context.params;
  const drawing = await prisma.drawing.findFirst({
    where: {
      id: drawingId,
      tenantId: ctx.tenant.id,
      deletedAt: null,
    },
  });

  if (!drawing) {
    notFound();
  }

  return (
    <CadEditorClient
      drawingId={drawing.id}
      initialTitle={drawing.title}
      initialDrawingNumber={drawing.drawingNumber}
      initialRevisionNo={drawing.currentRevisionNo}
      initialDocument={drawing.cadData as unknown as CadDocument}
      showsAds={planShowsAds(ctx.tenant.planType)}
      tenantCode={ctx.tenant.tenantCode}
    />
  );
}
