import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  isLocalDevLoginEnabled,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/session";
import {
  checkEnvDeviceAllowedForSysadmin,
  checkIpAllowedForSysadmin,
  extractProxyDeviceId,
  resolveClientIpFromHeaders,
} from "@/lib/auth-guard";
import { GUEST_COOKIE_NAME } from "@/lib/guest-device";
import { resolveProjectAccess } from "@/lib/projects-access";

// 公開固定ルート（未ログインでもアクセス可能）
const PUBLIC_EXACT_PATHS = new Set(["/", "/login"]);
const PUBLIC_API_PATTERNS = [
  /^\/api\/auth\/(google|logout|me)$/,
];

// 会員エリア（有効なセッションクッキー＋DB有効ユーザー必須。未認可時は必ず 0バイト 404 を返す）
const MEMBER_EXACT_PATHS = new Set([
  "/projects",
  "/tasks",
  "/clash-check",
  "/settings",
  "/device-settings",
  "/manual",
]);
const MEMBER_API_PATTERNS = [
  /^\/api\/projects(\/[A-Za-z0-9_-]+)?$/,
  /^\/api\/tasks$/,
  /^\/api\/models$/,
  /^\/api\/models\/[A-Za-z0-9_-]+$/,
  /^\/api\/models\/[A-Za-z0-9_-]+\/(share|comments)$/,
  /^\/api\/models\/[A-Za-z0-9_-]+\/comments\/[A-Za-z0-9_-]+$/,
  /^\/api\/folders(\/[A-Za-z0-9_-]+)?$/,
  /^\/api\/drawings$/,
  /^\/api\/drawings\/bulk-delete$/,
  /^\/api\/drawings\/batch-transfer$/,
  /^\/api\/drawings\/export-zip$/,
  /^\/api\/drawings\/import$/,
  /^\/api\/drawings\/[A-Za-z0-9_-]+$/,
  /^\/api\/drawings\/[A-Za-z0-9_-]+\/(copy|revisions|export|share|collaborators|sync)$/,
  /^\/api\/drawings\/[A-Za-z0-9_-]+\/comments(\/[A-Za-z0-9_-]+)?$/,
  /^\/api\/share\/[A-Za-z0-9_-]+$/,
  /^\/api\/settings\/(profile|tenant|users|device)$/,
  /^\/api\/settings\/users\/[A-Za-z0-9_-]+$/,
  /^\/api\/sync\/(pull|push)$/,
  /^\/api\/ads$/,
];

// システム管理者エリア（固定IP 43.244.58.126 または承認済み端末 のOR条件 ＋ SYSADMIN権限必須）
const SYSADMIN_EXACT_PATHS = new Set(["/sysadmin"]);
const SYSADMIN_API_PATTERNS = [
  /^\/api\/sysadmin\/(overview|tenants|quotas|billing|ads|devices|impersonate|stop-impersonate)$/,
  /^\/api\/sysadmin\/tenants\/[A-Za-z0-9_-]+$/,
  /^\/api\/sysadmin\/projects\/external-sync$/,
];

function normalizePathname(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith("/")
    ? pathname.slice(0, -1)
    : pathname;
}

function isPublicFixedPath(path: string): boolean {
  if (PUBLIC_EXACT_PATHS.has(path)) return true;
  if (PUBLIC_API_PATTERNS.some((re) => re.test(path))) return true;
  return false;
}

function isMemberPath(path: string): boolean {
  if (MEMBER_EXACT_PATHS.has(path)) return true;
  if (MEMBER_API_PATTERNS.some((re) => re.test(path))) return true;
  return false;
}

function isSysadminPath(path: string): boolean {
  if (SYSADMIN_EXACT_PATHS.has(path)) return true;
  if (SYSADMIN_API_PATTERNS.some((re) => re.test(path))) return true;
  return false;
}

