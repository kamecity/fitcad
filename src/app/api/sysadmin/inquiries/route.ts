import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { InquiryStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { isValidInquiryStatus } from "@/lib/inquiries";
import { getMailerStatus } from "@/lib/mailer";
import {
  buildInquiryThreadUrl,
  ensureInquiryThreadMeta,
  readInquiryMetaRegistry,
  writeInquiryMetaRegistry,
} from "@/lib/inquiry-store";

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

  const [inquiries, grouped, registry] = await Promise.all([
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
    readInquiryMetaRegistry(),
  ]);

  let metaMutated = false;
  const enriched = inquiries.map((inq) => {
    const hadMeta = Boolean(registry.byInquiryId[inq.id]?.threadToken);
    const meta = ensureInquiryThreadMeta(registry, inq.id);
    if (!hadMeta) metaMutated = true;
    return {
      ...inq,
      internalMemo: meta.internalMemo,
      threadToken: meta.threadToken,
      threadUrl: buildInquiryThreadUrl(meta.threadToken),
      threadExpiresAt: meta.threadExpiresAt,
      forwardLogs: meta.forwardLogs,
    };
  });
  if (metaMutated) {
    await writeInquiryMetaRegistry(registry).catch(() => {});
  }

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
    inquiries: enriched,
    counts,
    mailerStatus: getMailerStatus(),
    forwardConfig: registry.config,
  });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    forwardToEmail?: string;
    autoForwardEnabled?: boolean;
    defaultThreadExpiryDays?: number;
  };

  const registry = await readInquiryMetaRegistry();
  if (body.forwardToEmail !== undefined) {
    const email = body.forwardToEmail.trim().toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "有効な転送先メールアドレスを入力してください" },
        { status: 400 }
      );
    }
    registry.config.forwardToEmail = email;
  }
  if (typeof body.autoForwardEnabled === "boolean") {
    registry.config.autoForwardEnabled = body.autoForwardEnabled;
  }
  if (
    typeof body.defaultThreadExpiryDays === "number" &&
    Number.isFinite(body.defaultThreadExpiryDays) &&
    body.defaultThreadExpiryDays >= 1
  ) {
    registry.config.defaultThreadExpiryDays = Math.min(
      365,
      Math.floor(body.defaultThreadExpiryDays)
    );
  }

  await writeInquiryMetaRegistry(registry);

  return NextResponse.json({
    ok: true,
    forwardConfig: registry.config,
  });
}
