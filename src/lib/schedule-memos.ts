import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";

export const SCHEDULE_MEMOS_CONFIG_ID = "schedule_memos_v1";

export type ScheduleBarColor = "blue" | "emerald" | "amber" | "rose" | "slate";

export const SCHEDULE_BAR_COLORS: {
  id: ScheduleBarColor;
  label: string;
  barClass: string;
  swatchClass: string;
  hex: string;
}[] = [
  {
    id: "blue",
    label: "ブルー",
    barClass: "bg-blue-600 border-blue-700 text-white",
    swatchClass: "bg-blue-600",
    hex: "#2563eb",
  },
  {
    id: "emerald",
    label: "グリーン",
    barClass: "bg-emerald-600 border-emerald-700 text-white",
    swatchClass: "bg-emerald-600",
    hex: "#059669",
  },
  {
    id: "amber",
    label: "アンバー",
    barClass: "bg-amber-500 border-amber-600 text-slate-950",
    swatchClass: "bg-amber-500",
    hex: "#f59e0b",
  },
  {
    id: "rose",
    label: "ローズ",
    barClass: "bg-rose-600 border-rose-700 text-white",
    swatchClass: "bg-rose-600",
    hex: "#e11d48",
  },
  {
    id: "slate",
    label: "グレー",
    barClass: "bg-slate-600 border-slate-700 text-white",
    swatchClass: "bg-slate-600",
    hex: "#475569",
  },
];

export function getScheduleBarColorMeta(color?: string | null) {
  return (
    SCHEDULE_BAR_COLORS.find((c) => c.id === color) ?? SCHEDULE_BAR_COLORS[0]
  );
}

export interface ScheduleMemoRow {
  id: string;
  title: string;
  startDate: string; // "" or YYYY-MM-DD
  endDate: string; // "" or YYYY-MM-DD
  color: ScheduleBarColor;
}

export interface ScheduleMemoRecord {
  id: string;
  tenantId: string;
  projectId: string | null;
  folderId: string | null;
  title: string;
  authorName: string;
  createdByUserId: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  notes: string;
  rows: ScheduleMemoRow[];
  shareToken: string | null;
  shareActive: boolean;
  shareExpiresAt: string | null;
  shareGuestExpiresAt?: string | null;
  shareDisableDownload?: boolean;
  shareDisableCopy?: boolean;
  shareDisableReshare?: boolean;
  shareReissueRequestedAt?: string | null;
  shareReissueRequestCount?: number;
  sharedViewerUserIds?: string[];
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

interface ScheduleMemoRegistry {
  byId: Record<string, ScheduleMemoRecord>;
  idByShareToken: Record<string, string>;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = value.match(DATE_RE);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === mo - 1 &&
    dt.getUTCDate() === d
  );
}

export function parseIsoDateToUtcMs(dateStr: string): number {
  const m = dateStr.match(DATE_RE);
  if (!m) return Number.NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function formatUtcMsToIsoDate(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function diffDaysInclusive(startDate: string, endDate: string): number {
  const a = parseIsoDateToUtcMs(startDate);
  const b = parseIsoDateToUtcMs(endDate);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / MS_PER_DAY) + 1;
}

export function addDaysToIsoDate(dateStr: string, deltaDays: number): string {
  const ms = parseIsoDateToUtcMs(dateStr);
  if (Number.isNaN(ms)) return dateStr;
  return formatUtcMsToIsoDate(ms + Math.round(deltaDays) * MS_PER_DAY);
}

export function getTodayJstIsoDate(now = new Date()): string {
  const jstMs = now.getTime() + 9 * 60 * 60 * 1000;
  return formatUtcMsToIsoDate(jstMs);
}

export function listDateRangeDays(startDate: string, endDate: string): string[] {
  const startMs = parseIsoDateToUtcMs(startDate);
  const endMs = parseIsoDateToUtcMs(endDate);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return [];
  }
  const days = Math.min(366, Math.round((endMs - startMs) / MS_PER_DAY) + 1);
  const out: string[] = [];
  for (let i = 0; i < days; i++) {
    out.push(formatUtcMsToIsoDate(startMs + i * MS_PER_DAY));
  }
  return out;
}

export function getDayOfWeekUtc(dateStr: string): number {
  const ms = parseIsoDateToUtcMs(dateStr);
  if (Number.isNaN(ms)) return 1;
  return new Date(ms).getUTCDay();
}

export function moveBarByDays(
  row: { startDate: string; endDate: string },
  deltaDays: number
): { startDate: string; endDate: string } {
  if (!isValidIsoDate(row.startDate) || !isValidIsoDate(row.endDate)) {
    return { startDate: row.startDate, endDate: row.endDate };
  }
  const d = Math.round(deltaDays);
  return {
    startDate: addDaysToIsoDate(row.startDate, d),
    endDate: addDaysToIsoDate(row.endDate, d),
  };
}

