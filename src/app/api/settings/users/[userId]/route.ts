import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { TenantRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  hasCadLicenseRole,
  hasTenantAdminRole,
  MB_BYTES,
} from "@/lib/quota";
import { createStealth404Response } from "@/lib/stealth-404";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ userId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (
    !ctx ||
    !hasTenantAdminRole(ctx.user.tenantRole) ||
    ctx.tenant.tenantType !== "CORPORATE"
  ) {
    return createStealth404Response();
  }

  const { userId } = await context.params;
  const target = await prisma.user.findFirst({
    where: { id: userId, tenantId: ctx.tenant.id },
  });
  if (!target) return createStealth404Response();

  const body = (await request.json()) as {
    displayName?: string;
    tenantRole?: TenantRole;
    isActive?: boolean;
    allocatedMaxDrawings?: number | null;
    allocatedMaxDbMb?: number | null;
  };

  const nextRole = body.tenantRole ?? target.tenantRole;
  const nextActive = body.isActive ?? target.isActive;

  // Check billable seat transition
  const wasBillable = target.isActive && hasCadLicenseRole(target.tenantRole);
  const willBeBillable = nextActive && hasCadLicenseRole(nextRole);

  if (!wasBillable && willBeBillable) {
    const activeBillableSeats = await prisma.user.count({
      where: {
        tenantId: ctx.tenant.id,
        isActive: true,
        tenantRole: { in: ["ADMIN_AND_USER", "CAD_USER"] },
      },
    });
    if (activeBillableSeats >= ctx.tenant.maxBillableSeats) {
      return NextResponse.json(
        {
          error: `課金対象CAD利用シート上限（${ctx.tenant.maxBillableSeats}名）を超過します`,
        },
        { status: 400 }
      );
    }
  }

  const updated = await prisma.user.update({
    where: { id: target.id },
    data: {
      ...(body.displayName ? { displayName: body.displayName.trim() } : {}),
      tenantRole: nextRole,
      isActive: nextActive,
      ...(body.allocatedMaxDrawings !== undefined
        ? {
            allocatedMaxDrawings:
              typeof body.allocatedMaxDrawings === "number" &&
              body.allocatedMaxDrawings > 0
                ? body.allocatedMaxDrawings
                : null,
          }
        : {}),
      ...(body.allocatedMaxDbMb !== undefined
        ? {
            allocatedMaxDbBytes:
              typeof body.allocatedMaxDbMb === "number" &&
              body.allocatedMaxDbMb > 0
                ? BigInt(Math.round(body.allocatedMaxDbMb * MB_BYTES))
                : null,
          }
        : {}),
    },
  });

  return NextResponse.json({
    ok: true,
    user: {
      id: updated.id,
      tenantRole: updated.tenantRole,
      isActive: updated.isActive,
      allocatedMaxDrawings: updated.allocatedMaxDrawings,
      allocatedMaxDbMb:
        updated.allocatedMaxDbBytes !== null
          ? Math.round(Number(updated.allocatedMaxDbBytes) / MB_BYTES)
          : null,
    },
  });
}
