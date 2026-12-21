import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  computeEffectiveQuota,
  hasCadLicenseRole,
  recalculateTenantAndUserUsage,
} from "@/lib/quota";
import {
  createInitialCadDocument,
  type NewDrawingInitialState,
  type PaperOrientation,
  type PaperSize,
} from "@/lib/cad/types";
import { createStealth404Response } from "@/lib/stealth-404";

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }

  const quota = await computeEffectiveQuota(ctx.tenant, ctx.user);
  if (
    quota.tenantUsedDrawings >= quota.tenantMaxDrawings ||
    quota.userUsedDrawings >= quota.userEffectiveMaxDrawings
  ) {
    return NextResponse.json(
      {
        error: `図面登録数の上限（${quota.userEffectiveMaxDrawings}枚）に達しています。`,
      },
      { status: 400 }
    );
  }

  const body = (await request.json()) as {
    title?: string;
    drawingNumber?: string;
    scale?: string;
    paperSize?: PaperSize;
    orientation?: PaperOrientation;
    folderId?: string | null;
    initialState?: NewDrawingInitialState;
    emptyTemplate?: boolean;
  };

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

  const drawingNumber =
    body.drawingNumber === undefined
      ? allocateNextDefaultNumber()
      : body.drawingNumber.trim() || "-";
  const scale = body.scale || "1:50";
  const paperSize: PaperSize = body.paperSize || "A3";
  const orientation: PaperOrientation = body.orientation || "landscape";
  const initialState: NewDrawingInitialState =
    body.initialState || (body.emptyTemplate ? "blank" : "framed");

  const cadDoc = createInitialCadDocument({
    title,
    drawingNumber,
    paperSize,
    orientation,
    scale,
    initialState,
    companyName: ctx.tenant.name,
    authorName: ctx.user.displayName,
  });

  const dataSizeBytes = Buffer.byteLength(JSON.stringify(cadDoc), "utf8");
  if (
    quota.tenantUsedDbBytes + dataSizeBytes * 2 > quota.tenantMaxDbBytes ||
    quota.userUsedDbBytes + dataSizeBytes * 2 > quota.userEffectiveMaxDbBytes
  ) {
    return NextResponse.json(
      { error: "DB保存容量のクォータ上限を超過します。" },
      { status: 400 }
    );
  }

  const contentHash = crypto
    .createHash("sha256")
    .update(JSON.stringify(cadDoc))
    .digest("hex");

  const initialComment =
    initialState === "blank"
      ? "初版作成（白紙）"
      : initialState === "framed"
        ? `初版作成（図面枠 ${paperSize} ${orientation === "landscape" ? "横" : "縦"} ${scale}）`
        : "初版作成";

  const created = await prisma.$transaction(async (tx) => {
    const d = await tx.drawing.create({
      data: {
        tenantId: ctx.tenant.id,
        folderId: body.folderId || null,
        createdByUserId: ctx.user.id,
        title,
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

  return NextResponse.json({
    ok: true,
    drawing: {
      id: created.id,
      title: created.title,
      drawingNumber: created.drawingNumber,
    },
  });
}