export function resizeBarByDays(
  row: { startDate: string; endDate: string },
  edge: "left" | "right",
  deltaDays: number
): { startDate: string; endDate: string } {
  if (!isValidIsoDate(row.startDate) || !isValidIsoDate(row.endDate)) {
    return { startDate: row.startDate, endDate: row.endDate };
  }
  const d = Math.round(deltaDays);
  if (edge === "left") {
    const nextStart = addDaysToIsoDate(row.startDate, d);
    return parseIsoDateToUtcMs(nextStart) <= parseIsoDateToUtcMs(row.endDate)
      ? { startDate: nextStart, endDate: row.endDate }
      : { startDate: row.endDate, endDate: row.endDate };
  }
  const nextEnd = addDaysToIsoDate(row.endDate, d);
  return parseIsoDateToUtcMs(nextEnd) >= parseIsoDateToUtcMs(row.startDate)
    ? { startDate: row.startDate, endDate: nextEnd }
    : { startDate: row.startDate, endDate: row.startDate };
}

export function computeBarGeometry(
  row: { startDate: string; endDate: string },
  rangeStart: string,
  rangeEnd: string
): { startIndex: number; spanDays: number; clippedLeft: boolean; clippedRight: boolean } | null {
  if (
    !isValidIsoDate(row.startDate) ||
    !isValidIsoDate(row.endDate) ||
    !isValidIsoDate(rangeStart) ||
    !isValidIsoDate(rangeEnd)
  ) {
    return null;
  }
  const rStart = parseIsoDateToUtcMs(rangeStart);
  const rEnd = parseIsoDateToUtcMs(rangeEnd);
  const bStart = parseIsoDateToUtcMs(row.startDate);
  const bEnd = parseIsoDateToUtcMs(row.endDate);
  if (rEnd < rStart || bEnd < bStart) return null;
  if (bEnd < rStart || bStart > rEnd) return null;

  const visStart = Math.max(rStart, bStart);
  const visEnd = Math.min(rEnd, bEnd);
  return {
    startIndex: Math.round((visStart - rStart) / MS_PER_DAY),
    spanDays: Math.round((visEnd - visStart) / MS_PER_DAY) + 1,
    clippedLeft: bStart < rStart,
    clippedRight: bEnd > rEnd,
  };
}

export function normalizeScheduleBarColor(val: unknown): ScheduleBarColor {
  if (
    val === "blue" ||
    val === "emerald" ||
    val === "amber" ||
    val === "rose" ||
    val === "slate"
  ) {
    return val;
  }
  return "blue";
}

export function sanitizeScheduleRows(raw: unknown): ScheduleMemoRow[] {
  if (!Array.isArray(raw)) return [];
  const out: ScheduleMemoRow[] = [];
  for (const item of raw.slice(0, 200)) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const id =
      typeof obj.id === "string" && obj.id.trim()
        ? obj.id.trim().slice(0, 80)
        : `row-${crypto.randomBytes(6).toString("hex")}`;
    const title =
      typeof obj.title === "string" ? obj.title.slice(0, 120) : "";
    let startDate = isValidIsoDate(obj.startDate) ? obj.startDate : "";
    let endDate = isValidIsoDate(obj.endDate) ? obj.endDate : "";
    if (startDate && !endDate) endDate = startDate;
    if (!startDate && endDate) startDate = endDate;
    if (
      startDate &&
      endDate &&
      parseIsoDateToUtcMs(endDate) < parseIsoDateToUtcMs(startDate)
    ) {
      endDate = startDate;
    }
    out.push({
      id,
      title,
      startDate,
      endDate,
      color: normalizeScheduleBarColor(obj.color),
    });
  }
  return out;
}

export function sanitizeScheduleForPublicView(record: ScheduleMemoRecord) {
  return {
    id: record.id,
    title: record.title,
    authorName: record.authorName,
    startDate: record.startDate,
    endDate: record.endDate,
    notes: record.notes,
    rows: record.rows,
    shareExpiresAt: record.shareExpiresAt,
    shareGuestExpiresAt: record.shareGuestExpiresAt ?? null,
    shareDisableDownload: Boolean(record.shareDisableDownload),
    shareDisableCopy: Boolean(record.shareDisableCopy),
    shareDisableReshare: Boolean(record.shareDisableReshare),
    updatedAt: record.updatedAt,
  };
}

export function isScheduleShareValid(
  record: ScheduleMemoRecord | null | undefined,
  now = new Date()
): boolean {
  if (!record || record.deletedAt || !record.shareActive || !record.shareToken) {
    return false;
  }
  if (
    record.shareExpiresAt &&
    new Date(record.shareExpiresAt).getTime() < now.getTime()
  ) {
    return false;
  }
  return true;
}

