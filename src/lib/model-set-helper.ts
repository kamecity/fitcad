import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  isValidDiscipline,
  isValidDrawingKind,
  type DrawingDiscipline,
  type DrawingKind,
  type ModelDrawingInput,
} from "@/lib/cad/model-25d";
import { normalizeDrawingViews } from "@/lib/cad/drawing-views";
import type { CadDocument } from "@/lib/cad/types";

export function resolveModelPublicOrigin(request: NextRequest): string {
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const host = forwardedHost || request.headers.get("host")?.trim();
  if (host) {
    const safeHost = host.replace(/^0\.0\.0\.0(?=:|$)/, "localhost");
    const protoHeader = request.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim();
    const proto =
      protoHeader || request.nextUrl.protocol.replace(":", "") || "http";
    return `${proto}://${safeHost}`;
  }
  return request.nextUrl.origin.replace("://0.0.0.0", "://localhost");
}

export function normalizeStringArray(json: unknown): string[] {
  if (!Array.isArray(json)) return [];
  return json.filter((v): v is string => typeof v === "string" && v.length > 0);
}

export async function loadModelDrawingsForSet(
  tenantId: string,
  modelSet: {
    projectId: string | null;
    folderId: string | null;
    drawingIdsJson: unknown;
  }
): Promise<ModelDrawingInput[]> {
  const explicitIds = normalizeStringArray(modelSet.drawingIdsJson);
  const rows =
    explicitIds.length > 0
      ? await prisma.drawing.findMany({
          where: {
            tenantId,
            deletedAt: null,
            id: { in: explicitIds },
          },
          include: { folder: { select: { id: true, name: true } } },
          orderBy: { updatedAt: "desc" },
        })
      : await prisma.drawing.findMany({
          where: {
            tenantId,
            deletedAt: null,
            ...(modelSet.folderId
              ? { folderId: modelSet.folderId }
              : modelSet.projectId
                ? { projectId: modelSet.projectId }
                : {}),
          },
          include: { folder: { select: { id: true, name: true } } },
          orderBy: { updatedAt: "desc" },
          take: 80,
        });

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    drawingNumber: r.drawingNumber,
    folderId: r.folderId,
    folderName: r.folder?.name || "直下",
    drawingKind: (isValidDrawingKind(r.drawingKind)
      ? r.drawingKind
      : "PLAN") as DrawingKind,
    discipline: (isValidDiscipline(r.discipline)
      ? r.discipline
      : "ARCHITECTURAL") as DrawingDiscipline,
    floorLabel: r.floorLabel || "1F",
    baseElevationMm: Number.isFinite(r.baseElevationMm) ? r.baseElevationMm : 0,
    extrusionHeightMm: Number.isFinite(r.extrusionHeightMm)
      ? r.extrusionHeightMm
      : 2800,
    originX: Number.isFinite(r.originX) ? r.originX : 0,
    originY: Number.isFinite(r.originY) ? r.originY : 0,
    sheetScale: r.scale || "1:100",
    drawingViews: normalizeDrawingViews(r.drawingViewsJson, r.id, r.scale),
    cadData: r.cadData as unknown as CadDocument,
  }));
}

export function serializeModelComment(c: {
  id: string;
  pinNo: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  cameraYaw: number;
  cameraPitch: number;
  cameraDist: number;
  cameraTargetX: number;
  cameraTargetY: number;
  cameraTargetZ: number;
  body: string;
  status: "OPEN" | "ANSWERED" | "RESOLVED";
  authorId: string | null;
  guestDeviceId: string | null;
  authorName: string;
  resolvedAt: Date | null;
  resolvedByName: string | null;
  createdAt: Date;
  updatedAt: Date;
  replies: {
    id: string;
    body: string;
    authorId: string | null;
    guestDeviceId: string | null;
    authorName: string;
    createdAt: Date;
  }[];
}) {
  return {
    id: c.id,
    pinNo: c.pinNo,
    worldX: c.worldX,
    worldY: c.worldY,
    worldZ: c.worldZ,
    cameraYaw: c.cameraYaw,
    cameraPitch: c.cameraPitch,
    cameraDist: c.cameraDist,
    cameraTargetX: c.cameraTargetX,
    cameraTargetY: c.cameraTargetY,
    cameraTargetZ: c.cameraTargetZ,
    body: c.body,
    status: c.status,
    authorId: c.authorId,
    isGuestAuthor: Boolean(c.guestDeviceId && !c.authorId),
    authorName: c.authorName,
    resolvedAt: c.resolvedAt,
    resolvedByName: c.resolvedByName,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    replies: c.replies.map((r) => ({
      id: r.id,
      body: r.body,
      authorId: r.authorId,
      isGuestAuthor: Boolean(r.guestDeviceId && !r.authorId),
      authorName: r.authorName,
      createdAt: r.createdAt,
    })),
  };
}
