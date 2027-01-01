import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { isValidInquiryStatus } from "@/lib/inquiries";
import {
  buildInquiryThreadUrl,
  ensureInquiryThreadMeta,
  forwardInquiryNotification,
  readInquiryMetaRegistry,
  writeInquiryMetaRegistry,
} from "@/lib/inquiry-store";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ inquiryId: string }> }
) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { inquiryId } = await context.params;
  const body = (await request.json().catch(() => null)) as {
    status?: string;
    internalMemo?: string;
    threadExpiryDays?: number | null;
    regenerateToken?: boolean;
    action?: "forward";
    forwardToEmail?: string;
  } | null;

  if (!body) {
    return NextResponse.json(
      { error: "リクエスト内容を確認してください" },
      { status: 400 }
    );
  }

  const existing = await prisma.contactInquiry.findUnique({
    where: { id: inquiryId },
    include: {
      replies: {
        orderBy: { sentAt: "asc" },
      },
    },
  });
  if (!existing) {
    return createStealth404Response();
  }

  const registry = await readInquiryMetaRegistry();
  const meta = ensureInquiryThreadMeta(
    registry,
    existing.id,
    body.threadExpiryDays,
    body.regenerateToken === true
  );

  if (body.internalMemo !== undefined) {
    meta.internalMemo = String(body.internalMemo).slice(0, 2000);
  }

  let forwardResult = null;
  if (body.action === "forward") {
    forwardResult = await forwardInquiryNotification({
      inquiry: existing,
      registry,
      trigger: "MANUAL",
      targetEmailOverride: body.forwardToEmail,
    });
  }

  await writeInquiryMetaRegistry(registry);

  let updated = existing;
  if (body.status !== undefined) {
    if (!isValidInquiryStatus(body.status)) {
      return NextResponse.json(
        { error: "有効なステータスを指定してください" },
        { status: 400 }
      );
    }
    updated = await prisma.contactInquiry.update({
      where: { id: inquiryId },
      data: { status: body.status },
      include: {
        replies: {
          orderBy: { sentAt: "asc" },
        },
      },
    });
  }

  return NextResponse.json({
    ok: true,
    forwardResult,
    inquiry: {
      ...updated,
      internalMemo: meta.internalMemo,
      threadToken: meta.threadToken,
      threadUrl: buildInquiryThreadUrl(meta.threadToken),
      threadExpiresAt: meta.threadExpiresAt,
      forwardLogs: meta.forwardLogs,
    },
  });
}
