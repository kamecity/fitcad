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
  resolveTargetProjectWithAccess,
} from "@/lib/projects-access";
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
  if (!ctx) {
    notFound();
  }

  const workProject = await ensureTenantWorkProject(ctx.tenant.id);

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

  const projInfo = await resolveTargetProjectWithAccess(
    ctx.tenant.id,
    drawing.projectId || workProject.id,
    ctx.user
  );

  if (!projInfo || !projInfo.access.canView) {
    // 閲覧権限のないプロジェクト図面への直接アクセスは 0バイト 404
    notFound();
  }

  const [initialCommentsRaw, allProjectsRaw, allFoldersRaw, allDrawingsRaw] =
    await Promise.all([
      prisma.drawingComment.findMany({
        where: {
          tenantId: ctx.tenant.id,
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
      currentRevisionNo: d.currentRevisionNo,
    }));

  const brand = (ctx.tenant.brandSettings as Record<string, unknown>) || {};
  const defaultProjectName = !projInfo.project.isDefaultWork
    ? projInfo.project.name
    : String(brand.defaultProjectName || "").trim();
  const liveCompanyName = ctx.tenant.name;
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

  return (
    <CadEditorClient
      drawingId={drawing.id}
      currentProject={{
        id: projInfo.project.id,
        name: projInfo.project.name,
        isDefaultWork: projInfo.project.isDefaultWork,
        isExternallyManaged: projInfo.access.isExternallyManaged,
      }}
      canEditCad={projInfo.access.canEditCad}
      canComment={projInfo.access.canComment}
      currentUserId={ctx.user.id}
      userOutputDefaults={{
        paperSize: userDefaultPaper,
        scale: ctx.user.defaultOutputScale || "1:100",
      }}
      initialTitle={drawing.title}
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
        resolvedAt: c.resolvedAt ? c.resolvedAt.toISOString() : null,
        resolvedByName: c.resolvedByName,
        createdAt: c.createdAt.toISOString(),
        replies: c.replies.map((r) => ({
          id: r.id,
          body: r.body,
          authorId: r.authorId,
          authorName: r.authorName,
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
        defaultProjectName,
        updatedDate: liveUpdatedDate,
      }}
    />
  );
}
