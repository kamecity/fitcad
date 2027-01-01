import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import {
  getCurrentJstMonthKey,
  PAID_PLANS_COMING_SOON,
} from "@/lib/plans";

/**
 * クライアント側（Web Worker）で完了した干渉チェック結果の軽量JSON保存および月間干渉チェック回数カウント
 * サーバー側では一切の3D幾何演算を行わず、月間上限（clashCheckMonthlyLimit）の判定と軽量サマリー保存のみを行う。
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ modelId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.appRole === "admin") return createStealth404Response();
  if (ctx.appRole === "viewer") {
    return NextResponse.json(
      { error: "閲覧ユーザーは干渉チェックの保存ができません。" },
      { status: 403 }
    );
  }

  const { modelId } = await context.params;
  const modelSet = await prisma.modelSet.findFirst({
    where: { id: modelId, tenantId: ctx.tenant.id, deletedAt: null },
    select: { id: true },
  });
  if (!modelSet) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    clashSummary?: unknown;
  };

  const currentMonth = getCurrentJstMonthKey();
  const limit = ctx.tenant.clashCheckMonthlyLimit; // null = 無制限
  const currentUsed =
    ctx.tenant.clashCheckUsedMonth === currentMonth
      ? ctx.tenant.clashCheckUsedCount
      : 0;

  if (limit !== null && currentUsed >= limit) {
    return NextResponse.json(
      {
        error: PAID_PLANS_COMING_SOON
          ? `今月（${currentMonth}）の干渉チェック上限（${limit}回）に達しました（毎月1日に自動リセットされます / 有料プランは現在準備中です）。`
          : `今月（${currentMonth}）の干渉チェック上限（${limit}回）に達しました。無制限プラン（個人Pro / 法人Standard）へのアップグレードをご検討ください。`,
        limitReached: true,
        usedCount: currentUsed,
        monthlyLimit: limit,
      },
      { status: 429 }
    );
  }

  // Keep saved JSON strictly lightweight (max 100 summary entries)
  const lightweightSummary = Array.isArray(body.clashSummary)
    ? body.clashSummary.slice(0, 100).map((item: Record<string, unknown>, idx: number) => ({
        index: typeof item?.index === "number" ? item.index : idx + 1,
        x: Number(item?.x || 0),
        y: Number(item?.y || 0),
        z: Number(item?.z || 0),
        disciplineA: String(item?.disciplineA || ""),
        disciplineB: String(item?.disciplineB || ""),
        drawingTitleA: String(item?.drawingTitleA || "").slice(0, 100),
        drawingTitleB: String(item?.drawingTitleB || "").slice(0, 100),
        overlapZMm: Number(item?.overlapZMm || 0),
        severity: item?.severity === "HIGH" ? "HIGH" : "MEDIUM",
        summary: String(item?.summary || "").slice(0, 200),
      }))
    : [];

  const nextUsed = currentUsed + 1;

  await prisma.$transaction([
    prisma.tenant.update({
      where: { id: ctx.tenant.id },
      data: {
        clashCheckUsedMonth: currentMonth,
        clashCheckUsedCount: nextUsed,
      },
    }),
    prisma.modelSet.update({
      where: { id: modelSet.id },
      data: {
        clashSummaryJson: lightweightSummary,
        lastClashCheckedAt: new Date(),
      },
    }),
  ]);

  return NextResponse.json({
    ok: true,
    month: currentMonth,
    usedCount: nextUsed,
    monthlyLimit: limit,
    clashCount: lightweightSummary.length,
  });
}
