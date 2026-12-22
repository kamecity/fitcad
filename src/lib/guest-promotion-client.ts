export const GUEST_PROMOTION_STORAGE_KEY = "fitcad_guest_promotion_v1";

interface GuestPromotionStore {
  displayName?: string;
  drawingTokens: string[];
  modelTokens: string[];
}

export function recordGuestShareVisitInLocalStorage(opts: {
  drawingToken?: string;
  modelToken?: string;
  displayName?: string;
}): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(GUEST_PROMOTION_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<GuestPromotionStore>) : {};
    const drawingSet = new Set(
      Array.isArray(parsed.drawingTokens) ? parsed.drawingTokens : []
    );
    const modelSet = new Set(
      Array.isArray(parsed.modelTokens) ? parsed.modelTokens : []
    );
    if (opts.drawingToken) drawingSet.add(opts.drawingToken);
    if (opts.modelToken) modelSet.add(opts.modelToken);

    const next: GuestPromotionStore = {
      displayName: opts.displayName || parsed.displayName || "",
      drawingTokens: Array.from(drawingSet).slice(-30),
      modelTokens: Array.from(modelSet).slice(-30),
    };
    window.localStorage.setItem(
      GUEST_PROMOTION_STORAGE_KEY,
      JSON.stringify(next)
    );
  } catch {
    // ignore localStorage quota/privacy error
  }
}
