import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  DEVICE_COOKIE_NAME,
  isLocalDevLoginEnabled,
  PARTNER_SESSION_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SYSADMIN_SESSION_COOKIE_NAME,
  verifyPartnerSessionToken,
  verifySessionToken,
  verifySysadminSessionToken,
} from "@/lib/session";
import {
  countXffEntries,
  evaluateSysadminGate,
  extractProxyDeviceId,
  isAllowedSysadminEmail,
  logSysadminGuardDenied,
  resolveClientIpFromHeaders,
} from "@/lib/auth-guard";
import { GUEST_COOKIE_NAME } from "@/lib/guest-device";
import { resolveProjectAccess } from "@/lib/projects-access";
import { validateActiveInvitation } from "@/lib/invitations";
import { verifyExternalApiRequest } from "@/lib/external-api-guard";
import {
  isInquiryThreadExpired,
  readInquiryMetaRegistry,
} from "@/lib/inquiry-store";
import {
  getScheduleByShareToken,
} from "@/lib/schedule-memos";
import { mapMembershipRoleToTenantRole } from "@/lib/plans";
import {
  isSessionRevokedForUser,
  isUserSuspendedInTenant,
  resolveEffectiveAppRole,
  resolveEffectivePlanEntitlements,
} from "@/lib/plan-entitlements";

// 公開固定ルート（未ログインでもアクセス可能）
const PUBLIC_EXACT_PATHS = new Set([
  "/",
  "/pricing",
  "/legal",
  "/terms",
  "/privacy",
  "/faq",
  "/contact",
  "/login",
  "/favicon.ico",
  "/icon.svg",
  "/images/lp-hero-site.jpg",
  "/robots.txt",
  "/sitemap.xml",
]);
const PUBLIC_API_PATTERNS = [
  /^\/api\/auth\/(google|microsoft|logout|me)$/,
];

// 会員エリア（有効なセッションクッキー＋DB有効ユーザー必須。未認可時は必ず 0バイト 404 を返す）
const MEMBER_EXACT_PATHS = new Set([
  "/projects",
  "/tasks",
  "/clash-check",
  "/shares",
  "/admin",
  "/settings",
  "/device-settings",
  "/manual",
]);
const MEMBER_API_PATTERNS = [
  /^\/api\/projects(\/[A-Za-z0-9_-]+)?$/,
  /^\/api\/tasks$/,
  /^\/api\/shares$/,
  /^\/api\/shares\/(drawing|model|schedule)\/[A-Za-z0-9_-]+$/,
  /^\/api\/schedules$/,
  /^\/api\/schedules\/[A-Za-z0-9_-]+(\/share)?$/,
  /^\/api\/workspaces(\/(switch|claim-guest))?$/,
  /^\/api\/admin\/audit-logs$/,
  /^\/api\/admin\/project-limits$/,
  /^\/api\/admin\/(members|invitations)(\/[A-Za-z0-9_-]+(\/(force-logout|suspend))?)?$/,
  /^\/api\/billing\/(checkout|portal|cancel|seats|partner-document)$/,
  /^\/api\/models$/,
  /^\/api\/models\/[A-Za-z0-9_-]+$/,
  /^\/api\/models\/[A-Za-z0-9_-]+\/(share|comments|clash-run)$/,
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
  /^\/api\/settings\/members(\/[A-Za-z0-9_-]+)?$/,
  /^\/api\/sync\/(pull|push)$/,
  /^\/api\/ads$/,
];

