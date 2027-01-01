import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";

export const ANALYTICS_CONFIG_ID = "analytics_config_v1";
const GA4_ID_REGEX = /^G-[A-Z0-9]{4,20}$/;

export interface Ga4Config {
  ga4Enabled: boolean;
  ga4MeasurementId: string;
  updatedAt: string | null;
}

export interface AnalyticsDailyPoint {
  dateKey: string;
  pv: number;
  uu: number;
  publicPv: number;
  appPv: number;
}

export interface AnalyticsRankingRow {
  key: string;
  label: string;
  scope?: string;
  pv: number;
  uu: number;
}

export interface AnalyticsSummaryPayload {
  days: 7 | 30 | 90;
  totalPv: number;
  publicPv: number;
  appPv: number;
  uniqueUsers: number;
  loggedInUu: number;
  activeUserCount: number;
  totalRegisteredUsers: number;
  activeRatePct: number;
  loginRatePct: number;
  dailySeries: AnalyticsDailyPoint[];
  topPages: AnalyticsRankingRow[];
  topActions: AnalyticsRankingRow[];
}

export function normalizeGa4MeasurementId(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().toUpperCase().slice(0, 32);
}

export function isValidGa4MeasurementId(id: string): boolean {
  return GA4_ID_REGEX.test(id);
}

export function normalizeAnalyticsDays(raw: unknown): 7 | 30 | 90 {
  const num = Number(raw);
  if (num === 7) return 7;
  if (num === 90) return 90;
  return 30;
}

export function normalizeTrackedPath(rawPath: string): string {
  const clean = (rawPath || "/").split("?")[0].split("#")[0].trim() || "/";
  const trimmed = clean.length > 1 && clean.endsWith("/") ? clean.slice(0, -1) : clean;
  if (/^\/editor\/[^/]+$/.test(trimmed)) return "/editor/[id]";
  if (/^\/v\/model\/[^/]+$/.test(trimmed)) return "/v/model/[token]";
  if (/^\/v\/[^/]+$/.test(trimmed)) return "/v/[token]";
  if (/^\/inquiry\/[^/]+$/.test(trimmed)) return "/inquiry/[token]";
  if (/^\/invite\/[^/]+$/.test(trimmed)) return "/invite/[token]";
  return trimmed.slice(0, 120);
}

const PAGE_LABELS: Record<string, string> = {
  "/": "トップページ（LP）",
  "/pricing": "料金プラン",
  "/faq": "よくある質問",
  "/contact": "お問い合わせ",
  "/legal": "特定商取引法に基づく表記",
  "/terms": "利用規約",
  "/privacy": "プライバシーポリシー",
  "/login": "ログイン画面",
  "/projects": "図面と3Dモデル一覧",
  "/editor/[id]": "2D CADエディタ",
  "/clash-check": "3Dモデルと干渉チェック",
  "/tasks": "タスク管理",
  "/admin": "法人管理画面",
  "/settings": "設定",
  "/device-settings": "端末設定",
  "/manual": "操作マニュアル",
  "/v/[token]": "QR図面共有ビューア",
  "/v/model/[token]": "QR3Dモデル共有ビューア",
  "/inquiry/[token]": "問い合わせスレッド",
};

const ACTION_LABELS: Record<string, string> = {
  page_view: "画面閲覧",
  login: "ログイン",
  feature_use: "機能操作",
  contact_submit: "問い合わせ送信",
};

export async function readGa4Config(): Promise<Ga4Config> {
  try {
    const row = await prisma.systemConfig.findUnique({
      where: { id: ANALYTICS_CONFIG_ID },
      select: { legalNoticeJson: true, updatedAt: true },
    });
    const json = row?.legalNoticeJson;
    if (json && typeof json === "object" && !Array.isArray(json)) {
      const obj = json as Record<string, unknown>;
      const id = normalizeGa4MeasurementId(obj.ga4MeasurementId);
      const enabled = obj.ga4Enabled === true && isValidGa4MeasurementId(id);
      return {
        ga4Enabled: enabled,
        ga4MeasurementId: id,
        updatedAt:
          typeof obj.updatedAt === "string"
            ? obj.updatedAt
            : row?.updatedAt
              ? row.updatedAt.toISOString()
              : null,
      };
    }
  } catch {
    // fallback default
  }
  return {
    ga4Enabled: false,
    ga4MeasurementId: "",
    updatedAt: null,
  };
}

