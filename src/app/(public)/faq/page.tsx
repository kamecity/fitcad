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
    category: "1. 料金プランとお支払いについて",
    items: [
      {
        q: "無料プランに試用期間の制限はありますか？",
        a: "期間制限はありません。個人無料プラン（図面10枚 / 10MB / 2.5D干渉チェック月5回）および法人無料トライアル（最大3名 / 図面100枚 / 500MB / 月5回）はクレジットカード登録なしで継続してご利用いただけます。",
      },
      {
        q: "月額110円（税込）の「個人広告非表示（Ad-Free）」プランは何が変わりますか？",
        a: "図面枚数上限（10枚）や保管容量上限（10MB）、2.5D干渉チェック回数（月5回）は個人無料プランと同じまま、広告枠のみを非表示にできる軽量プランです。図面枚数や干渉チェック無制限が必要な場合は「個人スタンダード（Pro）」以上をご選択ください。",
      },
      {
        q: "法人スタンダードプランは銀行振込や請求書払いに対応していますか？",
        a: "月額契約はクレジットカード決済に対応しており、年額契約ではクレジットカードに加えて銀行振込（Stripe バーチャル口座による自動入金消込）をご利用いただけます。領収書や請求書は管理画面（/admin）の Stripe ポータルからいつでもダウンロード可能です。",
      },
    ],
  },
  {
    category: "2. 2.5D干渉チェックの回数制限と仕組みについて",
    items: [
      {
        q: "無料プランの「月5回」はいつリセットされますか？",
        a: "日本時間（JST）の毎月1日 0:00 に自動リセットされます。個人スタンダード（Pro）、個人上位（Max）、および法人スタンダードプランでは回数無制限で実行できます。",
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
    category: "4. 退会と解約について",
    items: [
      {
        q: "有料プランを解約すると、すぐに図面が見られなくなりますか？",
        a: "いいえ。解約手続きを行っても現在の契約期間満了日までは有料機能のまま利用でき、満了日を迎えると自動的に無料プランへ移行します。作成済みの図面データが自動削除されることはなく、引き続き閲覧やDXF形式・JWW形式でのダウンロードが可能です。",
      },
    ],
  },
  {
    category: "5. 法人アカウント管理と退職・外注切り離しについて",
    items: [
      {
        q: "会社専用のGoogle Workspaceがなくても法人プランを使えますか？",
        a: "はい。社員や外注パートナー個人の @gmail.com アカウントのまま、法人管理者が発行した招待リンクを開くだけで法人ワークスペースへ参加できます。画面上部のスイッチャーから個人用と複数法人用のワークスペースを瞬時に切り替えられます。",
      },
      {
        q: "社員の退職や協力会社との契約終了時にデータ持ち出しを防ぐにはどうすればよいですか？",
        a: "法人管理画面（/admin）のメンバー一覧から「アクセス遮断（REVOKED）」を実行すると、相手の個人アカウント自体を削除することなく、当法人ワークスペースへのアクセス権のみが即座に遮断されます。そのメンバーが作成した図面やコメント履歴は法人側にそのまま残ります。",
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
          まずは無料プランで2D作図・JWW/DXF互換・2.5D干渉チェックをお試しいただけます。
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/pricing"
            className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            料金プランを見る
          </Link>
          <Link
            href="/login"
            className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-xs font-bold"
          >
            無料で始める
          </Link>
        </div>
      </div>
    </div>
  );
}
