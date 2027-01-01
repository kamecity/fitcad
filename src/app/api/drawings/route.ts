import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  buildQuotaExceededMessage,
  evaluateFileCreationQuotaForProject,
  hasCadLicenseRole,
  recalculateTenantAndUserUsage,
} from "@/lib/quota";
import { appendTenantAuditLog } from "@/lib/plan-entitlements";
import {
  createInitialCadDocument,
  resolveEffectiveDrawingTitle,
  type NewDrawingInitialState,
  type PaperOrientation,
  type PaperSize,
} from "@/lib/cad/types";
import { resolveTargetProjectWithAccess } from "@/lib/projects-access";
import { createStealth404Response } from "@/lib/stealth-404";

const VALID_A_PAPERS: PaperSize[] = ["A1", "A2", "A3", "A4"];

function normalizeAPaperSize(val?: string | null): PaperSize {
  if (val && VALID_A_PAPERS.includes(val as PaperSize)) {
    return val as PaperSize;
  }
  return "A3";
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin" || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーはファイルを作成できません。" },
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    title?: string;
    drawingTitle?: string;
    drawingNumber?: string;
    scale?: string;
    paperSize?: PaperSize;
    orientation?: PaperOrientation;
    projectId?: string | null;
    folderId?: string | null;
    initialState?: NewDrawingInitialState;
    emptyTemplate?: boolean;
  };

  let resolvedFolderId: string | null = body.folderId || null;
  let requestedProjectId: string | null = body.projectId || null;

  if (resolvedFolderId) {
    const folder = await prisma.folder.findFirst({
      where: {
        id: resolvedFolderId,
        tenantId: ctx.tenant.id,
        deletedAt: null,
      },
      select: { id: true, projectId: true },
    });
    if (!folder) {
      resolvedFolderId = null;
    } else {
      requestedProjectId = folder.projectId;
    }
  }

  const targetProj = await resolveTargetProjectWithAccess(
    ctx.tenant.id,
    requestedProjectId,
    ctx.user
  );
  if (!targetProj || !targetProj.access.canView) {
    return createStealth404Response();
  }
  if (!targetProj.access.canEditCad) {
    return NextResponse.json(
      { error: "選択されたプロジェクトでは図面の作成権限がありません。" },
      { status: 403 }
    );
  }

  const fileLimitCheck = await evaluateFileCreationQuotaForProject(
    ctx.tenant,
    ctx.user,
    targetProj.project.id,
    1
  );
  if (!fileLimitCheck.allowed) {
    return NextResponse.json(
      { error: fileLimitCheck.message },
      { status: 400 }
    );
  }
  const quota = fileLimitCheck.quota;

  const existingDrawings = await prisma.drawing.findMany({
    where: { tenantId: ctx.tenant.id, deletedAt: null },
    select: { title: true, drawingNumber: true },
  });
  const usedTitles = new Set(existingDrawings.map((d) => d.title.trim()));
  const usedNumbers = new Set(
    existingDrawings.map((d) => d.drawingNumber.trim().toUpperCase())
  );

  const allocateNextDefaultTitle = (): string => {
    const baseName = "新規図面";
    if (!usedTitles.has(baseName)) return baseName;
    for (let n = 1; n < 100000; n++) {
      const candidate = `${baseName} ${n}`;
      if (!usedTitles.has(candidate)) return candidate;
    }
    return `${baseName} ${Date.now()}`;
  };

  const allocateNextDefaultNumber = (): string => {
    for (let n = 1; n < 100000; n++) {
      const candidate = `D-${String(n).padStart(3, "0")}`;
      if (!usedNumbers.has(candidate)) return candidate;
    }
    return "-";
  };

  const rawTitle = (body.title ?? "").trim();
  const title =
    !rawTitle || (rawTitle === "新規図面" && usedTitles.has("新規図面"))
      ? allocateNextDefaultTitle()
      : rawTitle;
  const drawingTitle =
    typeof body.drawingTitle === "string" ? body.drawingTitle.trim() : "";

  const drawingNumber =
    body.drawingNumber === undefined
      ? allocateNextDefaultNumber()
      : body.drawingNumber.trim() || "-";

  // 新規作成時は1:1実寸mmキャンバスで即作図開始。出力既定値はユーザー設定（A系横 √2:1）を参照
  const paperSize: PaperSize = normalizeAPaperSize(
    body.paperSize || ctx.user.defaultOutputPaperSize || "A3"
  );
  const scale = (body.scale || ctx.user.defaultOutputScale || "1:100").trim();
  const orientation: PaperOrientation = "landscape";
  const initialState: NewDrawingInitialState =
    body.initialState || (body.emptyTemplate ? "blank" : "framed");

  const cadDoc = createInitialCadDocument({
    title: resolveEffectiveDrawingTitle(title, drawingTitle),
    drawingNumber,
    paperSize,
    orientation,
    scale,
    initialState,
    companyName: ctx.tenant.name,
    authorName: ctx.user.displayName,
    projectName: targetProj.project.name,
  });

  const dataSizeBytes = Buffer.byteLength(JSON.stringify(cadDoc), "utf8");
  if (
    quota.tenantUsedDbBytes + dataSizeBytes * 2 > quota.tenantMaxDbBytes ||
    quota.userUsedDbBytes + dataSizeBytes * 2 > quota.userEffectiveMaxDbBytes
  ) {
    return NextResponse.json(
      {
        error: buildQuotaExceededMessage(
          "storage",
          `${quota.storageLimitMb}MB`
        ),
      },
      { status: 400 }
    );
  }

  const contentHash = crypto
    .createHash("sha256")
    .update(JSON.stringify(cadDoc))
    .digest("hex");

  const initialComment =
    initialState === "blank"
      ? "初版作成（1:1実寸 白紙）"
      : initialState === "framed"
        ? "初版作成（1:1実寸 A系図面枠あり）"
        : "初版作成";

  const created = await prisma.$transaction(async (tx) => {
    const d = await tx.drawing.create({
      data: {
        tenantId: ctx.tenant.id,
        projectId: targetProj.project.id,
        folderId: resolvedFolderId,
        createdByUserId: ctx.user.id,
        title,
        drawingTitle,
        drawingNumber,
        scale,
        paperSize,
        currentRevisionNo: 1,
        cadData: cadDoc as unknown as object,
        dataSizeBytes,
        contentHash,
      },
    });

    await tx.drawingRevision.create({
      data: {
        drawingId: d.id,
        revisionNo: 1,
        comment: initialComment,
        cadData: cadDoc as unknown as object,
        dataSizeBytes,
        createdById: ctx.user.id,
      },
    });

    await tx.syncChangeLog.create({
      data: {
        tenantId: ctx.tenant.id,
        entityType: "DRAWING",
        entityId: d.id,
        operation: "UPSERT",
        syncVersion: d.syncVersion,
      },
    });

    return d;
  });

  await recalculateTenantAndUserUsage(ctx.tenant.id, ctx.user.id);
  await appendTenantAuditLog(ctx.tenant.id, {
    actorUserId: ctx.user.id,
    actorEmail: ctx.user.email,
    actorName: ctx.user.displayName,
    action: "DRAWING_CREATE",
    targetType: "drawing",
    targetId: created.id,
    summary: `2D図面「${created.title}」を作成`,
  });

  return NextResponse.json({
    ok: true,
    drawing: {
      id: created.id,
      projectId: created.projectId,
      folderId: created.folderId,
      title: created.title,
      drawingTitle: created.drawingTitle,
      drawingNumber: created.drawingNumber,
    },
  });
}