export function isScheduleShareLinkActive(
  record: ScheduleMemoRecord | null | undefined
): boolean {
  return Boolean(record && !record.deletedAt && record.shareActive && record.shareToken);
}

export async function readScheduleMemoRegistry(): Promise<ScheduleMemoRegistry> {
  const row = await prisma.systemConfig.findUnique({
    where: { id: SCHEDULE_MEMOS_CONFIG_ID },
    select: { legalNoticeJson: true },
  });
  const raw =
    row?.legalNoticeJson &&
    typeof row.legalNoticeJson === "object" &&
    !Array.isArray(row.legalNoticeJson)
      ? (row.legalNoticeJson as Partial<ScheduleMemoRegistry>)
      : {};
  const byId: Record<string, ScheduleMemoRecord> =
    raw.byId && typeof raw.byId === "object" && !Array.isArray(raw.byId)
      ? (raw.byId as Record<string, ScheduleMemoRecord>)
      : {};
  const idByShareToken: Record<string, string> =
    raw.idByShareToken &&
    typeof raw.idByShareToken === "object" &&
    !Array.isArray(raw.idByShareToken)
      ? (raw.idByShareToken as Record<string, string>)
      : {};
  return { byId, idByShareToken };
}

export async function writeScheduleMemoRegistry(
  registry: ScheduleMemoRegistry
): Promise<void> {
  await prisma.systemConfig.upsert({
    where: { id: SCHEDULE_MEMOS_CONFIG_ID },
    create: {
      id: SCHEDULE_MEMOS_CONFIG_ID,
      appCode: (process.env.FITCAD_APP_CODE || "24").slice(0, 2).padStart(2, "0"),
      defaultLanguage: "ja",
      legalNoticeJson: registry as unknown as object,
    },
    update: {
      legalNoticeJson: registry as unknown as object,
    },
  });
}

