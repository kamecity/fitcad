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
import { resolveDefaultMemberFileLimit } from "@/lib/plan-entitlements";
import { createStealth404Response } from "@/lib/stealth-404";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !hasTenantAdminRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }

  const users = await prisma.user.findMany({
    where: { tenantId: ctx.tenant.id },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({
    users: users.map((u) => ({
      id: u.id,
      email: u.email,
      displayName: u.displayName,
      tenantRole: u.tenantRole,
      isBillableSeat: u.isActive && hasCadLicenseRole(u.tenantRole),
      isActive: u.isActive,
      allocatedMaxDrawings: u.allocatedMaxDrawings,
      allocatedMaxDbMb:
        u.allocatedMaxDbBytes !== null
          ? Math.round(Number(u.allocatedMaxDbBytes) / MB_BYTES)
          : null,
      usedDrawingCount: u.usedDrawingCount,
      usedDbBytes: Number(u.usedDbBytes),
      lastLoginAt: u.lastLoginAt,
    })),
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (
    !ctx ||
    !hasTenantAdminRole(ctx.user.tenantRole) ||
    ctx.tenant.tenantType !== "CORPORATE"
  ) {
    return createStealth404Response();
  }

  const body = (await request.json()) as {
    email?: string;
    displayName?: string;
    tenantRole?: TenantRole;
    allocatedMaxDrawings?: number | null;
    allocatedMaxDbMb?: number | null;
  };

  const email = (body.email || "").trim().toLowerCase();
  const displayName = (body.displayName || "").trim();
  const role: TenantRole = body.tenantRole || "CAD_USER";

  if (!email || !displayName) {
    return NextResponse.json(
      { error: "メールアドレスと表示名は必須です" },
      { status: 400 }
    );
  }

  // 課金IDカウント対象のロール追加時は契約シート数上限を検証（ADMIN_ONLY は課金対象外なので制限対象外）
  if (hasCadLicenseRole(role)) {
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
          error: `課金対象CAD利用シート上限（${ctx.tenant.maxBillableSeats}名）に達しています。管理設定のみ行う場合は「管理者ユーザ（課金対象外）」を選択してください。`,
        },
        { status: 400 }
      );
    }
  }

  const existing = await prisma.user.findUnique({
    where: {
      tenantId_email: {
        tenantId: ctx.tenant.id,
        email,
      },
    },
  });
  if (existing) {
    return NextResponse.json(
      { error: "このメールアドレスは既にテナント内に登録されています" },
      { status: 400 }
    );
  }

  const defaultMemberLimit = resolveDefaultMemberFileLimit(ctx.tenant);
  const effectiveAllocatedDrawings =
    typeof body.allocatedMaxDrawings === "number" &&
    body.allocatedMaxDrawings > 0
      ? Math.floor(body.allocatedMaxDrawings)
      : defaultMemberLimit;

  const created = await prisma.user.create({
    data: {
      tenantId: ctx.tenant.id,
      email,
      displayName,
      tenantRole: role,
      preferredLanguage: ctx.tenant.defaultLanguage,
      allocatedMaxDrawings: effectiveAllocatedDrawings,
      allocatedMaxDbBytes:
        typeof body.allocatedMaxDbMb === "number" && body.allocatedMaxDbMb > 0
          ? BigInt(Math.round(body.allocatedMaxDbMb * MB_BYTES))
          : null,
    },
  });

  return NextResponse.json({
    ok: true,
    user: {
      id: created.id,
      email: created.email,
      displayName: created.displayName,
      tenantRole: created.tenantRole,
      isBillableSeat: hasCadLicenseRole(created.tenantRole),
    },
  });
}
