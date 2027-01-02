export type ShareResourceType = "drawing" | "model" | "schedule";
export type ShareLinkStatus = "active" | "expired" | "inactive";

export interface UnifiedShareItem {
  id: string;
  resourceType: ShareResourceType;
  resourceId: string;
  resourceName: string;
  label: string;
  token: string;
  shareUrl: string;
  authorName: string;
  expiresAt: string | null;
  guestExpiresAt?: string | null;
  isActive: boolean;
  status: ShareLinkStatus;
  allowComments: boolean | null; // null = 工程メモなど閲覧専用固定
  disableDownload?: boolean;
  disableCopy?: boolean;
  disableReshare?: boolean;
  reissueRequestedAt?: string | null;
  reissueRequestCount?: number;
  accessCount: number | null;
  updatedAt: string;
}

export function computeShareStatus(
  isActive: boolean,
  expiresAt: string | Date | null | undefined,
  now = new Date()
): ShareLinkStatus {
  if (!isActive) return "inactive";
  if (expiresAt) {
    const ms =
      expiresAt instanceof Date
        ? expiresAt.getTime()
        : new Date(expiresAt).getTime();
    if (!Number.isNaN(ms) && ms < now.getTime()) {
      return "expired";
    }
  }
  return "active";
}

export function filterUnifiedShareItems(
  items: UnifiedShareItem[],
  opts: {
    resourceType?: "all" | ShareResourceType;
    status?: "all" | ShareLinkStatus;
    query?: string;
  }
): UnifiedShareItem[] {
  const typeFilter = opts.resourceType || "all";
  const statusFilter = opts.status || "all";
  const q = (opts.query || "").trim().toLowerCase();

  return items.filter((item) => {
    if (typeFilter !== "all" && item.resourceType !== typeFilter) return false;
    if (statusFilter !== "all" && item.status !== statusFilter) return false;
    if (q) {
      const hay = `${item.resourceName} ${item.label} ${item.authorName} ${item.token}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export const SHARE_RESOURCE_TYPE_LABELS: Record<ShareResourceType, string> = {
  drawing: "2D図面",
  model: "3Dモデル",
  schedule: "工程メモ",
};

export const SHARE_STATUS_LABELS: Record<ShareLinkStatus, string> = {
  active: "有効",
  expired: "期限切れ",
  inactive: "無効",
};
