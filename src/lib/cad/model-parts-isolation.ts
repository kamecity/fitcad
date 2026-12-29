import { normalizeDrawingViews, type DrawingViewDefinition } from "./drawing-views";

export interface ModelSetPartsPayloadV2 {
  v: 2;
  drawingIds: string[];
  partsByDrawing: Record<string, DrawingViewDefinition[]>;
}

export interface ParsedModelSetPartsPayload {
  mode: "legacy" | "scoped";
  drawingIds: string[];
  partsByDrawing: Record<string, DrawingViewDefinition[]>;
}

function normalizeIdList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function parseModelSetPartsPayload(rawJson: unknown): ParsedModelSetPartsPayload {
  if (Array.isArray(rawJson)) {
    return {
      mode: "legacy",
      drawingIds: normalizeIdList(rawJson),
      partsByDrawing: {},
    };
  }
  if (rawJson && typeof rawJson === "object") {
    const obj = rawJson as Record<string, unknown>;
    if (obj.v === 2) {
      const drawingIds = normalizeIdList(obj.drawingIds);
      const partsByDrawing: Record<string, DrawingViewDefinition[]> = {};
      if (obj.partsByDrawing && typeof obj.partsByDrawing === "object") {
        const rawMap = obj.partsByDrawing as Record<string, unknown>;
        for (const [drawingId, list] of Object.entries(rawMap)) {
          const key = drawingId.trim();
          if (!key || !Array.isArray(list)) continue;
          partsByDrawing[key] = list as DrawingViewDefinition[];
        }
      }
      return {
        mode: "scoped",
        drawingIds,
        partsByDrawing,
      };
    }
  }
  return {
    mode: "legacy",
    drawingIds: [],
    partsByDrawing: {},
  };
}

export function serializeModelSetPartsPayload(
  drawingIds: string[],
  partsByDrawing: Record<string, DrawingViewDefinition[]>
): ModelSetPartsPayloadV2 {
  const uniqueIds = normalizeIdList(drawingIds);
  const idSet = new Set(uniqueIds);
  const filteredParts: Record<string, DrawingViewDefinition[]> = {};

  for (const [key, list] of Object.entries(partsByDrawing || {})) {
    const trimmed = key.trim();
    if (!trimmed || !Array.isArray(list)) continue;
    if (uniqueIds.length > 0 && !idSet.has(trimmed)) continue;
    filteredParts[trimmed] = list;
  }

  return {
    v: 2,
    drawingIds: uniqueIds,
    partsByDrawing: filteredParts,
  };
}

function deepClonePart(part: DrawingViewDefinition): DrawingViewDefinition {
  return JSON.parse(JSON.stringify(part)) as DrawingViewDefinition;
}

export function cloneLibraryPartForModel(
  sourcePart: DrawingViewDefinition,
  opts?: { newId?: string }
): DrawingViewDefinition {
  const cloned = deepClonePart(sourcePart);
  const generatedId =
    opts?.newId?.trim() ||
    `mp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  cloned.id = generatedId;
  cloned.sourceLibraryPartId = sourcePart.id;
  delete cloned.createdFromModelId;
  cloned.canvasPosition = null;
  delete cloned.layoutSlot;
  cloned.gridConnections = [];
  return cloned;
}

export function buildLibraryTemplateFromPart(
  part: DrawingViewDefinition,
  modelSetId: string
): DrawingViewDefinition {
  const cloned = deepClonePart(part);
  delete cloned.sourceLibraryPartId;
  if (modelSetId.trim()) {
    cloned.createdFromModelId = modelSetId.trim();
  }
  cloned.canvasPosition = null;
  delete cloned.layoutSlot;
  cloned.gridConnections = [];
  return cloned;
}

export function appendUniqueLibraryTemplates(
  existingLibraryViews: DrawingViewDefinition[],
  newTemplates: DrawingViewDefinition[]
): DrawingViewDefinition[] {
  const out = existingLibraryViews.map((v) => deepClonePart(v));
  const seenIds = new Set(out.map((v) => v.id));
  for (const tpl of newTemplates) {
    if (!tpl.id || seenIds.has(tpl.id)) continue;
    seenIds.add(tpl.id);
    out.push(deepClonePart(tpl));
  }
  return out;
}

export function resolveModelDrawingViews(params: {
  modelSetId: string;
  payload: ParsedModelSetPartsPayload;
  drawingId: string;
  drawingLibraryViews: DrawingViewDefinition[];
  sheetScale?: string | null;
}): DrawingViewDefinition[] {
  const { modelSetId, payload, drawingId, drawingLibraryViews, sheetScale } = params;
  if (payload.mode === "scoped") {
    return normalizeDrawingViews(
      payload.partsByDrawing[drawingId] || [],
      drawingId,
      sheetScale
    );
  }
  return drawingLibraryViews.filter(
    (v) => !v.createdFromModelId || v.createdFromModelId === modelSetId
  );
}

export function groupPartsByDrawing<T extends { id: string; title: string }>(
  drawings: T[],
  viewsByDrawing: Record<string, DrawingViewDefinition[]>
): { drawing: T; parts: DrawingViewDefinition[] }[] {
  return drawings.map((d) => ({
    drawing: d,
    parts: viewsByDrawing[d.id] || [],
  }));
}

export function buildNextUniquePartLabel(
  existingViews: DrawingViewDefinition[],
  baseLabel: string
): string {
  const trimmed = baseLabel.trim() || "モデルパーツ";
  const usedLabels = new Set(existingViews.map((v) => v.label.trim()));
  if (!usedLabels.has(trimmed)) return trimmed;
  let seq = 2;
  while (usedLabels.has(`${trimmed} ${seq}`)) {
    seq += 1;
  }
  return `${trimmed} ${seq}`;
}
