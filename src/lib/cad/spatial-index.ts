import { getEntityBoundingBox, type BoundingBox2D } from "./geometry";
import type { CadDocument, CadEntity, Point2D } from "./types";

export interface IndexedEntity {
  entity: CadEntity;
  index: number;
  slot: number;
  bbox: BoundingBox2D;
}

const MAX_CELLS_PER_ENTITY = 16;
const MAX_QUERY_CELLS = 2500;
const CELL_KEY_STRIDE = 1_048_576; // 2^20; supports cell coordinates in [-524288, +524287]

function cellKey(cx: number, cy: number): number {
  return (cy + 524_288) * CELL_KEY_STRIDE + (cx + 524_288);
}

function boxesOverlap(a: BoundingBox2D, b: BoundingBox2D): boolean {
  return !(
    a.maxX < b.minX ||
    a.minX > b.maxX ||
    a.maxY < b.minY ||
    a.minY > b.maxY
  );
}

/**
 * 適応グリッドハッシュ＋大型要素オーバーフローリストによる軽量2D空間インデックス
 * （独自クリーンルーム実装・クエリごとの Set 確保ゼロの stamp 方式重複排除）
 */
export class CadSpatialIndex {
  readonly items: IndexedEntity[] = [];
  private readonly entityById = new Map<string, CadEntity>();
  private readonly cells = new Map<number, IndexedEntity[]>();
  private readonly oversized: IndexedEntity[] = [];
  private readonly bounds: BoundingBox2D | null;
  private readonly cellSize: number;
  private readonly seenStamp: Uint32Array;
  private queryStamp = 0;

  constructor(entities: CadEntity[], visibleLayerIds?: Set<string>) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let spanSum = 0;

    for (let i = 0; i < entities.length; i++) {
      const entity = entities[i];
      if (visibleLayerIds && !visibleLayerIds.has(entity.layerId)) {
        continue;
      }
      const bbox = getEntityBoundingBox(entity);
      if (
        !Number.isFinite(bbox.minX) ||
        !Number.isFinite(bbox.minY) ||
        !Number.isFinite(bbox.maxX) ||
        !Number.isFinite(bbox.maxY)
      ) {
        continue;
      }
      const item: IndexedEntity = {
        entity,
        index: i,
        slot: this.items.length,
        bbox,
      };
      this.items.push(item);
      this.entityById.set(entity.id, entity);

      if (bbox.minX < minX) minX = bbox.minX;
      if (bbox.minY < minY) minY = bbox.minY;
      if (bbox.maxX > maxX) maxX = bbox.maxX;
      if (bbox.maxY > maxY) maxY = bbox.maxY;

      const w = bbox.maxX - bbox.minX;
      const h = bbox.maxY - bbox.minY;
      spanSum += Math.max(w, h);
    }

    this.seenStamp = new Uint32Array(this.items.length);

    if (this.items.length === 0) {
      this.bounds = null;
      this.cellSize = 500;
      return;
    }

    this.bounds = { minX, minY, maxX, maxY };
    const worldW = Math.max(100, maxX - minX);
    const worldH = Math.max(100, maxY - minY);
    const maxWorldSpan = Math.max(worldW, worldH);
    const avgSpan = Math.max(1, spanSum / this.items.length);

    this.cellSize = Math.max(
      100,
      Math.min(Math.max(avgSpan * 2.5, maxWorldSpan / 64), maxWorldSpan / 8)
    );

