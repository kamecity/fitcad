import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  getInquiryCategoryLabel,
  INQUIRY_STATUS_LABELS,
  type InquiryStatusValue,
} from "@/lib/inquiries";
import { isPotentialAutoReplyOrLoop, sendOutboundEmail } from "@/lib/mailer";

export const INQUIRY_META_CONFIG_ID = "inquiry_meta_v1";
export const DEFAULT_THREAD_EXPIRY_DAYS = 30;

export interface InquiryForwardLogEntry {
  id: string;
  sentAt: string;
  targetEmail: string;
  trigger: "AUTO" | "MANUAL";
  status: "SENT" | "FAILED" | "RECORD_ONLY" | "SKIPPED_LOOP";
  provider: string;
  providerMsgId?: string | null;
  errorMessage?: string | null;
}

export interface InquiryExtendedMeta {
  internalMemo: string;
  threadToken: string;
  threadExpiresAt: string | null;
  forwardLogs: InquiryForwardLogEntry[];
}

export interface InquiryGlobalConfig {
  forwardToEmail: string;
  autoForwardEnabled: boolean;
  defaultThreadExpiryDays: number;
}

export interface InquiryMetaRegistry {
  version: 1;
  config: InquiryGlobalConfig;
  byInquiryId: Record<string, InquiryExtendedMeta>;
  inquiryIdByToken: Record<string, string>;
}

export interface CustomerThreadMessage {
  id: string;
  senderRole: "support" | "customer";
  senderLabel: string;
  subject: string;
  body: string;
  sentAt: string;
}

export interface CustomerSanitizedInquiry {
  subject: string;
  category: string;
  categoryLabel: string;
  status: InquiryStatusValue;
  statusLabel: string;
  createdAt: string;
  body: string;
  threadExpiresAt: string | null;
  messages: CustomerThreadMessage[];
}

const DEFAULT_GLOBAL_CONFIG: InquiryGlobalConfig = {
  forwardToEmail: "",
  autoForwardEnabled: false,
  defaultThreadExpiryDays: DEFAULT_THREAD_EXPIRY_DAYS,
};

export function createEmptyInquiryMetaRegistry(): InquiryMetaRegistry {
  return {
    version: 1,
    config: { ...DEFAULT_GLOBAL_CONFIG },
    byInquiryId: {},
    inquiryIdByToken: {},
  };
}

export function generateInquiryThreadToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

export function buildInquiryThreadUrl(token: string): string {
  const origin = (
    process.env.NEXT_PUBLIC_PUBLIC_ORIGIN || "https://fitcad.app"
  ).replace(/\/$/, "");
  return `${origin}/inquiry/${encodeURIComponent(token)}`;
}

export function computeThreadExpiryIso(days?: number | null): string | null {
  if (days === null) return null;
  const safeDays =
    typeof days === "number" && Number.isFinite(days) && days > 0
      ? Math.min(365, Math.floor(days))
      : DEFAULT_THREAD_EXPIRY_DAYS;
  return new Date(Date.now() + safeDays * 24 * 60 * 60 * 1000).toISOString();
}

export function isInquiryThreadExpired(
  meta: Pick<InquiryExtendedMeta, "threadExpiresAt"> | null | undefined,
  now: Date = new Date()
): boolean {
  if (!meta) return true;
  if (!meta.threadExpiresAt) return false;
  const exp = new Date(meta.threadExpiresAt);
  if (Number.isNaN(exp.getTime())) return false;
  return now.getTime() > exp.getTime();
}

export function ensureInquiryThreadMeta(
  registry: InquiryMetaRegistry,
  inquiryId: string,
  expiryDays?: number | null,
  regenerateToken = false
): InquiryExtendedMeta {
  const existing = registry.byInquiryId[inquiryId];
  const defaultDays =
    registry.config.defaultThreadExpiryDays || DEFAULT_THREAD_EXPIRY_DAYS;

  if (existing && !regenerateToken && existing.threadToken) {
    if (expiryDays !== undefined) {
      existing.threadExpiresAt = computeThreadExpiryIso(expiryDays);
    }
    registry.inquiryIdByToken[existing.threadToken] = inquiryId;
    return existing;
  }

  if (existing?.threadToken && regenerateToken) {
    delete registry.inquiryIdByToken[existing.threadToken];
  }

  const token = generateInquiryThreadToken();
  const nextMeta: InquiryExtendedMeta = {
    internalMemo: existing?.internalMemo || "",
    threadToken: token,
    threadExpiresAt: computeThreadExpiryIso(
      expiryDays !== undefined ? expiryDays : defaultDays
    ),
    forwardLogs: existing?.forwardLogs ? [...existing.forwardLogs] : [],
  };
  registry.byInquiryId[inquiryId] = nextMeta;
  registry.inquiryIdByToken[token] = inquiryId;
  return nextMeta;
}

