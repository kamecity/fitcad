import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();
  if (
    ctx.tenant.tenantType !== "CORPORATE" ||
    (ctx.membershipRole !== "OWNER" && ctx.membershipRole !== "ADMIN")
  ) {
    return createStealth404Response();
  }

  const memberships = await prisma.membership.findMany({
    where: { tenantId: ctx.tenant.id },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          displayName: true,
          avatarUrl: true,
          lastLoginAt: true,
          isSuspended: true,
          usedDrawingCount: true,
          usedDbBytes: true,
        },
      },
    },
    orderBy: [{ status: "asc" }, { createdAt: "asc" }],
  });

  return NextResponse.json({
    seatLimit: Math.max(1, ctx.tenant.seatLimit || ctx.tenant.maxBillableSeats || 1),
    activeSeatCount: memberships.filter(
      (m) => m.status === "ACTIVE" && !m.user.isSuspended
    ).length,
    members: memberships.map((m) => ({
      membershipId: m.id,
      userId: m.user.id,
      email: m.user.email,
      displayName: m.user.displayName,
      role: m.role,
      status: m.status,
      lastLoginAt: m.user.lastLoginAt,
      isSuspended: m.user.isSuspended,
      usedDrawingCount: m.user.usedDrawingCount,
      usedDbMb: Number((Number(m.user.usedDbBytes) / (1024 * 1024)).toFixed(2)),
      createdAt: m.createdAt,
    })),
  });
}
