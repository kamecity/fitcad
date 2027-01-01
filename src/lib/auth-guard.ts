import { cookies, headers } from "next/headers";
import type { NextRequest } from "next/server";
import type { MembershipRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatAuthenticatedCommentAuthor } from "@/lib/comment-author";
import { mapMembershipRoleToTenantRole } from "@/lib/plans";
import {
  isSessionRevokedForUser,
  isUserSuspendedInTenant,
  resolveEffectiveAppRole,
  resolveEffectivePlanEntitlements,
  type AppMemberRole,
  type EffectivePlanEntitlements,
} from "@/lib/plan-entitlements";
import {
  DEVICE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SYSADMIN_SESSION_COOKIE_NAME,
  type FitcadSessionPayload,
  type FitcadSysadminSessionPayload,
  verifySessionToken,
  verifySysadminSessionToken,
} from "@/lib/session";

export const SYSADMIN_ALLOWED_EMAIL = "ryosuke.kamei@gmail.com";

export type SysadminDenyReason =
  | "ip_or_device_mismatch"
  | "ip_mismatch"
  | "no_session"
  | "invalid_session"
  | "invalid_firebase_token"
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
 * 切り分け用の非PII判定失敗ログ（IPアドレス・メール・Cookie・トークン・端末ID・ユーザーIDは一切出力しない）
 */
export function logSysadminGuardDenied(
  source: "proxy" | "auth-guard" | "auth-api",
  path: string,
  reason: SysadminDenyReason,
  meta?: { xffCount?: number; hasRealIp?: boolean; hasDeviceId?: boolean }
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
  appRole: AppMemberRole;
  planEntitlements: EffectivePlanEntitlements;
  membershipCommentTitle: string;
  commentAuthorName: string;
}

