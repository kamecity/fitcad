import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAllowedSysadminEmail } from "@/lib/auth-guard";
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
import { mapMembershipRoleToTenantRole } from "@/lib/plans";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      idToken?: string;
      tenantCode?: string;
    };
    if (!body?.idToken) {
      return NextResponse.json({ error: "Missing idToken" }, { status: 400 });
    }

    const verified = await verifyFirebaseIdToken(body.idToken);
    if (!verified) {
      return NextResponse.json(
        { error: "Microsoft認証トークンの検証に失敗しました。" },
        { status: 401 }
      );
    }

    const email = verified.email.toLowerCase();
    const isSysadminAccount = isAllowedSysadminEmail(email);

    const user = await prisma.user.findFirst({
      where: {
        OR: [{ firebaseUid: verified.uid }, { googleSub: verified.uid }, { email }],
        isActive: true,
      },
      include: {
        tenant: true,
        memberships: {
          where: { status: "ACTIVE", tenant: { isActive: true } },
          include: { tenant: true },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!user) {
      return NextResponse.json(
        {
          error:
            "Microsoft（Entra ID）認証はチーム以上の既存ワークスペースに招待されたメンバー向けです。管理者に招待を依頼してください。",
        },
        { status: 403 }
      );
    }

    const cleanTenantCode = (body.tenantCode || "").trim();
    const eligibleMemberships = user.memberships.filter((m) =>
      resolveEffectivePlanEntitlements(m.tenant).microsoftAuthAllowed
    );

    const chosenMembership = cleanTenantCode
      ? user.memberships.find(
          (m) =>
            m.tenant.tenantNumber === cleanTenantCode ||
            m.tenant.tenantCode === cleanTenantCode
        )
      : eligibleMemberships[0] || user.memberships[0];

    if (!chosenMembership) {
      return NextResponse.json(
        { error: "有効なワークスペース所属が見つかりません。" },
        { status: 403 }
      );
    }

    const targetTenant = chosenMembership.tenant;
    const entitlements = resolveEffectivePlanEntitlements(targetTenant);
    if (!entitlements.microsoftAuthAllowed) {
      return NextResponse.json(
        {
          error:
            "Microsoft（Entra ID）認証はチーム以上のプランでご利用いただけます。",
          code: "PLAN_MICROSOFT_AUTH_RESTRICTED",
        },
        { status: 403 }
      );
    }

    if (isUserSuspendedInTenant(targetTenant, user)) {
      return NextResponse.json(
        {
          error:
            "このアカウントは現在一時停止（凍結）されています。管理者にお問い合わせください。",
        },
        { status: 403 }
      );
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        firebaseUid: verified.uid,
        lastLoginAt: new Date(),
        systemRole: isSysadminAccount ? "SYSADMIN" : "NONE",
      },
    });

    const baseRole = mapMembershipRoleToTenantRole(chosenMembership.role);
    const appRole = resolveEffectiveAppRole(targetTenant, {
      id: user.id,
      tenantRole: baseRole,
    });
    const sessionRole =
      appRole === "admin"
        ? "ADMIN_ONLY"
        : appRole === "viewer"
          ? "CAD_USER"
          : baseRole;

    await appendTenantAuditLog(targetTenant.id, {
      actorUserId: user.id,
      actorEmail: user.email,
      actorName: user.displayName,
      action: "AUTH_LOGIN_MICROSOFT",
      targetType: "auth",
      targetId: user.id,
      summary: `Microsoft（Entra ID）認証でログイン`,
    });

    const token = signSessionToken({
      userId: user.id,
      tenantId: targetTenant.id,
      tenantCode: targetTenant.tenantCode,
      email: user.email,
      tenantRole: sessionRole,
      systemRole: isSysadminAccount ? "SYSADMIN" : "NONE",
    });

    const response = NextResponse.json({
      ok: true,
      redirectTo: appRole === "admin" ? "/admin" : "/projects",
      requiresWorkspaceSelection: false,
      user: {
        id: user.id,
        displayName: user.displayName,
        email: user.email,
        tenantCode: targetTenant.tenantCode,
        appRole,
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
    console.error("[auth/microsoft] Error:", err);
    return NextResponse.json(
      { error: "Microsoft認証処理中にエラーが発生しました。" },
      { status: 500 }
    );
  }
}
