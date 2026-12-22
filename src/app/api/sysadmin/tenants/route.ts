import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { PlanType, TenantType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { generateUniqueTenantCode, MB_BYTES } from "@/lib/quota";

export async function POST(request: NextRequest) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json()) as {
    name?: string;
    tenantType?: TenantType;
    planType?: PlanType;
    adminEmail?: string;
    adminName?: string;
    maxBillableSeats?: number;
    customTenantNumber?: string;
    quotaMaxDrawings?: number | null;
    quotaMaxDbMb?: number | null;
  };

  const name = (body.name || "").trim();
  const adminEmail = (body.adminEmail || "").trim().toLowerCase();
  const adminName = (body.adminName || "テナント管理者").trim();
  const tenantType: TenantType = body.tenantType || "CORPORATE";
  const planType: PlanType =
    body.planType ||
    (tenantType === "CORPORATE" ? "CORPORATE_FREE" : "PERSONAL_FREE");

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
    const seats =
      tenantType === "PERSONAL" ? 1 : Math.max(1, body.maxBillableSeats || 5);
    const planCode =
      planType === "CORPORATE_PAID"
        ? "CORP_STANDARD"
        : planType === "CORPORATE_FREE"
          ? "CORP_FREE"
          : planType === "PERSONAL_PAID"
            ? "PERSONAL_PRO"
            : "PERSONAL_FREE";
    const isPaid = planType === "CORPORATE_PAID" || planType === "PERSONAL_PAID";

    const tenant = await tx.tenant.create({
      data: {
        appCode: codePair.appCode,
        tenantNumber: codePair.tenantNumber,
        tenantCode: codePair.tenantCode,
        name,
        tenantType,
        planType,
        planCode,
        isAdHidden: isPaid,
        seatLimit: seats,
        maxBillableSeats: seats,
        clashCheckMonthlyLimit: isPaid ? null : 5,
        quotaMaxDrawings:
          typeof body.quotaMaxDrawings === "number" && body.quotaMaxDrawings > 0
            ? body.quotaMaxDrawings
            : null,
        quotaMaxDbBytes:
          typeof body.quotaMaxDbMb === "number" && body.quotaMaxDbMb > 0
            ? BigInt(Math.round(body.quotaMaxDbMb * MB_BYTES))
            : null,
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
    },
  });
}