export async function writeGa4Config(input: {
  ga4Enabled: boolean;
  ga4MeasurementId: string;
}): Promise<Ga4Config> {
  const cleanId = normalizeGa4MeasurementId(input.ga4MeasurementId);
  const nowIso = new Date().toISOString();
  const payload: Ga4Config = {
    ga4Enabled: Boolean(input.ga4Enabled) && isValidGa4MeasurementId(cleanId),
    ga4MeasurementId: cleanId,
    updatedAt: nowIso,
  };

  await prisma.systemConfig.upsert({
    where: { id: ANALYTICS_CONFIG_ID },
    create: {
      id: ANALYTICS_CONFIG_ID,
      appCode: (process.env.FITCAD_APP_CODE || "24").slice(0, 2).padStart(2, "0"),
      defaultLanguage: "ja",
      legalNoticeJson: payload as unknown as object,
    },
    update: {
      legalNoticeJson: payload as unknown as object,
    },
  });

  return payload;
}

let ensuredAnalyticsTablePromise: Promise<void> | null = null;

export async function ensureAnalyticsTable(): Promise<void> {
  if (!ensuredAnalyticsTablePromise) {
    ensuredAnalyticsTablePromise = (async () => {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "AnalyticsEvent" (
          "id" TEXT NOT NULL,
          "userId" TEXT,
          "sessionId" TEXT NOT NULL,
          "scope" TEXT NOT NULL DEFAULT 'public',
          "path" TEXT NOT NULL,
          "action" TEXT NOT NULL DEFAULT 'page_view',
          "metadataJson" JSONB,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "AnalyticsEvent_pkey" PRIMARY KEY ("id")
        );
      `);
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS "AnalyticsEvent_createdAt_idx" ON "AnalyticsEvent"("createdAt");`
      );
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS "AnalyticsEvent_path_createdAt_idx" ON "AnalyticsEvent"("path", "createdAt");`
      );
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS "AnalyticsEvent_userId_createdAt_idx" ON "AnalyticsEvent"("userId", "createdAt");`
      );
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS "AnalyticsEvent_sessionId_createdAt_idx" ON "AnalyticsEvent"("sessionId", "createdAt");`
      );
    })().catch((err) => {
      ensuredAnalyticsTablePromise = null;
      throw err;
    });
  }
  await ensuredAnalyticsTablePromise;
}

export async function recordAnalyticsEvent(params: {
  userId?: string | null;
  sessionId: string;
  scope: "public" | "app";
  path: string;
  action?: string;
  metadata?: Record<string, unknown> | null;
}): Promise<void> {
  await ensureAnalyticsTable();
  const safePath = normalizeTrackedPath(params.path);
  if (safePath.startsWith("/sysadmin") || safePath.startsWith("/api/")) {
    return;
  }
  const safeSession = (params.sessionId || "").trim().slice(0, 80) || crypto.randomUUID();
  const safeAction = (params.action || "page_view").trim().slice(0, 60) || "page_view";
  const safeScope = params.scope === "app" ? "app" : "public";
  const safeUserId = params.userId ? String(params.userId).slice(0, 80) : null;

  await prisma.analyticsEvent.create({
    data: {
      userId: safeUserId,
      sessionId: safeSession,
      scope: safeScope,
      path: safePath,
      action: safeAction,
      metadataJson: params.metadata ? (params.metadata as object) : undefined,
    },
  });
}

function getJstDateKey(date: Date): string {
  const jst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const y = jst.getUTCFullYear();
  const m = String(jst.getUTCMonth() + 1).padStart(2, "0");
  const d = String(jst.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function buildJstDateRange(days: number): string[] {
  const nowMs = Date.now() + 9 * 60 * 60 * 1000;
  const keys: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const dt = new Date(nowMs - i * 86400000);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dt.getUTCDate()).padStart(2, "0");
    keys.push(`${y}-${m}-${d}`);
  }
  return keys;
}

export async function getAnalyticsSummary(
  days: 7 | 30 | 90
): Promise<AnalyticsSummaryPayload> {
  await ensureAnalyticsTable();
  const dateKeys = buildJstDateRange(days);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const [events, totalRegisteredUsers] = await Promise.all([
    prisma.analyticsEvent.findMany({
      where: { createdAt: { gte: since } },
      select: {
        userId: true,
        sessionId: true,
        scope: true,
        path: true,
        action: true,
        createdAt: true,
      },
      orderBy: { createdAt: "asc" },
      take: 50000,
    }),
    prisma.user.count({
      where: { isSuspended: false },
    }),
  ]);

  const dailyMap = new Map<
    string,
    { pv: number; publicPv: number; appPv: number; visitors: Set<string> }
  >();
  for (const key of dateKeys) {
    dailyMap.set(key, { pv: 0, publicPv: 0, appPv: 0, visitors: new Set() });
  }

  const allVisitors = new Set<string>();
  const loggedInUsers = new Set<string>();
  const pageStats = new Map<
    string,
    { scope: string; pv: number; visitors: Set<string> }
  >();
  const actionStats = new Map<string, { count: number; visitors: Set<string> }>();

  let totalPv = 0;
  let publicPv = 0;
  let appPv = 0;

  for (const ev of events) {
    const actor = ev.userId ? `u:${ev.userId}` : `s:${ev.sessionId}`;
    allVisitors.add(actor);
    if (ev.userId) loggedInUsers.add(ev.userId);

    const aEntry = actionStats.get(ev.action) || { count: 0, visitors: new Set() };
    aEntry.count += 1;
    aEntry.visitors.add(actor);
    actionStats.set(ev.action, aEntry);

    if (ev.action === "page_view") {
      totalPv += 1;
      if (ev.scope === "app") appPv += 1;
      else publicPv += 1;

      const dKey = getJstDateKey(ev.createdAt);
      const bucket = dailyMap.get(dKey);
      if (bucket) {
        bucket.pv += 1;
        if (ev.scope === "app") bucket.appPv += 1;
        else bucket.publicPv += 1;
        bucket.visitors.add(actor);
      }

      const pEntry = pageStats.get(ev.path) || {
        scope: ev.scope,
        pv: 0,
        visitors: new Set(),
      };
      pEntry.pv += 1;
      pEntry.visitors.add(actor);
      pageStats.set(ev.path, pEntry);
    }
  }

  const dailySeries: AnalyticsDailyPoint[] = dateKeys.map((dateKey) => {
    const b = dailyMap.get(dateKey)!;
    return {
      dateKey,
      pv: b.pv,
      uu: b.visitors.size,
      publicPv: b.publicPv,
      appPv: b.appPv,
    };
  });

  const topPages: AnalyticsRankingRow[] = Array.from(pageStats.entries())
    .map(([path, stat]) => ({
      key: path,
      label: PAGE_LABELS[path] || path,
      scope: stat.scope,
      pv: stat.pv,
      uu: stat.visitors.size,
    }))
    .sort((a, b) => b.pv - a.pv || b.uu - a.uu)
    .slice(0, 15);

  const topActions: AnalyticsRankingRow[] = Array.from(actionStats.entries())
    .map(([action, stat]) => ({
      key: action,
      label: ACTION_LABELS[action] || action,
      pv: stat.count,
      uu: stat.visitors.size,
    }))
    .sort((a, b) => b.pv - a.pv || b.uu - a.uu)
    .slice(0, 10);

  const uniqueUsers = allVisitors.size;
  const loggedInUu = loggedInUsers.size;
  const activeRatePct =
    totalRegisteredUsers > 0
      ? Math.min(100, Math.round((loggedInUu / totalRegisteredUsers) * 1000) / 10)
      : 0;
  const loginRatePct =
    uniqueUsers > 0
      ? Math.min(100, Math.round((loggedInUu / uniqueUsers) * 1000) / 10)
      : 0;

  return {
    days,
    totalPv,
    publicPv,
    appPv,
    uniqueUsers,
    loggedInUu,
    activeUserCount: loggedInUu,
    totalRegisteredUsers,
    activeRatePct,
    loginRatePct,
    dailySeries,
    topPages,
    topActions,
  };
}
