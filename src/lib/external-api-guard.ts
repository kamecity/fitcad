import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import type { Tenant } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  isLocalOrPrivateIp,
  normalizeIp,
  resolveClientIpFromHeaders,
} from "@/lib/auth-guard";

export function hashExternalApiKey(rawKey: string): string {
  return crypto
    .createHash("sha256")
    .update(`fitcad-ext-api:${rawKey.trim()}`)
    .digest("hex");
}

export function generateExternalApiKey(): {
  rawKey: string;
  prefix: string;
  hash: string;
} {
  const tokenPart = crypto.randomBytes(24).toString("base64url");
  const rawKey = `fcad_live_${tokenPart}`;
  const prefix = `${rawKey.slice(0, 15)}...`;
  return {
    rawKey,
    prefix,
    hash: hashExternalApiKey(rawKey),
  };
}

export function extractExternalApiKeyFromHeaders(hdrs: Headers): string {
  const auth = hdrs.get("authorization") || "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return (hdrs.get("x-fitcad-api-key") || "").trim();
}

export async function isExternalApiEnabledForTenant(tenant: {
  apiEnabled?: boolean | null;
}): Promise<boolean> {
  if (!tenant.apiEnabled) return false;
  const sysConfig = await prisma.systemConfig.findUnique({
    where: { id: "default" },
    select: { externalApiEnabled: true },
  });
  return Boolean(sysConfig?.externalApiEnabled);
}

/**
 * 外部API公開制御および ooicp 連携ゲートウェイ認証
 * 1) 全体スイッチ SystemConfig.externalApiEnabled === true
 * 2) テナント個別スイッチ Tenant.apiEnabled === true + APIキーハッシュ一致
 * 3) IPホワイトリスト照合（未設定時は固定IP 43.244.58.126 のみ許可）
 * いずれか1つでも満たさない場合は null を返し、呼び出し元は 0バイト HTTP 404 を返す。
 */
export async function verifyExternalApiRequest(
  request: NextRequest
): Promise<Tenant | null> {
  const sysConfig = await prisma.systemConfig.findUnique({
    where: { id: "default" },
    select: { externalApiEnabled: true },
  });
  if (!sysConfig || !sysConfig.externalApiEnabled) {
    return null;
  }

  const rawKey = extractExternalApiKeyFromHeaders(request.headers);
  if (!rawKey || !rawKey.startsWith("fcad_")) {
    return null;
  }

  const keyHash = hashExternalApiKey(rawKey);
  const tenant = await prisma.tenant.findFirst({
    where: {
      apiKeyHash: keyHash,
      apiEnabled: true,
      isActive: true,
    },
  });
  if (!tenant) {
    return null;
  }

  const clientIp = resolveClientIpFromHeaders(request.headers);
  const configuredIps = (
    tenant.apiAllowedIps && tenant.apiAllowedIps.length > 0
      ? tenant.apiAllowedIps
      : ["43.244.58.126"]
  )
    .map((ip) => normalizeIp(ip))
    .filter(Boolean);

  if (configuredIps.includes("*")) {
    return tenant;
  }

  // Local loopback request without X-Forwarded-For matches if 127.0.0.1 or localhost is explicitly whitelisted
  if (!clientIp && isLocalOrPrivateIp(clientIp)) {
    if (
      configuredIps.includes("127.0.0.1") ||
      configuredIps.includes("localhost") ||
      configuredIps.includes("::1")
    ) {
      return tenant;
    }
    return null;
  }

  if (!configuredIps.includes(clientIp)) {
    return null;
  }

  return tenant;
}
