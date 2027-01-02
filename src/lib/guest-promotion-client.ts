export const GUEST_PROMOTION_STORAGE_KEY = "fitcad_guest_promotion_v1";
export const GUEST_VIEW_HISTORY_STORAGE_KEY = "fitcad_guest_view_history_v1";
export const GUEST_COMMENT_NAME_STORAGE_KEY = "fitcad_guest_comment_name_v1";

export function readGuestCommentName(): string {
  if (typeof window === "undefined") return "";
  try {
    return (window.localStorage.getItem(GUEST_COMMENT_NAME_STORAGE_KEY) || "").trim().slice(0, 60);
  } catch {
    return "";
  }
}

export function saveGuestCommentName(name: string): void {
  if (typeof window === "undefined") return;
  try {
    const trimmed = name.trim().slice(0, 60);
    if (trimmed) {
      window.localStorage.setItem(GUEST_COMMENT_NAME_STORAGE_KEY, trimmed);
    } else {
      window.localStorage.removeItem(GUEST_COMMENT_NAME_STORAGE_KEY);
    }
  } catch {
    // ignore localStorage quota/privacy error
  }
}

interface GuestPromotionStore {
  displayName?: string;
  drawingTokens: string[];
  modelTokens: string[];
  scheduleTokens: string[];
}

export type GuestViewResourceType = "drawing" | "model" | "schedule";

export interface GuestViewHistoryEntry {
  resourceType?: GuestViewResourceType;
  token: string;
  title: string;
  drawingNumber: string;
  companyName: string;
  viewedAt: string;
}

export function recordGuestShareVisitInLocalStorage(opts: {
  drawingToken?: string;
  modelToken?: string;
  scheduleToken?: string;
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
    const scheduleSet = new Set(
      Array.isArray(parsed.scheduleTokens) ? parsed.scheduleTokens : []
    );
    if (opts.drawingToken) drawingSet.add(opts.drawingToken);
    if (opts.modelToken) modelSet.add(opts.modelToken);
    if (opts.scheduleToken) scheduleSet.add(opts.scheduleToken);

    const next: GuestPromotionStore = {
      displayName: opts.displayName || parsed.displayName || "",
      drawingTokens: Array.from(drawingSet).slice(-30),
      modelTokens: Array.from(modelSet).slice(-30),
      scheduleTokens: Array.from(scheduleSet).slice(-30),
    };
    window.localStorage.setItem(
      GUEST_PROMOTION_STORAGE_KEY,
      JSON.stringify(next)
    );
  } catch {
    // ignore localStorage quota/privacy error
  }
}

export function recordGuestViewHistory(entry: {
  resourceType?: GuestViewResourceType;
  token: string;
  title: string;
  drawingNumber: string;
  companyName: string;
}): void {
  if (typeof window === "undefined" || !entry.token) return;
  try {
    const resourceType: GuestViewResourceType = entry.resourceType || "drawing";
    const current = readGuestViewHistory();
    const filtered = current.filter(
      (item) => !(item.token === entry.token && (item.resourceType || "drawing") === resourceType)
    );
    const next: GuestViewHistoryEntry[] = [
      {
        resourceType,
        token: entry.token,
        title: entry.title,
        drawingNumber: entry.drawingNumber,
        companyName: entry.companyName,
        viewedAt: new Date().toISOString(),
      },
      ...filtered,
    ].slice(0, 40);
    window.localStorage.setItem(
      GUEST_VIEW_HISTORY_STORAGE_KEY,
      JSON.stringify(next)
    );
  } catch {
    // ignore localStorage quota/privacy error
  }
}

export function readGuestViewHistory(): GuestViewHistoryEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(GUEST_VIEW_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is GuestViewHistoryEntry =>
          Boolean(
            item &&
              typeof item === "object" &&
              typeof (item as GuestViewHistoryEntry).token === "string"
          )
      )
      .slice(0, 30);
  } catch {
    return [];
  }
}
