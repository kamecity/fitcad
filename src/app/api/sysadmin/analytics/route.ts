import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  getAnalyticsSummary,
  isValidGa4MeasurementId,
  normalizeAnalyticsDays,
  normalizeGa4MeasurementId,
  readGa4Config,
  writeGa4Config,
} from "@/lib/analytics-store";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const days = normalizeAnalyticsDays(request.nextUrl.searchParams.get("days"));
  const [ga4Config, summary] = await Promise.all([
    readGa4Config(),
    getAnalyticsSummary(days),
  ]);

  return NextResponse.json({
    ok: true,
    ga4Config,
    summary,
  });
}

export async function PUT(request: NextRequest) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json().catch(() => null)) as {
    ga4Enabled?: unknown;
    ga4MeasurementId?: unknown;
  } | null;

  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "入力内容を確認してください" },
      { status: 400 }
    );
  }

  const ga4Enabled = body.ga4Enabled === true;
  const ga4MeasurementId = normalizeGa4MeasurementId(body.ga4MeasurementId);

  if (ga4Enabled && !isValidGa4MeasurementId(ga4MeasurementId)) {
    return NextResponse.json(
      { error: "GA4を有効にする場合は有効な測定ID（例: G-XXXXXXXXXX）を入力してください" },
      { status: 400 }
    );
  }

  if (ga4MeasurementId && !isValidGa4MeasurementId(ga4MeasurementId)) {
    return NextResponse.json(
      { error: "測定IDの形式が正しくありません（G-XXXXXXXXXX形式で入力してください）" },
      { status: 400 }
    );
  }

  const ga4Config = await writeGa4Config({
    ga4Enabled,
    ga4MeasurementId,
  });

  return NextResponse.json({
    ok: true,
    ga4Config,
  });
}