export async function proxy(request: NextRequest) {
  const path = normalizePathname(request.nextUrl.pathname);

  // 0. ローカル開発専用ログイン API (/api/auth/dev-login): 本番環境またはGET等の場合は 0バイト 404
  if (path === "/api/auth/dev-login") {
    if (!isLocalDevLoginEnabled() || request.method !== "POST") {
      return createStealth404Response();
    }
    return NextResponse.next();
  }

  // 1. 公開固定ルート（LP `/`, `/login`, 認証API）
  if (isPublicFixedPath(path)) {
    return NextResponse.next();
  }

  // 2a. 2.5D モデル共有ビュー (`/v/model/[token]`) および公開モデルAPI (`/api/public/model-share/[token](/comments(/[id])?)?`)
  const modelPageMatch = path.match(/^\/v\/model\/([A-Za-z0-9_-]{8,128})$/);
  const modelApiMatch = path.match(
    /^\/api\/public\/model-share\/([A-Za-z0-9_-]{8,128})(\/comments(\/[A-Za-z0-9_-]+)?)?$/
  );
  if (modelPageMatch || modelApiMatch) {
    if (modelApiMatch) {
      const subPath = modelApiMatch[2] || "";
      if (!subPath && request.method !== "GET") {
        return createStealth404Response();
      }
      if (
        subPath === "/comments" &&
        request.method !== "GET" &&
        request.method !== "POST"
      ) {
        return createStealth404Response();
      }
      if (
        subPath.startsWith("/comments/") &&
        request.method !== "POST" &&
        request.method !== "PATCH"
      ) {
        return createStealth404Response();
      }
    }
    const token = modelPageMatch ? modelPageMatch[1] : modelApiMatch![1];
    const modelShare = await prisma.modelSet.findUnique({
      where: { shareToken: token },
      select: {
        shareActive: true,
        deletedAt: true,
        tenant: { select: { isActive: true } },
      },
    });
    if (
      !modelShare ||
      !modelShare.shareActive ||
      modelShare.deletedAt !== null ||
      !modelShare.tenant.isActive
    ) {
      return createStealth404Response();
    }
    return NextResponse.next();
  }

  // 2. QR閲覧専用ビュー (`/v/[token]`) および公開共有API (`/api/public/share/[token](/session|/comments(/[id])?)?`)
  // 無効トークン・期限切れ・削除済図面の場合は proxy 層で直接 0バイト 404 を返す（RSC HTML ボディを出さない）
  const qrPageMatch = path.match(/^\/v\/([A-Za-z0-9_-]{8,128})$/);
  const qrApiMatch = path.match(
    /^\/api\/public\/share\/([A-Za-z0-9_-]{8,128})(\/session|\/comments(\/[A-Za-z0-9_-]+)?)?$/
  );
  if (qrPageMatch || qrApiMatch) {
    if (qrApiMatch) {
      const subPath = qrApiMatch[2] || "";
      if (!subPath && request.method !== "POST") {
        return createStealth404Response();
      }
      if (subPath === "/session" && request.method !== "POST") {
        return createStealth404Response();
      }
      if (
        subPath === "/comments" &&
        request.method !== "GET" &&
        request.method !== "POST"
      ) {
        return createStealth404Response();
      }
      if (
        subPath.startsWith("/comments/") &&
        request.method !== "POST" &&
        request.method !== "PATCH"
      ) {
        return createStealth404Response();
      }
    }
    const token = qrPageMatch ? qrPageMatch[1] : qrApiMatch![1];
    const share = await prisma.shareLink.findUnique({
      where: { token },
      select: {
        isActive: true,
        expiresAt: true,
        drawing: {
          select: {
            deletedAt: true,
            tenant: { select: { isActive: true } },
          },
        },
      },
    });
    if (
      !share ||
      !share.isActive ||
      !share.drawing ||
      share.drawing.deletedAt !== null ||
      !share.drawing.tenant.isActive ||
      (share.expiresAt && share.expiresAt.getTime() < Date.now())
    ) {
      return createStealth404Response();
    }
    return NextResponse.next();
  }

  // 2b. ゲスト端末ポータル (`/guest`, `/api/public/guest/overview`):
  // 有効な fitcad_guest_token クッキー（DBに実在する GuestDevice）必須。未所持・無効時は 0バイト 404
  if (path === "/guest" || path === "/api/public/guest/overview") {
    const guestToken = request.cookies.get(GUEST_COOKIE_NAME)?.value;
    if (!guestToken || guestToken.length < 16 || guestToken.length > 128) {
      return createStealth404Response();
    }
    const guest = await prisma.guestDevice.findUnique({
      where: { token: guestToken },
      select: { id: true },
    });
    if (!guest) {
      return createStealth404Response();
    }
    return NextResponse.next();
  }

  // 3. システム管理者ルート（`/sysadmin`, `/api/sysadmin/*`）
  if (isSysadminPath(path)) {
    const clientIp = resolveClientIpFromHeaders(request.headers);
    const deviceId = extractProxyDeviceId(request);
    let gateOk =
      checkIpAllowedForSysadmin(clientIp) ||
      checkEnvDeviceAllowedForSysadmin(deviceId);

    if (!gateOk && deviceId) {
      const dbDev = await prisma.adminApprovedDevice.findUnique({
        where: { deviceId },
        select: { isActive: true },
      });
      gateOk = Boolean(dbDev?.isActive);
    }

    if (!gateOk) {
      return createStealth404Response();
    }

    const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    const session = verifySessionToken(token);
    if (!session) {
      return createStealth404Response();
    }

    const actorId =
      path === "/api/sysadmin/stop-impersonate" && session.impersonatedByUserId
        ? session.impersonatedByUserId
        : session.impersonatedByUserId || session.userId;

    const dbUser = await prisma.user.findUnique({
      where: { id: actorId },
      select: {
        isActive: true,
        systemRole: true,
        tenant: { select: { isActive: true } },
      },
    });

    if (
      !dbUser ||
      !dbUser.isActive ||
      !dbUser.tenant.isActive ||
      dbUser.systemRole !== "SYSADMIN"
    ) {
      return createStealth404Response();
    }

    return NextResponse.next();
  }

  // 4. 2D CADエディタ / 閲覧ルート (`/editor/[drawingId]`):
  // セッション＋対象テナント図面実在＋プロジェクト閲覧権限を検証し、不整合時は 0バイト 404
  const editorMatch = path.match(/^\/editor\/([A-Za-z0-9_-]+)$/);
  if (editorMatch) {
    const drawingId = editorMatch[1];
    const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    const session = verifySessionToken(token);
    if (!session) {
      return createStealth404Response();
    }

    const [user, drawing] = await Promise.all([
      prisma.user.findUnique({
        where: { id: session.userId },
        select: {
          id: true,
          isActive: true,
          tenantId: true,
          tenantRole: true,
          tenant: { select: { isActive: true } },
        },
      }),
      prisma.drawing.findUnique({
        where: { id: drawingId },
        select: {
          tenantId: true,
          deletedAt: true,
          tenant: { select: { isActive: true } },
          collaborators: {
            where: { userId: session.userId },
            select: { id: true, isSynced: true },
          },
          project: {
            select: {
              isDefaultWork: true,
              externalProjectId: true,
              externalSiteCode: true,
              deletedAt: true,
              members: {
                select: { userId: true, role: true },
              },
            },
          },
        },
      }),
    ]);

    if (!user || !user.isActive || !user.tenant.isActive || !drawing) {
      return createStealth404Response();
    }

    if (drawing.tenantId !== user.tenantId) {
      // Cross-tenant access: REFERENCE requires live source; SYNCED survives source deletion
      const collab = drawing.collaborators[0];
      if (!collab) {
        return createStealth404Response();
      }
      if ((drawing.deletedAt !== null || !drawing.tenant.isActive) && !collab.isSynced) {
        return createStealth404Response();
      }
      return NextResponse.next();
    }

    if (drawing.deletedAt !== null || !drawing.tenant.isActive) {
      return createStealth404Response();
    }

    if (drawing.project && !drawing.project.deletedAt) {
      const access = resolveProjectAccess(drawing.project, user);
      if (!access.canView) {
        return createStealth404Response();
      }
    }

    return NextResponse.next();
  }

  // 5. 会員エリアルート（`/projects`, `/settings`, `/manual`, 会員API）
  if (isMemberPath(path)) {
    const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    const session = verifySessionToken(token);
    if (!session) {
      return createStealth404Response();
    }
    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { isActive: true, tenant: { select: { isActive: true } } },
    });
    if (!user || !user.isActive || !user.tenant.isActive) {
      return createStealth404Response();
    }
    return NextResponse.next();
  }

  // 6. その他の未定義パス（/robots.txt, /sitemap.xml, /favicon.ico, 未知のURLすべて）は 0バイト HTTP 404
  return createStealth404Response();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
