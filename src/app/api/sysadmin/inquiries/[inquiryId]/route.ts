import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { isValidInquiryStatus } from "@/lib/inquiries";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ inquiryId: string }> }
) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { inquiryId } = await context.params;
  const body = (await request.json().catch(() => null)) as {
    status?: string;
  } | null;

  if (!body?.status || !isValidInquiryStatus(body.status)) {
    return NextResponse.json(
      { error: "有効なステータスを指定してください" },
      { status: 400 }
    );
  }

  const existing = await prisma.contactInquiry.findUnique({
    where: { id: inquiryId },
    select: { id: true },
  });
  if (!existing) {
    return createStealth404Response();
  }

  const updated = await prisma.contactInquiry.update({
    where: { id: inquiryId },
    data: { status: body.status },
    include: {
      replies: {
        orderBy: { sentAt: "asc" },
      },
    },
  });

  return NextResponse.json({ ok: true, inquiry: updated });
}
