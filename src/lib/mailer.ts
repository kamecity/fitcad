/**
 * Outbound Email Delivery Abstraction (zero-dependency fetch-based).
 * Supports Resend (`RESEND_API_KEY`) and SendGrid (`SENDGRID_API_KEY`).
 * When neither key is configured, returns RECORD_ONLY so replies are still safely persisted in DB.
 */

export type MailProviderKind = "RESEND" | "SENDGRID" | "DISABLED";

export interface MailerStatus {
  configured: boolean;
  provider: MailProviderKind;
  fromAddress: string;
  label: string;
}

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}

export interface SendEmailResult {
  delivered: boolean;
  status: "SENT" | "FAILED" | "RECORD_ONLY";
  provider: MailProviderKind;
  providerMsgId?: string;
  errorMessage?: string;
  note?: string;
}

export function resolveMailProvider(): MailProviderKind {
  const explicit = (process.env.MAIL_PROVIDER || "").trim().toLowerCase();
  if (explicit === "disabled" || explicit === "none") return "DISABLED";
  if (explicit === "resend" && process.env.RESEND_API_KEY?.trim()) return "RESEND";
  if (explicit === "sendgrid" && process.env.SENDGRID_API_KEY?.trim()) return "SENDGRID";
  if (process.env.RESEND_API_KEY?.trim()) return "RESEND";
  if (process.env.SENDGRID_API_KEY?.trim()) return "SENDGRID";
  return "DISABLED";
}

export function getMailerStatus(): MailerStatus {
  const provider = resolveMailProvider();
  const fromAddress =
    (process.env.MAIL_FROM || "").trim() ||
    "FitCAD 運営事務局 <no-reply@fitcad.app>";
  if (provider === "RESEND") {
    return {
      configured: true,
      provider,
      fromAddress,
      label: "Resend 連携中（送信者宛に直接メール送信）",
    };
  }
  if (provider === "SENDGRID") {
    return {
      configured: true,
      provider,
      fromAddress,
      label: "SendGrid 連携中（送信者宛に直接メール送信）",
    };
  }
  return {
    configured: false,
    provider: "DISABLED",
    fromAddress,
    label: "メール送信未設定（返信内容はDBに履歴保存のみ）",
  };
}

export async function sendOutboundEmail(
  input: SendEmailInput
): Promise<SendEmailResult> {
  const provider = resolveMailProvider();
  const fromAddress =
    (process.env.MAIL_FROM || "").trim() ||
    "FitCAD 運営事務局 <no-reply@fitcad.app>";
  const replyTo = (input.replyTo || process.env.MAIL_REPLY_TO || "").trim();

  if (provider === "DISABLED") {
    return {
      delivered: false,
      status: "RECORD_ONLY",
      provider: "DISABLED",
      note: "メール送信プロバイダ未設定のため返信履歴のみDBに保存しました（RESEND_API_KEY または SENDGRID_API_KEY を設定すると送信者へ直接メール送信されます）。",
    };
  }

  try {
    if (provider === "RESEND") {
      const apiKey = process.env.RESEND_API_KEY!.trim();
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [input.to],
          subject: input.subject,
          text: input.text,
          ...(replyTo ? { reply_to: replyTo } : {}),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
      };
      if (!res.ok) {
        return {
          delivered: false,
          status: "FAILED",
          provider,
          errorMessage: json.message || `Resend HTTP ${res.status}`,
        };
      }
      return {
        delivered: true,
        status: "SENT",
        provider,
        providerMsgId: json.id,
      };
    }

    // SendGrid
    const apiKey = process.env.SENDGRID_API_KEY!.trim();
    const angleMatch = fromAddress.match(/^(.+?)\s*<([^>]+)>$/);
    const fromObj = angleMatch
      ? { name: angleMatch[1].trim(), email: angleMatch[2].trim() }
      : { email: fromAddress };
    const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: input.to }] }],
        from: fromObj,
        ...(replyTo ? { reply_to: { email: replyTo } } : {}),
        subject: input.subject,
        content: [{ type: "text/plain", value: input.text }],
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return {
        delivered: false,
        status: "FAILED",
        provider,
        errorMessage: errText.slice(0, 240) || `SendGrid HTTP ${res.status}`,
      };
    }
    return {
      delivered: true,
      status: "SENT",
      provider,
      providerMsgId: res.headers.get("x-message-id") || undefined,
    };
  } catch (err) {
    return {
      delivered: false,
      status: "FAILED",
      provider,
      errorMessage: err instanceof Error ? err.message : "Mail send error",
    };
  }
}
