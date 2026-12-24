import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { isValidInquiryStatus } from "@/lib/inquiries";
import { sendOutboundEmail } from "@/lib/mailer";

const replySchema = z.object({
  subject: z.string().trim().min(1, "件名を入力してください").max(160),
  body: z.string().trim().min(1, "返信本文を入力してください").max(5000),
  nextStatus: z.string().trim().optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ inquiryId: string }> }
) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { inquiryId } = await context.params;
  const raw = await request.json().catch(() => null);
  const parsed = replySchema.safeParse(raw);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message || "入力内容を確認してください";
    return NextResponse.json({ error: firstMsg }, { status: 400 });
  }

  const inquiry = await prisma.contactInquiry.findUnique({
    where: { id: inquiryId },
  });
  if (!inquiry) {
    return createStealth404Response();
  }

  const sendResult = await sendOutboundEmail({
    to: inquiry.email,
    subject: parsed.data.subject,
    text: parsed.data.body,
  });

  const targetStatus =
    parsed.data.nextStatus && isValidInquiryStatus(parsed.data.nextStatus)
      ? parsed.data.nextStatus
      : inquiry.status === "OPEN"
        ? "IN_PROGRESS"
        : inquiry.status;

  const [reply, updatedInquiry] = await prisma.$transaction([
    prisma.contactInquiryReply.create({
      data: {
        inquiryId: inquiry.id,
        subject: parsed.data.subject,
        body: parsed.data.body,
        sentByEmail: ctx.user.email,
        deliveryStatus: sendResult.status,
        providerName: sendResult.provider,
        providerMsgId: sendResult.providerMsgId || null,
        errorMessage: sendResult.errorMessage || null,
      },
    }),
    prisma.contactInquiry.update({
      where: { id: inquiry.id },
      data: { status: targetStatus },
      include: {
        replies: {
          orderBy: { sentAt: "asc" },
        },
      },
    }),
  ]);

  return NextResponse.json({
    ok: true,
    reply,
    inquiry: updatedInquiry,
    delivery: {
      delivered: sendResult.delivered,
      status: sendResult.status,
      provider: sendResult.provider,
      note: sendResult.note || null,
      errorMessage: sendResult.errorMessage || null,
    },
  });
}
