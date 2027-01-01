import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  appendTenantAuditLog,
  mergePlanControlIntoFeatureFlags,
  resolveProjectAllocatedFileLimit,
} from "@/lib/plan-entitlements";

function canAdministerProjectLimits(ctx: {
  appRole: string;
  membershipRole: string;
}): boolean {
  return (
    ctx.appRole === "admin" ||
    ctx.membershipRole === "OWNER" ||
    ctx.membershipRole === "ADMIN"
  );
}

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !canAdministerProjectLimits(ctx)) {
    return createStealth404Response();
  }

  const [projects, drawingCounts, modelCounts] = await Promise.all([
    prisma.project.findMany({
      where: { tenantId: ctx.tenant.id, deletedAt: null },
      select: { id: true, name: true, isDefaultWork: true },
      orderBy: [{ isDefaultWork: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
    }),
    prisma.drawing.groupBy({
      by: ["projectId"],
      where: { tenantId: ctx.tenant.id, deletedAt: null },
      _count: { _all: true },
    }),
    prisma.modelSet.groupBy({
      by: ["projectId"],
      where: { tenantId: ctx.tenant.id, deletedAt: null },
      _count: { _all: true },
    }),
  ]);

  const countMap = new Map<string, number>();
  for (const r of drawingCounts) {
    if (r.projectId) {
      countMap.set(r.projectId, (countMap.get(r.projectId) ?? 0) + r._count._all);
    }
  }
  for (const r of modelCounts) {
    if (r.projectId) {
      countMap.set(r.projectId, (countMap.get(r.projectId) ?? 0) + r._count._all);
    }
  }

  return NextResponse.json({
    perProjectQuotaAllowed: ctx.planEntitlements.perProjectQuotaAllowed,
    defaultProjectFileLimit: ctx.planEntitlements.config.defaultProjectFileLimit,
    projects: projects.map((p) => ({
      id: p.id,
      name: p.name,
      isDefaultWork: p.isDefaultWork,
      usedFileCount: countMap.get(p.id) ?? 0,
      fileLimit: resolveProjectAllocatedFileLimit(ctx.tenant, p.id),
    })),
  });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !canAdministerProjectLimits(ctx)) {
    return createStealth404Response();
  }

  if (!ctx.planEntitlements.perProjectQuotaAllowed) {
    return NextResponse.json(
      { error: "プロジェクト別上限の割当はTeam以上のプランで利用できます。" },
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    projectId?: string;
    fileLimit?: number | null;
  };
  const projectId = typeof body.projectId === "string" ? body.projectId.trim() : "";
  if (!projectId) {
    return NextResponse.json(
      { error: "プロジェクトIDを指定してください。" },
      { status: 400 }
    );
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId: ctx.tenant.id, deletedAt: null },
    select: { id: true, name: true },
  });
  if (!project) return createStealth404Response();

  let nextLimit: number | null;
  if (body.fileLimit === null) {
    nextLimit = null;
  } else if (
    typeof body.fileLimit === "number" &&
    Number.isFinite(body.fileLimit) &&
    body.fileLimit >= 1
  ) {
    nextLimit = Math.floor(body.fileLimit);
  } else {
    return NextResponse.json(
      { error: "上限件数は1以上の整数、または空欄（上限なし）で指定してください。" },
      { status: 400 }
    );
  }

  const nextFlags = mergePlanControlIntoFeatureFlags(ctx.tenant.featureFlags, {
    projectFileLimits: {
      ...ctx.planEntitlements.config.projectFileLimits,
      [project.id]: nextLimit,
    },
  });
  await prisma.tenant.update({
    where: { id: ctx.tenant.id },
    data: { featureFlags: nextFlags as object },
  });

  await appendTenantAuditLog(ctx.tenant.id, {
    actorUserId: ctx.user.id,
    actorEmail: ctx.user.email,
    actorName: ctx.user.displayName,
    action: "PROJECT_LIMIT_UPDATE",
    targetType: "project",
    targetId: project.id,
    summary: `プロジェクト「${project.name}」のファイル上限を ${nextLimit === null ? "上限なし（全体枠共有）" : `${nextLimit}件`} に変更`,
  });

  return NextResponse.json({
    ok: true,
    projectId: project.id,
    fileLimit: nextLimit,
  });
}
