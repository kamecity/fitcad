import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { InquiryStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { isValidInquiryStatus } from "@/lib/inquiries";
import { getMailerStatus } from "@/lib/mailer";

export async function GET(request: NextRequest) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const statusParam = (request.nextUrl.searchParams.get("status") || "").trim();
  const q = (request.nextUrl.searchParams.get("q") || "").trim();

  const where: {
    status?: InquiryStatus;
    OR?: Array<{
      email?: { contains: string; mode: "insensitive" };
      name?: { contains: string; mode: "insensitive" };
      companyName?: { contains: string; mode: "insensitive" };
      subject?: { contains: string; mode: "insensitive" };
      body?: { contains: string; mode: "insensitive" };
    }>;
  } = {};

  if (statusParam && isValidInquiryStatus(statusParam)) {
    where.status = statusParam;
  }
  if (q) {
    where.OR = [
      { email: { contains: q, mode: "insensitive" } },
      { name: { contains: q, mode: "insensitive" } },
      { companyName: { contains: q, mode: "insensitive" } },
      { subject: { contains: q, mode: "insensitive" } },
      { body: { contains: q, mode: "insensitive" } },
    ];
  }

  const [inquiries, grouped] = await Promise.all([
    prisma.contactInquiry.findMany({
      where,
      include: {
        replies: {
          orderBy: { sentAt: "asc" },
        },
      },
      orderBy: [{ createdAt: "desc" }],
      take: 200,
    }),
    prisma.contactInquiry.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
  ]);

  const counts = {
    ALL: 0,
    OPEN: 0,
    IN_PROGRESS: 0,
    CLOSED: 0,
  };
  for (const row of grouped) {
    counts[row.status] = row._count._all;
    counts.ALL += row._count._all;
  }

  return NextResponse.json({
    ok: true,
    inquiries,
    counts,
    mailerStatus: getMailerStatus(),
  });
}
