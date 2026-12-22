import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSysadminAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ userId: string }> }
) {
  const ctx = await getSysadminAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { userId } = await context.params;
  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) return createStealth404Response();

  const body = (await request.json().catch(() => ({}))) as {
    isSuspended?: boolean;
  };

  if (typeof body.isSuspended !== "boolean") {
    return NextResponse.json(
      { error: "isSuspended (boolean) を指定してください。" },
      { status: 400 }
    );
  }

  // Prevent suspending self
  if (target.id === ctx.user.id && body.isSuspended) {
    return NextResponse.json(
      { error: "自分自身のシステム管理者アカウントは停止できません。" },
      { status: 400 }
    );
  }

  const updated = await prisma.user.update({
    where: { id: target.id },
    data: {
      isSuspended: body.isSuspended,
      isActive: !body.isSuspended,
    },
  });

  return NextResponse.json({
    ok: true,
    user: {
      id: updated.id,
      email: updated.email,
      isSuspended: updated.isSuspended,
      isActive: updated.isActive,
    },
  });
}
