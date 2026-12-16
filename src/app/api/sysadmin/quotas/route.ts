import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { PlanType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { getOrCreateSystemConfig, MB_BYTES } from "@/lib/quota";

export async function PATCH(request: NextRequest) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json()) as {
    mode?: "system_defaults" | "bulk_plan_override" | "reset_plan_overrides";
    personalFreeMaxDrawings?: number;
    personalFreeMaxDbMb?: number;
    corporateFreeMaxDrawings?: number;
    corporateFreeMaxDbMb?: number;
    personalPaidMaxDrawings?: number;
    personalPaidMaxDbMb?: number;
    corporatePaidMaxDrawings?: number;
    corporatePaidMaxDbMb?: number;
    targetPlan?: PlanType;
    bulkMaxDrawings?: number | null;
    bulkMaxDbMb?: number | null;
  };

  if (body.mode === "bulk_plan_override" && body.targetPlan) {
    const res = await prisma.tenant.updateMany({
      where: { planType: body.targetPlan },
      data: {
        quotaMaxDrawings:
          typeof body.bulkMaxDrawings === "number" && body.bulkMaxDrawings > 0
            ? body.bulkMaxDrawings
            : null,
        quotaMaxDbBytes:
          typeof body.bulkMaxDbMb === "number" && body.bulkMaxDbMb > 0
            ? BigInt(Math.round(body.bulkMaxDbMb * MB_BYTES))
            : null,
      },
    });
    return NextResponse.json({ ok: true, updatedTenants: res.count });
  }

  if (body.mode === "reset_plan_overrides" && body.targetPlan) {
    const res = await prisma.tenant.updateMany({
      where: { planType: body.targetPlan },
      data: {
        quotaMaxDrawings: null,
        quotaMaxDbBytes: null,
      },
    });
    return NextResponse.json({ ok: true, resetTenants: res.count });
  }

  await getOrCreateSystemConfig();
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
