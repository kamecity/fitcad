import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  getScheduleByIdForTenant,
  updateScheduleMemo,
} from "@/lib/schedule-memos";
import { appendTenantAuditLog } from "@/lib/plan-entitlements";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ scheduleId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();

  const { scheduleId } = await context.params;
  const schedule = await getScheduleByIdForTenant(ctx.tenant.id, scheduleId);
  if (!schedule) return createStealth404Response();

  return NextResponse.json({
    schedule,
    canEdit: ctx.appRole !== "viewer",
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ scheduleId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーは工程メモを編集できません。" },
      { status: 403 }
    );
  }

  const { scheduleId } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    title?: string;
    startDate?: string;
    endDate?: string;
    notes?: string;
    rows?: unknown;
    projectId?: string | null;
    folderId?: string | null;
  };

  const updated = await updateScheduleMemo(ctx.tenant.id, scheduleId, {
    ...(body.title !== undefined ? { title: body.title } : {}),
    ...(body.startDate !== undefined ? { startDate: body.startDate } : {}),
    ...(body.endDate !== undefined ? { endDate: body.endDate } : {}),
    ...(body.notes !== undefined ? { notes: body.notes } : {}),
    ...(body.rows !== undefined ? { rows: body.rows } : {}),
    ...(body.projectId !== undefined ? { projectId: body.projectId } : {}),
    ...(body.folderId !== undefined ? { folderId: body.folderId } : {}),
  });
  if (!updated) return createStealth404Response();

  return NextResponse.json({ ok: true, schedule: updated });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ scheduleId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーは工程メモを削除できません。" },
      { status: 403 }
    );
  }

  const { scheduleId } = await context.params;
  const existing = await getScheduleByIdForTenant(ctx.tenant.id, scheduleId);
  if (!existing) return createStealth404Response();

  await updateScheduleMemo(ctx.tenant.id, scheduleId, {
    deletedAt: new Date().toISOString(),
    shareActive: false,
  });

  await appendTenantAuditLog(ctx.tenant.id, {
    actorUserId: ctx.user.id,
    actorEmail: ctx.user.email,
    actorName: ctx.user.displayName,
    action: "SCHEDULE_DELETE",
    targetType: "schedule",
    targetId: scheduleId,
    summary: `工程メモ「${existing.title}」を削除`,
  });

  return NextResponse.json({ ok: true });
}
