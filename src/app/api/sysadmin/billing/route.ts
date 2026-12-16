import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { BillingStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";

export async function POST(request: NextRequest) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json()) as {
    tenantId?: string;
    billingMonth?: string;
    amountYen?: number;
    status?: BillingStatus;
    note?: string;
  };

  if (!body.tenantId || !body.billingMonth) {
    return NextResponse.json(
      { error: "tenantId と billingMonth は必須です" },
      { status: 400 }
    );
  }

  const billableSeats = await prisma.user.count({
    where: {
      tenantId: body.tenantId,
      isActive: true,
      tenantRole: { in: ["ADMIN_AND_USER", "CAD_USER"] },
    },
  });

  const status: BillingStatus = body.status || "PAID";
  const amountYen =
    typeof body.amountYen === "number"
      ? body.amountYen
      : billableSeats * 3000;

  const record = await prisma.$transaction(async (tx) => {
    const rec = await tx.corporateBillingRecord.upsert({
      where: {
        tenantId_billingMonth: {
          tenantId: body.tenantId!,
          billingMonth: body.billingMonth!,
        },
      },
      update: {
        billableSeats,
        amountYen,
        status,
        paidAt: status === "PAID" ? new Date() : null,
        confirmedBy: ctx.user.email,
        note: body.note ?? "",
      },
      create: {
        tenantId: body.tenantId!,
        billingMonth: body.billingMonth!,
        billableSeats,
        amountYen,
        status,
        paidAt: status === "PAID" ? new Date() : null,
        confirmedBy: ctx.user.email,
        note: body.note ?? "",
      },
    });

    await tx.tenant.update({
      where: { id: body.tenantId! },
      data: {
        billingStatus: status,
        ...(status === "PAID" ? { lastPaymentConfirmedAt: new Date() } : {}),
      },
    });

    return rec;
  });

  return NextResponse.json({ ok: true, record });
}
