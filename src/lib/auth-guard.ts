import { cookies, headers } from "next/headers";
import type { NextRequest } from "next/server";
import type { MembershipRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { mapMembershipRoleToTenantRole } from "@/lib/plans";
import {
  DEVICE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  type FitcadSessionPayload,
  verifySessionToken,
} from "@/lib/session";

export function normalizeIp(raw: string): string {
  let ip = raw.trim();
  if (!ip) return "";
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
  if (!ip) return true;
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
  const allowLocal =
    process.env.ALLOW_LOCALHOST_SYSADMIN === "true" ||
    (process.env.NODE_ENV !== "production" &&
      process.env.ALLOW_LOCALHOST_SYSADMIN !== "false");

  // Note: If an explicit X-Forwarded-For non-local IP is supplied (e.g., during stealth 404 testing),
  // isLocalOrPrivateIp(clientIp) returns false and enforces fixed IP / approved device check strictly!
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

export async function isApprovedSysadminDeviceOrIp(
  hdrs: Headers,
  cookieDeviceId?: string
): Promise<boolean> {
  const clientIp = resolveClientIpFromHeaders(hdrs);
  if (checkIpAllowedForSysadmin(clientIp)) {
    return true;
  }

  const deviceId =
    hdrs.get("x-device-id")?.trim() || cookieDeviceId?.trim() || "";
  if (!deviceId) return false;

  if (checkEnvDeviceAllowedForSysadmin(deviceId)) {
    return true;
  }

  const approved = await prisma.adminApprovedDevice.findUnique({
    where: { deviceId },
  });
  if (approved && approved.isActive) {
    return true;
  }
  return false;
}

export interface AuthenticatedContext {
  session: FitcadSessionPayload;
  user: NonNullable<Awaited<ReturnType<typeof prisma.user.findUnique>>>;
  tenant: NonNullable<Awaited<ReturnType<typeof prisma.tenant.findUnique>>>;
  membershipRole: MembershipRole;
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
    return {
      session,
      user: {
        ...baseUser,
        tenantId: matchedMembership.tenant.id,
        tenantRole: effectiveTenantRole,
      },
      tenant: matchedMembership.tenant,
      membershipRole: matchedMembership.role,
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
  };
}

export async function getSysadminAuthenticatedContext(): Promise<AuthenticatedContext | null> {
  const hdrs = await headers();
  const cookieStore = await cookies();
  const cookieDeviceId = cookieStore.get(DEVICE_COOKIE_NAME)?.value;

  const ipOrDeviceOk = await isApprovedSysadminDeviceOrIp(hdrs, cookieDeviceId);
  if (!ipOrDeviceOk) return null;

  const ctx = await getAuthenticatedContext();
  if (!ctx) return null;

  // If currently impersonating a tenant user, check impersonator's systemRole or session's systemRole
  if (ctx.user.systemRole === "SYSADMIN") {
    return ctx;
  }
  if (ctx.session.impersonatedByUserId) {
    const adminUser = await prisma.user.findUnique({
      where: { id: ctx.session.impersonatedByUserId },
    });
    if (adminUser && adminUser.isActive && adminUser.systemRole === "SYSADMIN") {
      return ctx;
    }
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
