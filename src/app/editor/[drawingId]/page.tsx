import type { Viewport } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { hasCadLicenseRole, planShowsAds } from "@/lib/quota";
import {
  formatCadDateYmd,
  type CadDocument,
} from "@/lib/cad/types";
import { CadEditorClient } from "./CadEditorClient";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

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
    include: {
      createdBy: { select: { displayName: true } },
    },
  });

  if (!drawing) {
    notFound();
  }

  const brand = (ctx.tenant.brandSettings as Record<string, unknown>) || {};
  const defaultProjectName = String(brand.defaultProjectName || "").trim();
  const liveCompanyName = ctx.tenant.name;
  const liveAuthorName =
    drawing.createdBy?.displayName || ctx.user.displayName;
  const liveUpdatedDate = formatCadDateYmd(drawing.updatedAt);

  const rawDoc = drawing.cadData as unknown as CadDocument;

  return (
    <CadEditorClient
      drawingId={drawing.id}
      initialTitle={drawing.title}
      initialDrawingNumber={drawing.drawingNumber}
      initialRevisionNo={drawing.currentRevisionNo}
      initialDocument={rawDoc}
      showsAds={planShowsAds(ctx.tenant.planType)}
      tenantCode={ctx.tenant.tenantCode}
      liveDynamicMeta={{
        companyName: liveCompanyName,
        authorName: liveAuthorName,
        defaultProjectName,
        updatedDate: liveUpdatedDate,
      }}
    />
  );
}