export async function readInquiryMetaRegistry(): Promise<InquiryMetaRegistry> {
  const row = await prisma.systemConfig.findUnique({
    where: { id: INQUIRY_META_CONFIG_ID },
    select: { legalNoticeJson: true },
  });
  const json = row?.legalNoticeJson;
  if (json && typeof json === "object" && !Array.isArray(json)) {
    const obj = json as unknown as Partial<InquiryMetaRegistry>;
    const cfg = obj.config || DEFAULT_GLOBAL_CONFIG;
    return {
      version: 1,
      config: {
        forwardToEmail:
          typeof cfg.forwardToEmail === "string"
            ? cfg.forwardToEmail.trim().toLowerCase()
            : "",
        autoForwardEnabled: cfg.autoForwardEnabled === true,
        defaultThreadExpiryDays:
          typeof cfg.defaultThreadExpiryDays === "number" &&
          Number.isFinite(cfg.defaultThreadExpiryDays) &&
          cfg.defaultThreadExpiryDays >= 1
            ? Math.min(365, Math.floor(cfg.defaultThreadExpiryDays))
            : DEFAULT_THREAD_EXPIRY_DAYS,
      },
      byInquiryId:
        obj.byInquiryId && typeof obj.byInquiryId === "object"
          ? { ...obj.byInquiryId }
          : {},
      inquiryIdByToken:
        obj.inquiryIdByToken && typeof obj.inquiryIdByToken === "object"
          ? { ...obj.inquiryIdByToken }
          : {},
    };
  }
  return createEmptyInquiryMetaRegistry();
}

export async function writeInquiryMetaRegistry(
  registry: InquiryMetaRegistry
): Promise<void> {
  await prisma.systemConfig.upsert({
    where: { id: INQUIRY_META_CONFIG_ID },
    create: {
      id: INQUIRY_META_CONFIG_ID,
      appCode: (process.env.FITCAD_APP_CODE || "24").slice(0, 2).padStart(2, "0"),
      defaultLanguage: "ja",
      legalNoticeJson: registry as unknown as object,
    },
    update: {
      legalNoticeJson: registry as unknown as object,
    },
  });
}

/**
 * 顧客向け通知メール文面（回答本文および運営側の本来のメールアドレスを一切含めない）
 */
export function buildCustomerReplyNotificationEmail(params: {
  threadUrl: string;
  expiresAt: string | null;
  subject: string;
}): { subject: string; text: string } {
  const expiryLine = params.expiresAt
    ? `有効期限: ${new Date(params.expiresAt).toLocaleDateString("ja-JP", {
        timeZone: "Asia/Tokyo",
      })} まで`
    : "有効期限: なし";
  return {
    subject: "【FitCAD】お問い合わせへの返信を記載しました",
    text: [
      "FitCAD サポート事務局です。",
      "",
      `お問い合わせ「${params.subject}」への返信を記載しましたので、下記専用URLからご確認ください。`,
      "ログイン不要で返信内容の確認および追加のご連絡が可能です。",
      "",
      params.threadUrl,
      expiryLine,
      "",
      "※本メールは送信専用アドレスから自動送信されています。このメールへの直接返信は受け付けておりません。",
    ].join("\n"),
  };
}

/**
 * 顧客向け専用スレッド表示データ（担当者メール、内部メモ、転送ログを構造上完全に除外）
 */