// システム管理者エリア（固定IP または承認済み端末 のOR条件 ＋ 専用Cookie fitcad_sysadmin_session）
const SYSADMIN_EXACT_PATHS = new Set(["/sysadmin"]);
const SYSADMIN_LOGIN_PATH = "/sysadmin/login";
const SYSADMIN_AUTH_API_PATHS = new Set([
  "/api/sysadmin/auth/google",
  "/api/sysadmin/auth/logout",
  "/api/sysadmin/auth/dev-login",
]);
const SYSADMIN_API_PATTERNS = [
  /^\/api\/sysadmin\/(overview|tenants|quotas|billing|ads|devices|impersonate|stop-impersonate|api-config|legal|inquiries|partners|analytics)$/,
  /^\/api\/sysadmin\/partners\/[A-Za-z0-9_-]+$/,
  /^\/api\/sysadmin\/inquiries\/[A-Za-z0-9_-]+(\/reply)?$/,
  /^\/api\/sysadmin\/tenants\/[A-Za-z0-9_-]+(\/(contract|users))?$/,
  /^\/api\/sysadmin\/users\/[A-Za-z0-9_-]+$/,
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
  if (/^\/schedules\/[A-Za-z0-9_-]+$/.test(path)) return true;
  if (MEMBER_API_PATTERNS.some((re) => re.test(path))) return true;
  return false;
}

function isSysadminPath(path: string): boolean {
  if (SYSADMIN_EXACT_PATHS.has(path)) return true;
  if (path === SYSADMIN_LOGIN_PATH) return true;
  if (SYSADMIN_AUTH_API_PATHS.has(path)) return true;
  if (SYSADMIN_API_PATTERNS.some((re) => re.test(path))) return true;
  return false;
}

