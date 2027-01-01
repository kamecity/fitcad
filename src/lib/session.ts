import crypto from "node:crypto";

export const SESSION_COOKIE_NAME = "fitcad_session";
export const SYSADMIN_SESSION_COOKIE_NAME = "fitcad_sysadmin_session";
export const PARTNER_SESSION_COOKIE_NAME = "fitcad_partner_session";
export const DEVICE_COOKIE_NAME = "fitcad_device_id";
const SESSION_TTL_SEC = 60 * 60 * 24 * 7; // 7 days
const SYSADMIN_SESSION_TTL_SEC = 60 * 60 * 12; // 12 hours
const PARTNER_SESSION_TTL_SEC = 60 * 60 * 24 * 7; // 7 days

export interface FitcadSessionPayload {
  userId: string;
  tenantId: string;
  tenantCode: string;
  email: string;
  tenantRole: "ADMIN_AND_USER" | "CAD_USER" | "ADMIN_ONLY";
  systemRole: "NONE" | "SYSADMIN";
  impersonatedByUserId?: string;
  iat?: number;
  exp: number;
}

export interface FitcadSysadminSessionPayload {
  scope: "SYSADMIN";
  email: string;
  googleSub: string;
  displayName: string;
  userId?: string;
  exp: number;
}

export interface FitcadPartnerSessionPayload {
  scope: "PARTNER";
  email: string;
  googleSub: string;
  displayName: string;
  exp: number;
}

function getSessionSecret(): string {
  return (
    process.env.FITCAD_SESSION_SECRET ||
    process.env.SESSION_SECRET ||
    "fitcad-local-dev-session-secret-key-2026"
  );
}

function toBase64Url(input: Uint8Array | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : Buffer.from(input);
  return buf.toString("base64url");
}

export function signSessionToken(
  payload: Omit<FitcadSessionPayload, "exp" | "iat">
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload: FitcadSessionPayload = {
    ...payload,
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SEC,
  };
  const encoded = toBase64Url(JSON.stringify(fullPayload));
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined | null
): FitcadSessionPayload | null {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as FitcadSessionPayload;
    if (!parsed || typeof parsed.exp !== "number") return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    if (!parsed.userId || !parsed.tenantId || !parsed.email) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function signSysadminSessionToken(
  payload: Omit<FitcadSysadminSessionPayload, "exp" | "scope">
): string {
  const fullPayload: FitcadSysadminSessionPayload = {
    scope: "SYSADMIN",
    ...payload,
    email: payload.email.trim().toLowerCase(),
    exp: Math.floor(Date.now() / 1000) + SYSADMIN_SESSION_TTL_SEC,
  };
  const encoded = toBase64Url(JSON.stringify(fullPayload));
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(`sysadmin:${encoded}`)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySysadminSessionToken(
  token: string | undefined | null
): FitcadSysadminSessionPayload | null {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(`sysadmin:${encoded}`)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as FitcadSysadminSessionPayload;
    if (!parsed || parsed.scope !== "SYSADMIN") return null;
    if (typeof parsed.exp !== "number") return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    if (!parsed.email) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function signPartnerSessionToken(
  payload: Omit<FitcadPartnerSessionPayload, "exp" | "scope">
): string {
  const fullPayload: FitcadPartnerSessionPayload = {
    scope: "PARTNER",
    email: payload.email.trim().toLowerCase(),
    googleSub: payload.googleSub,
    displayName: payload.displayName,
    exp: Math.floor(Date.now() / 1000) + PARTNER_SESSION_TTL_SEC,
  };
  const encoded = toBase64Url(JSON.stringify(fullPayload));
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(`partner:${encoded}`)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyPartnerSessionToken(
  token: string | undefined | null
): FitcadPartnerSessionPayload | null {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(`partner:${encoded}`)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as FitcadPartnerSessionPayload;
    if (!parsed || parsed.scope !== "PARTNER") return null;
    if (typeof parsed.exp !== "number") return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    if (!parsed.email) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isLocalDevLoginEnabled(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.NEXT_PUBLIC_ENABLE_DEV_LOGIN !== "false"
  );
}

export function isFirebaseClientConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
  );
}

let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null =
  null;

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  if (cachedCerts && Date.now() < cachedCerts.expiresAt) {
    return cachedCerts.certs;
  }
  const res = await fetch(
    "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com"
  );
  if (!res.ok) {
    throw new Error("Failed to fetch Firebase public certificates");
  }
  const certs = (await res.json()) as Record<string, string>;
  const cc = res.headers.get("cache-control") ?? "";
  const match = cc.match(/max-age=(\d+)/i);
  const maxAgeMs = match ? Number(match[1]) * 1000 : 3600 * 1000;
  cachedCerts = { certs, expiresAt: Date.now() + maxAgeMs };
  return certs;
}

export async function verifyFirebaseIdToken(
  idToken: string
): Promise<{
  uid: string;
  email: string;
  name?: string;
  signInProvider?: string;
} | null> {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) return null;

  const segments = idToken.split(".");
  if (segments.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = segments;

  try {
    const header = JSON.parse(
      Buffer.from(headerB64, "base64url").toString("utf8")
    ) as { alg?: string; kid?: string };
    if (header.alg !== "RS256" || !header.kid) return null;

    const certs = await fetchGooglePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify("RSA-SHA256");
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const validSig = verifier.verify(cert, Buffer.from(sigB64, "base64url"));
    if (!validSig) return null;

    const payload = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as {
      sub?: string;
      aud?: string;
      iss?: string;
      exp?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
      firebase?: { sign_in_provider?: string };
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== projectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
      return null;
    }
    if (!payload.exp || payload.exp <= nowSec) return null;
    if (!payload.email || payload.email_verified === false || !payload.sub) {
      return null;
    }

    return {
      uid: payload.sub,
      email: payload.email.toLowerCase(),
      name: payload.name,
      signInProvider: payload.firebase?.sign_in_provider,
    };
  } catch {
    return null;
  }
}
