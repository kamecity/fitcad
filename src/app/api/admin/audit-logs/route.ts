import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  filterAuditLogs,
  formatAuditLogsCsv,
  type AuditLogCategory,
} from "@/lib/audit-log-export";

function parseCategory(raw: string | null): AuditLogCategory {
  if (
    raw === "auth" ||
    raw === "members" ||
    raw === "files" ||
    raw === "security"
  ) {
    return raw;
  }
  return "all";
}

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();
  if (
    ctx.appRole !== "admin" &&
    ctx.membershipRole !== "OWNER" &&
    ctx.membershipRole !== "ADMIN"
  ) {
    return createStealth404Response();
  }

  if (!ctx.planEntitlements.auditLogAllowed) {
    return NextResponse.json(
      {
        error: "監査ログ機能はプロプランでご利用いただけます。",
        code: "PLAN_AUDIT_LOG_RESTRICTED",
      },
      { status: 403 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const format = (sp.get("format") || "json").toLowerCase();
  const download = sp.get("download") === "1";
  const category = parseCategory(sp.get("category"));
  const query = sp.get("q") || "";
  const retentionDays = ctx.planEntitlements.auditLogRetentionDays || 365;

  const filtered = filterAuditLogs(ctx.planEntitlements.config.auditLogs, {
    retentionDays,
    category,
    query,
  });

  if (format === "csv") {
    if (!ctx.planEntitlements.auditLogExportAllowed) {
      return NextResponse.json(
        { error: "監査ログのCSV出力はPro以上のプランで利用できます。" },
        { status: 403 }
      );
    }
    const csv = formatAuditLogsCsv(filtered);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="fitcad-audit-logs-${new Date().toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (download && format === "json") {
    if (!ctx.planEntitlements.auditLogExportAllowed) {
      return NextResponse.json(
        { error: "監査ログのJSON出力はPro以上のプランで利用できます。" },
        { status: 403 }
      );
    }
    return new NextResponse(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          tenantCode: ctx.tenant.tenantCode,
          retentionDays,
          count: filtered.length,
          logs: filtered,
        },
        null,
        2
      ),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="fitcad-audit-logs-${new Date().toISOString().slice(0, 10)}.json"`,
          "Cache-Control": "no-store",
        },
      }
    );
  }

  return NextResponse.json({
    ok: true,
    logs: filtered,
    totalCount: filtered.length,
    retentionDays,
    exportAllowed: ctx.planEntitlements.auditLogExportAllowed,
  });
}
