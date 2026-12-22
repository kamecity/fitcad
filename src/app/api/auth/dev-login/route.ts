import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createStealth404Response } from "@/lib/stealth-404";
import { createDefaultCadDocument } from "@/lib/cad/types";
import { generateUniqueTenantCode } from "@/lib/quota";
import { GUEST_COOKIE_NAME, mergeGuestDeviceIntoUser } from "@/lib/guest-device";
import {
  DEVICE_COOKIE_NAME,
  isLocalDevLoginEnabled,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/session";

export async function POST(request: NextRequest) {
  // 本番環境（NODE_ENV !== "development"）または無効化設定時は完全に無効化し、ステルス0バイト404を返す
  if (!isLocalDevLoginEnabled()) {
    return createStealth404Response();
  }

  let preset: "personal" | "corporate_sysadmin" = "personal";
  try {
    const body = (await request.json().catch(() => ({}))) as {
      preset?: "personal" | "corporate_sysadmin";
    };
    if (body?.preset === "corporate_sysadmin") {
      preset = "corporate_sysadmin";
    }
  } catch {
    // default personal
  }

  if (preset === "corporate_sysadmin") {
    const sysEmail = (
      process.env.INITIAL_SYSADMIN_EMAIL || "ryosuke.kamei@gmail.com"
    ).toLowerCase();
    const corpUser = await prisma.user.findFirst({
      where: { email: sysEmail, isActive: true, tenant: { isActive: true } },
      include: { tenant: true },
    });

    if (corpUser) {
      await prisma.user.update({
        where: { id: corpUser.id },
        data: { lastLoginAt: new Date() },
      });

      // Merge anonymous guest device history into this account if present
      const guestToken = request.cookies.get(GUEST_COOKIE_NAME)?.value;
      if (guestToken) {
        await mergeGuestDeviceIntoUser(guestToken, corpUser).catch(() => {});
      }

      const token = signSessionToken({
        userId: corpUser.id,
        tenantId: corpUser.tenantId,
        tenantCode: corpUser.tenant.tenantCode,
        email: corpUser.email,
        tenantRole: corpUser.tenantRole,
        systemRole: corpUser.systemRole,
      });

      const res = NextResponse.json({
        ok: true,
        redirectTo: "/projects",
      });
      res.cookies.set(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: false,
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });
      res.cookies.set(DEVICE_COOKIE_NAME, "local-dev-approved-device", {
        httpOnly: true,
        sameSite: "lax",
        secure: false,
        path: "/",
        maxAge: 60 * 60 * 24 * 30,
      });
      return res;
    }
  }

  // デフォルト: 検証用「個人プラン（PERSONAL_FREE）」アカウントでログイン
  let devUser = await prisma.user.findFirst({
    where: {
      email: "dev-personal@fitcadapp.local",
      isActive: true,
      tenant: { isActive: true },
    },
    include: { tenant: true },
  });

  if (!devUser) {
    const { appCode, tenantNumber, tenantCode } =
      await generateUniqueTenantCode();
    const sampleCad = createDefaultCadDocument("1階 躯体納まり施工図", "S-101");
    const sampleBytes = Buffer.byteLength(JSON.stringify(sampleCad), "utf8");
    const hash = crypto
      .createHash("sha256")
      .update(JSON.stringify(sampleCad))
      .digest("hex");

    devUser = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          appCode,
          tenantNumber,
          tenantCode,
          name: "個人検証ワークスペース（施工太郎）",
          tenantType: "PERSONAL",
          planType: "PERSONAL_FREE",
          defaultLanguage: "ja",
          maxBillableSeats: 1,
          usedDrawingCount: 1,
          usedDbBytes: BigInt(sampleBytes * 2),
        },
      });
      const user = await tx.user.create({
        data: {
          tenantId: tenant.id,
          email: "dev-personal@fitcadapp.local",
          displayName: "施工太郎（個人プラン検証）",
          tenantRole: "ADMIN_AND_USER",
          systemRole: "NONE",
          preferredLanguage: "ja",
          preferredTheme: "system",
          usedDrawingCount: 1,
          usedDbBytes: BigInt(sampleBytes * 2),
          lastLoginAt: new Date(),
        },
        include: { tenant: true },
      });
      const folder = await tx.folder.create({
        data: {
          tenantId: tenant.id,
          name: "大井町RC5階建 新築工事",
          sortOrder: 1,
        },
      });
      const drawing = await tx.drawing.create({
        data: {
          tenantId: tenant.id,
          folderId: folder.id,
          createdByUserId: user.id,
          title: "1階 躯体納まり施工図",
          drawingNumber: "S-101",
          scale: "1:50",
          paperSize: "A3",
          currentRevisionNo: 1,
          cadData: sampleCad as unknown as object,
          dataSizeBytes: sampleBytes,
          contentHash: hash,
        },
      });
      await tx.drawingRevision.create({
        data: {
          drawingId: drawing.id,
          revisionNo: 1,
          comment: "初版作成",
          cadData: sampleCad as unknown as object,
          dataSizeBytes: sampleBytes,
          createdById: user.id,
        },
      });
      return user;
    });
  } else {
    await prisma.user.update({
      where: { id: devUser.id },
      data: { lastLoginAt: new Date() },
    });
  }

  // Merge anonymous guest device history into this account if present
  const guestToken = request.cookies.get(GUEST_COOKIE_NAME)?.value;
  if (guestToken) {
    await mergeGuestDeviceIntoUser(guestToken, devUser).catch(() => {});
  }

  const token = signSessionToken({
    userId: devUser.id,
    tenantId: devUser.tenantId,
    tenantCode: devUser.tenant.tenantCode,
    email: devUser.email,
    tenantRole: devUser.tenantRole,
    systemRole: devUser.systemRole,
  });

  const response = NextResponse.json({
    ok: true,
    redirectTo: "/projects",
  });

  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  return response;
}
