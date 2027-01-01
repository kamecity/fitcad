import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { PlanType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  getOrCreateSystemConfig,
  MB_BYTES,
  upsertPlanDefaultsV2Config,
  upsertPlanMaxUsersConfig,
} from "@/lib/quota";
import {
  ALL_UNIFIED_PLAN_CODES,
  expandUnifiedPlanToPlanCodes,
  type UnifiedPlanCode,
} from "@/lib/sysadmin-plans";

function isUnifiedPlanCode(value: unknown): value is UnifiedPlanCode {
  return (
    typeof value === "string" &&
    (ALL_UNIFIED_PLAN_CODES as string[]).includes(value)
  );
}

export async function PATCH(request: NextRequest) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json()) as {
    mode?: "system_defaults" | "bulk_plan_override" | "reset_plan_overrides";
    planDefaults?: Partial<
      Record<
        UnifiedPlanCode,
        { maxDrawings?: number; maxDbMb?: number; maxUsers?: number }
      >
    >;
    personalFreeMaxDrawings?: number;
    personalFreeMaxDbMb?: number;
    corporateFreeMaxDrawings?: number;
    corporateFreeMaxDbMb?: number;
    personalPaidMaxDrawings?: number;
    personalPaidMaxDbMb?: number;
    corporatePaidMaxDrawings?: number;
    corporatePaidMaxDbMb?: number;
    targetPlan?: PlanType | UnifiedPlanCode;
    targetPlanCode?: UnifiedPlanCode;
    bulkMaxDrawings?: number | null;
    bulkMaxDbMb?: number | null;
  };

  if (body.mode === "bulk_plan_override") {
    const unifiedTarget = isUnifiedPlanCode(body.targetPlanCode)
      ? body.targetPlanCode
      : isUnifiedPlanCode(body.targetPlan)
        ? body.targetPlan
        : null;
    if (unifiedTarget) {
      const codes = expandUnifiedPlanToPlanCodes(unifiedTarget);
      const hasDbMb =
        typeof body.bulkMaxDbMb === "number" && body.bulkMaxDbMb > 0;
      const res = await prisma.tenant.updateMany({
        where: { planCode: { in: codes } },
        data: {
          quotaMaxDrawings:
            typeof body.bulkMaxDrawings === "number" && body.bulkMaxDrawings > 0
              ? Math.floor(body.bulkMaxDrawings)
              : null,
          quotaMaxDbBytes: hasDbMb
            ? BigInt(Math.round(body.bulkMaxDbMb! * MB_BYTES))
            : null,
          ...(hasDbMb
            ? { storageLimitMb: Math.max(1, Math.round(body.bulkMaxDbMb!)) }
            : {}),
        },
      });
      return NextResponse.json({ ok: true, updatedTenants: res.count });
    }
    if (body.targetPlan) {
      const res = await prisma.tenant.updateMany({
        where: { planType: body.targetPlan as PlanType },
        data: {
          quotaMaxDrawings:
            typeof body.bulkMaxDrawings === "number" && body.bulkMaxDrawings > 0
              ? Math.floor(body.bulkMaxDrawings)
              : null,
          quotaMaxDbBytes:
            typeof body.bulkMaxDbMb === "number" && body.bulkMaxDbMb > 0
              ? BigInt(Math.round(body.bulkMaxDbMb * MB_BYTES))
              : null,
        },
      });
      return NextResponse.json({ ok: true, updatedTenants: res.count });
    }
  }

  if (body.mode === "reset_plan_overrides") {
    const unifiedTarget = isUnifiedPlanCode(body.targetPlanCode)
      ? body.targetPlanCode
      : isUnifiedPlanCode(body.targetPlan)
        ? body.targetPlan
        : null;
    if (unifiedTarget) {
      const codes = expandUnifiedPlanToPlanCodes(unifiedTarget);
      const res = await prisma.tenant.updateMany({
        where: { planCode: { in: codes } },
        data: { quotaMaxDrawings: null, quotaMaxDbBytes: null },
      });
      return NextResponse.json({ ok: true, resetTenants: res.count });
    }
    if (body.targetPlan) {
      const res = await prisma.tenant.updateMany({
        where: { planType: body.targetPlan as PlanType },
        data: { quotaMaxDrawings: null, quotaMaxDbBytes: null },
      });
      return NextResponse.json({ ok: true, resetTenants: res.count });
    }
  }

  await getOrCreateSystemConfig();

  if (body.planDefaults) {
    const pd = body.planDefaults;
    await prisma.systemConfig.update({
      where: { id: "default" },
      data: {
        ...(typeof pd.CORP_FREE?.maxDrawings === "number" && pd.CORP_FREE.maxDrawings > 0
          ? { personalFreeMaxDrawings: Math.floor(pd.CORP_FREE.maxDrawings) }
          : {}),
        ...(typeof pd.CORP_FREE?.maxDbMb === "number" && pd.CORP_FREE.maxDbMb > 0
          ? {
              personalFreeMaxDbBytes: BigInt(
                Math.round(pd.CORP_FREE.maxDbMb * MB_BYTES)
              ),
            }
          : {}),
        ...(typeof pd.CORP_MINI?.maxDrawings === "number" && pd.CORP_MINI.maxDrawings > 0
          ? { corporateFreeMaxDrawings: Math.floor(pd.CORP_MINI.maxDrawings) }
          : {}),
        ...(typeof pd.CORP_MINI?.maxDbMb === "number" && pd.CORP_MINI.maxDbMb > 0
          ? {
              corporateFreeMaxDbBytes: BigInt(
                Math.round(pd.CORP_MINI.maxDbMb * MB_BYTES)
              ),
            }
          : {}),
        ...(typeof pd.CORP_BASIC?.maxDrawings === "number" && pd.CORP_BASIC.maxDrawings > 0
          ? { personalPaidMaxDrawings: Math.floor(pd.CORP_BASIC.maxDrawings) }
          : {}),
        ...(typeof pd.CORP_BASIC?.maxDbMb === "number" && pd.CORP_BASIC.maxDbMb > 0
          ? {
              personalPaidMaxDbBytes: BigInt(
                Math.round(pd.CORP_BASIC.maxDbMb * MB_BYTES)
              ),
            }
          : {}),
        ...(typeof pd.CORP_PRO?.maxDrawings === "number" && pd.CORP_PRO.maxDrawings > 0
          ? { corporatePaidMaxDrawings: Math.floor(pd.CORP_PRO.maxDrawings) }
          : {}),
        ...(typeof pd.CORP_PRO?.maxDbMb === "number" && pd.CORP_PRO.maxDbMb > 0
          ? {
              corporatePaidMaxDbBytes: BigInt(
                Math.round(pd.CORP_PRO.maxDbMb * MB_BYTES)
              ),
            }
          : {}),
      },
    });
    await upsertPlanDefaultsV2Config(pd);
    await upsertPlanMaxUsersConfig({
      CORP_FREE: pd.CORP_FREE?.maxUsers,
      CORP_MINI: pd.CORP_MINI?.maxUsers,
      CORP_BASIC: pd.CORP_BASIC?.maxUsers,
      CORP_STANDARD: pd.CORP_STANDARD?.maxUsers,
      CORP_PRO: pd.CORP_PRO?.maxUsers,
      PERSONAL_MAX: pd.PERSONAL_MAX?.maxUsers,
    });
    return NextResponse.json({ ok: true });
  }

  await prisma.systemConfig.update({
    where: { id: "default" },
    data: {
      ...(typeof body.personalFreeMaxDrawings === "number"
        ? { personalFreeMaxDrawings: body.personalFreeMaxDrawings }
        : {}),
      ...(typeof body.personalFreeMaxDbMb === "number"
        ? {
            personalFreeMaxDbBytes: BigInt(
              Math.round(body.personalFreeMaxDbMb * MB_BYTES)
            ),
          }
        : {}),
      ...(typeof body.corporateFreeMaxDrawings === "number"
        ? { corporateFreeMaxDrawings: body.corporateFreeMaxDrawings }
        : {}),
      ...(typeof body.corporateFreeMaxDbMb === "number"
        ? {
            corporateFreeMaxDbBytes: BigInt(
              Math.round(body.corporateFreeMaxDbMb * MB_BYTES)
            ),
          }
        : {}),
      ...(typeof body.personalPaidMaxDrawings === "number"
        ? { personalPaidMaxDrawings: body.personalPaidMaxDrawings }
        : {}),
      ...(typeof body.personalPaidMaxDbMb === "number"
        ? {
            personalPaidMaxDbBytes: BigInt(
              Math.round(body.personalPaidMaxDbMb * MB_BYTES)
            ),
          }
        : {}),
      ...(typeof body.corporatePaidMaxDrawings === "number"
        ? { corporatePaidMaxDrawings: body.corporatePaidMaxDrawings }
        : {}),
      ...(typeof body.corporatePaidMaxDbMb === "number"
        ? {
            corporatePaidMaxDbBytes: BigInt(
              Math.round(body.corporatePaidMaxDbMb * MB_BYTES)
            ),
          }
        : {}),
    },
  });

  return NextResponse.json({ ok: true });
}
