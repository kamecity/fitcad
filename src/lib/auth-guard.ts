import { cookies, headers } from "next/headers";
import type { NextRequest } from "next/server";
import type { MembershipRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatAuthenticatedCommentAuthor } from "@/lib/comment-author";
import { mapMembershipRoleToTenantRole } from "@/lib/plans";
import {
  DEVICE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  type FitcadSessionPayload,
  verifySessionToken,
} from "@/lib/session";

export const SYSADMIN_ALLOWED_EMAIL = "ryosuke.kamei@gmail.com";

export type SysadminDenyReason =
  | "ip_mismatch"
  | "no_session"
  | "invalid_session"
  | "user_not_found"
  | "account_inactive"
  | "role_mismatch"
  | "email_mismatch"
  | "missing_google_sub";

export function getAllowedSysadminEmail(): string {
  return (
    process.env.SYSADMIN_EMAIL ||
    process.env.INITIAL_SYSADMIN_EMAIL ||
    SYSADMIN_ALLOWED_EMAIL
  )
    .trim()
    .toLowerCase();
}

export function isAllowedSysadminEmail(
  email: string | null | undefined
): boolean {
  return Boolean(
    email && email.trim().toLowerCase() === getAllowedSysadminEmail()
  );
}

/**
 * 切り分け用の非PII判定失敗ログ（IPアドレス・メール・Cookie・トークン・ユーザーIDは一切出力しない）
 */
export function logSysadminGuardDenied(
  source: "proxy" | "auth-guard",
  path: string,
  reason: SysadminDenyReason,
  meta?: { xffCount?: number; hasRealIp?: boolean }
): void {
  console.warn(
    "[sysadmin-guard] denied",
    JSON.stringify({ source, path, reason, ...meta })
  );
}

export function countXffEntries(hdrs: Headers): number {
  const xff = hdrs.get("x-forwarded-for");
  if (!xff) return 0;
  return xff
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean).length;
}

export function normalizeIp(raw: string): string {
  let ip = raw.trim().replace(/^["']+|["']+$/g, "").trim();
  if (!ip) return "";
  if (ip.endsWith("/32")) {
    ip = ip.slice(0, -3).trim();
  }
  if (ip.startsWith("[")) {
    const end = ip.indexOf("]");
    if (end !== -1) ip = ip.slice(1, end);
  } else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) {
    ip = ip.slice(0, ip.lastIndexOf(":"));
  }
  if (ip.toLowerCase().startsWith("::ffff:")) {
    ip = ip.slice(7);
  }
  return ip.toLowerCase();
}

export function isLocalOrPrivateIp(ip: string): boolean {
  if (!ip) return process.env.NODE_ENV !== "production" && !process.env.K_SERVICE;
  if (ip === "127.0.0.1" || ip === "::1" || ip === "localhost") return true;
  if (ip.startsWith("192.168.") || ip.startsWith("10.")) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
  return false;
}

export function resolveClientIpFromHeaders(hdrs: Headers): string {
  // Per AGENTS.md 2.2: On Cloud Run (K_SERVICE), read right-most X-Forwarded-For value appended by Google Cloud Load Balancer.
  const xff = hdrs.get("x-forwarded-for");
  if (xff) {
    const parts = xff
      .split(",")
      .map((p) => normalizeIp(p))
      .filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }
  const realIp = hdrs.get("x-real-ip");
  if (realIp) {
    return normalizeIp(realIp);
  }
  return "";
}

export function checkIpAllowedForSysadmin(clientIp: string): boolean {
  const isProductionRuntime =
    process.env.NODE_ENV === "production" || Boolean(process.env.K_SERVICE);

  // 本番環境（Cloud Run）ではローカルIPバイパスを完全に無効化し、ADMIN_ALLOWED_IPS のみ許可する
  const allowLocal =
    !isProductionRuntime && process.env.ALLOW_LOCALHOST_SYSADMIN !== "false";

  if (allowLocal && isLocalOrPrivateIp(clientIp)) {
    return true;
  }

  const allowedIpsRaw = process.env.ADMIN_ALLOWED_IPS || "43.244.58.126";
  const allowedIps = allowedIpsRaw
    .split(",")
    .map((s) => normalizeIp(s))
    .filter(Boolean);

  return Boolean(clientIp && allowedIps.includes(clientIp));
}

export function checkEnvDeviceAllowedForSysadmin(deviceId: string): boolean {
  if (!deviceId) return false;
  const envDevices = (process.env.ADMIN_ALLOWED_DEVICE_IDS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return envDevices.includes(deviceId);
}

export interface AuthenticatedContext {
  session: FitcadSessionPayload;
  user: NonNullable<Awaited<ReturnType<typeof prisma.user.findUnique>>>;
  tenant: NonNullable<Awaited<ReturnType<typeof prisma.tenant.findUnique>>>;
  membershipRole: MembershipRole;
  membershipCommentTitle: string;
  commentAuthorName: string;
}

export async function getAuthenticatedContext(): Promise<AuthenticatedContext | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = verifySessionToken(rawToken);
  if (!session) return null;

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    include: {
      tenant: true,
      memberships: {
        where: { tenantId: session.tenantId },
        include: { tenant: true },
        take: 1,
      },
    },
  });

  if (!user || !user.isActive || user.isSuspended) {
    return null;
  }

  const matchedMembership = user.memberships[0];
  if (matchedMembership) {
    if (
      matchedMembership.status !== "ACTIVE" ||
      !matchedMembership.tenant ||
      !matchedMembership.tenant.isActive
    ) {
      return null;
    }
    const effectiveTenantRole = mapMembershipRoleToTenantRole(
      matchedMembership.role
    );
    const { memberships: _m, tenant: _homeT, ...baseUser } = user;
    void _m;
    void _homeT;
    const corpTitle = matchedMembership.commentTitle || "";
    return {
      session,
      user: {
        ...baseUser,
        tenantId: matchedMembership.tenant.id,
        tenantRole: effectiveTenantRole,
      },
      tenant: matchedMembership.tenant,
      membershipRole: matchedMembership.role,
      membershipCommentTitle: corpTitle,
      commentAuthorName: formatAuthenticatedCommentAuthor({
        displayName: baseUser.displayName,
        tenantType: matchedMembership.tenant.tenantType,
        tenantName: matchedMembership.tenant.name,
        personalTitle: baseUser.personalTitle,
        corporateTitle: corpTitle,
      }),
    };
  }

  // Fallback only if session points to user's home tenant AND no revoked membership exists
  if (session.tenantId !== user.tenantId || !user.tenant || !user.tenant.isActive) {
    return null;
  }
  const { memberships: _m, tenant: homeTenant, ...baseUser } = user;
  void _m;
  return {
    session,
    user: baseUser,
    tenant: homeTenant,
    membershipRole:
      baseUser.tenantRole === "ADMIN_AND_USER"
        ? "OWNER"
        : baseUser.tenantRole === "ADMIN_ONLY"
          ? "ADMIN"
          : "MEMBER",
    membershipCommentTitle: "",
    commentAuthorName: formatAuthenticatedCommentAuthor({
      displayName: baseUser.displayName,
      tenantType: homeTenant.tenantType,
      tenantName: homeTenant.name,
      personalTitle: baseUser.personalTitle,
      corporateTitle: "",
    }),
  };
}

