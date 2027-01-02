import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  generateUniqueTenantCode,
  MB_BYTES,
  recalculateTenantAndUserUsage,
} from "@/lib/quota";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/lib/session";
import { resolveEffectiveAppRole } from "@/lib/plan-entitlements";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const memberships = await prisma.membership.findMany({
    where: {
      userId: ctx.user.id,
      status: "ACTIVE",
      tenant: { isActive: true },
    },
    include: {
      tenant: {
        select: {
          id: true,
          name: true,
          tenantCode: true,
          tenantNumber: true,
          tenantType: true,
          planCode: true,
          planType: true,
          seatLimit: true,
          quotaMaxDrawings: true,
          featureFlags: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({
    currentTenantId: ctx.tenant.id,
    currentRole: ctx.membershipRole,
    currentAppRole: ctx.appRole,
    shareManagementAllowed: ctx.planEntitlements.shareManagementAllowed,
    workspaces: memberships.map((m) => ({
      membershipId: m.id,
      tenantId: m.tenant.id,
      tenantName: m.tenant.name,
      tenantCode: m.tenant.tenantCode,
      tenantNumber: m.tenant.tenantNumber,
      tenantType: m.tenant.tenantType,
      planCode: m.tenant.planCode,
      role: m.role,
      appRole: resolveEffectiveAppRole(m.tenant, { id: ctx.user.id }),
      commentTitle: m.commentTitle || "",
      isCurrent: m.tenant.id === ctx.tenant.id,
    })),
  });
}

/**
 * 新規ワークスペース開設（1ワークスペース＝1テナント / 初期プラン: 無料トライアル / 最大ユーザー数: 2）
 * migratePersonalData: "migrate" = 個人ワークスペースの図面とモデルを新ワークスペースへ移行 / "keep" = 既存に残す（既定）
 */
export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    companyName?: string;
    migratePersonalData?: "migrate" | "keep";
  };

  const workspaceName = (
    typeof body.name === "string"
      ? body.name
      : typeof body.companyName === "string"
        ? body.companyName
        : ""
  ).trim();
  if (!workspaceName || workspaceName.length < 1) {
    return NextResponse.json(
      { error: "ワークスペース名を入力してください。" },
      { status: 400 }
    );
  }
  const migrateMode =
    body.migratePersonalData === "migrate" ? "migrate" : "keep";

  const { appCode, tenantNumber, tenantCode } =
    await generateUniqueTenantCode();

  // Locate user's personal workspace (only used when migratePersonalData === "migrate")
  const personalMbr =
    migrateMode === "migrate"
      ? await prisma.membership.findFirst({
          where: {
            userId: ctx.user.id,
            role: "OWNER",
            status: "ACTIVE",
            tenant: { tenantType: "PERSONAL", isActive: true },
          },
          select: { tenantId: true },
        })
      : null;

  const createdWs = await prisma.$transaction(async (tx) => {
    const wsTenant = await tx.tenant.create({
      data: {
        appCode,
        tenantNumber,
        tenantCode,
        name: workspaceName.slice(0, 120),
        tenantType: "CORPORATE",
        planType: "CORPORATE_FREE",
        planCode: "CORP_FREE",
        isAdHidden: false,
        seatLimit: 1,
        maxBillableSeats: 1,
        storageLimitMb: 10,
        quotaMaxDrawings: null,
        quotaMaxDbBytes: BigInt(10 * MB_BYTES),
        modelLimit: 3,
        clashCheckMonthlyLimit: 5,
        defaultLanguage: ctx.user.preferredLanguage || "ja",
        featureFlags: {
          planControl: {
            plan: "free",
            editorSeats: 1,
            viewerSeats: 0,
            extraQuotaUnits: 0,
            isUnlimitedOverride: false,
          },
        } as object,
      },
    });

    await tx.membership.create({
      data: {
        userId: ctx.user.id,
        tenantId: wsTenant.id,
        role: "OWNER",
        status: "ACTIVE",
      },
    });

    const workProj = await tx.project.create({
      data: {
        tenantId: wsTenant.id,
        name: "作業用",
        isDefaultWork: true,
        sortOrder: -100,
      },
    });

    if (migrateMode === "migrate" && personalMbr) {
      const srcTenantId = personalMbr.tenantId;
      const personalWorkProj = await tx.project.findFirst({
        where: { tenantId: srcTenantId, isDefaultWork: true },
        select: { id: true },
      });

      // Move non-default projects directly to the new workspace
      await tx.project.updateMany({
        where: {
          tenantId: srcTenantId,
          isDefaultWork: false,
          deletedAt: null,
        },
        data: { tenantId: wsTenant.id },
      });

      // Move folders/drawings/models under personal default work project to new work project
      if (personalWorkProj) {
        await tx.folder.updateMany({
          where: {
            tenantId: srcTenantId,
            projectId: personalWorkProj.id,
            deletedAt: null,
          },
          data: { tenantId: wsTenant.id, projectId: workProj.id },
        });
        await tx.drawing.updateMany({
          where: {
            tenantId: srcTenantId,
            projectId: personalWorkProj.id,
            deletedAt: null,
          },
          data: { tenantId: wsTenant.id, projectId: workProj.id },
        });
      }
      await tx.folder.updateMany({
        where: { tenantId: srcTenantId, deletedAt: null },
        data: { tenantId: wsTenant.id },
      });
      await tx.drawing.updateMany({
        where: { tenantId: srcTenantId, deletedAt: null },
        data: { tenantId: wsTenant.id },
      });
      await tx.drawingComment.updateMany({
        where: { tenantId: srcTenantId },
        data: { tenantId: wsTenant.id },
      });
      await tx.modelSet.updateMany({
        where: { tenantId: srcTenantId, deletedAt: null },
        data: {
          tenantId: wsTenant.id,
          ...(personalWorkProj ? { projectId: workProj.id } : {}),
        },
      });
      await tx.modelComment.updateMany({
        where: { tenantId: srcTenantId },
        data: { tenantId: wsTenant.id },
      });
    }

    return wsTenant;
  });

  if (migrateMode === "migrate" && personalMbr) {
    await recalculateTenantAndUserUsage(personalMbr.tenantId, ctx.user.id);
    await recalculateTenantAndUserUsage(createdWs.id, ctx.user.id);
  }

  const nextToken = signSessionToken({
    userId: ctx.user.id,
    tenantId: createdWs.id,
    tenantCode: createdWs.tenantCode,
    email: ctx.user.email,
    tenantRole: "ADMIN_AND_USER",
    systemRole: ctx.user.systemRole,
    ...(ctx.session.impersonatedByUserId
      ? { impersonatedByUserId: ctx.session.impersonatedByUserId }
      : {}),
  });

  const res = NextResponse.json({
    ok: true,
    tenant: {
      id: createdWs.id,
      name: createdWs.name,
      tenantCode: createdWs.tenantCode,
      tenantNumber: createdWs.tenantNumber,
      planCode: createdWs.planCode,
      seatLimit: createdWs.seatLimit,
    },
    migrated: migrateMode === "migrate",
  });

  res.cookies.set(SESSION_COOKIE_NAME, nextToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  return res;
}
