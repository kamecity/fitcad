import type { Viewport } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  formatCadDateYmd,
  type CadDocument,
  type PaperSize,
} from "@/lib/cad/types";
import {
  ensureTenantWorkProject,
  resolveProjectAccess,
} from "@/lib/projects-access";
import { resolveAuthenticatedDrawingAccess } from "@/lib/drawing-access";
import { normalizeUserDeviceSettings } from "@/lib/device-settings";
import { planShowsAds } from "@/lib/quota";
import { CadEditorClient } from "./CadEditorClient";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default async function EditorPage(context: {
  params: Promise<{ drawingId: string }>;
  searchParams: Promise<{ commentId?: string }>;
}) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") {
    notFound();
  }

  const workProject = await ensureTenantWorkProject(ctx.tenant.id);

  const [{ drawingId }, sp] = await Promise.all([
    context.params,
    context.searchParams,
  ]);

  const accessInfo = await resolveAuthenticatedDrawingAccess(drawingId, {
    ...ctx.user,
    appRole: ctx.appRole,
  });
  if (!accessInfo || !accessInfo.access.canView) {
    // 閲覧権限のないプロジェクト・他テナント図面への直接アクセスは 0バイト 404
    notFound();
  }

  const { drawing } = accessInfo;

  const [initialCommentsRaw, allProjectsRaw, allFoldersRaw, allDrawingsRaw] =
    await Promise.all([
      prisma.drawingComment.findMany({
        where: {
          drawingId: drawing.id,
        },
        include: {
          replies: {
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: { pinNo: "asc" },
      }),
      prisma.project.findMany({
        where: { tenantId: ctx.tenant.id, deletedAt: null },
        include: {
          members: { select: { userId: true, role: true } },
        },
        orderBy: [
          { isDefaultWork: "desc" },
          { sortOrder: "asc" },
          { createdAt: "asc" },
        ],
      }),
      prisma.folder.findMany({
        where: { tenantId: ctx.tenant.id, deletedAt: null },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      }),
      prisma.drawing.findMany({
        where: { tenantId: ctx.tenant.id, deletedAt: null },
        select: {
          id: true,
          projectId: true,
          folderId: true,
          title: true,
          drawingNumber: true,
          isProtected: true,
          currentRevisionNo: true,
          updatedAt: true,
        },
        orderBy: [{ drawingNumber: "asc" }, { updatedAt: "desc" }],
      }),
    ]);

  const viewableProjectIds = new Set<string>();
  const switcherProjects = allProjectsRaw
    .map((p) => {
      const access = resolveProjectAccess(p, ctx.user);
      if (!access.canView) return null;
      viewableProjectIds.add(p.id);
      return {
        id: p.id,
        name: p.name,
        isDefaultWork: p.isDefaultWork,
      };
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);

  const switcherFolders = allFoldersRaw
    .filter((f) => viewableProjectIds.has(f.projectId || workProject.id))
    .map((f) => ({
      id: f.id,
      projectId: f.projectId || workProject.id,
      parentId: f.parentId,
      name: f.name,
    }));

  const switcherDrawings = allDrawingsRaw
    .filter((d) => viewableProjectIds.has(d.projectId || workProject.id))
    .map((d) => ({
      id: d.id,
      projectId: d.projectId || workProject.id,
      folderId: d.folderId,
      title: d.title,
      drawingNumber: d.drawingNumber,
      isProtected: d.isProtected,
      currentRevisionNo: d.currentRevisionNo,
    }));

  const liveCompanyName = accessInfo.drawing.tenant.name;
  const liveAuthorName =
    drawing.createdBy?.displayName || ctx.user.displayName;
  const liveUpdatedDate = formatCadDateYmd(drawing.updatedAt);

  const rawDoc = drawing.cadData as unknown as CadDocument;

  const validPapers: PaperSize[] = ["A1", "A2", "A3", "A4"];
  const userDefaultPaper: PaperSize = validPapers.includes(
    ctx.user.defaultOutputPaperSize as PaperSize
  )
    ? (ctx.user.defaultOutputPaperSize as PaperSize)
    : "A3";

  const initialDeviceSettings = normalizeUserDeviceSettings(
    ctx.user.deviceSettings,
    {
      preferredTheme: ctx.user.preferredTheme,
      showCanvasGrid: ctx.user.showCanvasGrid,
    }
  );

  return (
    <CadEditorClient
      drawingId={drawing.id}
      tenantPlanType={ctx.tenant.planType}
      imageInsertAllowed={ctx.planEntitlements.imageInsertAllowed}
      showsAds={planShowsAds(ctx.tenant.planType, {
        isAdHidden: ctx.tenant.isAdHidden,
        planCode: ctx.tenant.planCode,
      })}
      currentProject={{
        id: accessInfo.projectId,
        name: accessInfo.projectName,
        isDefaultWork: accessInfo.isDefaultWork,
        isExternallyManaged: accessInfo.access.isExternallyManaged,
      }}
      ownershipKind={accessInfo.ownershipKind}
      initialFocusCommentId={
        typeof sp.commentId === "string" ? sp.commentId : undefined
      }
      canEditCad={accessInfo.access.canEditCad}
      canComment={accessInfo.access.canComment}
      initialIsProtected={Boolean(drawing.isProtected)}
      initialDeviceSettings={initialDeviceSettings}
      currentUserId={ctx.user.id}
      initialShowGrid={Boolean(ctx.user.showCanvasGrid)}
      userOutputDefaults={{
        paperSize: userDefaultPaper,
        scale: ctx.user.defaultOutputScale || "1:100",
      }}
      initialTitle={drawing.title}
      initialDrawingTitle={drawing.drawingTitle || ""}
      initialDrawingNumber={drawing.drawingNumber}
      initialRevisionNo={drawing.currentRevisionNo}
      initialDocument={rawDoc}
      initialComments={initialCommentsRaw.map((c) => ({
        id: c.id,
        pinNo: c.pinNo,
        worldX: c.worldX,
        worldY: c.worldY,
        body: c.body,
        status: c.status,
        authorId: c.authorId,
        authorName: c.authorName,
        isGuestAuthor: Boolean(c.guestDeviceId && !c.authorId),
        resolvedAt: c.resolvedAt ? c.resolvedAt.toISOString() : null,
        resolvedByName: c.resolvedByName,
        createdAt: c.createdAt.toISOString(),
        replies: c.replies.map((r) => ({
          id: r.id,
          body: r.body,
          authorId: r.authorId,
          authorName: r.authorName,
          isGuestAuthor: Boolean(r.guestDeviceId && !r.authorId),
          createdAt: r.createdAt.toISOString(),
        })),
      }))}
      switcherData={{
        projects: switcherProjects,
        folders: switcherFolders,
        drawings: switcherDrawings,
      }}
      liveDynamicMeta={{
        companyName: liveCompanyName,
        authorName: liveAuthorName,
        projectName: accessInfo.projectName,
        updatedDate: liveUpdatedDate,
      }}
    />
  );
}