export async function listSchedulesForTenant(
  tenantId: string
): Promise<ScheduleMemoRecord[]> {
  const reg = await readScheduleMemoRegistry();
  return Object.values(reg.byId)
    .filter((s) => s && s.tenantId === tenantId && !s.deletedAt)
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

export async function getScheduleByIdForTenant(
  tenantId: string,
  scheduleId: string
): Promise<ScheduleMemoRecord | null> {
  const reg = await readScheduleMemoRegistry();
  const item = reg.byId[scheduleId];
  if (!item || item.tenantId !== tenantId || item.deletedAt) return null;
  return item;
}

export async function getScheduleByShareToken(
  token: string
): Promise<ScheduleMemoRecord | null> {
  const reg = await readScheduleMemoRegistry();
  const id = reg.idByShareToken[token];
  if (!id) return null;
  const item = reg.byId[id];
  if (!item || item.deletedAt || item.shareToken !== token) return null;
  return item;
}

export async function createScheduleMemo(input: {
  tenantId: string;
  projectId: string | null;
  folderId: string | null;
  title?: string;
  authorName: string;
  createdByUserId: string;
  startDate?: string;
  endDate?: string;
  notes?: string;
  rows?: unknown;
}): Promise<ScheduleMemoRecord> {
  const reg = await readScheduleMemoRegistry();
  const nowIso = new Date().toISOString();
  const defaultStart = getTodayJstIsoDate();
  const startDate = isValidIsoDate(input.startDate)
    ? input.startDate
    : defaultStart;
  const rawEnd = isValidIsoDate(input.endDate)
    ? input.endDate
    : addDaysToIsoDate(startDate, 29);
  const endDate =
    parseIsoDateToUtcMs(rawEnd) < parseIsoDateToUtcMs(startDate)
      ? startDate
      : rawEnd;

  const id = `sch_${crypto.randomBytes(10).toString("base64url")}`;
  const initialRows =
    input.rows !== undefined
      ? sanitizeScheduleRows(input.rows)
      : [
          {
            id: `row-${crypto.randomBytes(4).toString("hex")}`,
            title: "仮設段取り",
            startDate,
            endDate: addDaysToIsoDate(startDate, 3),
            color: "blue" as ScheduleBarColor,
          },
          {
            id: `row-${crypto.randomBytes(4).toString("hex")}`,
            title: "",
            startDate: "",
            endDate: "",
            color: "emerald" as ScheduleBarColor,
          },
        ];

  const record: ScheduleMemoRecord = {
    id,
    tenantId: input.tenantId,
    projectId: input.projectId,
    folderId: input.folderId,
    title: (input.title || "新規工程メモ").trim().slice(0, 120) || "新規工程メモ",
    authorName: input.authorName.trim().slice(0, 80),
    createdByUserId: input.createdByUserId,
    startDate,
    endDate,
    notes: typeof input.notes === "string" ? input.notes.slice(0, 10000) : "",
    rows: initialRows,
    shareToken: null,
    shareActive: false,
    shareExpiresAt: null,
    shareGuestExpiresAt: null,
    shareDisableDownload: false,
    shareDisableCopy: false,
    shareDisableReshare: false,
    shareReissueRequestedAt: null,
    shareReissueRequestCount: 0,
    sharedViewerUserIds: [],
    createdAt: nowIso,
    updatedAt: nowIso,
    deletedAt: null,
  };

  reg.byId[id] = record;
  await writeScheduleMemoRegistry(reg);
  return record;
}

export async function updateScheduleMemo(
  tenantId: string,
  scheduleId: string,
  patch: Partial<{
    title: string;
    projectId: string | null;
    folderId: string | null;
    startDate: string;
    endDate: string;
    notes: string;
    rows: unknown;
    shareToken: string | null;
    shareActive: boolean;
    shareExpiresAt: string | null;
    shareGuestExpiresAt: string | null;
    shareDisableDownload: boolean;
    shareDisableCopy: boolean;
    shareDisableReshare: boolean;
    shareReissueRequestedAt: string | null;
    shareReissueRequestCount: number;
    sharedViewerUserIds: string[];
    deletedAt: string | null;
  }>
): Promise<ScheduleMemoRecord | null> {
  const reg = await readScheduleMemoRegistry();
  const current = reg.byId[scheduleId];
  if (!current || current.tenantId !== tenantId || current.deletedAt) {
    return null;
  }

  const nextStart =
    patch.startDate !== undefined && isValidIsoDate(patch.startDate)
      ? patch.startDate
      : current.startDate;
  const candidateEnd =
    patch.endDate !== undefined && isValidIsoDate(patch.endDate)
      ? patch.endDate
      : current.endDate;
  const nextEnd =
    parseIsoDateToUtcMs(candidateEnd) < parseIsoDateToUtcMs(nextStart)
      ? nextStart
      : candidateEnd;

  if (
    patch.shareToken !== undefined &&
    current.shareToken &&
    current.shareToken !== patch.shareToken
  ) {
    delete reg.idByShareToken[current.shareToken];
  }
  const nextToken =
    patch.shareToken !== undefined ? patch.shareToken : current.shareToken;
  if (nextToken) {
    reg.idByShareToken[nextToken] = scheduleId;
  }

  const updated: ScheduleMemoRecord = {
    ...current,
    title:
      patch.title !== undefined
        ? patch.title.trim().slice(0, 120) || "新規工程メモ"
        : current.title,
    projectId:
      patch.projectId !== undefined ? patch.projectId : current.projectId,
    folderId: patch.folderId !== undefined ? patch.folderId : current.folderId,
    startDate: nextStart,
    endDate: nextEnd,
    notes:
      patch.notes !== undefined
        ? String(patch.notes).slice(0, 10000)
        : current.notes,
    rows:
      patch.rows !== undefined
        ? sanitizeScheduleRows(patch.rows)
        : current.rows,
    shareToken: nextToken,
    shareActive:
      patch.shareActive !== undefined ? patch.shareActive : current.shareActive,
    shareExpiresAt:
      patch.shareExpiresAt !== undefined
        ? patch.shareExpiresAt
        : current.shareExpiresAt,
    shareGuestExpiresAt:
      patch.shareGuestExpiresAt !== undefined
        ? patch.shareGuestExpiresAt
        : (current.shareGuestExpiresAt ?? null),
    shareDisableDownload:
      patch.shareDisableDownload !== undefined
        ? patch.shareDisableDownload
        : Boolean(current.shareDisableDownload),
    shareDisableCopy:
      patch.shareDisableCopy !== undefined
        ? patch.shareDisableCopy
        : Boolean(current.shareDisableCopy),
    shareDisableReshare:
      patch.shareDisableReshare !== undefined
        ? patch.shareDisableReshare
        : Boolean(current.shareDisableReshare),
    shareReissueRequestedAt:
      patch.shareReissueRequestedAt !== undefined
        ? patch.shareReissueRequestedAt
        : (current.shareReissueRequestedAt ?? null),
    shareReissueRequestCount:
      patch.shareReissueRequestCount !== undefined
        ? patch.shareReissueRequestCount
        : (current.shareReissueRequestCount ?? 0),
    sharedViewerUserIds:
      patch.sharedViewerUserIds !== undefined
        ? patch.sharedViewerUserIds
        : (current.sharedViewerUserIds ?? []),
    deletedAt:
      patch.deletedAt !== undefined ? patch.deletedAt : current.deletedAt,
    updatedAt: new Date().toISOString(),
  };

  if (updated.deletedAt && updated.shareToken) {
    updated.shareActive = false;
  }

  reg.byId[scheduleId] = updated;
  await writeScheduleMemoRegistry(reg);
  return updated;
}

export function generateScheduleShareToken(): string {
  return crypto.randomBytes(18).toString("base64url");
}