    const inv = 1 / this.cellSize;
    for (let k = 0; k < this.items.length; k++) {
      const item = this.items[k];
      const { bbox } = item;
      const cx0 = Math.floor(bbox.minX * inv);
      const cy0 = Math.floor(bbox.minY * inv);
      const cx1 = Math.floor(bbox.maxX * inv);
      const cy1 = Math.floor(bbox.maxY * inv);

      const cellCount = (cx1 - cx0 + 1) * (cy1 - cy0 + 1);
      if (
        !Number.isFinite(cellCount) ||
        cellCount <= 0 ||
        cellCount > MAX_CELLS_PER_ENTITY ||
        Math.abs(cx0) > 500_000 ||
        Math.abs(cx1) > 500_000 ||
        Math.abs(cy0) > 500_000 ||
        Math.abs(cy1) > 500_000
      ) {
        this.oversized.push(item);
        continue;
      }

      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const key = cellKey(cx, cy);
          let bucket = this.cells.get(key);
          if (!bucket) {
            bucket = [];
            this.cells.set(key, bucket);
          }
          bucket.push(item);
        }
      }
    }
  }

  getBounds(): BoundingBox2D | null {
    return this.bounds;
  }

  findEntityById(id: string): CadEntity | undefined {
    return this.entityById.get(id);
  }

  private nextStamp(): number {
    this.queryStamp = (this.queryStamp + 1) >>> 0;
    if (this.queryStamp === 0) {
      this.seenStamp.fill(0);
      this.queryStamp = 1;
    }
    return this.queryStamp;
  }

  queryBBox(box: BoundingBox2D): IndexedEntity[] {
    if (this.items.length === 0) return [];
    if (this.bounds && !boxesOverlap(this.bounds, box)) {
      return [];
    }

    const inv = 1 / this.cellSize;
    const cx0 = Math.floor(box.minX * inv);
    const cy0 = Math.floor(box.minY * inv);
    const cx1 = Math.floor(box.maxX * inv);
    const cy1 = Math.floor(box.maxY * inv);
    const spanCells = (cx1 - cx0 + 1) * (cy1 - cy0 + 1);

    const results: IndexedEntity[] = [];

    if (
      !Number.isFinite(spanCells) ||
      spanCells <= 0 ||
      spanCells > MAX_QUERY_CELLS ||
      Math.abs(cx0) > 500_000 ||
      Math.abs(cx1) > 500_000 ||
      Math.abs(cy0) > 500_000 ||
      Math.abs(cy1) > 500_000
    ) {
      for (let i = 0; i < this.items.length; i++) {
        const item = this.items[i];
        if (boxesOverlap(item.bbox, box)) {
          results.push(item);
        }
      }
      return results;
    }

    const stamp = this.nextStamp();
    for (let i = 0; i < this.oversized.length; i++) {
      const item = this.oversized[i];
      if (boxesOverlap(item.bbox, box)) {
        results.push(item);
      }
    }

    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const bucket = this.cells.get(cellKey(cx, cy));
        if (!bucket) continue;
        for (let b = 0; b < bucket.length; b++) {
          const item = bucket[b];
          if (this.seenStamp[item.slot] === stamp) continue;
          this.seenStamp[item.slot] = stamp;
          if (boxesOverlap(item.bbox, box)) {
            results.push(item);
          }
        }
      }
    }
    return results;
  }

  queryPoint(pt: Point2D, radius: number): IndexedEntity[] {
    return this.queryBBox({
      minX: pt.x - radius,
      minY: pt.y - radius,
      maxX: pt.x + radius,
      maxY: pt.y + radius,
    });
  }
}

// WeakMap cache so callers that don't explicitly hold a CadSpatialIndex still get O(1)-ish queries
const spatialIndexCache = new WeakMap<
  CadEntity[],
  Map<string, CadSpatialIndex>
>();

export function getOrBuildSpatialIndex(doc: CadDocument): CadSpatialIndex {
  let byLayerKey = spatialIndexCache.get(doc.entities);
  if (!byLayerKey) {
    byLayerKey = new Map<string, CadSpatialIndex>();
    spatialIndexCache.set(doc.entities, byLayerKey);
  }
  const visibleIds: string[] = [];
  for (let i = 0; i < doc.layers.length; i++) {
    if (doc.layers[i].visible) visibleIds.push(doc.layers[i].id);
  }
  const key = visibleIds.join("\u0001");
  let cached = byLayerKey.get(key);
  if (!cached) {
    cached = new CadSpatialIndex(doc.entities, new Set(visibleIds));
    // Cap per-entity-array cache size to avoid unbounded memory if layers toggle repeatedly
    if (byLayerKey.size >= 8) {
      byLayerKey.clear();
    }
    byLayerKey.set(key, cached);
  }
  return cached;
}
