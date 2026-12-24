export type ClashCheckHistoryView = "models" | "layout" | "parts";

export function buildClashCheckHistoryUrl(input: {
  modelId?: string | null;
  view?: ClashCheckHistoryView;
  drawingId?: string | null;
}): string {
  const params = new URLSearchParams();
  if (input.modelId) {
    params.set("modelId", input.modelId);
  }
  if (input.view === "layout") {
    params.set("view", "layout");
  } else if (input.view === "parts") {
    params.set("view", "parts");
    if (input.drawingId) {
      params.set("drawingId", input.drawingId);
    }
  }
  const qs = params.toString();
  return qs ? `/clash-check?${qs}` : "/clash-check";
}

export function parseClashCheckHistorySearch(search: string): {
  modelId: string | null;
  view: ClashCheckHistoryView;
  tier: "models" | "builder";
  drawingId: string | null;
} {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  const params = new URLSearchParams(raw);
  const modelId = params.get("modelId")?.trim() || null;
  const rawView = params.get("view")?.trim();
  const drawingId = params.get("drawingId")?.trim() || null;
  const view: ClashCheckHistoryView =
    rawView === "parts" ? "parts" : rawView === "layout" ? "layout" : "models";
  return {
    modelId,
    view,
    tier: view === "layout" || view === "parts" ? "builder" : "models",
    drawingId: view === "parts" ? drawingId : null,
  };
}
