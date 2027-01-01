import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import {
  isInquiryThreadExpired,
  readInquiryMetaRegistry,
  sanitizeInquiryForCustomer,
} from "@/lib/inquiry-store";
import { InquiryThreadClient } from "./InquiryThreadClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "お問い合わせ専用スレッド | FitCAD",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false },
  },
};

export default async function InquiryThreadPage(context: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await context.params;
  if (!/^[A-Za-z0-9_-]{20,128}$/.test(token)) {
    notFound();
  }

  const registry = await readInquiryMetaRegistry();
  const inquiryId = registry.inquiryIdByToken[token];
  if (!inquiryId) notFound();

  const meta = registry.byInquiryId[inquiryId];
  if (!meta || isInquiryThreadExpired(meta)) {
    notFound();
  }

  const inquiry = await prisma.contactInquiry.findUnique({
    where: { id: inquiryId },
    include: {
      replies: {
        orderBy: { sentAt: "asc" },
      },
    },
  });
  if (!inquiry) notFound();

  return (
    <InquiryThreadClient
      token={token}
      initialThread={sanitizeInquiryForCustomer(inquiry, meta)}
    />
  );
}
