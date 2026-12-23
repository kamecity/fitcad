import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { SELF_SERVICE_SUPPORT_POLICY_TEXT } from "@/lib/plans";

export const metadata: Metadata = {
  title: "よくある質問（FAQ） | FitCAD",
  description:
    "FitCADの料金プラン、2.5D干渉チェック回数制限、QR図面共有、解約、法人メンバー管理、動作環境に関するよくある質問",
};

interface FaqCategory {
  category: string;
  items: { q: string; a: string }[];
}

const FAQ_SECTIONS: FaqCategory[] = [
  {
    category: "1. プランのご提供状況について",
    items: [
      {
        q: "現在利用できるプランは何ですか？無料プランに試用期間の制限はありますか？",
        a: "現在は個人無料プラン（登録図面10枚 / 保管容量10MB / 2.5D干渉チェック月5回）のみご提供しており、期間制限やクレジットカード登録なしで継続してご利用いただけます。",
      },
      {
        q: "個人向けの有料プラン（広告非表示・上位容量）や法人プランはいつから申し込めますか？",
        a: "個人広告非表示プラン、個人上位プラン、および法人プランは現在準備中（近日公開）です。受付開始時はプランページおよびアプリ内でお知らせいたします。",
      },
    ],
  },
  {
    category: "2. 2.5D干渉チェックの回数制限と仕組みについて",
    items: [
      {
        q: "無料プランの「月5回」はいつリセットされますか？",
        a: "日本時間（JST）の毎月1日 0:00 に自動リセットされます（回数無制限の上位プランは現在準備中です）。",
      },
      {
        q: "重い図面で2.5D干渉チェックを実行してもサーバーに図面処理が滞留しませんか？",
        a: "FitCADの2.5Dモデル生成および空間干渉チェック演算は、お使いのブラウザ内（Web Worker）で完結して実行されます。サーバー側には軽量な干渉サマリーと空間コメントのみが保存されるため、安定したレスポンスで利用できます。",
      },
    ],
  },
  {
    category: "3. QR共有（非会員の閲覧とピンコメント）について",
    items: [
      {
        q: "QRコードを受け取った現場職人や協力会社もFitCADへのアカウント登録が必要ですか？",
        a: "アカウント登録は不要です。紙図面の右下QRコードやタブレット画面のQRコードを読み取るだけで、ブラウザから図面や2.5Dモデルを閲覧し、ピンを置いてコメントや返信を投稿できます（共有リンク発行時に有効期限やコメント可否を制御できます）。",
      },
      {
        q: "非会員として閲覧していた協力会社が後からGoogleログインした場合どうなりますか？",
        a: "同じ端末のブラウザからGoogleログインすると、それまで閲覧・コメントしていた共有図面やモデルが自動的にご自身のワークスペースの「共有図面」一覧へ引き継がれます。",
      },
    ],
  },
  {
    category: "4. 図面データの整理とエクスポートについて",
    items: [
      {
        q: "図面枚数（10枚）や保管容量（10MB）の上限に達した場合はどうすればよいですか？",
        a: "作成済みの図面はいつでもDXF形式やJWW形式、PDF形式で手元にダウンロードでき、不要になった図面を一覧画面から削除することで空き枠を確保できます（現在、有料プランへのアップグレード受付は準備中です）。",
      },
    ],
  },
  {
    category: "5. 法人ワークスペース機能（準備中）について",
    items: [
      {
        q: "将来提供予定の法人プランではどのような管理ができますか？",
        a: "社員や協力会社パートナー個人の @gmail.com アカウントを招待リンクで法人ワークスペースへ追加でき、契約終了時は法人管理画面（/admin）からアクセス権のみを即座に遮断（REVOKED）できる設計です。現在、新規法人プランのお申し込みは準備中です。",
      },
    ],
  },
  {
    category: "6. 動作環境とファイル互換について",
    items: [
      {
        q: "対応ブラウザと対応ファイル形式を教えてください。",
        a: "PC（Windows / macOS）およびタブレット・スマートフォン（iPadOS / iOS / Android）の最新版 Google Chrome、Microsoft Edge、Safari で動作します。DXF形式およびJWW形式の読み込み・書き出し、ならびにカラーモード切替対応のPDF出力に対応しています。",
      },
    ],
  },
];

export default function FaqPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 space-y-10">
      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold">
          よくある質問（FAQ）
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          料金プラン、2.5D干渉チェック、QR図面共有、法人メンバー管理に関する代表的な質問をまとめています。ログイン後は画面上部の「マニュアル」から全作図ツールの自動生成操作マニュアルも閲覧できます。
        </p>
      </div>

      <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-xs font-medium text-amber-900 dark:text-amber-200">
        {SELF_SERVICE_SUPPORT_POLICY_TEXT}
      </div>

      <div className="space-y-8">
        {FAQ_SECTIONS.map((sec) => (
          <section key={sec.category} className="space-y-3">
            <h2 className="text-lg font-bold text-blue-700 dark:text-blue-300">
              {sec.category}
            </h2>
            <div className="space-y-3">
              {sec.items.map((item) => (
                <div
                  key={item.q}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2"
                >
                  <h3 className="font-bold text-sm sm:text-base">
                    Q. {item.q}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    A. {item.a}
                  </p>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
          個人無料プラン（10図面 / 10MB）で2D作図・DXF/JWW互換・2.5D干渉チェックをお試しいただけます。
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/pricing"
            className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            プラン詳細を見る
          </Link>
          <Link
            href="/login"
            className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-xs font-bold"
          >
            無料で始める（10図面 / 10MB）
          </Link>
        </div>
      </div>
    </div>
  );
}
