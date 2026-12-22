import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAllowedSysadminEmail } from "@/lib/auth-guard";
import { generateUniqueTenantCode } from "@/lib/quota";
import {
  claimLocalShareTokensForUser,
  GUEST_COOKIE_NAME,
  mergeGuestDeviceIntoUser,
} from "@/lib/guest-device";
import { acceptInvitationForUser } from "@/lib/invitations";
import { createDefaultCadDocument } from "@/lib/cad/types";
import {
  ensurePersonalWorkspaceForUser,
  resolvePostLoginWorkspaceRouting,
} from "@/lib/workspace-login";
import {
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyFirebaseIdToken,
} from "@/lib/session";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      idToken?: string;
      tenantCode?: string;
      inviteToken?: string;
      claimDrawingTokens?: string[];
      claimModelTokens?: string[];
    };
    if (!body?.idToken) {
      return NextResponse.json({ error: "Missing idToken" }, { status: 400 });
    }

    const verified = await verifyFirebaseIdToken(body.idToken);
    if (!verified) {
      return NextResponse.json({ error: "Invalid Firebase token" }, { status: 401 });
    }

    const email = verified.email.toLowerCase();
    const isSysadminAccount = isAllowedSysadminEmail(email);

    // Check existing active user by googleSub or email
    let user = await prisma.user.findFirst({
      where: {
        OR: [{ googleSub: verified.uid }, { email }],
        isActive: true,
        isSuspended: false,
      },
      include: { tenant: true },
      orderBy: { createdAt: "asc" },
    });

    // First-time Google Sign-In: automatically provision a 1-person PERSONAL_FREE (10 drawings / 10MB) tenant + OWNER Membership
    if (!user) {
      const { appCode, tenantNumber, tenantCode } =
        await generateUniqueTenantCode();
      const displayName = verified.name || email.split("@")[0] || "ユーザー";
      const sampleCad = createDefaultCadDocument("新規施工図サンプル", "A-01");
      const sampleBytes = Buffer.byteLength(JSON.stringify(sampleCad), "utf8");
      const hash = crypto
        .createHash("sha256")
        .update(JSON.stringify(sampleCad))
        .digest("hex");

      user = await prisma.$transaction(async (tx) => {
        const createdTenant = await tx.tenant.create({
          data: {
            appCode,
            tenantNumber,
            tenantCode,
            name: `${displayName} ワークスペース`,
            tenantType: "PERSONAL",
            planType: "PERSONAL_FREE",
            planCode: "PERSONAL_FREE",
            isAdHidden: false,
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

        const createdUser = await tx.user.create({
          data: {
            tenantId: createdTenant.id,
            email,
            googleSub: verified.uid,
            firebaseUid: verified.uid,
            displayName,
            tenantRole: "ADMIN_AND_USER",
            systemRole: isSysadminAccount ? "SYSADMIN" : "NONE",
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
            userId: createdUser.id,
            tenantId: createdTenant.id,
            role: "OWNER",
            status: "ACTIVE",
          },
        });

        const workProject = await tx.project.create({
          data: {
            tenantId: createdTenant.id,
            name: "作業用",
            isDefaultWork: true,
            sortOrder: -100,
          },
        });

        const rootFolder = await tx.folder.create({
          data: {
            tenantId: createdTenant.id,
            projectId: workProject.id,
            name: "初期プロジェクト",
            sortOrder: 1,
          },
        });

        const drawing = await tx.drawing.create({
          data: {
            tenantId: createdTenant.id,
            projectId: workProject.id,
            folderId: rootFolder.id,
            createdByUserId: createdUser.id,
            title: "新規施工図サンプル",
            drawingNumber: "A-01",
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
            comment: "初回自動作成",
            cadData: sampleCad as unknown as object,
            dataSizeBytes: sampleBytes,
            createdById: createdUser.id,
          },
        });

        return createdUser;
      });
    } else {
      await prisma.user.update({
        where: { id: user.id },
        data: {
          googleSub: user.googleSub || verified.uid,
          firebaseUid: verified.uid,
          lastLoginAt: new Date(),
          systemRole: isSysadminAccount ? "SYSADMIN" : "NONE",
        },
      });
      await prisma.membership.upsert({
        where: {
          userId_tenantId: { userId: user.id, tenantId: user.tenantId },
        },
        update: {},
        create: {
          userId: user.id,
          tenantId: user.tenantId,
          role: "OWNER",
          status: "ACTIVE",
        },
      });
    }

    // 法人所属ユーザーでも個人ワークスペースを常に有効保持する
    await ensurePersonalWorkspaceForUser({
      id: user.id,
      displayName: user.displayName,
      preferredLanguage: user.preferredLanguage,
    });

    // Optional corporate invitation link acceptance on login
    let acceptedInviteTenantId: string | null = null;
    if (body.inviteToken) {
      const accepted = await acceptInvitationForUser(body.inviteToken, {
        id: user.id,
        email: user.email,
      });
      if (accepted.ok) {
        acceptedInviteTenantId = accepted.tenantId;
      }
    }

    const routing = await resolvePostLoginWorkspaceRouting({
      userId: user.id,
      requestedTenantParam: body.tenantCode,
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
      await mergeGuestDeviceIntoUser(guestToken, user).catch(() => {});
    }
    if (body.claimDrawingTokens?.length || body.claimModelTokens?.length) {
      await claimLocalShareTokensForUser(user.id, routing.targetTenantId, {
        drawingTokens: body.claimDrawingTokens,
        modelTokens: body.claimModelTokens,
      }).catch(() => {});
    }

    const token = signSessionToken({
      userId: user.id,
      tenantId: routing.targetTenantId,
      tenantCode: routing.targetTenantCode,
      email: user.email,
      tenantRole: routing.targetTenantRole,
      systemRole: isSysadminAccount ? "SYSADMIN" : "NONE",
    });

    const response = NextResponse.json({
      ok: true,
      redirectTo: "/projects",
      requiresWorkspaceSelection: routing.requiresWorkspaceSelection,
      workspaces: routing.workspaces,
      user: {
        id: user.id,
        displayName: user.displayName,
        email: user.email,
        tenantCode: routing.targetTenantCode,
      },
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (err) {
    console.error("[auth/google] Error:", err);
    return NextResponse.json({ error: "Authentication failed" }, { status: 500 });
  }
}
