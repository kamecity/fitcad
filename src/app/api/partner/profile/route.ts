import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getPartnerSessionContext } from "@/lib/partner-auth";
import { createStealth404Response } from "@/lib/stealth-404";
import { readPartnerRegistry, writePartnerRegistry } from "@/lib/partners";

export async function PATCH(request: NextRequest) {
  const ctx = await getPartnerSessionContext();
  if (!ctx || !ctx.partner) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    companyName?: string;
    contactName?: string;
    contactPhone?: string;
    address?: string;
    invoiceRegistrationNo?: string;
  };

  const store = await readPartnerRegistry();
  const idx = store.partners.findIndex((p) => p.id === ctx.partner!.id);
  if (idx === -1) return createStealth404Response();

  const target = store.partners[idx];
  if (body.companyName !== undefined && body.companyName.trim()) {
    target.companyName = body.companyName.trim().slice(0, 120);
  }
  if (body.contactName !== undefined) {
    target.contactName = body.contactName.trim().slice(0, 80);
  }
  if (body.contactPhone !== undefined) {
    target.contactPhone = body.contactPhone.trim().slice(0, 40);
  }
  if (body.address !== undefined) {
    target.address = body.address.trim().slice(0, 200);
  }
  if (body.invoiceRegistrationNo !== undefined) {
    target.invoiceRegistrationNo = body.invoiceRegistrationNo.trim().slice(0, 30);
  }
  target.updatedAt = new Date().toISOString();
  store.partners[idx] = target;
  await writePartnerRegistry(store);

  const res = NextResponse.json({
    ok: true,
    partner: {
      companyName: target.companyName,
      contactName: target.contactName,
      contactPhone: target.contactPhone,
      address: target.address,
      invoiceRegistrationNo: target.invoiceRegistrationNo,
    },
  });
  res.headers.set("x-robots-tag", "noindex, nofollow, noarchive");
  res.headers.set("cache-control", "no-store");
  return res;
}
