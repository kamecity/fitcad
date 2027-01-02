import React from "react";

/**
 * トップページ（/）の「主な機能」4カード向けクリーンルームUIサムネイル
 * 他社商標、不要な中黒、12px未満フォントを含まないオリジナル軽量表現
 */

export function FeatureThumb2dCad() {
  return (
    <div
      data-testid="lp-feature-thumb-2d"
      className="relative aspect-[16/9] w-full overflow-hidden rounded-xl border border-slate-700/80 bg-slate-950 text-slate-200 select-none"
      aria-hidden="true"
    >
      {/* Mini category toolbar */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs">
        <div className="flex items-center gap-1.5 overflow-hidden">
          <span className="rounded bg-blue-600 px-1.5 py-0.5 font-semibold text-white">
            作図
          </span>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
            選択
          </span>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
            編集
          </span>
          <span className="hidden sm:inline rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
            注釈
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0 font-mono text-xs">
          <span className="rounded border border-sky-500/50 bg-sky-500/15 px-1.5 py-0.5 text-sky-300">
            DXF
          </span>
          <span className="rounded border border-indigo-500/50 bg-indigo-500/15 px-1.5 py-0.5 text-indigo-300">
            JWW
          </span>
          <span className="rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 text-slate-300">
            PDF
          </span>
        </div>
      </div>

      {/* Clean 2D architectural floor plan SVG (no clash overlays) */}
      <svg
        viewBox="0 0 360 155"
        className="block h-[calc(100%-56px)] w-full bg-slate-950"
        role="presentation"
      >
        <defs>
          <pattern
            id="fc-lp-2d-grid"
            width="18"
            height="18"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 18 0 L 0 0 0 18"
              fill="none"
              stroke="#1e293b"
              strokeWidth="0.7"
            />
          </pattern>
        </defs>
        <rect width="360" height="155" fill="url(#fc-lp-2d-grid)" />

        {/* Grid axes */}
        <line
          x1="56"
          y1="10"
          x2="56"
          y2="136"
          stroke="#64748b"
          strokeDasharray="6 3 1.5 3"
          strokeWidth="0.9"
        />
        <line
          x1="304"
          y1="10"
          x2="304"
          y2="136"
          stroke="#64748b"
          strokeDasharray="6 3 1.5 3"
          strokeWidth="0.9"
        />
        <line
          x1="28"
          y1="30"
          x2="332"
          y2="30"
          stroke="#64748b"
          strokeDasharray="6 3 1.5 3"
          strokeWidth="0.9"
        />
        <line
          x1="28"
          y1="114"
          x2="332"
          y2="114"
          stroke="#64748b"
          strokeDasharray="6 3 1.5 3"
          strokeWidth="0.9"
        />

        {/* Structural walls */}
        <rect
          x="56"
          y="30"
          width="248"
          height="84"
          fill="rgba(30,41,59,0.35)"
          stroke="#e2e8f0"
          strokeWidth="2.4"
        />
        {/* Partition wall & door opening */}
        <line x1="176" y1="30" x2="176" y2="76" stroke="#cbd5e1" strokeWidth="1.8" />
        <line x1="176" y1="98" x2="176" y2="114" stroke="#cbd5e1" strokeWidth="1.8" />
        <line x1="176" y1="98" x2="198" y2="98" stroke="#38bdf8" strokeWidth="1.4" />
        <path
          d="M 198 98 A 22 22 0 0 0 176 76"
          fill="none"
          stroke="#38bdf8"
          strokeWidth="1.1"
          strokeDasharray="3 2"
        />

        {/* Outer window mark */}
        <line x1="110" y1="27" x2="152" y2="27" stroke="#38bdf8" strokeWidth="1.6" />
        <line x1="110" y1="33" x2="152" y2="33" stroke="#38bdf8" strokeWidth="1.6" />

        {/* Columns */}
        {[
          [48, 22],
          [296, 22],
          [48, 106],
          [296, 106],
        ].map(([cx, cy], idx) => (
          <rect
            key={idx}
            x={cx}
            y={cy}
            width="16"
            height="16"
            fill="#0f172a"
            stroke="#f8fafc"
            strokeWidth="2"
          />
        ))}

        {/* Dimension line */}
        <line x1="56" y1="134" x2="304" y2="134" stroke="#a78bfa" strokeWidth="1.2" />
        <line x1="56" y1="128" x2="56" y2="140" stroke="#a78bfa" strokeWidth="1.2" />
        <line x1="304" y1="128" x2="304" y2="140" stroke="#a78bfa" strokeWidth="1.2" />
        <rect x="158" y="125" width="44" height="16" rx="3" fill="#0f172a" />
        <text
          x="180"
          y="137"
          textAnchor="middle"
          fill="#ddd6fe"
          fontSize="12"
          fontFamily="monospace"
        >
          7,200
        </text>
      </svg>

      {/* Bottom status strip */}
      <div className="flex items-center justify-between border-t border-slate-800 bg-slate-900 px-2.5 py-1 text-xs text-slate-300">
        <div className="flex items-center gap-2">
          <span className="text-emerald-400">スナップ</span>
          <span className="text-sky-400">直交</span>
          <span>図面枠</span>
        </div>
        <span className="font-mono text-slate-400">A3 / 1:100</span>
      </div>
    </div>
  );
}

export function FeatureThumb3dClash() {
  return (
    <div
      data-testid="lp-feature-thumb-3d"
      className="relative aspect-[16/9] w-full overflow-hidden rounded-xl border border-slate-700/80 bg-slate-950 text-slate-200 select-none"
      aria-hidden="true"
    >
      {/* Top 3D bar */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200">
            鳥瞰
          </span>
          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-emerald-300">
            2Dシート
          </span>
        </div>
        <span className="rounded bg-rose-600/90 px-2 py-0.5 font-semibold text-white">
          干渉チェック
        </span>
      </div>

      {/* Isometric 3D frame + MEP duct + clash highlight */}
      <svg
        viewBox="0 0 360 165"
        className="block h-[calc(100%-30px)] w-full bg-gradient-to-b from-slate-950 to-slate-900"
        role="presentation"
      >
        {/* Ground plane */}
        <polygon
          points="42,118 180,58 318,118 180,154"
          fill="rgba(30,41,59,0.55)"
          stroke="#334155"
          strokeWidth="1"
        />
        {/* Blue structural check line */}
        <line
          x1="78"
          y1="108"
          x2="282"
          y2="108"
          stroke="#38bdf8"
          strokeWidth="1.4"
          strokeDasharray="5 3"
        />
        {/* RC Columns */}
        <polygon points="88,42 104,35 104,116 88,123" fill="#475569" stroke="#cbd5e1" strokeWidth="1.1" />
        <polygon points="104,35 118,41 118,122 104,116" fill="#334155" stroke="#cbd5e1" strokeWidth="1.1" />

        <polygon points="242,42 258,35 258,116 242,123" fill="#475569" stroke="#cbd5e1" strokeWidth="1.1" />
        <polygon points="258,35 272,41 272,122 258,116" fill="#334155" stroke="#cbd5e1" strokeWidth="1.1" />

        {/* Back beam */}
        <polygon
          points="104,48 258,48 258,64 104,64"
          fill="rgba(148,163,184,0.45)"
          stroke="#e2e8f0"
          strokeWidth="1.3"
        />
        {/* Translucent upper wall */}
        <polygon
          points="104,18 258,18 258,48 104,48"
          fill="rgba(56,189,248,0.16)"
          stroke="#7dd3fc"
          strokeWidth="1"
        />

        {/* Green MEP duct crossing beam */}
        <line
          x1="158"
          y1="16"
          x2="206"
          y2="128"
          stroke="#22c55e"
          strokeWidth="8"
          strokeLinecap="round"
          opacity="0.88"
        />
        <line
          x1="158"
          y1="16"
          x2="206"
          y2="128"
          stroke="#bbf7d0"
          strokeWidth="2"
          strokeLinecap="round"
          opacity="0.65"
        />

        {/* Clash highlight ring */}
        <circle
          cx="176"
          cy="56"
          r="19"
          fill="rgba(239,68,68,0.28)"
          stroke="#ef4444"
          strokeWidth="2.5"
        />
        <circle cx="176" cy="56" r="6" fill="#ef4444" />

        {/* Callout badge */}
        <rect
          x="204"
          y="66"
          width="96"
          height="22"
          rx="5"
          fill="#7f1d1d"
          stroke="#f87171"
          strokeWidth="1.2"
        />
        <text
          x="252"
          y="81"
          textAnchor="middle"
          fill="#fee2e2"
          fontSize="12"
          fontWeight="bold"
        >
          干渉候補 #1
        </text>
        <line
          x1="194"
          y1="62"
          x2="204"
          y2="74"
          stroke="#f87171"
          strokeWidth="1.2"
        />
      </svg>
    </div>
  );
}

export function FeatureThumbPinComments() {
  return (
    <div
      data-testid="lp-feature-thumb-pins"
      className="relative grid aspect-[16/9] w-full grid-cols-12 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-100 dark:bg-slate-900 select-none"
      aria-hidden="true"
    >
      {/* Left drawing area with teardrop pins */}
      <div className="col-span-7 relative bg-slate-950">
        <svg viewBox="0 0 210 180" className="h-full w-full" role="presentation">
          {/* Minimal architectural linework */}
          <line x1="20" y1="45" x2="190" y2="45" stroke="#475569" strokeWidth="1.2" strokeDasharray="5 3" />
          <line x1="20" y1="125" x2="190" y2="125" stroke="#475569" strokeWidth="1.2" strokeDasharray="5 3" />
          <line x1="65" y1="18" x2="65" y2="162" stroke="#475569" strokeWidth="1.2" strokeDasharray="5 3" />
          <line x1="150" y1="18" x2="150" y2="162" stroke="#475569" strokeWidth="1.2" strokeDasharray="5 3" />
          <rect x="65" y="45" width="85" height="80" fill="rgba(51,65,85,0.35)" stroke="#cbd5e1" strokeWidth="1.8" />
          <line x1="65" y1="85" x2="150" y2="85" stroke="#94a3b8" strokeWidth="1.4" />

          {/* Pin #1 (red / open) */}
          <path
            d="M84 68 C73 53 69 44 69 38 A15 15 0 1 1 99 38 C99 44 95 53 84 68 Z"
            fill="#ef4444"
            stroke="#ffffff"
            strokeWidth="1.5"
          />
          <text x="84" y="42" textAnchor="middle" fill="#ffffff" fontSize="12" fontWeight="bold">
            1
          </text>

          {/* Pin #2 (amber / answered) */}
          <path
            d="M148 106 C137 91 133 82 133 76 A15 15 0 1 1 163 76 C163 82 159 91 148 106 Z"
            fill="#f59e0b"
            stroke="#ffffff"
            strokeWidth="1.5"
          />
          <text x="148" y="80" textAnchor="middle" fill="#ffffff" fontSize="12" fontWeight="bold">
            2
          </text>

          {/* Pin #3 (emerald / resolved) */}
          <path
            d="M96 146 C85 131 81 122 81 116 A15 15 0 1 1 111 116 C111 122 107 131 96 146 Z"
            fill="#10b981"
            stroke="#ffffff"
            strokeWidth="1.5"
          />
          <text x="96" y="120" textAnchor="middle" fill="#ffffff" fontSize="12" fontWeight="bold">
            3
          </text>
        </svg>
      </div>

      {/* Right thread status card */}
      <div className="col-span-5 flex flex-col justify-center gap-1.5 bg-white dark:bg-slate-900 p-2 text-xs border-l border-slate-200 dark:border-slate-800">
        <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 px-2 py-1">
          <div className="flex items-center justify-between gap-1">
            <span className="font-bold text-rose-700 dark:text-rose-300">#1</span>
            <span className="rounded bg-rose-600 px-1.5 py-0.5 text-white font-semibold">
              依頼中
            </span>
          </div>
          <div className="mt-0.5 truncate text-slate-700 dark:text-slate-300">
            スリーブ位置確認
          </div>
        </div>
        <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-2 py-1">
          <div className="flex items-center justify-between gap-1">
            <span className="font-bold text-amber-800 dark:text-amber-300">#2</span>
            <span className="rounded bg-amber-500 px-1.5 py-0.5 text-white font-semibold">
              回答あり
            </span>
          </div>
        </div>
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-1">
          <div className="flex items-center justify-between gap-1">
            <span className="font-bold text-emerald-800 dark:text-emerald-300">#3</span>
            <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-white font-semibold">
              クローズ
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function FeatureThumbQrShare() {
  return (
    <div
      data-testid="lp-feature-thumb-qr"
      className="relative flex aspect-[16/9] w-full items-center justify-center gap-3 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700/80 bg-gradient-to-br from-blue-50 via-white to-slate-100 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 p-3 select-none"
      aria-hidden="true"
    >
      {/* QR Code Card */}
      <div className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-2 shadow-sm shrink-0">
        <svg viewBox="0 0 64 64" className="h-16 w-16 sm:h-20 sm:w-20" role="presentation">
          <rect width="64" height="64" fill="#ffffff" />
          {/* Finder top-left */}
          <rect x="4" y="4" width="18" height="18" fill="#0f172a" />
          <rect x="7" y="7" width="12" height="12" fill="#ffffff" />
          <rect x="10" y="10" width="6" height="6" fill="#0f172a" />
          {/* Finder top-right */}
          <rect x="42" y="4" width="18" height="18" fill="#0f172a" />
          <rect x="45" y="7" width="12" height="12" fill="#ffffff" />
          <rect x="48" y="10" width="6" height="6" fill="#0f172a" />
          {/* Finder bottom-left */}
          <rect x="4" y="42" width="18" height="18" fill="#0f172a" />
          <rect x="7" y="45" width="12" height="12" fill="#ffffff" />
          <rect x="10" y="48" width="6" height="6" fill="#0f172a" />
          {/* Data modules */}
          <rect x="26" y="6" width="4" height="4" fill="#0f172a" />
          <rect x="34" y="6" width="4" height="4" fill="#0f172a" />
          <rect x="26" y="14" width="8" height="4" fill="#0f172a" />
          <rect x="6" y="26" width="4" height="4" fill="#0f172a" />
          <rect x="14" y="26" width="8" height="4" fill="#0f172a" />
          <rect x="26" y="24" width="12" height="8" fill="#2563eb" />
          <rect x="42" y="26" width="6" height="4" fill="#0f172a" />
          <rect x="52" y="26" width="8" height="4" fill="#0f172a" />
          <rect x="6" y="34" width="10" height="4" fill="#0f172a" />
          <rect x="22" y="36" width="6" height="6" fill="#0f172a" />
          <rect x="34" y="36" width="8" height="4" fill="#0f172a" />
          <rect x="48" y="34" width="12" height="6" fill="#0f172a" />
          <rect x="28" y="46" width="6" height="6" fill="#0f172a" />
          <rect x="38" y="44" width="10" height="4" fill="#0f172a" />
          <rect x="52" y="44" width="8" height="8" fill="#0f172a" />
          <rect x="26" y="56" width="10" height="4" fill="#0f172a" />
          <rect x="42" y="54" width="8" height="6" fill="#0f172a" />
        </svg>
        <span className="rounded bg-blue-50 px-1.5 py-0.5 text-xs font-bold text-blue-700 whitespace-nowrap">
          登録不要
        </span>
      </div>

      {/* Browser / tablet preview mockup */}
      <div className="flex flex-1 min-w-0 flex-col overflow-hidden rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-950 shadow-md h-full max-h-[126px]">
        <div className="flex items-center justify-between gap-1.5 border-b border-slate-800 bg-slate-900 px-2 py-1 text-xs">
          <span className="truncate font-semibold text-emerald-300">
            閲覧専用ビュー
          </span>
          <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
            期限設定
          </span>
        </div>
        <div className="relative flex-1 p-2">
          <svg viewBox="0 0 180 76" className="h-full w-full" role="presentation">
            <rect x="12" y="8" width="156" height="60" fill="rgba(30,41,59,0.55)" stroke="#cbd5e1" strokeWidth="1.4" />
            <line x1="78" y1="8" x2="78" y2="68" stroke="#94a3b8" strokeWidth="1.1" />
            <line x1="78" y1="38" x2="168" y2="38" stroke="#94a3b8" strokeWidth="1.1" />
            <circle cx="118" cy="26" r="10" fill="rgba(59,130,246,0.25)" stroke="#60a5fa" strokeWidth="1.5" />
            <circle cx="118" cy="26" r="3.5" fill="#60a5fa" />
          </svg>
          <span className="absolute bottom-1.5 right-1.5 rounded bg-blue-600/90 px-1.5 py-0.5 text-xs font-semibold text-white">
            ピン返信
          </span>
        </div>
      </div>
    </div>
  );
}
