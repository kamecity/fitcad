import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  createScheduleMemo,
  listSchedulesForTenant,
} from "@/lib/schedule-memos";
import { appendTenantAuditLog } from "@/lib/plan-entitlements";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();

  const schedules = await listSchedulesForTenant(ctx.tenant.id);
  return NextResponse.json({ schedules });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーは工程メモを作成できません。" },
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    title?: string;
    projectId?: string | null;
    folderId?: string | null;
    startDate?: string;
    endDate?: string;
    notes?: string;
    rows?: unknown;
  };

  let validProjectId: string | null = null;
  let validFolderId: string | null = null;
  if (typeof body.folderId === "string" && body.folderId) {
    const folder = await prisma.folder.findFirst({
      where: { id: body.folderId, tenantId: ctx.tenant.id, deletedAt: null },
      select: { id: true, projectId: true },
    });
    if (folder) {
      validFolderId = folder.id;
      validProjectId = folder.projectId;
    }
  } else if (typeof body.projectId === "string" && body.projectId) {
    const project = await prisma.project.findFirst({
      where: { id: body.projectId, tenantId: ctx.tenant.id, deletedAt: null },
      select: { id: true },
    });
    if (project) validProjectId = project.id;
  }

  const created = await createScheduleMemo({
    tenantId: ctx.tenant.id,
    projectId: validProjectId,
    folderId: validFolderId,
    title: body.title,
    authorName: ctx.user.displayName,
    createdByUserId: ctx.user.id,
    startDate: body.startDate,
    endDate: body.endDate,
    notes: body.notes,
    rows: body.rows,
  });

  await appendTenantAuditLog(ctx.tenant.id, {
    actorUserId: ctx.user.id,
    actorEmail: ctx.user.email,
    actorName: ctx.user.displayName,
    action: "SCHEDULE_CREATE",
    targetType: "schedule",
    targetId: created.id,
    summary: `工程メモ「${created.title}」を作成`,
  });

  return NextResponse.json({ ok: true, schedule: created });
}