/**
 * システム管理画面（/sysadmin, /api/sysadmin/*）専用認証コンテキスト:
 * - 許可IP制限（ADMIN_ALLOWED_IPS = 43.244.58.126 等）を必須適用（端末クッキーによるIP制限バイパス不可）
 * - Google OAuth 認証された `ryosuke.kamei@gmail.com` かつ `systemRole === "SYSADMIN"` のみ許可
 */
export async function getSysadminAuthenticatedContext(
  pathLabel = "/sysadmin"
): Promise<AuthenticatedContext | null> {
  const hdrs = await headers();
  const clientIp = resolveClientIpFromHeaders(hdrs);

  if (!checkIpAllowedForSysadmin(clientIp)) {
    logSysadminGuardDenied("auth-guard", pathLabel, "ip_mismatch", {
      xffCount: countXffEntries(hdrs),
      hasRealIp: Boolean(hdrs.get("x-real-ip")),
    });
    return null;
  }

  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) {
    logSysadminGuardDenied("auth-guard", pathLabel, "no_session");
    return null;
  }
  if (!verifySessionToken(rawToken)) {
    logSysadminGuardDenied("auth-guard", pathLabel, "invalid_session");
    return null;
  }

  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    logSysadminGuardDenied("auth-guard", pathLabel, "account_inactive");
    return null;
  }

  const isProd =
    process.env.NODE_ENV === "production" || Boolean(process.env.K_SERVICE);

  if (
    ctx.user.systemRole === "SYSADMIN" &&
    isAllowedSysadminEmail(ctx.user.email) &&
    (!isProd || Boolean(ctx.user.googleSub))
  ) {
    return ctx;
  }

  if (ctx.session.impersonatedByUserId) {
    const adminUser = await prisma.user.findUnique({
      where: { id: ctx.session.impersonatedByUserId },
    });
    if (
      adminUser &&
      adminUser.isActive &&
      !adminUser.isSuspended &&
      adminUser.systemRole === "SYSADMIN" &&
      isAllowedSysadminEmail(adminUser.email) &&
      (!isProd || Boolean(adminUser.googleSub))
    ) {
      return ctx;
    }
    if (!adminUser) {
      logSysadminGuardDenied("auth-guard", pathLabel, "user_not_found");
    } else if (!adminUser.isActive || adminUser.isSuspended) {
      logSysadminGuardDenied("auth-guard", pathLabel, "account_inactive");
    } else if (adminUser.systemRole !== "SYSADMIN") {
      logSysadminGuardDenied("auth-guard", pathLabel, "role_mismatch");
    } else if (!isAllowedSysadminEmail(adminUser.email)) {
      logSysadminGuardDenied("auth-guard", pathLabel, "email_mismatch");
    } else if (isProd && !adminUser.googleSub) {
      logSysadminGuardDenied("auth-guard", pathLabel, "missing_google_sub");
    }
    return null;
  }

  if (ctx.user.systemRole !== "SYSADMIN") {
    logSysadminGuardDenied("auth-guard", pathLabel, "role_mismatch");
  } else if (!isAllowedSysadminEmail(ctx.user.email)) {
    logSysadminGuardDenied("auth-guard", pathLabel, "email_mismatch");
  } else if (isProd && !ctx.user.googleSub) {
    logSysadminGuardDenied("auth-guard", pathLabel, "missing_google_sub");
  }
  return null;
}

export function extractProxyDeviceId(request: NextRequest): string {
  return (
    request.headers.get("x-device-id")?.trim() ||
    request.cookies.get(DEVICE_COOKIE_NAME)?.value?.trim() ||
    ""
  );
}
