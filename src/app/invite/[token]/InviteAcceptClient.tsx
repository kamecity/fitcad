"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, CheckCircle2 } from "lucide-react";

export function InviteAcceptClient({
  token,
  invitation,
  currentUser,
}: {
  token: string;
  invitation: {
    tenantName: string;
    tenantNumber: string;
    role: "OWNER" | "ADMIN" | "MEMBER";
    restrictedEmail: string | null;
    expiresAt: string | null;
  };
  currentUser: { email: string; displayName: string } | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleAcceptNow = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/public/invitations/${token}`, {
        method: "POST",
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setErr(data.error || "招待の承諾に失敗しました。");
        return;
      }
      router.push("/projects");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4 text-slate-900 dark:text-slate-100">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 shadow-lg space-y-5">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Building2 className="h-5 w-5" />
          </span>
          <div>
            <div className="text-xs text-slate-500">法人ワークスペース招待</div>
            <h1 className="text-lg font-bold">{invitation.tenantName}</h1>
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3.5 text-xs space-y-1.5">
          <div>
            テナント番号:{" "}
            <span className="font-mono font-bold">{invitation.tenantNumber}</span>
          </div>
          <div>
            参加ロール: <span className="font-bold">{invitation.role}</span>
          </div>
          {invitation.restrictedEmail && (
            <div>対象メール: {invitation.restrictedEmail}</div>
          )}
          {invitation.expiresAt && (
            <div>
              有効期限:{" "}
              {new Date(invitation.expiresAt).toLocaleDateString("ja-JP")}
            </div>
          )}
          <div className="text-slate-500 pt-1">
            ※個人の図面データはそのまま個人ワークスペースに保持され、上部メニューからいつでも切り替えられます。
          </div>
        </div>

        {err && (
          <div className="rounded-lg bg-rose-50 border border-rose-300 text-rose-700 px-3 py-2 text-xs">
            {err}
          </div>
        )}

        {currentUser ? (
          <div className="space-y-3">
            <div className="text-xs text-slate-600 dark:text-slate-300">
              ログイン中: <span className="font-bold">{currentUser.displayName}</span> (
              {currentUser.email})
            </div>
            <button
              type="button"
              disabled={busy}
              data-testid="accept-invite-btn"
              onClick={handleAcceptNow}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-3 text-sm font-bold shadow"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>この法人ワークスペースに参加する</span>
            </button>
          </div>
        ) : (
          <Link
            href={`/login?invite=${encodeURIComponent(token)}`}
            data-testid="login-to-accept-invite-link"
            className="block w-full text-center rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-3 text-sm font-bold shadow"
          >
            Googleアカウント（個人Gmail可）でログインして参加
          </Link>
        )}
      </div>
    </div>
  );
}
