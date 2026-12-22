import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { ProjectMemberRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";

/**
 * 外部ポータル連携の正本同期API（システム管理者・内部同期専用）
 * 外部識別子（externalProjectId）が紐付くプロジェクトは社内ポータル側を正本とし、
 * プロジェクト名・参加メンバー・権限（EDITOR / VIEWER_COMMENTER）を上書き同期する。
 */
export async function POST(request: NextRequest) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    tenantId?: string;
    tenantCode?: string;
    externalProjectId?: string;
    externalSiteCode?: string | null;
    projectName?: string;
    members?: {
      userId?: string;
      email?: string;
      externalMemberId?: string;
      role?: ProjectMemberRole;
    }[];
  };

  const externalProjectId = (body.externalProjectId || "").trim();
  const projectName = (body.projectName || "").trim();

  if (!externalProjectId || !projectName) {
    return NextResponse.json(
      { error: "externalProjectId および projectName は必須です。" },
      { status: 400 }
    );
  }

  const tenant = body.tenantId
    ? await prisma.tenant.findUnique({ where: { id: body.tenantId.trim() } })
    : body.tenantCode
      ? await prisma.tenant.findUnique({
          where: { tenantCode: body.tenantCode.trim() },
        })
      : ctx.tenant;

  if (!tenant) {
    return NextResponse.json(
      { error: "対象テナントが見つかりません。" },
      { status: 404 }
    );
  }

  const tenantUsers = await prisma.user.findMany({
    where: { tenantId: tenant.id, isActive: true },
    select: { id: true, email: true, externalMemberId: true },
  });

  const resolvedMembers: {
    userId: string;
    role: ProjectMemberRole;
    externalMemberId: string | null;
  }[] = [];

  if (Array.isArray(body.members)) {
    for (const raw of body.members) {
      const targetUser = tenantUsers.find(
        (u) =>
          (raw.userId && u.id === raw.userId.trim()) ||
          (raw.externalMemberId &&
            u.externalMemberId &&
            u.externalMemberId === raw.externalMemberId.trim()) ||
          (raw.email && u.email.toLowerCase() === raw.email.trim().toLowerCase())
      );
      if (!targetUser) continue;
      if (resolvedMembers.some((m) => m.userId === targetUser.id)) continue;

      const role: ProjectMemberRole =
        raw.role === "VIEWER_COMMENTER" ? "VIEWER_COMMENTER" : "EDITOR";
      resolvedMembers.push({
        userId: targetUser.id,
        role,
        externalMemberId: raw.externalMemberId?.trim() || targetUser.externalMemberId || null,
      });
    }
  }

  const now = new Date();
  const synced = await prisma.$transaction(async (tx) => {
    const project = await tx.project.upsert({
      where: {
        tenantId_externalProjectId: {
          tenantId: tenant.id,
          externalProjectId,
        },
      },
      update: {
        name: projectName,
        externalSiteCode:
          body.externalSiteCode !== undefined
            ? body.externalSiteCode?.trim() || null
            : undefined,
        externalSyncedAt: now,
        isDefaultWork: false,
        deletedAt: null,
      },
      create: {
        tenantId: tenant.id,
        name: projectName,
        isDefaultWork: false,
        externalProjectId,
        externalSiteCode: body.externalSiteCode?.trim() || null,
        externalSyncedAt: now,
      },
    });

    // 正本優先ルール: 参加メンバーと権限を外部ポータル正本で完全上書き
    await tx.projectMember.deleteMany({
      where: { projectId: project.id },
    });

    if (resolvedMembers.length > 0) {
      await tx.projectMember.createMany({
        data: resolvedMembers.map((m) => ({
          projectId: project.id,
          userId: m.userId,
          role: m.role,
          externalMemberId: m.externalMemberId,
        })),
      });
    }

    return project;
  });

  return NextResponse.json({
    ok: true,
    project: {
      id: synced.id,
      tenantId: synced.tenantId,
      name: synced.name,
      externalProjectId: synced.externalProjectId,
      externalSiteCode: synced.externalSiteCode,
      externalSyncedAt: synced.externalSyncedAt,
      syncedMemberCount: resolvedMembers.length,
    },
  });
}
