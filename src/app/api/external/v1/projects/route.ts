import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createStealth404Response } from "@/lib/stealth-404";
import { verifyExternalApiRequest } from "@/lib/external-api-guard";

export async function GET(request: NextRequest) {
  const tenant = await verifyExternalApiRequest(request);
  if (!tenant) return createStealth404Response();

  const [projects, drawings, modelSets] = await Promise.all([
    prisma.project.findMany({
      where: { tenantId: tenant.id, deletedAt: null },
      select: {
        id: true,
        name: true,
        isDefaultWork: true,
        externalProjectId: true,
        externalSiteCode: true,
        updatedAt: true,
        folders: {
          where: { deletedAt: null },
          select: {
            id: true,
            name: true,
            externalFolderId: true,
            externalSiteCode: true,
          },
          orderBy: { sortOrder: "asc" },
        },
      },
      orderBy: [{ isDefaultWork: "desc" }, { sortOrder: "asc" }],
    }),
    prisma.drawing.findMany({
      where: { tenantId: tenant.id, deletedAt: null },
      select: {
        id: true,
        projectId: true,
        folderId: true,
        title: true,
        drawingTitle: true,
        drawingNumber: true,
        scale: true,
        paperSize: true,
        drawingKind: true,
        discipline: true,
        floorLabel: true,
        isProtected: true,
        updatedAt: true,
      },
      orderBy: { updatedAt: "desc" },
      take: 200,
    }),
    prisma.modelSet.findMany({
      where: { tenantId: tenant.id, deletedAt: null },
      select: {
        id: true,
        projectId: true,
        folderId: true,
        name: true,
        isProtected: true,
        shareActive: true,
        shareToken: true,
        lastClashCheckedAt: true,
        clashSummaryJson: true,
        updatedAt: true,
      },
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
  ]);

  return NextResponse.json({
    ok: true,
    tenant: {
      tenantCode: tenant.tenantCode,
      tenantNumber: tenant.tenantNumber,
      name: tenant.name,
    },
    projects,
    drawings,
    modelSets,
  });
}
