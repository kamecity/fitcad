import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { planAllowsDesktopExe } from "@/lib/quota";
import { createStealth404Response } from "@/lib/stealth-404";

// 将来拡張: 有料プラン限定デスクトップ版 (.exe: Tauri + TypeScript + SQLite) 差分クラウド同期 Pull API
export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  if (!planAllowsDesktopExe(ctx.tenant.planType)) {
    return NextResponse.json(
      {
        error: "DESKTOP_SYNC_REQUIRES_PAID_PLAN",
        message: "デスクトップ版(.exe)オフライン同期は有料プラン限定です",
      },
      { status: 403 }
    );
  }

  const sinceSeq = BigInt(
    request.nextUrl.searchParams.get("sinceSeq") || "0"
  );

  const changes = await prisma.syncChangeLog.findMany({
    where: {
      tenantId: ctx.tenant.id,
      id: { gt: sinceSeq },
    },
    orderBy: { id: "asc" },
    take: 500,
  });

  const drawingIds = Array.from(
    new Set(
      changes
        .filter((c) => c.entityType === "DRAWING")
        .map((c) => c.entityId)
    )
  );
  const folderIds = Array.from(
    new Set(
      changes.filter((c) => c.entityType === "FOLDER").map((c) => c.entityId)
    )
  );

  const [drawings, folders] = await Promise.all([
    drawingIds.length > 0
      ? prisma.drawing.findMany({
          where: { tenantId: ctx.tenant.id, id: { in: drawingIds } },
        })
      : [],
    folderIds.length > 0
      ? prisma.folder.findMany({
          where: { tenantId: ctx.tenant.id, id: { in: folderIds } },
        })
      : [],
  ]);

  const latestSeq =
    changes.length > 0
      ? changes[changes.length - 1].id.toString()
      : sinceSeq.toString();

  return NextResponse.json({
    latestSeq,
    changes: changes.map((c) => ({
      seq: c.id.toString(),
      entityType: c.entityType,
      entityId: c.entityId,
      operation: c.operation,
      syncVersion: c.syncVersion,
      changedAt: c.changedAt,
    })),
    drawings,
    folders,
  });
}
