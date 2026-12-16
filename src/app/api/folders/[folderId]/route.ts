import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { hasCadLicenseRole } from "@/lib/quota";
import { createStealth404Response } from "@/lib/stealth-404";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ folderId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }

  const { folderId } = await context.params;
  const folder = await prisma.folder.findFirst({
    where: { id: folderId, tenantId: ctx.tenant.id, deletedAt: null },
  });
  if (!folder) return createStealth404Response();

  const body = (await request.json()) as {
    name?: string;
    parentId?: string | null;
  };

  if (body.parentId === folder.id) {
    return NextResponse.json(
      { error: "自身のフォルダ配下には移動できません" },
      { status: 400 }
    );
  }

  const updated = await prisma.folder.update({
    where: { id: folder.id },
    data: {
      ...(body.name ? { name: body.name.trim() } : {}),
      ...(body.parentId !== undefined ? { parentId: body.parentId } : {}),
      syncVersion: { increment: 1 },
    },
  });

  return NextResponse.json({ ok: true, folder: updated });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ folderId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !hasCadLicenseRole(ctx.user.tenantRole)) {
    return createStealth404Response();
  }

  const { folderId } = await context.params;
  const folder = await prisma.folder.findFirst({
    where: { id: folderId, tenantId: ctx.tenant.id, deletedAt: null },
  });
  if (!folder) return createStealth404Response();

  await prisma.$transaction([
    prisma.drawing.updateMany({
      where: { tenantId: ctx.tenant.id, folderId: folder.id },
      data: { folderId: folder.parentId },
    }),
    prisma.folder.updateMany({
      where: { tenantId: ctx.tenant.id, parentId: folder.id },
      data: { parentId: folder.parentId },
    }),
    prisma.folder.update({
      where: { id: folder.id },
      data: { deletedAt: new Date(), syncVersion: { increment: 1 } },
    }),
  ]);

  return NextResponse.json({ ok: true });
}
