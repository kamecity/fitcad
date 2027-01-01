import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  normalizePartnerSlug,
  readPartnerRegistry,
  sanitizeWholesaleRates,
  writePartnerRegistry,
  type PartnerStatus,
} from "@/lib/partners";
import { readTenantContractConfig } from "@/lib/tenant-contract";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ partnerId: string }> }
) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { partnerId } = await context.params;
  const store = await readPartnerRegistry();
  const idx = store.partners.findIndex((p) => p.id === partnerId);
  if (idx === -1) return createStealth404Response();

  const partner = store.partners[idx];
  const body = (await request.json().catch(() => ({}))) as {
    companyName?: string;
    slug?: string;
    status?: PartnerStatus;
    contactName?: string;
    contactEmail?: string;
    contactPhone?: string;
    address?: string;
    invoiceRegistrationNo?: string;
    memo?: string;
    wholesaleRates?: unknown;
    rateChangeNote?: string;
    linkTenantId?: string;
    unlinkTenantId?: string;
    updateContractTenantId?: string;
    invoiceIssuanceEnabled?: boolean;
    wholesaleOverrideYen?: number | null;
  };

  const nowIso = new Date().toISOString();

  // Tenant linking / unlinking / contract toggle
  if (body.linkTenantId || body.unlinkTenantId || body.updateContractTenantId) {
    const targetTenantId =
      body.linkTenantId || body.unlinkTenantId || body.updateContractTenantId || "";
    const tenant = await prisma.tenant.findUnique({
      where: { id: targetTenantId },
    });
    if (!tenant) return createStealth404Response();
    const currentFlags =
      tenant.featureFlags &&
      typeof tenant.featureFlags === "object" &&
      !Array.isArray(tenant.featureFlags)
        ? (tenant.featureFlags as Record<string, unknown>)
        : {};
    const cb = readTenantContractConfig(tenant.featureFlags);
    const nextPartnerContract = body.unlinkTenantId
      ? {
          partnerId: null,
          wholesaleOverrideYen: null,
          invoiceIssuanceEnabled: false,
          linkedAt: null,
        }
      : {
          partnerId: partner.id,
          wholesaleOverrideYen:
            body.wholesaleOverrideYen !== undefined
              ? typeof body.wholesaleOverrideYen === "number" &&
                Number.isFinite(body.wholesaleOverrideYen) &&
                body.wholesaleOverrideYen >= 0
                ? Math.round(body.wholesaleOverrideYen)
                : null
              : cb.partnerContract.wholesaleOverrideYen,
          invoiceIssuanceEnabled:
            body.invoiceIssuanceEnabled !== undefined
              ? body.invoiceIssuanceEnabled === true
              : cb.partnerContract.invoiceIssuanceEnabled,
          linkedAt: cb.partnerContract.partnerId === partner.id
            ? cb.partnerContract.linkedAt || nowIso
            : nowIso,
        };
    await prisma.tenant.update({
      where: { id: tenant.id },
      data: {
        featureFlags: {
          ...currentFlags,
          contractBilling: {
            ...cb,
            partnerContract: nextPartnerContract,
          },
        } as object,
      },
    });
    return NextResponse.json({
      ok: true,
      tenantId: tenant.id,
      partnerContract: nextPartnerContract,
    });
  }

  if (body.slug !== undefined) {
    const slug = normalizePartnerSlug(body.slug);
    if (slug.length < 2) {
      return NextResponse.json(
        { error: "代理店コードは2文字以上の半角英数で指定してください。" },
        { status: 400 }
      );
    }
    if (store.partners.some((p) => p.id !== partner.id && p.slug === slug)) {
      return NextResponse.json(
        { error: "指定された代理店コードは既に使用されています。" },
        { status: 400 }
      );
    }
    partner.slug = slug;
  }

  if (body.companyName !== undefined && body.companyName.trim()) {
    partner.companyName = body.companyName.trim().slice(0, 120);
  }
  if (body.contactName !== undefined) {
    partner.contactName = body.contactName.trim().slice(0, 80);
  }
  if (body.contactEmail !== undefined && body.contactEmail.trim()) {
    const email = body.contactEmail.trim().toLowerCase();
    if (store.partners.some((p) => p.id !== partner.id && p.contactEmail === email)) {
      return NextResponse.json(
        { error: "指定されたメールアドレスは既に別の販売会社に登録されています。" },
        { status: 400 }
      );
    }
    partner.contactEmail = email;
  }
  if (body.contactPhone !== undefined) {
    partner.contactPhone = body.contactPhone.trim().slice(0, 40);
  }
  if (body.address !== undefined) {
    partner.address = body.address.trim().slice(0, 200);
  }
  if (body.invoiceRegistrationNo !== undefined) {
    partner.invoiceRegistrationNo = body.invoiceRegistrationNo.trim().slice(0, 30);
  }
  if (body.memo !== undefined) {
    partner.memo = body.memo.trim().slice(0, 500);
  }
  if (
    body.status === "PENDING" ||
    body.status === "ACTIVE" ||
    body.status === "SUSPENDED"
  ) {
    partner.status = body.status;
    if (body.status === "ACTIVE" && !partner.approvedAt) {
      partner.approvedAt = nowIso;
      partner.approvedBy = ctx.user.email;
    }
  }
  if (body.wholesaleRates !== undefined) {
    const nextRates = sanitizeWholesaleRates(body.wholesaleRates);
    partner.wholesaleRates = nextRates;
    partner.rateHistory = [
      {
        id: crypto.randomUUID(),
        changedAt: nowIso,
        changedBy: ctx.user.email,
        note: (body.rateChangeNote || "仕切り率を更新").trim().slice(0, 200),
        rates: nextRates,
      },
      ...partner.rateHistory,
    ].slice(0, 50);
  }

  partner.updatedAt = nowIso;
  store.partners[idx] = partner;
  await writePartnerRegistry(store);

  return NextResponse.json({ ok: true, partner });
}
