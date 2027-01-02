import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAllowedSysadminEmail } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import { createDefaultCadDocument } from "@/lib/cad/types";
import { generateUniqueTenantCode } from "@/lib/quota";
import {
  claimLocalShareTokensForUser,
  GUEST_COOKIE_NAME,
  mergeGuestDeviceIntoUser,
} from "@/lib/guest-device";
import { acceptInvitationForUser } from "@/lib/invitations";
import {
  ensurePersonalWorkspaceForUser,
  resolvePostLoginWorkspaceRouting,
} from "@/lib/workspace-login";
import {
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
  let customEmail = "";
  let customDisplayName = "";
  let tenantCodeParam = "";
  let inviteToken = "";
  let directSelect = false;
  let claimDrawingTokens: string[] = [];
  let claimModelTokens: string[] = [];
  let claimScheduleTokens: string[] = [];
  try {
    const body = (await request.json().catch(() => ({}))) as {
      preset?: "personal" | "corporate_sysadmin";
      email?: string;
      displayName?: string;
      tenantCode?: string;
      inviteToken?: string;
      directSelect?: boolean;
      claimDrawingTokens?: string[];
      claimModelTokens?: string[];
      claimScheduleTokens?: string[];
    };
    if (body?.preset === "corporate_sysadmin") {
      preset = "corporate_sysadmin";
    }
    if (typeof body?.email === "string" && body.email.includes("@")) {
      customEmail = body.email.trim().toLowerCase();
    }
    if (typeof body?.displayName === "string") {
      customDisplayName = body.displayName.trim();
    }
    if (typeof body?.tenantCode === "string") {
      tenantCodeParam = body.tenantCode.trim();
    }
    if (typeof body?.inviteToken === "string") {
      inviteToken = body.inviteToken.trim();
    }
    if (body?.directSelect === true) {
      directSelect = true;
    }
    if (Array.isArray(body?.claimDrawingTokens)) {
      claimDrawingTokens = body.claimDrawingTokens;
    }
    if (Array.isArray(body?.claimModelTokens)) {
      claimModelTokens = body.claimModelTokens;
    }
    if (Array.isArray(body?.claimScheduleTokens)) {
      claimScheduleTokens = body.claimScheduleTokens;
    }
  } catch {
    // default personal
  }

  if (preset === "corporate_sysadmin") {
    const sysEmail = "ryosuke.kamei@gmail.com";
    const corpUser = await prisma.user.findFirst({
      where: { email: sysEmail, isActive: true, tenant: { isActive: true } },
      include: { tenant: true },
    });

    if (corpUser) {
      await prisma.user.update({
        where: { id: corpUser.id },
        data: { lastLoginAt: new Date(), systemRole: "SYSADMIN" },
      });

      await ensurePersonalWorkspaceForUser({
        id: corpUser.id,
        displayName: corpUser.displayName,
        preferredLanguage: corpUser.preferredLanguage,
      });

      const guestToken = request.cookies.get(GUEST_COOKIE_NAME)?.value;
      if (guestToken) {
        await mergeGuestDeviceIntoUser(guestToken, corpUser).catch(() => {});
      }

      const routing = await resolvePostLoginWorkspaceRouting({
        userId: corpUser.id,
        requestedTenantParam:
          tenantCodeParam || (directSelect ? corpUser.tenant.tenantNumber : null),
      });
      if (!routing.ok) {
        return NextResponse.json(
          { error: routing.error },
          { status: routing.status }
        );
      }

      // If caller came from API test preset without UI tenantCode, preserve corporate tenant unless UI asks for selector
      const targetTenantId = tenantCodeParam
        ? routing.targetTenantId
        : corpUser.tenantId;
      const targetTenantCode = tenantCodeParam
        ? routing.targetTenantCode
        : corpUser.tenant.tenantCode;

      const token = signSessionToken({
        userId: corpUser.id,
        tenantId: targetTenantId,
        tenantCode: targetTenantCode,
        email: corpUser.email,
        tenantRole: corpUser.tenantRole,
        systemRole: "SYSADMIN",
      });

      const res = NextResponse.json({
        ok: true,
        redirectTo: "/projects",
        requiresWorkspaceSelection: routing.requiresWorkspaceSelection,
        workspaces: routing.workspaces,
      });
      res.cookies.set(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: false,
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });
      return res;
    }
  }

  // デフォルトまたは指定メール: 検証用「個人プラン（PERSONAL_FREE: 10図面 / 10MB）」アカウントでログイン
  const targetEmail = customEmail || "dev-personal@fitcadapp.local";
  const isSysadmin = isAllowedSysadminEmail(targetEmail);
  const targetDisplayName =
    customDisplayName ||
    (targetEmail === "dev-personal@fitcadapp.local"
      ? "施工太郎（個人プラン検証）"
      : targetEmail.split("@")[0]);

  let devUser = await prisma.user.findFirst({
    where: {
      email: targetEmail,
      isActive: true,
      isSuspended: false,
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
          name: `個人ワークスペース（${targetDisplayName}）`,
          tenantType: "PERSONAL",
          planType: "PERSONAL_FREE",
          planCode: "PERSONAL_FREE",
          seatLimit: 1,
          storageLimitMb: 10,
          modelLimit: 3,
          clashCheckMonthlyLimit: 5,
          defaultLanguage: "ja",
          maxBillableSeats: 1,
          usedDrawingCount: 1,
          usedDbBytes: BigInt(sampleBytes * 2),
        },
      });
      const user = await tx.user.create({
        data: {
          tenantId: tenant.id,
          email: targetEmail,
          displayName: targetDisplayName,
          tenantRole: "ADMIN_AND_USER",
          systemRole: isSysadmin ? "SYSADMIN" : "NONE",
          preferredLanguage: "ja",
          preferredTheme: "system",
          usedDrawingCount: 1,
          usedDbBytes: BigInt(sampleBytes * 2),
          lastLoginAt: new Date(),
        },
        include: { tenant: true },
      });
      await tx.membership.create({
        data: {
          userId: user.id,
          tenantId: tenant.id,
          role: "OWNER",
          status: "ACTIVE",
        },
      });
      const workProj = await tx.project.create({
        data: {
          tenantId: tenant.id,
          name: "作業用",
          isDefaultWork: true,
          sortOrder: -100,
        },
      });
      const folder = await tx.folder.create({
        data: {
          tenantId: tenant.id,
          projectId: workProj.id,
          name: "大井町RC5階建 新築工事",
          sortOrder: 1,
        },
      });
      const drawing = await tx.drawing.create({
        data: {
          tenantId: tenant.id,
          projectId: workProj.id,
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
      data: {
        lastLoginAt: new Date(),
        systemRole: isSysadmin ? "SYSADMIN" : "NONE",
      },
    });
    await prisma.membership.upsert({
      where: {
        userId_tenantId: { userId: devUser.id, tenantId: devUser.tenantId },
      },
      update: {},
      create: {
        userId: devUser.id,
        tenantId: devUser.tenantId,
        role: "OWNER",
        status: "ACTIVE",
      },
    });
  }

  await ensurePersonalWorkspaceForUser({
    id: devUser.id,
    displayName: devUser.displayName,
    preferredLanguage: devUser.preferredLanguage,
  });

  let acceptedInviteTenantId: string | null = null;
  if (inviteToken) {
    const accepted = await acceptInvitationForUser(inviteToken, {
      id: devUser.id,
      email: devUser.email,
    });
    if (accepted.ok) {
      acceptedInviteTenantId = accepted.tenantId;
    }
  }

  const routing = await resolvePostLoginWorkspaceRouting({
    userId: devUser.id,
    requestedTenantParam: tenantCodeParam,
    acceptedInviteTenantId,
  });
  if (!routing.ok) {
    return NextResponse.json(
      { error: routing.error },
      { status: routing.status }
    );
  }

  // Merge anonymous guest device history & localStorage shared tokens into this account
  const guestToken = request.cookies.get(GUEST_COOKIE_NAME)?.value;
  if (guestToken) {
    await mergeGuestDeviceIntoUser(guestToken, devUser).catch(() => {});
  }
  if (
    claimDrawingTokens.length ||
    claimModelTokens.length ||
    claimScheduleTokens.length
  ) {
    await claimLocalShareTokensForUser(devUser.id, routing.targetTenantId, {
      drawingTokens: claimDrawingTokens,
      modelTokens: claimModelTokens,
      scheduleTokens: claimScheduleTokens,
    }).catch(() => {});
  }

  const token = signSessionToken({
    userId: devUser.id,
    tenantId: routing.targetTenantId,
    tenantCode: routing.targetTenantCode,
    email: devUser.email,
    tenantRole: routing.targetTenantRole,
    systemRole: isSysadmin ? "SYSADMIN" : "NONE",
  });

  const response = NextResponse.json({
    ok: true,
    redirectTo: "/projects",
    requiresWorkspaceSelection: routing.requiresWorkspaceSelection,
    workspaces: routing.workspaces,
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
