import type { TenantType } from "@prisma/client";

/**
 * ログイン中ユーザーのコメント投稿者表示名を統一生成する
 * 1. 法人ワークスペース: `表示名（所属法人名 / 肩書）`（肩書が空なら `表示名（所属法人名）`）
 * 2. 個人ワークスペース: `表示名（肩書）`（肩書が空なら `表示名`）
 */
export function formatAuthenticatedCommentAuthor(params: {
  displayName: string;
  tenantType: TenantType;
  tenantName: string;
  personalTitle?: string | null;
  corporateTitle?: string | null;
}): string {
  const baseName = (params.displayName || "").trim() || "ユーザー";
  if (params.tenantType === "CORPORATE") {
    const corpName = (params.tenantName || "").trim() || "法人ワークスペース";
    const corpTitle = (params.corporateTitle || "").trim();
    const combined = corpTitle
      ? `${baseName}（${corpName} / ${corpTitle}）`
      : `${baseName}（${corpName}）`;
    return combined.slice(0, 120);
  }
  const personalTitle = (params.personalTitle || "").trim();
  const combined = personalTitle
    ? `${baseName}（${personalTitle}）`
    : baseName;
  return combined.slice(0, 120);
}

/**
 * QR共有リンク経由の未ログイン（ゲスト）投稿者表示名を生成する
 * - 名前・肩書ともに任意入力
 * - 両方空欄の場合は `ゲスト`
 * - 名前のみの場合は `名前`
 * - 名前＋肩書の場合は `名前（肩書）`
 * - 肩書のみの場合は `ゲスト（肩書）`
 */
export function formatGuestCommentAuthor(params: {
  guestName?: string | null;
  guestTitle?: string | null;
}): string {
  const name = (params.guestName || "").trim();
  const title = (params.guestTitle || "").trim();
  if (!name && !title) {
    return "ゲスト";
  }
  if (name && title) {
    return `${name}（${title}）`.slice(0, 120);
  }
  if (name) {
    return name.slice(0, 120);
  }
  return `ゲスト（${title}）`.slice(0, 120);
}