export function sanitizeInquiryForCustomer(
  inquiry: {
    subject: string;
    category: string;
    status: InquiryStatusValue;
    createdAt: Date | string;
    body: string;
    replies: Array<{
      id: string;
      subject: string;
      body: string;
      sentByEmail: string;
      deliveryStatus: string;
      sentAt: Date | string;
    }>;
  },
  meta: InquiryExtendedMeta
): CustomerSanitizedInquiry {
  return {
    subject: inquiry.subject,
    category: inquiry.category,
    categoryLabel: getInquiryCategoryLabel(inquiry.category),
    status: inquiry.status,
    statusLabel: INQUIRY_STATUS_LABELS[inquiry.status] || "未対応",
    createdAt:
      inquiry.createdAt instanceof Date
        ? inquiry.createdAt.toISOString()
        : inquiry.createdAt,
    body: inquiry.body,
    threadExpiresAt: meta.threadExpiresAt,
    messages: inquiry.replies.map((r) => {
      const isCustomer =
        r.deliveryStatus === "CUSTOMER_POST" || r.sentByEmail === "CUSTOMER";
      return {
        id: r.id,
        senderRole: isCustomer ? "customer" : "support",
        senderLabel: isCustomer ? "お客様" : "FitCAD サポート",
        subject: r.subject,
        body: r.body,
        sentAt: r.sentAt instanceof Date ? r.sentAt.toISOString() : r.sentAt,
      };
    }),
  };
}

/**
 * 指定アドレスへの転送通知（DBデータは維持し、ループ防止ヘッダおよび成否ログ記録を行う）
 */
export async function forwardInquiryNotification(params: {
  inquiry: {
    id: string;
    email: string;
    name: string;
    companyName: string;
    category: string;
    subject: string;
    body: string;
    createdAt: Date | string;
  };
  registry: InquiryMetaRegistry;
  trigger: "AUTO" | "MANUAL";
  targetEmailOverride?: string;
}): Promise<InquiryForwardLogEntry> {
  const targetEmail = (
    params.targetEmailOverride ||
    params.registry.config.forwardToEmail ||
    ""
  )
    .trim()
    .toLowerCase();

  const meta = ensureInquiryThreadMeta(params.registry, params.inquiry.id);

  if (!targetEmail) {
    const skipped: InquiryForwardLogEntry = {
      id: crypto.randomUUID(),
      sentAt: new Date().toISOString(),
      targetEmail: "",
      trigger: params.trigger,
      status: "FAILED",
      provider: "DISABLED",
      errorMessage: "転送先メールアドレスが未設定です",
    };
    meta.forwardLogs = [skipped, ...meta.forwardLogs].slice(0, 50);
    return skipped;
  }

  if (
    isPotentialAutoReplyOrLoop(
      params.inquiry.subject,
      params.inquiry.body,
      params.inquiry.email,
      targetEmail
    )
  ) {
    const skipped: InquiryForwardLogEntry = {
      id: crypto.randomUUID(),
      sentAt: new Date().toISOString(),
      targetEmail,
      trigger: params.trigger,
      status: "SKIPPED_LOOP",
      provider: "LOOP_GUARD",
      errorMessage: "自動応答またはループの可能性を検知したため転送をスキップしました",
    };
    meta.forwardLogs = [skipped, ...meta.forwardLogs].slice(0, 50);
    return skipped;
  }

  const origin = (
    process.env.NEXT_PUBLIC_PUBLIC_ORIGIN || "https://fitcad.app"
  ).replace(/\/$/, "");
  const sendRes = await sendOutboundEmail({
    to: targetEmail,
    subject: `[FitCAD-FORWARD] 新規お問い合わせ通知: ${params.inquiry.subject}`,
    text: [
      "FitCAD お問い合わせ転送通知（DBへ保存済み）",
      "",
      `種別: ${getInquiryCategoryLabel(params.inquiry.category)}`,
      `差出人: ${[params.inquiry.companyName, params.inquiry.name].filter(Boolean).join(" / ") || "未入力"} <${params.inquiry.email}>`,
      `件名: ${params.inquiry.subject}`,
      "",
      params.inquiry.body,
      "",
      `管理画面から返信してください: ${origin}/sysadmin`,
      "※ループ防止のため、この転送メールへ直接返信しないでください。",
    ].join("\n"),
    headers: {
      "Auto-Submitted": "auto-generated",
      "X-Auto-Response-Suppress": "All",
      Precedence: "bulk",
      "X-FitCAD-Forward-Loop": "1",
    },
  });

  const entry: InquiryForwardLogEntry = {
    id: crypto.randomUUID(),
    sentAt: new Date().toISOString(),
    targetEmail,
    trigger: params.trigger,
    status: sendRes.status,
    provider: sendRes.provider,
    providerMsgId: sendRes.providerMsgId || null,
    errorMessage: sendRes.errorMessage || null,
  };
  meta.forwardLogs = [entry, ...meta.forwardLogs].slice(0, 50);
  return entry;
}
