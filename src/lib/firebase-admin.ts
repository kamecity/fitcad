import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  type App,
} from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

let cachedApp: App | null = null;

function getFirebaseAdminApp(): App | null {
  if (cachedApp) return cachedApp;
  const existing = getApps();
  if (existing.length > 0) {
    cachedApp = existing[0];
    return cachedApp;
  }

  const projectId =
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    process.env.FIREBASE_PROJECT_ID ||
    undefined;

  const serviceAccountJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "").trim();
  if (serviceAccountJson) {
    try {
      const parsed = JSON.parse(serviceAccountJson) as Record<string, string>;
      cachedApp = initializeApp({
        credential: cert(parsed),
        ...(projectId ? { projectId } : {}),
      });
      return cachedApp;
    } catch (err) {
      console.error("[firebase-admin] Failed to parse FIREBASE_SERVICE_ACCOUNT_JSON:", err);
      return null;
    }
  }

  if (!projectId) {
    return null;
  }

  try {
    cachedApp = initializeApp({
      credential: applicationDefault(),
      projectId,
    });
    return cachedApp;
  } catch (err) {
    console.error("[firebase-admin] Failed to initialize default credentials:", err);
    return null;
  }
}

export async function revokeFirebaseRefreshTokens(
  uid: string | null | undefined
): Promise<{ revoked: boolean; reason?: string }> {
  const cleanUid = (uid || "").trim();
  if (!cleanUid) {
    return { revoked: false, reason: "missing_uid" };
  }

  const app = getFirebaseAdminApp();
  if (!app) {
    return { revoked: false, reason: "admin_sdk_unconfigured" };
  }

  try {
    await getAuth(app).revokeRefreshTokens(cleanUid);
    return { revoked: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "revoke_failed";
    console.warn("[firebase-admin] revokeRefreshTokens failed:", msg);
    return { revoked: false, reason: msg };
  }
}