export async function getAuthenticatedContext(): Promise<AuthenticatedContext | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = verifySessionToken(rawToken);
  if (!session) return null;

  const sessionIssuedAt =
    typeof session.iat === "number"
      ? session.iat
      : session.exp - 60 * 60 * 24 * 7;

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
    const targetTenant = matchedMembership.tenant;
    if (
      isUserSuspendedInTenant(targetTenant, user) ||
      isSessionRevokedForUser(targetTenant, user.id, sessionIssuedAt)
    ) {
      return null;
    }
    const baseRole = mapMembershipRoleToTenantRole(matchedMembership.role);
    const appRole = resolveEffectiveAppRole(targetTenant, {
      id: user.id,
      tenantRole: baseRole,
    });
    const effectiveTenantRole =
      appRole === "admin"
        ? "ADMIN_ONLY"
        : appRole === "viewer"
          ? "CAD_USER"
          : baseRole;
    const planEntitlements = resolveEffectivePlanEntitlements(targetTenant);
    const { memberships: _m, tenant: _homeT, ...baseUser } = user;
    void _m;
    void _homeT;
    const corpTitle = matchedMembership.commentTitle || "";
    return {
      session,
      user: {
        ...baseUser,
        tenantId: targetTenant.id,
        tenantRole: effectiveTenantRole,
      },
      tenant: targetTenant,
      membershipRole: matchedMembership.role,
      appRole,
      planEntitlements,
      membershipCommentTitle: corpTitle,
      commentAuthorName: formatAuthenticatedCommentAuthor({
        displayName: baseUser.displayName,
        tenantType: targetTenant.tenantType,
        tenantName: targetTenant.name,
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
  if (
    isUserSuspendedInTenant(homeTenant, baseUser) ||
    isSessionRevokedForUser(homeTenant, baseUser.id, sessionIssuedAt)
  ) {
    return null;
  }
  const appRole = resolveEffectiveAppRole(homeTenant, {
    id: baseUser.id,
    tenantRole: baseUser.tenantRole,
  });
  const planEntitlements = resolveEffectivePlanEntitlements(homeTenant);
  const effectiveRole = appRole === "admin" ? "ADMIN_ONLY" : baseUser.tenantRole;
  return {
    session,
    user: {
      ...baseUser,
      tenantRole: effectiveRole,
    },
    tenant: homeTenant,
    membershipRole:
      effectiveRole === "ADMIN_AND_USER"
        ? "OWNER"
        : effectiveRole === "ADMIN_ONLY"
          ? "ADMIN"
          : "MEMBER",
    appRole,
    planEntitlements,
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

export interface SysadminGateResult {
  allowed: boolean;
  via: "ip" | "env_device" | "db_device" | "blocked";
  clientIp: string;
  deviceId: string;
}

/**
 * システム管理入口ゲート判定（固定IP または 承認済み端末 の OR 条件）
 */
export async function evaluateSysadminGate(
  clientIp: string,
  deviceId: string
): Promise<SysadminGateResult> {
  if (checkIpAllowedForSysadmin(clientIp)) {
    return { allowed: true, via: "ip", clientIp, deviceId };
  }

  const cleanDeviceId = deviceId.trim();
  if (cleanDeviceId && checkEnvDeviceAllowedForSysadmin(cleanDeviceId)) {
    return {
      allowed: true,
      via: "env_device",
      clientIp,
      deviceId: cleanDeviceId,
    };
  }

  if (cleanDeviceId) {
    const dbDevice = await prisma.adminApprovedDevice.findFirst({
      where: { deviceId: cleanDeviceId, isActive: true },
      select: { id: true },
    });
    if (dbDevice) {
      return {
        allowed: true,
        via: "db_device",
        clientIp,
        deviceId: cleanDeviceId,
      };
    }
  }

  return { allowed: false, via: "blocked", clientIp, deviceId: cleanDeviceId };
}

export async function evaluateSysadminGateFromServerHeaders(): Promise<SysadminGateResult> {
  const hdrs = await headers();
  const cookieStore = await cookies();
  const clientIp = resolveClientIpFromHeaders(hdrs);
  const deviceId =
    hdrs.get("x-device-id")?.trim() ||
    cookieStore.get(DEVICE_COOKIE_NAME)?.value?.trim() ||
    "";
  return evaluateSysadminGate(clientIp, deviceId);
}

export interface SysadminAuthContext {
  session: FitcadSysadminSessionPayload;
  user: {
    id: string;
    email: string;
    displayName: string;
  };
  tenant: {
    id: string;
    name: string;
    tenantCode: string;
    planType: string;
  } | null;
  gateVia: "ip" | "env_device" | "db_device";
}

/**
 * システム管理画面（/sysadmin, /api/sysadmin/*）専用認証コンテキスト:
 * - 固定IP（ADMIN_ALLOWED_IPS）または承認済み端末 の OR 条件を必須適用
 * - 専用 Cookie（fitcad_sysadmin_session）のみを参照し、通常ユーザー用（fitcad_session）とは完全分離
 * - Google OAuth 認証された SYSADMIN_EMAIL || INITIAL_SYSADMIN_EMAIL のみ許可
 */
export async function getSysadminAuthenticatedContext(
  pathLabel = "/sysadmin",
  opts?: { silentNoSession?: boolean }
): Promise<SysadminAuthContext | null> {
  const hdrs = await headers();
  const cookieStore = await cookies();
  const clientIp = resolveClientIpFromHeaders(hdrs);
  const deviceId =
    hdrs.get("x-device-id")?.trim() ||
    cookieStore.get(DEVICE_COOKIE_NAME)?.value?.trim() ||
    "";

  const gate = await evaluateSysadminGate(clientIp, deviceId);
  if (!gate.allowed || gate.via === "blocked") {
    logSysadminGuardDenied("auth-guard", pathLabel, "ip_or_device_mismatch", {
      xffCount: countXffEntries(hdrs),
      hasRealIp: Boolean(hdrs.get("x-real-ip")),
      hasDeviceId: Boolean(deviceId),
    });
    return null;
  }

  const rawToken = cookieStore.get(SYSADMIN_SESSION_COOKIE_NAME)?.value;
  if (!rawToken) {
    if (!opts?.silentNoSession) {
      logSysadminGuardDenied("auth-guard", pathLabel, "no_session");
    }
    return null;
  }

  const sysSession = verifySysadminSessionToken(rawToken);
  if (!sysSession) {
    logSysadminGuardDenied("auth-guard", pathLabel, "invalid_session");
    return null;
  }

  if (!isAllowedSysadminEmail(sysSession.email)) {
    logSysadminGuardDenied("auth-guard", pathLabel, "email_mismatch");
    return null;
  }

  const isProd =
    process.env.NODE_ENV === "production" || Boolean(process.env.K_SERVICE);
  if (isProd && !sysSession.googleSub) {
    logSysadminGuardDenied("auth-guard", pathLabel, "missing_google_sub");
    return null;
  }

  const existingUser = sysSession.userId
    ? await prisma.user.findUnique({
        where: { id: sysSession.userId },
        include: { tenant: true },
      })
    : await prisma.user.findFirst({
        where: { email: sysSession.email.toLowerCase(), isActive: true },
        include: { tenant: true },
        orderBy: { createdAt: "asc" },
      });

  return {
    session: sysSession,
    user: {
      id: existingUser?.id || sysSession.userId || sysSession.googleSub || "sysadmin",
      email: sysSession.email,
      displayName: existingUser?.displayName || sysSession.displayName || "システム管理者",
    },
    tenant: existingUser?.tenant
      ? {
          id: existingUser.tenant.id,
          name: existingUser.tenant.name,
          tenantCode: existingUser.tenant.tenantCode,
          planType: existingUser.tenant.planType,
        }
      : null,
    gateVia: gate.via,
  };
}

export function extractProxyDeviceId(request: NextRequest): string {
  return (
    request.headers.get("x-device-id")?.trim() ||
    request.cookies.get(DEVICE_COOKIE_NAME)?.value?.trim() ||
    ""
  );
}
