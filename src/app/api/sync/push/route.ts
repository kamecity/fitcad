import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  evaluateFileCreationQuotaForProject,
  hasCadLicenseRole,
  planAllowsDesktopExe,
  recalculateTenantAndUserUsage,
} from "@/lib/quota";
import { createStealth404Response } from "@/lib/stealth-404";

// 将来拡張: 有料プラン限定デスクトップ版 (.exe: Tauri + TypeScript + SQLite) 差分クラウド同期 Push API
export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }

  if (!planAllowsDesktopExe(ctx.tenant.planType)) {
    return NextResponse.json(
      { error: "DESKTOP_SYNC_REQUIRES_PAID_PLAN" },
      { status: 403 }
    );
  }

  const body = (await request.json()) as {
    deviceId?: string;
    drawings?: Array<{
      id: string;
      title: string;
      drawingNumber: string;
      folderId?: string | null;
      baseSyncVersion: number;
      cadData: Record<string, unknown>;
    }>;
  };

  const results: Array<{
    id: string;
    status: "APPLIED" | "CONFLICT";
    serverSyncVersion: number;
  }> = [];

  for (const item of body.drawings || []) {
    const existing = await prisma.drawing.findFirst({
      where: { id: item.id, tenantId: ctx.tenant.id },
    });

    if (existing && existing.isProtected) {
      results.push({
        id: item.id,
        status: "CONFLICT",
        serverSyncVersion: existing.syncVersion,
      });
      continue;
    }

    if (existing && existing.syncVersion > item.baseSyncVersion) {
      results.push({
        id: item.id,
        status: "CONFLICT",
        serverSyncVersion: existing.syncVersion,
      });
      continue;
    }

    if (!existing) {
      let itemProjectId: string | null = null;
      if (item.folderId) {
        const f = await prisma.folder.findFirst({
          where: { id: item.folderId, tenantId: ctx.tenant.id, deletedAt: null },
          select: { projectId: true },
        });
        itemProjectId = f?.projectId ?? null;
      }
      const fileLimitCheck = await evaluateFileCreationQuotaForProject(
        ctx.tenant,
        ctx.user,
        itemProjectId,
        1
      );
      if (!fileLimitCheck.allowed) {
        results.push({
          id: item.id,
          status: "CONFLICT",
          serverSyncVersion: 0,
        });
        continue;
      }
    }

    const bytes = Buffer.byteLength(JSON.stringify(item.cadData), "utf8");
    const hash = crypto
      .createHash("sha256")
      .update(JSON.stringify(item.cadData))
      .digest("hex");

    const upserted = await prisma.$transaction(async (tx) => {
      const d = existing
        ? await tx.drawing.update({
            where: { id: existing.id },
            data: {
              title: item.title,
              drawingNumber: item.drawingNumber,
              folderId: item.folderId ?? existing.folderId,
              cadData: item.cadData as object,
              dataSizeBytes: bytes,
              contentHash: hash,
              syncVersion: { increment: 1 },
              clientUpdatedAt: new Date(),
            },
          })
        : await tx.drawing.create({
            data: {
              id: item.id,
              tenantId: ctx.tenant.id,
              folderId: item.folderId || null,
              createdByUserId: ctx.user.id,
              title: item.title,
              drawingNumber: item.drawingNumber,
              cadData: item.cadData as object,
              dataSizeBytes: bytes,
              contentHash: hash,
              syncVersion: 1,
            },
          });

      await tx.syncChangeLog.create({
        data: {
          tenantId: ctx.tenant.id,
          entityType: "DRAWING",
          entityId: d.id,
          operation: "UPSERT",
          syncVersion: d.syncVersion,
          deviceId: body.deviceId || null,
        },
      });
      return d;
    });

    results.push({
      id: item.id,
      status: "APPLIED",
      serverSyncVersion: upserted.syncVersion,
    });
  }

  await recalculateTenantAndUserUsage(ctx.tenant.id, ctx.user.id);

  return NextResponse.json({ ok: true, results });
}
