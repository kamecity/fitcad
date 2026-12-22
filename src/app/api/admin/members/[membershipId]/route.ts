import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { MembershipRole, MembershipStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ membershipId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();
  if (
    ctx.tenant.tenantType !== "CORPORATE" ||
    (ctx.membershipRole !== "OWNER" && ctx.membershipRole !== "ADMIN")
  ) {
    return createStealth404Response();
  }

  const { membershipId } = await context.params;
  const target = await prisma.membership.findFirst({
    where: { id: membershipId, tenantId: ctx.tenant.id },
  });
  if (!target) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    role?: MembershipRole;
    status?: MembershipStatus;
  };

  // ADMIN cannot modify OWNER or promote someone to OWNER
  if (
    ctx.membershipRole !== "OWNER" &&
    (target.role === "OWNER" || body.role === "OWNER")
  ) {
    return NextResponse.json(
      { error: "OWNER権限の変更はOWNERのみ実行できます。" },
      { status: 403 }
    );
  }

  // Prevent revoking or demoting the last active OWNER
  if (
    target.role === "OWNER" &&
    target.status === "ACTIVE" &&
    ((body.role && body.role !== "OWNER") ||
      (body.status && body.status !== "ACTIVE"))
  ) {
    const activeOwnerCount = await prisma.membership.count({
      where: {
        tenantId: ctx.tenant.id,
        role: "OWNER",
        status: "ACTIVE",
      },
    });
    if (activeOwnerCount <= 1) {
      return NextResponse.json(
        { error: "最後のOWNERを解除または降格することはできません。" },
        { status: 400 }
      );
    }
  }

  // If re-activating a REVOKED member, check seatLimit
  if (body.status === "ACTIVE" && target.status !== "ACTIVE") {
    const activeSeats = await prisma.membership.count({
      where: {
        tenantId: ctx.tenant.id,
        status: "ACTIVE",
        user: { isActive: true, isSuspended: false },
      },
    });
    const seatLimit = Math.max(
      1,
      ctx.tenant.seatLimit || ctx.tenant.maxBillableSeats || 1
    );
    if (activeSeats >= seatLimit) {
      return NextResponse.json(
        {
          error: `契約シート上限（${seatLimit}名）に達しています。先にシート数を増やしてください。`,
        },
        { status: 400 }
      );
    }
  }

  const nextData: { role?: MembershipRole; status?: MembershipStatus } = {};
  if (
    body.role === "OWNER" ||
    body.role === "ADMIN" ||
    body.role === "MEMBER"
  ) {
    nextData.role = body.role;
  }
  if (
    body.status === "ACTIVE" ||
    body.status === "INVITED" ||
    body.status === "REVOKED"
  ) {
    nextData.status = body.status;
  }

  const updated = await prisma.membership.update({
    where: { id: target.id },
    data: nextData,
  });

  return NextResponse.json({
    ok: true,
    membership: {
      id: updated.id,
      role: updated.role,
      status: updated.status,
    },
  });
}
