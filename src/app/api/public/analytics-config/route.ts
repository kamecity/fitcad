import { NextResponse } from "next/server";
import { readGa4Config } from "@/lib/analytics-store";

export const dynamic = "force-dynamic";

export async function GET() {
  const config = await readGa4Config();
  return NextResponse.json(
    {
      ga4Enabled: config.ga4Enabled,
      ga4MeasurementId: config.ga4Enabled ? config.ga4MeasurementId : "",
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
