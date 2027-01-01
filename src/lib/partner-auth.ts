import { cookies } from "next/headers";
import {
  PARTNER_SESSION_COOKIE_NAME,
  verifyPartnerSessionToken,
  type FitcadPartnerSessionPayload,
} from "@/lib/session";
import { readPartnerRegistry, type PartnerRecord } from "@/lib/partners";

export interface PartnerSessionContext {
  session: FitcadPartnerSessionPayload;
  partner: PartnerRecord | null;
}

/**
 * 販社ポータル専用セッションコンテキスト（fitcad_partner_session のみを参照）。
 * 通常ユーザー（fitcad_session）やシステム管理者（fitcad_sysadmin_session）とは完全分離。
 */
export async function getPartnerSessionContext(): Promise<PartnerSessionContext | null> {
  const store = await cookies();
  const token = store.get(PARTNER_SESSION_COOKIE_NAME)?.value;
  const session = verifyPartnerSessionToken(token);
  if (!session) return null;

  const registry = await readPartnerRegistry();
  const partner =
    registry.partners.find(
      (p) => p.contactEmail.trim().toLowerCase() === session.email.toLowerCase()
    ) || null;

  return { session, partner };
}
