import React from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { LEGAL_INFO } from "@/lib/legal";

export const metadata: Metadata = {
  title: "プライバシーポリシー | FitCAD",
  description: "FitCAD における個人情報および図面データの取扱い方針",
};

export default function PrivacyPolicyPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold">
          プライバシーポリシー
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          制定および施行日: {LEGAL_INFO.effectiveDate}
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
        <p>
          {LEGAL_INFO.sellerName}（以下「当事業者」といいます）は、「{LEGAL_INFO.serviceName}」（以下「本サービス」といいます）における利用者の個人情報および登録データの保護を重要な責務と認識し、個人情報の保護に関する法律（個人情報保護法）その他関連法令を遵守して以下のとおり取り扱います。
        </p>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            1. 取得する情報
          </h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              <strong>Google 認証情報:</strong> Google OAuth 2.0 / Firebase Authentication を通じて提供される一意識別子（sub）、メールアドレス、表示名、プロフィール画像URL（Google カレンダーや Google ドライブ等の過剰な権限は取得しません）。
            </li>
            <li>
              <strong>ワークスペースおよび契約情報:</strong> 法人名・屋号、所属ロール、招待履歴、Stripe 顧客IDおよびサブスクリプション契約状態（クレジットカード番号そのものは当事業者のサーバーを通過・保存せず、Stripe, Inc. が直接管理します）。
            </li>
            <li>
              <strong>図面および業務データ:</strong> 利用者が作成および取り込んだ 2D 図面データ、3Dモデルと干渉チェック設定、干渉チェック結果、ピンコメントおよび返信内容。
            </li>
            <li>
              <strong>非会員共有閲覧時の端末識別情報:</strong> QR 共有リンクでコメント投稿時に入力された表示名、端末識別用クッキーおよびブラウザのローカル設定（テーマや線幅等の端末設定）。
            </li>
            <li>
              <strong>利用ログおよび技術情報:</strong> アクセス日時、IPアドレス、ユーザーエージェント、月間干渉チェック実行回数等のクォータ計測情報。
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            2. 利用目的
          </h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>本サービスの本人認証、ワークスペース切替および招待・権限管理のため</li>
            <li>2D 作図、3Dモデル、干渉チェック、QR 図面共有およびピンコメント機能の提供のため</li>
            <li>利用料金の請求、決済処理、契約プランおよびクォータ上限の管理のため</li>
            <li>不正アクセスの検知・防止、セキュリティ確保およびシステム障害調査のため</li>
            <li>法令または利用規約に基づく対応および重要なお知らせの通知のため</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            3. 外部委託先および利用インフラ
          </h2>
          <p>
            当事業者は、適切な安全管理措置を講じている以下のクラウド基盤および決済事業者にデータ処理の一部を委託しています。法令に基づく場合を除き、本人の同意なくこれら以外の第三者へ個人データを提供しません。
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              <strong>Google Cloud（Google LLC）:</strong> アプリケーション実行基盤（Cloud Run 東京リージョン）およびデータベース（Cloud SQL 東京リージョン）
            </li>
            <li>
              <strong>Google Firebase Authentication（Google LLC）:</strong> Google ログイン認証基盤
            </li>
            <li>
              <strong>Stripe, Inc.:</strong> クレジットカード決済、銀行振込バーチャル口座消込および請求書・領収書ポータル提供
            </li>
            <li>
              <strong>Cloudflare, Inc.（利用時）:</strong> ブラウザ圧縮済み添付画像等のオブジェクトストレージ配信基盤
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            4. 安全管理措置
          </h2>
          <p>
            当事業者は、全通信の暗号化、安全なセッション管理、認証情報の暗号化保管、ワークスペース単位のデータ分離、ならびに退職者や外注終了者の即時アクセス停止機能により、データの漏えい、滅失、毀損の防止に努めます。また、干渉チェックの演算処理はお使いのブラウザ内で実行されます。
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            5. 保有個人データの開示・訂正・削除請求窓口
          </h2>
          <p>
            ご本人からの保有個人データの利用目的通知、開示、訂正、追加、削除または利用停止のご請求については、本人確認のうえ法令に従い速やかに対応いたします。以下の窓口まで電子メールにてご連絡ください。
          </p>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 text-xs space-y-1">
            <div>事業者名: {LEGAL_INFO.sellerName}</div>
            <div>責任者: {LEGAL_INFO.representativeName}</div>
            <div>
              お問い合わせ: 「
              <Link href="/contact" className="text-blue-600 hover:underline font-semibold">
                お問い合わせフォーム
              </Link>
              」よりご連絡ください。
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
