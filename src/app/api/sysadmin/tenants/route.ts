import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { PlanCode, PlanType, TenantType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { generateUniqueTenantCode, MB_BYTES } from "@/lib/quota";
import { getPlanDefinition, PLAN_DEFINITIONS } from "@/lib/plans";
import { deriveCanonicalPlanFromPlanCode } from "@/lib/plan-entitlements";

export async function POST(request: NextRequest) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json()) as {
    name?: string;
    tenantType?: TenantType;
    planType?: PlanType;
    planCode?: PlanCode;
    adminEmail?: string;
    adminName?: string;
    maxUsers?: number;
    maxBillableSeats?: number;
    customTenantNumber?: string;
    quotaMaxDrawings?: number | null;
    quotaMaxDbMb?: number | null;
  };

  const name = (body.name || "").trim();
  const adminEmail = (body.adminEmail || "").trim().toLowerCase();
  const adminName = (body.adminName || "テナント管理者").trim();

  const explicitPlanDef =
    body.planCode && body.planCode in PLAN_DEFINITIONS
      ? getPlanDefinition(body.planCode)
      : null;

  const tenantType: TenantType =
    explicitPlanDef?.tenantType || body.tenantType || "CORPORATE";
  const planType: PlanType =
    explicitPlanDef?.legacyPlanType ||
    body.planType ||
    (tenantType === "CORPORATE" ? "CORPORATE_FREE" : "PERSONAL_FREE");

  const resolvedPlanCode: PlanCode =
    explicitPlanDef?.code ||
    (planType === "CORPORATE_PAID"
      ? "CORP_STANDARD"
      : planType === "CORPORATE_FREE"
        ? "CORP_FREE"
        : planType === "PERSONAL_PAID"
          ? "PERSONAL_PRO"
          : "PERSONAL_FREE");
  const resolvedPlanDef = getPlanDefinition(resolvedPlanCode);

  if (!name || !adminEmail) {
    return NextResponse.json(
      { error: "テナント名と初期管理者メールアドレスは必須です" },
      { status: 400 }
    );
  }

  let codePair: { appCode: string; tenantNumber: string; tenantCode: string };
  if (
    body.customTenantNumber &&
    /^\d{6}$/.test(body.customTenantNumber.trim())
  ) {
    const appCode = (process.env.FITCAD_APP_CODE || "24").padStart(2, "0");
    const tenantNumber = body.customTenantNumber.trim();
    const tenantCode = `${appCode}${tenantNumber}`;
    const dup = await prisma.tenant.findUnique({ where: { tenantCode } });
    if (dup) {
      return NextResponse.json(
        { error: `テナントコード ${tenantCode} は既に使用されています` },
        { status: 400 }
      );
    }
    codePair = { appCode, tenantNumber, tenantCode };
  } else {
    codePair = await generateUniqueTenantCode();
  }

  const created = await prisma.$transaction(async (tx) => {
    const requestedMaxUsers =
      typeof body.maxUsers === "number" && body.maxUsers > 0
        ? Math.floor(body.maxUsers)
        : typeof body.maxBillableSeats === "number" && body.maxBillableSeats > 0
          ? Math.floor(body.maxBillableSeats)
          : resolvedPlanDef.defaultSeatLimit;
    const seats =
      tenantType === "PERSONAL" && resolvedPlanDef.defaultSeatLimit <= 1
        ? 1
        : Math.max(1, requestedMaxUsers);
    const isPaid = resolvedPlanDef.isPaid;

    const tenant = await tx.tenant.create({
      data: {
        appCode: codePair.appCode,
        tenantNumber: codePair.tenantNumber,
        tenantCode: codePair.tenantCode,
        name,
        tenantType,
        planType,
        planCode: resolvedPlanCode,
        isAdHidden: isPaid,
        seatLimit: seats,
        maxBillableSeats: seats,
        storageLimitMb: resolvedPlanDef.defaultStorageLimitMb,
        modelLimit: resolvedPlanDef.defaultModelLimit,
        clashCheckMonthlyLimit: resolvedPlanDef.clashCheckMonthlyLimit,
        quotaMaxDrawings:
          typeof body.quotaMaxDrawings === "number" && body.quotaMaxDrawings > 0
            ? body.quotaMaxDrawings
            : null,
        quotaMaxDbBytes:
          typeof body.quotaMaxDbMb === "number" && body.quotaMaxDbMb > 0
            ? BigInt(Math.round(body.quotaMaxDbMb * MB_BYTES))
            : null,
        featureFlags: {
          planControl: {
            plan: deriveCanonicalPlanFromPlanCode(resolvedPlanCode),
            editorSeats: seats,
            viewerSeats: 0,
            extraQuotaUnits: 0,
            isUnlimitedOverride: false,
          },
        } as object,
      },
    });

    await tx.project.create({
      data: {
        tenantId: tenant.id,
        name: "作業用",
        isDefaultWork: true,
        sortOrder: -100,
      },
    });

    const existingUser = await tx.user.findFirst({
      where: { email: adminEmail },
      orderBy: { createdAt: "asc" },
    });

    const targetUser =
      existingUser ||
      (await tx.user.create({
        data: {
          tenantId: tenant.id,
          email: adminEmail,
          displayName: adminName,
          tenantRole: "ADMIN_AND_USER",
        },
      }));

    await tx.membership.create({
      data: {
        userId: targetUser.id,
        tenantId: tenant.id,
        role: "OWNER",
        status: "ACTIVE",
      },
    });

    return tenant;
  });

  return NextResponse.json({
    ok: true,
    tenant: {
      id: created.id,
      tenantCode: created.tenantCode,
      name: created.name,
      planType: created.planType,
      planCode: created.planCode,
      seatLimit: created.seatLimit,
    },
  });
}
