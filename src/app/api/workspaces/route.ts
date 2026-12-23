import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  PAID_PLANS_COMING_SOON,
  PAID_PLANS_COMING_SOON_MESSAGE,
} from "@/lib/plans";
import {
  generateUniqueTenantCode,
  recalculateTenantAndUserUsage,
} from "@/lib/quota";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/lib/session";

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
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({
    currentTenantId: ctx.tenant.id,
    currentRole: ctx.membershipRole,
    workspaces: memberships.map((m) => ({
      membershipId: m.id,
      tenantId: m.tenant.id,
      tenantName: m.tenant.name,
      tenantCode: m.tenant.tenantCode,
      tenantNumber: m.tenant.tenantNumber,
      tenantType: m.tenant.tenantType,
      planCode: m.tenant.planCode,
      role: m.role,
      commentTitle: m.commentTitle || "",
      isCurrent: m.tenant.id === ctx.tenant.id,
    })),
  });
}

/**
 * 新規法人テナント開設（個人会員 → 法人OWNER昇格）
 * migratePersonalData: "migrate" = 個人ワークスペースの図面・モデルを新法人へ移行 / "keep" = 個人に残す
 */
export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  if (PAID_PLANS_COMING_SOON) {
    return NextResponse.json(
      { error: PAID_PLANS_COMING_SOON_MESSAGE },
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    companyName?: string;
    migratePersonalData?: "migrate" | "keep";
  };

  const companyName =
    typeof body.companyName === "string" ? body.companyName.trim() : "";
  if (!companyName || companyName.length < 2) {
    return NextResponse.json(
      { error: "法人名（会社名・屋号）を2文字以上で入力してください。" },
      { status: 400 }
    );
  }
  const migrateMode =
    body.migratePersonalData === "migrate" ? "migrate" : "keep";

  const { appCode, tenantNumber, tenantCode } =
    await generateUniqueTenantCode();

  // Locate user's personal workspace (if migrating personal drawings/models)
  const personalMbr = await prisma.membership.findFirst({
    where: {
      userId: ctx.user.id,
      role: "OWNER",
      status: "ACTIVE",
      tenant: { tenantType: "PERSONAL", isActive: true },
    },
    select: { tenantId: true },
  });

  const createdCorp = await prisma.$transaction(async (tx) => {
    const corpTenant = await tx.tenant.create({
      data: {
        appCode,
        tenantNumber,
        tenantCode,
        name: companyName.slice(0, 120),
        tenantType: "CORPORATE",
        planType: "CORPORATE_FREE",
        planCode: "CORP_FREE",
        isAdHidden: false,
        seatLimit: 3,
        maxBillableSeats: 3,
        storageLimitMb: 500,
        modelLimit: 5,
        clashCheckMonthlyLimit: 5,
        defaultLanguage: ctx.user.preferredLanguage || "ja",
      },
    });

    await tx.membership.create({
      data: {
        userId: ctx.user.id,
        tenantId: corpTenant.id,
        role: "OWNER",
        status: "ACTIVE",
      },
    });

    const corpWorkProj = await tx.project.create({
      data: {
        tenantId: corpTenant.id,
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

      // Move non-default projects directly to corporate tenant
      await tx.project.updateMany({
        where: {
          tenantId: srcTenantId,
          isDefaultWork: false,
          deletedAt: null,
        },
        data: { tenantId: corpTenant.id },
      });

      // Move folders/drawings/models under personal default work project to corporate work project
      if (personalWorkProj) {
        await tx.folder.updateMany({
          where: {
            tenantId: srcTenantId,
            projectId: personalWorkProj.id,
            deletedAt: null,
          },
          data: { tenantId: corpTenant.id, projectId: corpWorkProj.id },
        });
        await tx.drawing.updateMany({
          where: {
            tenantId: srcTenantId,
            projectId: personalWorkProj.id,
            deletedAt: null,
          },
          data: { tenantId: corpTenant.id, projectId: corpWorkProj.id },
        });
      }
      // Catch any remaining folders/drawings/comments/models in personal tenant
      await tx.folder.updateMany({
        where: { tenantId: srcTenantId, deletedAt: null },
        data: { tenantId: corpTenant.id },
      });
      await tx.drawing.updateMany({
        where: { tenantId: srcTenantId, deletedAt: null },
        data: { tenantId: corpTenant.id },
      });
      await tx.drawingComment.updateMany({
        where: { tenantId: srcTenantId },
        data: { tenantId: corpTenant.id },
      });
      await tx.modelSet.updateMany({
        where: { tenantId: srcTenantId, deletedAt: null },
        data: {
          tenantId: corpTenant.id,
          ...(personalWorkProj ? { projectId: corpWorkProj.id } : {}),
        },
      });
      await tx.modelComment.updateMany({
        where: { tenantId: srcTenantId },
        data: { tenantId: corpTenant.id },
      });
    }

    return corpTenant;
  });

  if (migrateMode === "migrate" && personalMbr) {
    await recalculateTenantAndUserUsage(personalMbr.tenantId, ctx.user.id);
    await recalculateTenantAndUserUsage(createdCorp.id, ctx.user.id);
  }

  const nextToken = signSessionToken({
    userId: ctx.user.id,
    tenantId: createdCorp.id,
    tenantCode: createdCorp.tenantCode,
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
      id: createdCorp.id,
      name: createdCorp.name,
      tenantCode: createdCorp.tenantCode,
      tenantNumber: createdCorp.tenantNumber,
      planCode: createdCorp.planCode,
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
