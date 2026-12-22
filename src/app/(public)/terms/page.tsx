import React from "react";
import type { Metadata } from "next";
import { LEGAL_INFO } from "@/lib/legal";
import { SELF_SERVICE_SUPPORT_POLICY_TEXT } from "@/lib/plans";

export const metadata: Metadata = {
  title: "利用規約 | FitCAD",
  description: "FitCAD クラウド 2D / 2.5D CAD サービスの利用規約",
};

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold">FitCAD 利用規約</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          制定および施行日: {LEGAL_INFO.effectiveDate}
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
        <p>
          この利用規約（以下「本規約」といいます）は、{LEGAL_INFO.sellerName}（以下「当事業者」といいます）が提供する建設施工管理向けクラウド CAD サービス「{LEGAL_INFO.serviceName}」（以下「本サービス」といいます）の利用条件を定めるものです。利用者（個人契約者、法人契約者、所属メンバー、ならびに共有リンク経由の閲覧者を含みます）は、本規約に同意のうえ本サービスを利用するものとします。
        </p>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            第1条（アカウント登録とGoogle認証）
          </h2>
          <p>
            1. 本サービスの会員機能は Google OAuth 2.0 による個人 Google アカウント認証を基盤とします。利用者は自己の責任において Google アカウントを適切に管理するものとし、第三者による不正使用について当事業者は故意または重過失がある場合を除き責任を負いません。
          </p>
          <p>
            2. 当事業者は認証に必要な最小限の基本プロフィール情報（メールアドレス、表示名、識別子）のみを取得し、カレンダーやドライブ等の外部データへのアクセス権限は要求しません。
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            第2条（法人ワークスペースおよびメンバー権限管理）
          </h2>
          <p>
            1. 法人ワークスペースのオーナー（OWNER）および管理者（ADMIN）は、契約シート数の範囲内で招待リンクを発行し、社員または協力会社パートナーを参加させることができます。
          </p>
          <p>
            2. 退職または業務委託契約の終了等に伴い、法人管理者が対象メンバーの所属状態を「アクセス遮断（REVOKED）」に変更した場合、当該メンバーによる当該法人ワークスペースへのアクセスは即時に遮断されます。当該メンバーが法人ワークスペース内で作成した図面データ、2.5Dモデル設定およびコメント履歴は当該法人ワークスペースに帰属して保持され、個人の Google アカウント自体は削除されません。
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            第3条（料金プランおよび決済）
          </h2>
          <p>
            1. 有料プランの利用料金、登録図面数上限、保管容量上限および月間2.5D干渉チェック回数上限は、本サイト上の「料金プラン」ページに定めるとおりとします。
          </p>
          <p>
            2. 利用料金の決済は Stripe, Inc. の決済基盤を通じて行われます。法人スタンダードプランにおいて契約期間途中に契約シート上限を変更した場合、Stripe の日割り計算機能に基づき次回請求または即時請求にて精算されます。
          </p>
          <p>
            3. 支払期日までに決済が完了しない場合（PAST_DUE 等）、当事業者は有料機能の制限または無料プランへの変更を行うことがあります。
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            第4条（解約および無料プランへの移行）
          </h2>
          <p>
            1. 利用者は契約設定画面または法人管理画面からいつでも有料プランの解約予約を行うことができます。
          </p>
          <p>
            2. 解約予約を行った場合でも、現在の契約期間満了日までは有料プランの機能を継続して利用でき、期間満了日をもって自動的に無料プラン（個人無料または法人無料）へ移行します。既に支払われた利用料金の日割り返金は行いません。
          </p>
          <p>
            3. 無料プランへ移行した後、無料プランの上限を超過している既存図面データは閲覧および出力が維持されますが、上限以下に整理するか再度有料プランを契約するまで新規図面の追加等は制限されます。
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            第5条（サポート方針）
          </h2>
          <p>{SELF_SERVICE_SUPPORT_POLICY_TEXT}</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            第6条（知的財産権および図面データの帰属）
          </h2>
          <p>
            1. 本サービスのプログラム、UI、アルゴリズムおよびドキュメントに関する知的財産権は当事業者に帰属します。
          </p>
          <p>
            2. 利用者が本サービス上で作成またはアップロードした図面データ、コメントおよび関連情報の権利は当該利用者または所属法人に留保されます。当事業者は本サービスの提供、保守、障害調査およびバックアップの目的の範囲内でのみこれらを取り扱います。
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            第7条（禁止事項）
          </h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>法令または公序良俗に違反する行為</li>
            <li>本サービスのリバースエンジニアリング、逆コンパイル、スクレイピングまたは不正アクセス行為</li>
            <li>サーバーまたはネットワークに過度な負荷を与える行為</li>
            <li>第三者の著作権、商標権、営業秘密その他の権利を侵害する図面やデータを登録・公開する行為</li>
            <li>招待リンクまたは共有リンクを不正な目的で不特定多数へ拡散する行為</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            第8条（サービスの変更・中断・免責）
          </h2>
          <p>
            1. 本サービスが提供する寸法計測および2.5D干渉チェック結果は施工検討の補助情報であり、実際の設計図書や現場実測・構造計算の正確性および施工安全性を保証するものではありません。最終的な施工判断は利用者の責任において行うものとします。
          </p>
          <p>
            2. システム保守、クラウド基盤や決済基盤の障害、天災地変その他やむを得ない事由により本サービスを一時中断することがあります。
          </p>
          <p>
            3. 当事業者が利用者に対して損害賠償責任を負う場合（当事業者の故意または重過失による場合を除きます）、賠償額の上限は損害発生月の直近1か月間に当該利用者が当事業者へ実際に支払った本サービス利用料金相当額とします。
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            第9条（規約変更および準拠法・管轄裁判所）
          </h2>
          <p>
            1. 当事業者は必要に応じて本規約を改定できるものとし、重要な変更を行う場合は本サイト上での掲示等により周知します。
          </p>
          <p>
            2. 本規約は日本法に準拠して解釈されるものとし、本サービスに関して紛争が生じた場合は東京地方裁判所を第一審の専属的合意管轄裁判所とします。
          </p>
        </section>
      </div>
    </div>
  );
}