function attachSysadminDeviceCookieIfMissing(
  request: NextRequest,
  response: NextResponse
): NextResponse {
  const existing = request.cookies.get(DEVICE_COOKIE_NAME)?.value?.trim();
  if (!existing) {
    const newId = `fcdev-${crypto.randomUUID()}`;
    response.cookies.set(DEVICE_COOKIE_NAME, newId, {
      httpOnly: false,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 400,
    });
  }
  return response;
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

  // 1. 公開固定ルート（LP `/`, `/login`, 認証API, `/robots.txt`, `/sitemap.xml`）
  if (isPublicFixedPath(path)) {
    return NextResponse.next();
  }

  // 1-partner. 販社ポータルおよび申込ページ（`/partner` と `/api/partner/*`）
  // 非公開とクローラー完全対策（X-Robots-Tag: noindex, nofollow, noarchive）＋通常セッション完全分離
  if (path === "/partner" || path.startsWith("/partner/") || path.startsWith("/api/partner/")) {
    const withNoindex = (res: NextResponse) => {
      res.headers.set("x-robots-tag", "noindex, nofollow, noarchive");
      res.headers.set("cache-control", "no-store");
      return res;
    };
    if (
      path === "/partner" ||
      path === "/api/partner/auth/google" ||
      path === "/api/partner/auth/logout"
    ) {
      return withNoindex(NextResponse.next());
    }
    const isPartnerProtectedApi =
      path === "/api/partner/me" ||
      path === "/api/partner/apply" ||
      path === "/api/partner/dashboard" ||
      path === "/api/partner/profile" ||
      /^\/api\/partner\/(contracts|invoices)\/[A-Za-z0-9_-]+$/.test(path);
    if (isPartnerProtectedApi) {
      const pToken = request.cookies.get(PARTNER_SESSION_COOKIE_NAME)?.value;
      if (!verifyPartnerSessionToken(pToken)) {
        return createStealth404Response();
      }
      return withNoindex(NextResponse.next());
    }
    return createStealth404Response();
  }

  // 1a. 公開お問い合わせ送信 API (`/api/public/contact`): POST のみ許可
  if (path === "/api/public/contact") {
    if (request.method !== "POST") {
      return createStealth404Response();
    }
    return NextResponse.next();
  }

  // 1a-analytics. 公開GA4設定取得APIおよび軽量利用状況記録API
  if (path === "/api/public/analytics-config") {
    if (request.method !== "GET") {
      return createStealth404Response();
    }
    return NextResponse.next();
  }
  if (path === "/api/public/analytics/event") {
    if (request.method !== "POST") {
      return createStealth404Response();
    }
    return NextResponse.next();
  }

  // 1a-2. お問い合わせ専用スレッド (`/inquiry/[token]`, `/api/public/inquiry/[token]`):
  // ログイン不要、トークン＋有効期限必須、無効時は 0バイト 404、有効時は noindex, nofollow
  const inquiryPageMatch = path.match(/^\/inquiry\/([A-Za-z0-9_-]{20,128})$/);
  const inquiryApiMatch = path.match(
    /^\/api\/public\/inquiry\/([A-Za-z0-9_-]{20,128})$/
  );
  if (inquiryPageMatch || inquiryApiMatch) {
    if (
      inquiryApiMatch &&
      request.method !== "GET" &&
      request.method !== "POST"
    ) {
      return createStealth404Response();
    }
    if (inquiryPageMatch && request.method !== "GET") {
      return createStealth404Response();
    }
    const inqToken = inquiryPageMatch ? inquiryPageMatch[1] : inquiryApiMatch![1];
    const reg = await readInquiryMetaRegistry().catch(() => null);
    const inqId = reg?.inquiryIdByToken[inqToken];
    const meta = inqId ? reg?.byInquiryId[inqId] : null;
    if (!meta || isInquiryThreadExpired(meta)) {
      return createStealth404Response();
    }
    const res = NextResponse.next();
    res.headers.set("x-robots-tag", "noindex, nofollow, noarchive");
    res.headers.set("cache-control", "no-store");
    return res;
  }

  // 1b. Stripe Webhook (`/api/stripe/webhook` および互換 `/api/webhooks/stripe`): POST + Stripe-Signature 必須（未付与時は 0バイト 404）
  if (path === "/api/webhooks/stripe" || path === "/api/stripe/webhook") {
    if (
      request.method !== "POST" ||
      !request.headers.get("stripe-signature")
    ) {
      return createStealth404Response();
    }
    return NextResponse.next();
  }

  // 1c. 外部連携 API ゲートウェイ (`/api/external/v1/(projects|share-links|sync)`):
  // 全体スイッチON + テナントスイッチON + APIキー一致 + 許可IP一致 を満たさない場合は 0バイト 404
  if (/^\/api\/external\/v1\/(projects|share-links|sync)$/.test(path)) {
    const extTenant = await verifyExternalApiRequest(request);
    if (!extTenant) {
      return createStealth404Response();
    }
    return NextResponse.next();
  }

  // 1d. 法人招待リンク (`/invite/[token]`, `/api/public/invitations/[token]`):
  // 有効・期限内・残り枠ありのトークンのみ許可。無効・期限切れ時は 0バイト 404
  const invitePageMatch = path.match(/^\/invite\/([A-Za-z0-9_-]{12,128})$/);
  const inviteApiMatch = path.match(
    /^\/api\/public\/invitations\/([A-Za-z0-9_-]{12,128})$/
  );
  if (invitePageMatch || inviteApiMatch) {
    if (
      inviteApiMatch &&
      request.method !== "GET" &&
      request.method !== "POST"
    ) {
      return createStealth404Response();
    }
    const invToken = invitePageMatch ? invitePageMatch[1] : inviteApiMatch![1];
    const inv = await validateActiveInvitation(invToken);
    if (!inv) {
      return createStealth404Response();
    }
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
        shareExpiresAt: true,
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
    const modelRes = NextResponse.next();
    modelRes.headers.set("x-robots-tag", "noindex, nofollow, noarchive");
    modelRes.headers.set("cache-control", "no-store");
    return modelRes;
  }

  // 1c-schedule. 工程メモ QR 閲覧専用ビュー (`/v/schedule/[token]`) および公開API (`/api/public/schedule-share/[token]`)
  const schedulePageMatch = path.match(
    /^\/v\/schedule\/([A-Za-z0-9_-]{8,128})$/
  );
  const scheduleApiMatch = path.match(
    /^\/api\/public\/schedule-share\/([A-Za-z0-9_-]{8,128})$/
  );
  if (schedulePageMatch || scheduleApiMatch) {
    if (request.method !== "GET") {
      return createStealth404Response();
    }
    const token = schedulePageMatch ? schedulePageMatch[1] : scheduleApiMatch![1];
    const schedule = await getScheduleByShareToken(token).catch(() => null);
    // 存在しない・削除済み・手動停止は 0バイト 404。有効リンクの期限切れのみ案内画面を通す。
    if (!schedule || schedule.deletedAt || !schedule.shareActive) {
      return createStealth404Response();
    }
    const tenant = await prisma.tenant.findUnique({
      where: { id: schedule.tenantId },
      select: { isActive: true },
    });
    if (!tenant || !tenant.isActive) {
      return createStealth404Response();
    }
    const res = NextResponse.next();
    res.headers.set("x-robots-tag", "noindex, nofollow, noarchive");
    res.headers.set("cache-control", "no-store");
    return res;
  }

  // 2. QR閲覧専用ビュー (`/v/[token]`) および公開共有API (`/api/public/share/[token](/session|/comments(/[id])?|/request-reissue)?`)
  // 存在しないトークン・手動停止・削除済図面・非アクティブワークスペースは proxy 層で直接 0バイト 404 を返す
  const qrPageMatch = path.match(/^\/v\/([A-Za-z0-9_-]{8,128})$/);
  const qrApiMatch = path.match(
    /^\/api\/public\/share\/([A-Za-z0-9_-]{8,128})(\/session|\/request-reissue|\/comments(\/[A-Za-z0-9_-]+)?)?$/
  );
  if (qrPageMatch || qrApiMatch) {
    if (qrApiMatch) {
      const subPath = qrApiMatch[2] || "";
      if (!subPath && request.method !== "POST") {
        return createStealth404Response();
      }
      if (
        (subPath === "/session" || subPath === "/request-reissue") &&
        request.method !== "POST"
      ) {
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
      !share.drawing.tenant.isActive
    ) {
      return createStealth404Response();
    }
    const qrRes = NextResponse.next();
    qrRes.headers.set("x-robots-tag", "noindex, nofollow, noarchive");
    qrRes.headers.set("cache-control", "no-store");
    return qrRes;
  }

  // 2a. 統合再発行依頼API (`/api/public/share-reissue`) はルート側で実在チェック（無効は0バイト404）
  if (path === "/api/public/share-reissue") {
    if (request.method !== "POST") {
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

  // 3. システム管理者ルート（`/sysadmin`, `/sysadmin/login`, `/api/sysadmin/*`）
  // 許可IP制限（ADMIN_ALLOWED_IPS）または承認済み端末 の OR 条件で入口を判定
  // 両方不一致時は 0バイト HTTP 404（Set-Cookie 非付与）、一致時のみ専用ログインおよび専用セッション判定を実施
  if (isSysadminPath(path)) {
    const clientIp = resolveClientIpFromHeaders(request.headers);
    const deviceId = extractProxyDeviceId(request);
    const gate = await evaluateSysadminGate(clientIp, deviceId);
    if (!gate.allowed) {
      logSysadminGuardDenied("proxy", path, "ip_or_device_mismatch", {
        xffCount: countXffEntries(request.headers),
        hasRealIp: Boolean(request.headers.get("x-real-ip")),
        hasDeviceId: Boolean(deviceId),
      });
      return createStealth404Response();
    }

    // ローカル開発専用 sysadmin ログイン API
    if (path === "/api/sysadmin/auth/dev-login") {
      if (!isLocalDevLoginEnabled() || request.method !== "POST") {
        return createStealth404Response();
      }
      return NextResponse.next();
    }

    // 専用ログイン画面および専用認証 API（gate 通過時のみ到達可能）
    if (
      path === SYSADMIN_LOGIN_PATH ||
      path === "/api/sysadmin/auth/google" ||
      path === "/api/sysadmin/auth/logout"
    ) {
      return attachSysadminDeviceCookieIfMissing(request, NextResponse.next());
    }

    // 保護対象: /sysadmin および /api/sysadmin/*（通常ユーザー用 fitcad_session は一切参照しない）
    const sysToken = request.cookies.get(SYSADMIN_SESSION_COOKIE_NAME)?.value;
    const isPage = path === "/sysadmin";

    if (!sysToken) {
      if (isPage) {
        return attachSysadminDeviceCookieIfMissing(
          request,
          NextResponse.redirect(new URL(SYSADMIN_LOGIN_PATH, request.url))
        );
      }
      logSysadminGuardDenied("proxy", path, "no_session");
      return createStealth404Response();
    }

    const sysSession = verifySysadminSessionToken(sysToken);
    if (!sysSession) {
      if (isPage) {
        return attachSysadminDeviceCookieIfMissing(
          request,
          NextResponse.redirect(new URL(SYSADMIN_LOGIN_PATH, request.url))
        );
      }
      logSysadminGuardDenied("proxy", path, "invalid_session");
      return createStealth404Response();
    }

    if (!isAllowedSysadminEmail(sysSession.email)) {
      logSysadminGuardDenied("proxy", path, "email_mismatch");
      return createStealth404Response();
    }

    const isProd =
      process.env.NODE_ENV === "production" || Boolean(process.env.K_SERVICE);
    if (isProd && !sysSession.googleSub) {
      logSysadminGuardDenied("proxy", path, "missing_google_sub");
      return createStealth404Response();
    }

    return attachSysadminDeviceCookieIfMissing(request, NextResponse.next());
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
    const sessionIssuedAt =
      typeof session.iat === "number"
        ? session.iat
        : session.exp - 60 * 60 * 24 * 7;

    const [user, drawing] = await Promise.all([
      prisma.user.findUnique({
        where: { id: session.userId },
        select: {
          id: true,
          isActive: true,
          isSuspended: true,
          tenantId: true,
          tenantRole: true,
          tenant: {
            select: {
              isActive: true,
              planCode: true,
              seatLimit: true,
              quotaMaxDrawings: true,
              featureFlags: true,
            },
          },
          memberships: {
            where: { tenantId: session.tenantId },
            select: {
              role: true,
              status: true,
              tenant: {
                select: {
                  id: true,
                  isActive: true,
                  planCode: true,
                  seatLimit: true,
                  quotaMaxDrawings: true,
                  featureFlags: true,
                },
              },
            },
            take: 1,
          },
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

    if (!user || !user.isActive || user.isSuspended || !drawing) {
      return createStealth404Response();
    }

    const activeMbr = user.memberships[0];
    if (activeMbr) {
      if (activeMbr.status !== "ACTIVE" || !activeMbr.tenant.isActive) {
        return createStealth404Response();
      }
    } else if (session.tenantId !== user.tenantId || !user.tenant.isActive) {
      return createStealth404Response();
    }

    const effectiveTenant = activeMbr ? activeMbr.tenant : user.tenant;
    if (
      isUserSuspendedInTenant(effectiveTenant, user) ||
      isSessionRevokedForUser(effectiveTenant, user.id, sessionIssuedAt)
    ) {
      return createStealth404Response();
    }

    const effectiveTenantId = activeMbr ? activeMbr.tenant.id : user.tenantId;
    const baseTenantRole = activeMbr
      ? mapMembershipRoleToTenantRole(activeMbr.role)
      : user.tenantRole;
    const effectiveAppRole = resolveEffectiveAppRole(effectiveTenant, {
      id: user.id,
      tenantRole: baseTenantRole,
    });
    // 管理専用（admin）は図面・3Dモデルの閲覧権限を一切持たない
    if (effectiveAppRole === "admin") {
      return createStealth404Response();
    }
    const effectiveTenantRole =
      effectiveAppRole === "viewer" ? "CAD_USER" : baseTenantRole;

    if (drawing.tenantId !== effectiveTenantId) {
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
      const access = resolveProjectAccess(drawing.project, {
        id: user.id,
        tenantRole: effectiveTenantRole,
        appRole: effectiveAppRole,
      });
      if (!access.canView) {
        return createStealth404Response();
      }
    }

    return NextResponse.next();
  }

  // 5. 会員エリアルート（`/projects`, `/settings`, `/admin`, `/manual`, 会員API）
  if (isMemberPath(path)) {
    const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    const session = verifySessionToken(token);
    if (!session) {
      return createStealth404Response();
    }
    const sessionIssuedAt =
      typeof session.iat === "number"
        ? session.iat
        : session.exp - 60 * 60 * 24 * 7;

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        isActive: true,
        isSuspended: true,
        tenantId: true,
        tenantRole: true,
        tenant: {
          select: {
            isActive: true,
            tenantType: true,
            planCode: true,
            seatLimit: true,
            quotaMaxDrawings: true,
            featureFlags: true,
          },
        },
        memberships: {
          where: { tenantId: session.tenantId },
          select: {
            role: true,
            status: true,
            tenant: {
              select: {
                isActive: true,
                tenantType: true,
                planCode: true,
                seatLimit: true,
                quotaMaxDrawings: true,
                featureFlags: true,
              },
            },
          },
          take: 1,
        },
      },
    });
    if (!user || !user.isActive || user.isSuspended) {
      return createStealth404Response();
    }
    const activeMbr = user.memberships[0];
    let effectiveTenant = user.tenant;
    let effectiveMbrRole: "OWNER" | "ADMIN" | "MEMBER" = "OWNER";
    let baseTenantRole = user.tenantRole;
    if (activeMbr) {
      if (activeMbr.status !== "ACTIVE" || !activeMbr.tenant.isActive) {
        return createStealth404Response();
      }
      effectiveTenant = activeMbr.tenant;
      effectiveMbrRole = activeMbr.role;
      baseTenantRole = mapMembershipRoleToTenantRole(activeMbr.role);
    } else if (session.tenantId !== user.tenantId || !user.tenant.isActive) {
      return createStealth404Response();
    }

    if (
      isUserSuspendedInTenant(effectiveTenant, user) ||
      isSessionRevokedForUser(effectiveTenant, user.id, sessionIssuedAt)
    ) {
      return createStealth404Response();
    }

    const effectiveAppRole = resolveEffectiveAppRole(effectiveTenant, {
      id: user.id,
      tenantRole: baseTenantRole,
    });

    // 管理専用（admin）は図面・3Dモデル・工程メモ・タスクへのアクセス不可（0バイト 404）
    const isDrawingOrModelPath =
      path === "/projects" ||
      path === "/clash-check" ||
      path === "/tasks" ||
      path.startsWith("/schedules/") ||
      path.startsWith("/api/projects") ||
      path.startsWith("/api/folders") ||
      path.startsWith("/api/drawings") ||
      path.startsWith("/api/models") ||
      path.startsWith("/api/schedules") ||
      path === "/api/tasks" ||
      path.startsWith("/api/sync/") ||
      path.startsWith("/api/share/");
    if (effectiveAppRole === "admin" && isDrawingOrModelPath) {
      return createStealth404Response();
    }

    // 共有管理（`/shares`, `/api/shares*`）は Team 以上のプランで許可
    if (path === "/shares" || path.startsWith("/api/shares")) {
      const ent = resolveEffectivePlanEntitlements(effectiveTenant);
      if (!ent.shareManagementAllowed) {
        return createStealth404Response();
      }
    }

    // 管理画面（`/admin`, `/api/admin/*`）は admin ロール、または OWNER / ADMIN のみ許可
    if (
      path === "/admin" ||
      path.startsWith("/api/admin/")
    ) {
      if (
        effectiveAppRole !== "admin" &&
        effectiveMbrRole !== "OWNER" &&
        effectiveMbrRole !== "ADMIN"
      ) {
        return createStealth404Response();
      }
    }

    return NextResponse.next();
  }

  // 6. その他の未定義パス（未知のURLすべて）は 0バイト HTTP 404
  return createStealth404Response();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
