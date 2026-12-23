import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  getLegalNoticeConfig,
  saveLegalNoticeConfig,
} from "@/lib/legal-server";
import type { LegalNoticeConfig } from "@/lib/legal";

export async function GET() {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const legalNotice = await getLegalNoticeConfig();
  return NextResponse.json({ ok: true, legalNotice });
}

export async function PUT(request: NextRequest) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const body = (await request.json().catch(() => null)) as
    | Partial<LegalNoticeConfig>
    | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "入力内容を確認してください" },
      { status: 400 }
    );
  }

  const legalNotice = await saveLegalNoticeConfig(body);
  revalidatePath("/legal");
  return NextResponse.json({ ok: true, legalNotice });
}
