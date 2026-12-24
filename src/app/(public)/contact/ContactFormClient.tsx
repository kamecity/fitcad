"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Mail, Send } from "lucide-react";
import { INQUIRY_CATEGORY_OPTIONS } from "@/lib/inquiries";

export function ContactFormClient() {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [category, setCategory] = useState<string>("GENERAL");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [website, setWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/public/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          name: name.trim(),
          companyName: companyName.trim(),
          category,
          subject: subject.trim(),
          body: body.trim(),
          website,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        id?: string;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setError(json.error || "送信に失敗しました。時間をおいて再度お試しください。");
        return;
      }
      setSubmittedId(json.id || "received");
      setEmail("");
      setName("");
      setCompanyName("");
      setCategory("GENERAL");
      setSubject("");
      setBody("");
    } catch {
      setError("通信エラーが発生しました。時間をおいて再度お試しください。");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 space-y-8">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 dark:bg-blue-950 px-3 py-1 text-xs font-bold text-blue-700 dark:text-blue-300">
          <Mail className="h-3.5 w-3.5" />
          <span>お問い合わせ窓口</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
          お問い合わせフォーム
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          サービスに関するご質問や法人導入のご相談、特定商取引法に基づく開示請求などはこちらからお送りください。一般的な操作や仕様については{" "}
          <Link href="/faq" className="text-blue-600 hover:underline font-semibold">
            よくある質問
          </Link>{" "}
          もあわせてご確認ください。
        </p>
      </div>

      {submittedId ? (
        <div
          data-testid="contact-submit-success"
          className="rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-6 space-y-4"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <h2 className="font-bold text-base text-emerald-900 dark:text-emerald-200">
                お問い合わせを受け付けました
              </h2>
              <p className="text-xs sm:text-sm text-emerald-800 dark:text-emerald-300 leading-relaxed">
                ご入力いただいたメールアドレス宛に順次ご返信いたします。
              </p>
              <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
                受付番号: {submittedId}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => setSubmittedId(null)}
              className="rounded-lg border border-emerald-400 dark:border-emerald-700 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition"
            >
              続けてお問い合わせを送る
            </button>
            <Link
              href="/"
              className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-bold text-white transition"
            >
              トップページへ戻る
            </Link>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          data-testid="contact-form"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-7 space-y-5 shadow-sm"
        >
          {/* Honeypot field hidden from human users */}
          <div className="hidden" aria-hidden="true">
            <label>
              Website
              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </label>
          </div>

          {error && (
            <div
              data-testid="contact-form-error"
              className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-semibold text-rose-800 dark:text-rose-200"
            >
              {error}
            </div>
          )}

          <label className="block space-y-1.5 text-xs sm:text-sm">
            <span className="font-bold text-slate-800 dark:text-slate-100">
              メールアドレス
              <span className="ml-1.5 rounded bg-rose-100 dark:bg-rose-950 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                必須
              </span>
            </span>
            <input
              type="email"
              required
              data-testid="contact-email-input"
              placeholder="example@company.co.jp"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
            />
          </label>

          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5 text-xs sm:text-sm">
              <span className="font-bold text-slate-800 dark:text-slate-100">
                お名前
              </span>
              <input
                type="text"
                data-testid="contact-name-input"
                maxLength={100}
                placeholder="例: 山田 太郎"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
              />
            </label>
            <label className="block space-y-1.5 text-xs sm:text-sm">
              <span className="font-bold text-slate-800 dark:text-slate-100">
                会社名
              </span>
              <input
                type="text"
                data-testid="contact-company-input"
                maxLength={120}
                placeholder="例: 株式会社サンプル建設"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
              />
            </label>
          </div>

          <label className="block space-y-1.5 text-xs sm:text-sm">
            <span className="font-bold text-slate-800 dark:text-slate-100">
              問い合わせ種別
            </span>
            <select
              data-testid="contact-category-select"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
            >
              {INQUIRY_CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1.5 text-xs sm:text-sm">
            <span className="font-bold text-slate-800 dark:text-slate-100">
              件名
              <span className="ml-1.5 rounded bg-rose-100 dark:bg-rose-950 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                必須
              </span>
            </span>
            <input
              type="text"
              required
              data-testid="contact-subject-input"
              maxLength={120}
              placeholder="お問い合わせの概要を入力してください"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
            />
          </label>

          <label className="block space-y-1.5 text-xs sm:text-sm">
            <span className="font-bold text-slate-800 dark:text-slate-100">
              本文
              <span className="ml-1.5 rounded bg-rose-100 dark:bg-rose-950 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                必須
              </span>
            </span>
            <textarea
              required
              rows={6}
              data-testid="contact-body-input"
              maxLength={5000}
              placeholder="お問い合わせ内容をご記入ください"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm leading-relaxed focus:outline-none focus:border-blue-500"
            />
          </label>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              送信いただいた個人情報は{" "}
              <Link href="/privacy" className="text-blue-600 hover:underline">
                プライバシーポリシー
              </Link>{" "}
              に基づき適切に管理いたします。
            </p>
            <button
              type="submit"
              disabled={submitting}
              data-testid="contact-submit-btn"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition"
            >
              <Send className="h-4 w-4" />
              <span>{submitting ? "送信中..." : "送信する"}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
