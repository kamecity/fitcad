import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getPartnerSessionContext } from "@/lib/partner-auth";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  DEFAULT_PARTNER_WHOLESALE_RATES,
  normalizePartnerSlug,
  readPartnerRegistry,
  writePartnerRegistry,
  type PartnerRecord,
} from "@/lib/partners";

export async function POST(request: NextRequest) {
  const ctx = await getPartnerSessionContext();
  if (!ctx) return createStealth404Response();

  if (ctx.partner) {
    return NextResponse.json(
      { error: "このGoogleアカウントは既に申込または登録済みです。" },
      { status: 400 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    companyName?: string;
    slug?: string;
    contactName?: string;
    contactPhone?: string;
    address?: string;
    invoiceRegistrationNo?: string;
    memo?: string;
    termsAccepted?: boolean;
  };

  if (body.termsAccepted !== true) {
    return NextResponse.json(
      { error: "販売パートナー規約への同意チェックが必要です。" },
      { status: 400 }
    );
  }

  const companyName = (body.companyName || "").trim().slice(0, 120);
  const slug = normalizePartnerSlug(body.slug || "");
  const contactName = (body.contactName || "").trim().slice(0, 80);

  if (!companyName || slug.length < 2 || !contactName) {
    return NextResponse.json(
      { error: "会社名、希望代理店コード（2文字以上の半角英数）、担当者名は必須です。" },
      { status: 400 }
    );
  }

  const store = await readPartnerRegistry();
  if (store.partners.some((p) => p.slug === slug)) {
    return NextResponse.json(
      { error: "この代理店コードは既に使用されています。別のコードを入力してください。" },
      { status: 400 }
    );
  }

  const nowIso = new Date().toISOString();
  const initialRates = {
    mode: DEFAULT_PARTNER_WHOLESALE_RATES.mode,
    uniformRatePct: DEFAULT_PARTNER_WHOLESALE_RATES.uniformRatePct,
    planRatesPct: { ...DEFAULT_PARTNER_WHOLESALE_RATES.planRatesPct },
  };

  const record: PartnerRecord = {
    id: `ptn_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`,
    companyName,
    slug,
    status: "PENDING",
    contactName,
    contactEmail: ctx.session.email.toLowerCase(),
    contactPhone: (body.contactPhone || "").trim().slice(0, 40),
    address: (body.address || "").trim().slice(0, 200),
    invoiceRegistrationNo: (body.invoiceRegistrationNo || "").trim().slice(0, 30),
    memo: (body.memo || "").trim().slice(0, 500),
    termsAcceptedAt: nowIso,
    approvedAt: null,
    approvedBy: null,
    googleSub: ctx.session.googleSub,
    wholesaleRates: initialRates,
    rateHistory: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  store.partners.unshift(record);
  await writePartnerRegistry(store);

  const res = NextResponse.json({ ok: true, partner: record });
  res.headers.set("x-robots-tag", "noindex, nofollow, noarchive");
  res.headers.set("cache-control", "no-store");
  return res;
}
