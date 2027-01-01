import type { TenantAuditLogEntry } from "@/lib/plan-entitlements";

export type AuditLogCategory = "all" | "auth" | "members" | "files" | "security";

export function classifyAuditLogCategory(action: string): Exclude<AuditLogCategory, "all"> {
  const upper = action.toUpperCase();
  if (upper.includes("FORCE_LOGOUT") || upper.includes("SUSPEND")) {
    return "security";
  }
  if (upper.startsWith("AUTH_") || upper.includes("LOGIN") || upper.includes("LOGOUT")) {
    return "auth";
  }
  if (upper.includes("MEMBER") || upper.includes("ROLE") || upper.includes("USER_")) {
    return "members";
  }
  return "files";
}

export function filterAuditLogs(
  logs: TenantAuditLogEntry[],
  opts: {
    retentionDays?: number;
    category?: AuditLogCategory;
    query?: string;
    now?: Date;
  }
): TenantAuditLogEntry[] {
  const nowMs = (opts.now || new Date()).getTime();
  const cutoffMs =
    typeof opts.retentionDays === "number" && opts.retentionDays > 0
      ? nowMs - opts.retentionDays * 24 * 60 * 60 * 1000
      : null;
  const cat = opts.category || "all";
  const q = (opts.query || "").trim().toLowerCase();

  return logs.filter((entry) => {
    if (cutoffMs !== null) {
      const ts = new Date(entry.timestamp).getTime();
      if (!Number.isNaN(ts) && ts < cutoffMs) return false;
    }
    if (cat !== "all" && classifyAuditLogCategory(entry.action) !== cat) {
      return false;
    }
    if (q) {
      const hay = `${entry.action} ${entry.actorName} ${entry.actorEmail} ${entry.summary}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function escapeCsvCell(value: string): string {
  const normalized = value.replace(/\r?\n/g, " ");
  if (/[",]/.test(normalized)) {
    return `"${normalized.replace(/"/g, '""')}"`;
  }
  return normalized;
}

export function formatAuditLogsCsv(logs: TenantAuditLogEntry[]): string {
  const header = ["日時", "操作者名", "操作者メール", "操作種別", "対象種別", "対象ID", "内容"];
  const rows = logs.map((l) => [
    escapeCsvCell(l.timestamp),
    escapeCsvCell(l.actorName || ""),
    escapeCsvCell(l.actorEmail || ""),
    escapeCsvCell(l.action || ""),
    escapeCsvCell(l.targetType || ""),
    escapeCsvCell(l.targetId || ""),
    escapeCsvCell(l.summary || ""),
  ]);
  return `\uFEFF${[header.join(","), ...rows.map((r) => r.join(","))].join("\r\n")}`;
}
