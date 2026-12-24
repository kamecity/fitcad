import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isValidInquiryCategory } from "@/lib/inquiries";

const contactSchema = z.object({
  email: z.string().trim().email("有効なメールアドレスを入力してください").max(200),
  name: z.string().trim().max(100).optional().default(""),
  companyName: z.string().trim().max(120).optional().default(""),
  category: z.string().trim().optional().default("GENERAL"),
  subject: z.string().trim().min(1, "件名を入力してください").max(120),
  body: z.string().trim().min(1, "本文を入力してください").max(5000),
  website: z.string().optional().default(""),
});

export async function POST(request: NextRequest) {
  const raw = await request.json().catch(() => null);
  const parsed = contactSchema.safeParse(raw);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message || "入力内容を確認してください";
    return NextResponse.json({ error: firstMsg }, { status: 400 });
  }

  const data = parsed.data;
  // Honeypot silent drop
  if (data.website && data.website.trim().length > 0) {
    return NextResponse.json({ ok: true, id: "received" });
  }

  const category = isValidInquiryCategory(data.category) ? data.category : "GENERAL";

  const created = await prisma.contactInquiry.create({
    data: {
      email: data.email.toLowerCase(),
      name: data.name,
      companyName: data.companyName,
      category,
      subject: data.subject,
      body: data.body,
      status: "OPEN",
    },
    select: {
      id: true,
      createdAt: true,
    },
  });

  return NextResponse.json({
    ok: true,
    id: created.id,
    createdAt: created.createdAt,
  });
}
