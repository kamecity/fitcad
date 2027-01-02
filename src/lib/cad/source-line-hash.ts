import type { CadDocument, CadEntity } from "@/lib/cad/types";
import type { DrawingViewCropBounds, DrawingViewDefinition } from "@/lib/cad/drawing-views";

function roundCoord(v: number): number {
  return Math.round(v * 10) / 10;
}

function segmentIntersectsBounds(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  bounds: DrawingViewCropBounds
): boolean {
  const minX = Math.min(bounds.x, bounds.x + bounds.width);
  const maxX = Math.max(bounds.x, bounds.x + bounds.width);
  const minY = Math.min(bounds.y, bounds.y + bounds.height);
  const maxY = Math.max(bounds.y, bounds.y + bounds.height);
  const eMinX = Math.min(x1, x2);
  const eMaxX = Math.max(x1, x2);
  const eMinY = Math.min(y1, y2);
  const eMaxY = Math.max(y1, y2);
  return !(eMaxX < minX || eMinX > maxX || eMaxY < minY || eMinY > maxY);
}

function entityIntersectsBounds(
  ent: CadEntity,
  bounds: DrawingViewCropBounds
): boolean {
  const minX = Math.min(bounds.x, bounds.x + bounds.width);
  const maxX = Math.max(bounds.x, bounds.x + bounds.width);
  const minY = Math.min(bounds.y, bounds.y + bounds.height);
  const maxY = Math.max(bounds.y, bounds.y + bounds.height);

  if (ent.type === "line" || ent.type === "gridAxis") {
    return segmentIntersectsBounds(ent.p1.x, ent.p1.y, ent.p2.x, ent.p2.y, bounds);
  }
  if (ent.type === "circle" || ent.type === "arc") {
    const r = ent.radius;
    return !(
      ent.center.x + r < minX ||
      ent.center.x - r > maxX ||
      ent.center.y + r < minY ||
      ent.center.y - r > maxY
    );
  }
  if (ent.type === "polyline" && ent.points.length > 0) {
    let pMinX = Infinity;
    let pMaxX = -Infinity;
    let pMinY = Infinity;
    let pMaxY = -Infinity;
    for (const p of ent.points) {
      if (p.x < pMinX) pMinX = p.x;
      if (p.x > pMaxX) pMaxX = p.x;
      if (p.y < pMinY) pMinY = p.y;
      if (p.y > pMaxY) pMaxY = p.y;
    }
    return !(pMaxX < minX || pMinX > maxX || pMaxY < minY || pMinY > maxY);
  }
  return false;
}

function serializeGeometryToken(ent: CadEntity): string | null {
  if (ent.type === "line" || ent.type === "gridAxis") {
    const a = `${roundCoord(ent.p1.x)},${roundCoord(ent.p1.y)}`;
    const b = `${roundCoord(ent.p2.x)},${roundCoord(ent.p2.y)}`;
    return a <= b ? `${ent.type}:${a}|${b}` : `${ent.type}:${b}|${a}`;
  }
  if (ent.type === "circle") {
    return `circle:${roundCoord(ent.center.x)},${roundCoord(ent.center.y)},${roundCoord(ent.radius)}`;
  }
  if (ent.type === "arc") {
    return `arc:${roundCoord(ent.center.x)},${roundCoord(ent.center.y)},${roundCoord(ent.radius)},${roundCoord(ent.startAngle)},${roundCoord(ent.endAngle)}`;
  }
  if (ent.type === "polyline") {
    const pts = ent.points.map((p) => `${roundCoord(p.x)},${roundCoord(p.y)}`).join(";");
    return `poly:${ent.closed ? 1 : 0}:${pts}`;
  }
  return null;
}

/**
 * ブラウザ／Node 両対応の決定論的 64-bit FNV-1a 相当の短縮ハッシュ（16桁hex）。
 * 切り出し領域に交差する設計線分・通り芯・円・ポリラインの幾何情報のみから算出する。
 */
function deterministicHexHash16(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (
    (h1 >>> 0).toString(16).padStart(8, "0") +
    (h2 >>> 0).toString(16).padStart(8, "0")
  );
}

export function computePartSourceGeometryHash(
  cadData: CadDocument | undefined | null,
  cropBounds: DrawingViewCropBounds | undefined | null
): string {
  if (!cadData || !Array.isArray(cadData.entities) || !cropBounds) {
    return "empty-0000000000";
  }
  const tokens: string[] = [];
  for (const ent of cadData.entities) {
    if (!entityIntersectsBounds(ent, cropBounds)) continue;
    const tok = serializeGeometryToken(ent);
    if (tok) tokens.push(tok);
  }
  tokens.sort();
  return deterministicHexHash16(`${tokens.length}::${tokens.join("\n")}`);
}

export function attachSourceGeometryHashToView(
  view: DrawingViewDefinition,
  cadData: CadDocument | undefined | null,
  updatedAtIso?: string
): DrawingViewDefinition {
  const hash = computePartSourceGeometryHash(cadData, view.cropBounds);
  return {
    ...view,
    sourceGeometryHash: hash,
    ...(updatedAtIso ? { sourceDrawingUpdatedAt: updatedAtIso } : {}),
  };
}

export interface SourceLineChangeEntry {
  viewId: string;
  viewLabel: string;
  sourceDrawingId: string;
  previousHash: string;
  currentHash: string;
}

export function detectSourceLineChangesForViews(
  views: DrawingViewDefinition[],
  cadDataByDrawingId: Record<string, CadDocument | undefined | null>
): SourceLineChangeEntry[] {
  const changes: SourceLineChangeEntry[] = [];
  for (const view of views) {
    if (!view.sourceGeometryHash) continue;
    const cad = cadDataByDrawingId[view.sourceDrawingId];
    if (!cad) continue;
    const currentHash = computePartSourceGeometryHash(cad, view.cropBounds);
    if (currentHash !== view.sourceGeometryHash) {
      changes.push({
        viewId: view.id,
        viewLabel: view.label || "モデルパーツ",
        sourceDrawingId: view.sourceDrawingId,
        previousHash: view.sourceGeometryHash,
        currentHash,
      });
    }
  }
  return changes;
}
