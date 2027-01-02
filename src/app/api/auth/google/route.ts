import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAllowedSysadminEmail } from "@/lib/auth-guard";
import { generateUniqueTenantCode, MB_BYTES } from "@/lib/quota";
import {
  claimLocalShareTokensForUser,
  GUEST_COOKIE_NAME,
  mergeGuestDeviceIntoUser,
} from "@/lib/guest-device";
import {
  acceptInvitationForUser,
  validateActiveInvitation,
} from "@/lib/invitations";
import { createDefaultCadDocument } from "@/lib/cad/types";
import { resolvePostLoginWorkspaceRouting } from "@/lib/workspace-login";
import { normalizePartnerSlug, readPartnerRegistry } from "@/lib/partners";
import {
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyFirebaseIdToken,
} from "@/lib/session";
import {
  appendTenantAuditLog,
  isUserSuspendedInTenant,
  resolveEffectiveAppRole,
  resolveEffectivePlanEntitlements,
} from "@/lib/plan-entitlements";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      idToken?: string;
      tenantCode?: string;
      inviteToken?: string;
      partnerSlug?: string;
      claimDrawingTokens?: string[];
      claimModelTokens?: string[];
      claimScheduleTokens?: string[];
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

    // First-time Google Sign-In:
    // - 有効な招待リンクがある場合は別ワークスペースを自動発行せず、招待先ワークスペースへ参加する
    // - 未所属の新規ユーザーは「1ワークスペース＝1テナント（無料トライアル / 最大ユーザー数: 2）」を1件発行する
    let createdUserForInviteOnly = false;
    if (!user) {
      const displayName = verified.name || email.split("@")[0] || "ユーザー";
      const validInvite = body.inviteToken
        ? await validateActiveInvitation(body.inviteToken)
        : null;
      const inviteEmailAllowed =
        !validInvite?.email ||
        validInvite.email.toLowerCase() === email;
      const inviteSeatAvailable = validInvite
        ? (await prisma.membership.count({
            where: {
              tenantId: validInvite.tenantId,
              status: "ACTIVE",
              user: { isActive: true, isSuspended: false },
            },
          })) <
          Math.max(
            1,
            validInvite.tenant.seatLimit ||
              validInvite.tenant.maxBillableSeats ||
              1
          )
        : false;

      if (validInvite && inviteEmailAllowed && inviteSeatAvailable) {
        user = await prisma.user.create({
          data: {
            tenantId: validInvite.tenantId,
            email,
            googleSub: verified.uid,
            firebaseUid: verified.uid,
            displayName,
            tenantRole: "CAD_USER",
            systemRole: isSysadminAccount ? "SYSADMIN" : "NONE",
            preferredLanguage: "ja",
            preferredTheme: "system",
            lastLoginAt: new Date(),
          },
          include: { tenant: true },
        });
        createdUserForInviteOnly = true;
      } else {
        const { appCode, tenantNumber, tenantCode } =
          await generateUniqueTenantCode();
        const sampleCad = createDefaultCadDocument("新規施工図サンプル", "A-01");
        const sampleBytes = Buffer.byteLength(JSON.stringify(sampleCad), "utf8");
        const hash = crypto
          .createHash("sha256")
          .update(JSON.stringify(sampleCad))
          .digest("hex");

        let referredPartnerId: string | null = null;
        if (body.partnerSlug) {
          const normalizedSlug = normalizePartnerSlug(body.partnerSlug);
          if (normalizedSlug) {
            const reg = await readPartnerRegistry().catch(() => ({
              version: 1 as const,
              partners: [],
            }));
            const matchedPartner = reg.partners.find(
              (p) => p.slug === normalizedSlug && p.status === "ACTIVE"
            );
            if (matchedPartner) referredPartnerId = matchedPartner.id;
          }
        }

        user = await prisma.$transaction(async (tx) => {
          const createdTenant = await tx.tenant.create({
            data: {
              appCode,
              tenantNumber,
              tenantCode,
              name: `${displayName} ワークスペース`,
              tenantType: "CORPORATE",
              planType: "CORPORATE_FREE",
              planCode: "CORP_FREE",
              isAdHidden: false,
              seatLimit: 1,
              maxBillableSeats: 1,
              storageLimitMb: 10,
              quotaMaxDrawings: null,
              quotaMaxDbBytes: BigInt(10 * MB_BYTES),
              modelLimit: 3,
              clashCheckMonthlyLimit: 5,
              defaultLanguage: "ja",
              usedDrawingCount: 1,
              usedDbBytes: BigInt(sampleBytes * 2),
              featureFlags: {
                planControl: {
                  plan: "free",
                  editorSeats: 1,
                  viewerSeats: 0,
                  extraQuotaUnits: 0,
                  isUnlimitedOverride: false,
                },
                ...(referredPartnerId
                  ? {
                      contractBilling: {
                        customMonthlyPriceYen: null,
                        paymentMethod: "card",
                        billingCycle: "month_end",
                        partnerContract: {
                          partnerId: referredPartnerId,
                          wholesaleOverrideYen: null,
                          invoiceIssuanceEnabled: false,
                          linkedAt: new Date().toISOString(),
                        },
                      },
                    }
                  : {}),
              } as object,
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
      }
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

    // Optional invitation link acceptance on login
    let acceptedInviteTenantId: string | null = null;
    if (body.inviteToken) {
      const accepted = await acceptInvitationForUser(body.inviteToken, {
        id: user.id,
        email: user.email,
      });
      if (accepted.ok) {
        acceptedInviteTenantId = accepted.tenantId;
      } else if (createdUserForInviteOnly) {
        // 招待参加に失敗した直後に有効所属が0件にならないよう、無料トライアルワークスペースを発行する
        const { appCode, tenantNumber, tenantCode } =
          await generateUniqueTenantCode();
        await prisma.$transaction(async (tx) => {
          const fallbackTenant = await tx.tenant.create({
            data: {
              appCode,
              tenantNumber,
              tenantCode,
              name: `${user!.displayName || "ユーザー"} ワークスペース`,
              tenantType: "CORPORATE",
              planType: "CORPORATE_FREE",
              planCode: "CORP_FREE",
              isAdHidden: false,
              seatLimit: 2,
              maxBillableSeats: 2,
              storageLimitMb: 10,
              quotaMaxDrawings: 10,
              quotaMaxDbBytes: BigInt(10 * MB_BYTES),
              modelLimit: 3,
              clashCheckMonthlyLimit: 5,
              defaultLanguage: user!.preferredLanguage || "ja",
            },
          });
          await tx.membership.create({
            data: {
              userId: user!.id,
              tenantId: fallbackTenant.id,
              role: "OWNER",
              status: "ACTIVE",
            },
          });
          await tx.project.create({
            data: {
              tenantId: fallbackTenant.id,
              name: "作業用",
              isDefaultWork: true,
              sortOrder: -100,
            },
          });
        });
      }
    }

    // 既存所属メンバーへは自動で別ワークスペースを追加せず、有効所属が0件の場合のみ1件発行する
    const activeMembershipCount = await prisma.membership.count({
      where: {
        userId: user.id,
        status: "ACTIVE",
        tenant: { isActive: true },
      },
    });
    if (activeMembershipCount === 0) {
      const { appCode, tenantNumber, tenantCode } =
        await generateUniqueTenantCode();
      await prisma.$transaction(async (tx) => {
        const wsTenant = await tx.tenant.create({
          data: {
            appCode,
            tenantNumber,
            tenantCode,
            name: `${user!.displayName || "ユーザー"} ワークスペース`,
            tenantType: "CORPORATE",
            planType: "CORPORATE_FREE",
            planCode: "CORP_FREE",
            isAdHidden: false,
            seatLimit: 2,
            maxBillableSeats: 2,
            storageLimitMb: 10,
            quotaMaxDrawings: 10,
            quotaMaxDbBytes: BigInt(10 * MB_BYTES),
            modelLimit: 3,
            clashCheckMonthlyLimit: 5,
            defaultLanguage: user!.preferredLanguage || "ja",
          },
        });
        await tx.membership.create({
          data: {
            userId: user!.id,
            tenantId: wsTenant.id,
            role: "OWNER",
            status: "ACTIVE",
          },
        });
        await tx.project.create({
          data: {
            tenantId: wsTenant.id,
            name: "作業用",
            isDefaultWork: true,
            sortOrder: -100,
          },
        });
      });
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
    if (
      body.claimDrawingTokens?.length ||
      body.claimModelTokens?.length ||
      body.claimScheduleTokens?.length
    ) {
      await claimLocalShareTokensForUser(user.id, routing.targetTenantId, {
        drawingTokens: body.claimDrawingTokens,
        modelTokens: body.claimModelTokens,
        scheduleTokens: body.claimScheduleTokens,
      }).catch(() => {});
    }

    const targetTenantRow = await prisma.tenant.findUnique({
      where: { id: routing.targetTenantId },
      select: {
        planCode: true,
        seatLimit: true,
        quotaMaxDrawings: true,
        featureFlags: true,
      },
    });
    if (targetTenantRow) {
      if (isUserSuspendedInTenant(targetTenantRow, user)) {
        return NextResponse.json(
          {
            error:
              "このアカウントは現在一時停止（凍結）されています。管理者にお問い合わせください。",
          },
          { status: 403 }
        );
      }
      if (
        verified.signInProvider === "microsoft.com" &&
        !resolveEffectivePlanEntitlements(targetTenantRow).microsoftAuthAllowed
      ) {
        return NextResponse.json(
          {
            error:
              "Microsoft（Entra ID）認証はチーム以上のプランでご利用いただけます。",
          },
          { status: 403 }
        );
      }
    }
    const targetAppRole = targetTenantRow
      ? resolveEffectiveAppRole(targetTenantRow, {
          id: user.id,
          tenantRole: routing.targetTenantRole,
        })
      : "editor";

    const token = signSessionToken({
      userId: user.id,
      tenantId: routing.targetTenantId,
      tenantCode: routing.targetTenantCode,
      email: user.email,
      tenantRole:
        targetAppRole === "admin" ? "ADMIN_ONLY" : routing.targetTenantRole,
      systemRole: isSysadminAccount ? "SYSADMIN" : "NONE",
    });

    await appendTenantAuditLog(routing.targetTenantId, {
      actorUserId: user.id,
      actorEmail: user.email,
      actorName: user.displayName,
      action: "AUTH_LOGIN",
      targetType: "auth",
      targetId: user.id,
      summary: "Googleアカウントでログイン",
    });

    const response = NextResponse.json({
      ok: true,
      redirectTo: targetAppRole === "admin" ? "/admin" : "/projects",
      requiresWorkspaceSelection: routing.requiresWorkspaceSelection,
      workspaces: routing.workspaces,
      user: {
        id: user.id,
        displayName: user.displayName,
        email: user.email,
        tenantCode: routing.targetTenantCode,
        appRole: targetAppRole,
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
