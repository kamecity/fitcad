import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  forwardInquiryNotification,
  isInquiryThreadExpired,
  readInquiryMetaRegistry,
  sanitizeInquiryForCustomer,
  writeInquiryMetaRegistry,
} from "@/lib/inquiry-store";

const followUpSchema = z.object({
  body: z.string().trim().min(1, "メッセージを入力してください").max(5000),
});

function withNoindex(res: NextResponse): NextResponse {
  res.headers.set("x-robots-tag", "noindex, nofollow, noarchive");
  res.headers.set("cache-control", "no-store");
  return res;
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  if (!/^[A-Za-z0-9_-]{20,128}$/.test(token)) {
    return createStealth404Response();
  }

  const registry = await readInquiryMetaRegistry();
  const inquiryId = registry.inquiryIdByToken[token];
  if (!inquiryId) return createStealth404Response();

  const meta = registry.byInquiryId[inquiryId];
  if (!meta || isInquiryThreadExpired(meta)) {
    return createStealth404Response();
  }

  const inquiry = await prisma.contactInquiry.findUnique({
    where: { id: inquiryId },
    include: {
      replies: {
        orderBy: { sentAt: "asc" },
      },
    },
  });
  if (!inquiry) return createStealth404Response();

  return withNoindex(
    NextResponse.json({
      ok: true,
      thread: sanitizeInquiryForCustomer(inquiry, meta),
    })
  );
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  if (!/^[A-Za-z0-9_-]{20,128}$/.test(token)) {
    return createStealth404Response();
  }

  const registry = await readInquiryMetaRegistry();
  const inquiryId = registry.inquiryIdByToken[token];
  if (!inquiryId) return createStealth404Response();

  const meta = registry.byInquiryId[inquiryId];
  if (!meta || isInquiryThreadExpired(meta)) {
    return createStealth404Response();
  }

  const raw = await request.json().catch(() => null);
  const parsed = followUpSchema.safeParse(raw);
  if (!parsed.success) {
    return withNoindex(
      NextResponse.json(
        { error: parsed.error.issues[0]?.message || "入力内容を確認してください" },
        { status: 400 }
      )
    );
  }

  const existing = await prisma.contactInquiry.findUnique({
    where: { id: inquiryId },
  });
  if (!existing) return createStealth404Response();

  const [, updated] = await prisma.$transaction([
    prisma.contactInquiryReply.create({
      data: {
        inquiryId: existing.id,
        subject: "お客様からの追加連絡",
        body: parsed.data.body,
        sentByEmail: "CUSTOMER",
        deliveryStatus: "CUSTOMER_POST",
        providerName: "WEB_THREAD",
      },
    }),
    prisma.contactInquiry.update({
      where: { id: existing.id },
      data: {
        status: existing.status === "CLOSED" ? "IN_PROGRESS" : existing.status,
      },
      include: {
        replies: {
          orderBy: { sentAt: "asc" },
        },
      },
    }),
  ]);

  if (registry.config.autoForwardEnabled && registry.config.forwardToEmail) {
    await forwardInquiryNotification({
      inquiry: {
        ...existing,
        subject: `追加連絡: ${existing.subject}`,
        body: parsed.data.body,
      },
      registry,
      trigger: "AUTO",
    }).catch(() => {});
    await writeInquiryMetaRegistry(registry).catch(() => {});
  }

  return withNoindex(
    NextResponse.json({
      ok: true,
      thread: sanitizeInquiryForCustomer(updated, meta),
    })
  );
}
