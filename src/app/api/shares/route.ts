import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { resolveModelPublicOrigin } from "@/lib/model-set-helper";
import { listSchedulesForTenant } from "@/lib/schedule-memos";
import {
  computeShareStatus,
  type UnifiedShareItem,
} from "@/lib/share-management";

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();
  if (!ctx.planEntitlements.shareManagementAllowed) {
    return NextResponse.json(
      { error: "共有管理はTeam以上のプランでご利用いただけます。" },
      { status: 403 }
    );
  }

  const origin = resolveModelPublicOrigin(request);
  const now = new Date();

  const [drawingShares, modelsWithShare, schedules] = await Promise.all([
    prisma.shareLink.findMany({
      where: {
        drawing: {
          tenantId: ctx.tenant.id,
          deletedAt: null,
        },
      },
      include: {
        drawing: {
          select: {
            id: true,
            title: true,
            createdBy: { select: { displayName: true } },
          },
        },
      },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.modelSet.findMany({
      where: {
        tenantId: ctx.tenant.id,
        deletedAt: null,
        shareToken: { not: null },
      },
      include: {
        createdBy: { select: { displayName: true } },
      },
      orderBy: { updatedAt: "desc" },
    }),
    listSchedulesForTenant(ctx.tenant.id),
  ]);

  const items: UnifiedShareItem[] = [];

  for (const s of drawingShares) {
    const expiresIso = s.expiresAt ? s.expiresAt.toISOString() : null;
    items.push({
      id: s.id,
      resourceType: "drawing",
      resourceId: s.drawing.id,
      resourceName: s.drawing.title,
      label: s.label || "",
      token: s.token,
      shareUrl: `${origin}/v/${s.token}`,
      authorName: s.drawing.createdBy.displayName,
      expiresAt: expiresIso,
      guestExpiresAt: s.guestExpiresAt ? s.guestExpiresAt.toISOString() : null,
      isActive: s.isActive,
      status: computeShareStatus(s.isActive, expiresIso, now),
      allowComments: s.allowComments,
      disableDownload: s.disableDownload,
      disableCopy: s.disableCopy,
      disableReshare: s.disableReshare,
      reissueRequestedAt: s.reissueRequestedAt
        ? s.reissueRequestedAt.toISOString()
        : null,
      reissueRequestCount: s.reissueRequestCount,
      accessCount: s.accessCount,
      updatedAt: s.updatedAt.toISOString(),
    });
  }

  for (const m of modelsWithShare) {
    if (!m.shareToken) continue;
    const expiresIso = m.shareExpiresAt ? m.shareExpiresAt.toISOString() : null;
    items.push({
      id: m.id,
      resourceType: "model",
      resourceId: m.id,
      resourceName: m.name,
      label: "",
      token: m.shareToken,
      shareUrl: `${origin}/v/model/${m.shareToken}`,
      authorName: m.createdBy.displayName,
      expiresAt: expiresIso,
      guestExpiresAt: m.shareGuestExpiresAt
        ? m.shareGuestExpiresAt.toISOString()
        : null,
      isActive: m.shareActive,
      status: computeShareStatus(m.shareActive, expiresIso, now),
      allowComments: m.allowComments,
      disableDownload: m.shareDisableDownload,
      disableCopy: m.shareDisableCopy,
      disableReshare: m.shareDisableReshare,
      reissueRequestedAt: m.shareReissueRequestedAt
        ? m.shareReissueRequestedAt.toISOString()
        : null,
      reissueRequestCount: m.shareReissueRequestCount,
      accessCount: null,
      updatedAt: m.updatedAt.toISOString(),
    });
  }

  for (const sc of schedules) {
    if (!sc.shareToken) continue;
    items.push({
      id: sc.id,
      resourceType: "schedule",
      resourceId: sc.id,
      resourceName: sc.title,
      label: "",
      token: sc.shareToken,
      shareUrl: `${origin}/v/schedule/${sc.shareToken}`,
      authorName: sc.authorName,
      expiresAt: sc.shareExpiresAt,
      guestExpiresAt: sc.shareGuestExpiresAt ?? null,
      isActive: sc.shareActive,
      status: computeShareStatus(sc.shareActive, sc.shareExpiresAt, now),
      allowComments: null,
      disableDownload: Boolean(sc.shareDisableDownload),
      disableCopy: Boolean(sc.shareDisableCopy),
      disableReshare: Boolean(sc.shareDisableReshare),
      reissueRequestedAt: sc.shareReissueRequestedAt ?? null,
      reissueRequestCount: sc.shareReissueRequestCount ?? 0,
      accessCount: null,
      updatedAt: sc.updatedAt,
    });
  }

  items.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));

  const canManage = ctx.appRole !== "viewer";
  const counts = {
    total: items.length,
    active: items.filter((i) => i.status === "active").length,
    expired: items.filter((i) => i.status === "expired").length,
    inactive: items.filter((i) => i.status === "inactive").length,
  };

  return NextResponse.json({
    items,
    counts,
    canManage,
  });
}
