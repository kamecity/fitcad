import { NextResponse } from "next/server";
import { getPartnerSessionContext } from "@/lib/partner-auth";
import { createStealth404Response } from "@/lib/stealth-404";

export async function GET() {
  const ctx = await getPartnerSessionContext();
  if (!ctx) return createStealth404Response();

  const res = NextResponse.json({
    session: {
      email: ctx.session.email,
      displayName: ctx.session.displayName,
    },
    partner: ctx.partner
      ? {
          id: ctx.partner.id,
          companyName: ctx.partner.companyName,
          slug: ctx.partner.slug,
          status: ctx.partner.status,
          contactName: ctx.partner.contactName,
          contactEmail: ctx.partner.contactEmail,
          contactPhone: ctx.partner.contactPhone,
          address: ctx.partner.address,
          invoiceRegistrationNo: ctx.partner.invoiceRegistrationNo,
          wholesaleRates: ctx.partner.wholesaleRates,
          termsAcceptedAt: ctx.partner.termsAcceptedAt,
          approvedAt: ctx.partner.approvedAt,
        }
      : null,
  });
  res.headers.set("x-robots-tag", "noindex, nofollow, noarchive");
  res.headers.set("cache-control", "no-store");
  return res;
}
