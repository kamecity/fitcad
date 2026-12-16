import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { createStealth404Response } from "@/lib/stealth-404";
import type { CadDocument } from "@/lib/cad/types";
import { exportCadToDxfBuffer, exportCadToJwwBuffer } from "@/lib/cad/jww-dxf";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ drawingId: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return createStealth404Response();

  const { drawingId } = await context.params;
  const drawing = await prisma.drawing.findFirst({
    where: { id: drawingId, tenantId: ctx.tenant.id, deletedAt: null },
  });
  if (!drawing) return createStealth404Response();

  const format = (
    request.nextUrl.searchParams.get("format") || "dxf"
  ).toLowerCase();
  const doc = drawing.cadData as unknown as CadDocument;

  const safeBase = `${drawing.drawingNumber}_${drawing.title}`
    .replace(/[\\/:*?"<>|]/g, "_")
    .slice(0, 80);

  if (format === "jww") {
    const buf = exportCadToJwwBuffer(doc);
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(safeBase + ".jww")}`,
      },
    });
  }

  const buf = exportCadToDxfBuffer(doc, "cp932");
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": "application/dxf",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(safeBase + ".dxf")}`,
    },
  });
}
