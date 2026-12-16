import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { hasCadLicenseRole } from "@/lib/quota";
import { createStealth404Response } from "@/lib/stealth-404";

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }

  const body = (await request.json()) as {
    name?: string;
    parentId?: string | null;
  };
  const name = (body.name || "").trim();
  if (!name) {
    return NextResponse.json(
      { error: "フォルダ名は必須です" },
      { status: 400 }
    );
  }

  if (body.parentId) {
    const parent = await prisma.folder.findFirst({
      where: {
        id: body.parentId,
        tenantId: ctx.tenant.id,
        deletedAt: null,
      },
    });
    if (!parent) {
      return NextResponse.json(
        { error: "親フォルダが見つかりません" },
        { status: 404 }
      );
    }
  }

  const folder = await prisma.$transaction(async (tx) => {
    const f = await tx.folder.create({
      data: {
        tenantId: ctx.tenant.id,
        parentId: body.parentId || null,
        name,
      },
    });
    await tx.syncChangeLog.create({
      data: {
        tenantId: ctx.tenant.id,
        entityType: "FOLDER",
        entityId: f.id,
        operation: "UPSERT",
        syncVersion: f.syncVersion,
      },
    });
    return f;
  });

  return NextResponse.json({ ok: true, folder });
}
