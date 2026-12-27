"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Briefcase,
  CheckCircle2,
  ChevronDown,
  Lock,
  MapPin,
  MessageSquare,
  RotateCcw,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import {
  worldToScreen,
  type CommentDisplayMode,
  type ViewportTransform,
} from "@/lib/cad/renderer";
export type { CommentDisplayMode };
import type { PaperSize, Point2D } from "@/lib/cad/types";

export type DrawingCommentStatus = "OPEN" | "ANSWERED" | "RESOLVED";

export const COMMENT_STATUS_META: Record<
  DrawingCommentStatus,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    dotClass: string;
  }
> = {
  OPEN: {
    label: "依頼中（未回答）",
    shortLabel: "依頼中",
    badgeClass:
      "bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800",
    dotClass: "bg-rose-600",
  },
  ANSWERED: {
    label: "回答あり（確認待ち）",
    shortLabel: "回答あり",
    badgeClass:
      "bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800",
    dotClass: "bg-amber-600",
  },
  RESOLVED: {
    label: "クローズ（完了）",
    shortLabel: "クローズ",
    badgeClass:
      "bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800",
    dotClass: "bg-emerald-600",
  },
};

export interface DrawingCommentReplyItem {
  id: string;
  body: string;
  authorId: string | null;
  authorName: string;
  isGuestAuthor?: boolean;
  createdAt: string;
}

export interface DrawingCommentItem {
  id: string;
  pinNo: number;
  worldX: number;
  worldY: number;
  body: string;
  status: DrawingCommentStatus;
  authorId: string | null;
  authorName: string;
  isGuestAuthor?: boolean;
  isOwnGuestComment?: boolean;
  resolvedAt: string | null;
  resolvedByName: string | null;
  createdAt: string;
  updatedAt?: string;
  replies: DrawingCommentReplyItem[];
}

export interface SwitcherDataPayload {
  projects: {
    id: string;
    name: string;
    isDefaultWork: boolean;
  }[];
  folders: {
    id: string;
    projectId: string;
    parentId: string | null;
    name: string;
  }[];
  drawings: {
    id: string;
    projectId: string;
    folderId: string | null;
    title: string;
    drawingNumber: string;
    isProtected?: boolean;
    currentRevisionNo?: number;
  }[];
}

/**
 * キャンバス上にオーバーレイ描画する番号付きピン群
 * （CADエンティティ・JWW形式/DXF形式出力・デフォルト印刷とは完全に分離）
 */
export function CanvasCommentPinsOverlay({
  comments,
  vp,
  filterMode,
  activeCommentId,
  onSelectPin,
}: {
  comments: DrawingCommentItem[];
  vp: ViewportTransform;
  filterMode: "all" | DrawingCommentStatus;
  activeCommentId: string | null;
  onSelectPin: (comment: DrawingCommentItem) => void;
}) {
  const visiblePins = useMemo(
    () =>
      filterMode === "all"
        ? comments
        : comments.filter((c) => c.status === filterMode),
    [comments, filterMode]
  );

  if (visiblePins.length === 0) return null;

  return (
    <div
      aria-label="ピン留めコメントレイヤー"
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
    >
      {visiblePins.map((c) => {
        const scr = worldToScreen({ x: c.worldX, y: c.worldY }, vp);
        const isHighlighted = activeCommentId === c.id;
        const meta = COMMENT_STATUS_META[c.status] || COMMENT_STATUS_META.OPEN;
        const triangleBorderClass =
          c.status === "RESOLVED"
            ? "border-t-emerald-600"
            : c.status === "ANSWERED"
              ? "border-t-amber-600"
              : "border-t-rose-600";

        return (
          <button
            key={c.id}
            type="button"
            data-testid={`canvas-comment-pin-${c.pinNo}`}
            onClick={(e) => {
              e.stopPropagation();
              onSelectPin(c);
            }}
            onTouchEnd={(e) => {
              e.stopPropagation();
              onSelectPin(c);
            }}
            style={{
              left: `${scr.x}px`,
              top: `${scr.y}px`,
              transform: "translate(-50%, -100%)",
            }}
            title={`#${c.pinNo} (${meta.shortLabel}) ${c.authorName}: ${c.body}`}
            className={`pointer-events-auto absolute flex flex-col items-center group transition-transform ${
              isHighlighted ? "z-30 scale-125" : "z-10 hover:scale-110"
            }`}
          >
            <span
              className={`inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-full text-[11px] font-extrabold shadow-lg border-2 text-white border-white ${meta.dotClass} ${
                isHighlighted
                  ? "ring-4 ring-amber-300 dark:ring-amber-400"
                  : ""
              }`}
            >
              {c.status === "RESOLVED" ? `✓${c.pinNo}` : c.pinNo}
            </span>
            <span
              className={`w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-t-[6px] -mt-0.5 ${triangleBorderClass}`}
            />
          </button>
        );
      })}
    </div>
  );
}

/**
 * 新規ピン配置時のコメント入力ポップオーバー（QR共有ゲストの任意名前・任意肩書入力およびログイン中プリセットに対応）
 */
export function NewPinCommentDialog({
  point,
  busy,
  isGuestViewer = false,
  authenticatedAuthorLabel = null,
  initialGuestName = "",
  initialGuestTitle = "",
  onSubmit,
  onCancel,
}: {
  point: Point2D;
  busy: boolean;
  isGuestViewer?: boolean;
  authenticatedAuthorLabel?: string | null;
  requireGuestName?: boolean;
  initialGuestName?: string;
  initialGuestTitle?: string;
  onSubmit: (
    body: string,
    guestName?: string,
    guestTitle?: string
  ) => Promise<void>;
  onCancel: () => void;
}) {
  const [text, setText] = useState("");
  const [guestName, setGuestName] = useState(initialGuestName);
  const [guestTitle, setGuestTitle] = useState(initialGuestTitle);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 select-auto">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim() || busy) return;
          void onSubmit(
            text.trim(),
            isGuestViewer ? guestName.trim() : undefined,
            isGuestViewer ? guestTitle.trim() : undefined
          );
        }}
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-3 text-xs shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-bold text-sm">
            <MapPin className="h-4 w-4 text-rose-600" />
            <span>ピン留めコメントを追加</span>
          </div>
          <span className="font-mono text-[11px] text-slate-500">
            X:{Math.round(point.x)} / Y:{Math.round(point.y)} mm
          </span>
        </div>

        {!isGuestViewer && authenticatedAuthorLabel && (
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-[11px] text-slate-600 dark:text-slate-300">
            投稿者表示（自動セット）:{" "}
            <b className="text-slate-900 dark:text-white">
              {authenticatedAuthorLabel}
            </b>
          </div>
        )}

        {isGuestViewer && (
          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                  表示名（任意）
                </label>
                <input
                  type="text"
                  maxLength={60}
                  data-testid="guest-comment-name-input"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="例: 施工組 施工太郎"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                  肩書（任意）
                </label>
                <input
                  type="text"
                  maxLength={60}
                  data-testid="guest-comment-title-input"
                  value={guestTitle}
                  onChange={(e) => setGuestTitle(e.target.value)}
                  placeholder="例: 職長"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>
            </div>
            <p className="text-[10px] text-slate-500">
              空欄のまま送信すると「匿名」として表示されます。入力した名前は次回以降自動入力されます。
            </p>
          </div>
        )}

        <textarea
          ref={textareaRef}
          required
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="現場確認事項や納まり修正指示を入力してください（DXF形式/JWW形式や印刷データには混入しません）"
          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
        />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-1.5 font-medium"
          >
            キャンセル
          </button>
          <button
            type="submit"
            disabled={busy || !text.trim()}
            className="rounded-lg bg-rose-600 hover:bg-rose-700 px-4 py-1.5 font-bold text-white disabled:opacity-50"
          >
            {busy ? "登録中..." : "ピンを配置して投稿"}
          </button>
        </div>
      </form>
    </div>
  );
}

/**
 * PC / タブレット / スマホ共通のコメント一覧パネル（3ステータスフィルタ＋双方向ジャンプ＋スレッド返信＋クローズ）
 */
export function CommentsListDrawer({
  comments,
  filterMode,
  onChangeFilterMode,
  activeCommentId,
  canEditCad,
  canComment,
  currentUserId,
  guestMode = false,
  savedGuestName = "",
  savedGuestTitle = "",
  authenticatedAuthorLabel = null,
  commentDisplayMode,
  onChangeCommentDisplayMode,
  pinAddMode = false,
  onTogglePinAddMode,
  isProtected = false,
  side = "right",
  displayMode = "overlay",
  onJumpToComment,
  onReply,
  onToggleResolve,
  onDeleteComment,
  onClose,
}: {
  comments: DrawingCommentItem[];
  filterMode: "all" | DrawingCommentStatus;
  onChangeFilterMode: (mode: "all" | DrawingCommentStatus) => void;
  activeCommentId: string | null;
  canEditCad: boolean;
  canComment: boolean;
  currentUserId: string;
  guestMode?: boolean;
  savedGuestName?: string;
  savedGuestTitle?: string;
  authenticatedAuthorLabel?: string | null;
  commentDisplayMode?: CommentDisplayMode;
  onChangeCommentDisplayMode?: (mode: CommentDisplayMode) => void;
  pinAddMode?: boolean;
  onTogglePinAddMode?: () => void;
  isProtected?: boolean;
  side?: "left" | "right";
  displayMode?: "docked" | "overlay";
  onJumpToComment: (comment: DrawingCommentItem) => void;
  onReply: (
    commentId: string,
    body: string,
    guestName?: string,
    guestTitle?: string
  ) => Promise<void>;
  onToggleResolve: (
    commentId: string,
    nextStatus: DrawingCommentStatus
  ) => Promise<void>;
  onDeleteComment?: (commentId: string) => Promise<void>;
  onClose: () => void;
}) {
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [guestReplyNameOverride, setGuestReplyNameOverride] = useState<string | null>(null);
  const [guestReplyTitleOverride, setGuestReplyTitleOverride] = useState<string | null>(null);
  const guestReplyName = guestReplyNameOverride ?? savedGuestName;
  const guestReplyTitle = guestReplyTitleOverride ?? savedGuestTitle;
  const [busyId, setBusyId] = useState<string | null>(null);

  const counts = useMemo(() => {
    let open = 0;
    let answered = 0;
    let resolved = 0;
    for (const c of comments) {
      if (c.status === "OPEN") open += 1;
      else if (c.status === "ANSWERED") answered += 1;
      else resolved += 1;
    }
    return { all: comments.length, open, answered, resolved };
  }, [comments]);

  const unresolvedCount = counts.open + counts.answered;

  const filtered = useMemo(
    () =>
      filterMode === "all"
        ? comments
        : comments.filter((c) => c.status === filterMode),
    [comments, filterMode]
  );

  useEffect(() => {
    if (!activeCommentId) return;
    const el = document.getElementById(`comment-thread-${activeCommentId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [activeCommentId]);

  const filterTabs: {
    key: "all" | DrawingCommentStatus;
    label: string;
    count: number;
    activeClass: string;
  }[] = [
    {
      key: "all",
      label: "すべて",
      count: counts.all,
      activeClass: "bg-slate-800 dark:bg-blue-600 text-white",
    },
    {
      key: "OPEN",
      label: "依頼中",
      count: counts.open,
      activeClass: "bg-rose-600 text-white",
    },
    {
      key: "ANSWERED",
      label: "回答あり",
      count: counts.answered,
      activeClass: "bg-amber-600 text-white",
    },
    {
      key: "RESOLVED",
      label: "クローズ",
      count: counts.resolved,
      activeClass: "bg-emerald-600 text-white",
    },
  ];

  const edgeBorderClass =
    side === "left"
      ? "border-r border-slate-200 dark:border-slate-800"
      : "border-l border-slate-200 dark:border-slate-800";
  const drawerPositionClass =
    displayMode === "docked"
      ? `absolute top-0 bottom-0 ${
          side === "left"
            ? "left-0 md:-left-96"
            : "right-0 md:-right-96"
        } z-30 w-full sm:w-96 md:shadow-none`
      : `absolute top-0 bottom-0 ${side === "left" ? "left-0" : "right-0"} z-30 w-full sm:w-96`;

  return (
    <aside
      data-testid="comments-list-panel"
      data-panel-side={side}
      data-panel-mode={displayMode}
      className={`${drawerPositionClass} ${edgeBorderClass} bg-white/98 dark:bg-slate-900/98 backdrop-blur shadow-2xl flex flex-col text-xs select-auto`}
    >
      <div className="shrink-0 px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-bold text-sm">
          <MessageSquare className="h-4 w-4 text-rose-600" />
          <span>コメント一覧</span>
          <span className="rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 px-2 py-0.5 text-[10px]">
            要対応 {unresolvedCount}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          title="コメント一覧を閉じる"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Sub-header controls: Add Comment (Edit & View modes) + 3-Stage Display Mode */}
      {((canComment && onTogglePinAddMode) || onChangeCommentDisplayMode) && (
        <div className="shrink-0 px-2.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-1.5">
          {canComment && onTogglePinAddMode && (
            <button
              type="button"
              data-testid="comments-drawer-pin-add-btn"
              aria-pressed={pinAddMode}
              onClick={onTogglePinAddMode}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                pinAddMode
                  ? "border-rose-600 bg-rose-600 text-white shadow-xs"
                  : "border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50"
              }`}
              title="ONにして図面上の座標をクリックまたはタップすると新規コメントピンを配置します"
            >
              <MapPin className="h-3.5 w-3.5" />
              <span>{pinAddMode ? "配置中（クリックで追加）" : "コメント追加"}</span>
            </button>
          )}
          {onChangeCommentDisplayMode && commentDisplayMode && (
            <div
              data-testid="comment-display-mode-group"
              className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5 text-[10px] font-bold"
            >
              {(
                [
                  { mode: "none", label: "表示なし" },
                  { mode: "pins", label: "ピン表示" },
                  { mode: "balloons", label: "吹き出し表示" },
                ] as { mode: CommentDisplayMode; label: string }[]
              ).map((opt) => {
                const active = commentDisplayMode === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    data-testid={`comment-display-mode-${opt.mode}`}
                    aria-pressed={active}
                    onClick={() => onChangeCommentDisplayMode(opt.mode)}
                    className={`rounded-md px-2 py-1 whitespace-nowrap transition ${
                      active
                        ? "bg-amber-500 text-white shadow-xs"
                        : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {!guestMode && commentDisplayMode !== "none" && (
        <div className="shrink-0 px-3 py-1 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[10px] text-slate-500 dark:text-slate-400">
          {isProtected
            ? "保護中の図面のため既存ピンの移動は無効です（コメント追加と返信は可能）"
            : "ピン先端が実座標です。ドラッグで位置を微調整できます"}
        </div>
      )}

      {/* 4 Filter Tabs: すべて / 依頼中 / 回答あり / クローズ */}
      <div className="shrink-0 px-2.5 py-2 border-b border-slate-200 dark:border-slate-800 grid grid-cols-4 gap-1 bg-slate-50 dark:bg-slate-950/60">
        {filterTabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            data-testid={`comments-filter-${tab.key}`}
            onClick={() => onChangeFilterMode(tab.key)}
            className={`rounded-lg py-1.5 px-1 text-[10px] font-bold transition truncate ${
              filterMode === tab.key
                ? `${tab.activeClass} shadow-xs`
                : "bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
            }`}
          >
            {tab.label} ({tab.count})
          </button>
        ))}
      </div>

      {!guestMode && authenticatedAuthorLabel && (
        <div className="shrink-0 px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[10px] text-slate-500">
          投稿者表示（自動セット）:{" "}
          <b className="text-slate-800 dark:text-slate-100">
            {authenticatedAuthorLabel}
          </b>
        </div>
      )}

      {guestMode && canComment && (
        <div className="shrink-0 px-3 py-2 border-b border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 space-y-1.5">
          <div className="text-[10px] font-bold text-amber-800 dark:text-amber-300">
            返信時の表示名（任意 / 空欄時は「匿名」と表示）
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="text"
              maxLength={60}
              data-testid="guest-drawer-name-input"
              value={guestReplyName}
              onChange={(e) => setGuestReplyNameOverride(e.target.value)}
              placeholder="例: 施工組 施工太郎"
              className="w-full rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-800 px-2 py-1 text-[11px]"
            />
            <input
              type="text"
              maxLength={60}
              data-testid="guest-drawer-title-input"
              value={guestReplyTitle}
              onChange={(e) => setGuestReplyTitleOverride(e.target.value)}
              placeholder="肩書（任意）"
              className="w-full rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-800 px-2 py-1 text-[11px]"
            />
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto fitcad-table-scroll p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2.5">
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-slate-500">
            {filterMode === "all"
              ? "まだピン留めコメントはありません。上の「コメント追加」から図面上に配置できます。"
              : `「${COMMENT_STATUS_META[filterMode].shortLabel}」のコメントはありません。`}
          </div>
        ) : (
          filtered.map((c) => {
            const isSelected = activeCommentId === c.id;
            const meta =
              COMMENT_STATUS_META[c.status] || COMMENT_STATUS_META.OPEN;
            const isAuthor =
              (currentUserId && c.authorId === currentUserId) ||
              Boolean(c.isOwnGuestComment);
            const canResolve = canEditCad || isAuthor;
            const canDelete = Boolean(onDeleteComment) && !guestMode && (canEditCad || (currentUserId && c.authorId === currentUserId));
            const draft = replyDrafts[c.id] || "";

            return (
              <div
                key={c.id}
                id={`comment-thread-${c.id}`}
                data-testid={`comment-list-item-${c.pinNo}`}
                onClick={() => onJumpToComment(c)}
                className={`rounded-xl border p-3 space-y-2 transition cursor-pointer ${
                  isSelected
                    ? "border-blue-500 bg-blue-50/40 dark:bg-blue-950/30 ring-1 ring-blue-500"
                    : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                    <span
                      className={`shrink-0 inline-flex items-center justify-center min-w-[22px] h-5 px-1.5 rounded-full text-[11px] font-extrabold text-white ${meta.dotClass}`}
                    >
                      #{c.pinNo}
                    </span>
                    <span
                      data-testid={`comment-status-badge-${c.pinNo}`}
                      className={`shrink-0 inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                    >
                      {meta.shortLabel}
                    </span>
                    <span className="font-bold truncate">{c.authorName}</span>
                    {c.isGuestAuthor && (
                      <span className="rounded bg-slate-200 dark:bg-slate-700 px-1 py-0.5 text-[9px] font-semibold text-slate-600 dark:text-slate-300">
                        ゲスト
                      </span>
                    )}
                    <span className="text-[10px] text-slate-400 shrink-0">
                      {new Date(c.createdAt).toLocaleString("ja-JP", {
                        month: "numeric",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>

                  {(canResolve || canDelete) && (
                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {canResolve && (
                        <button
                          type="button"
                          data-testid={`comment-resolve-btn-${c.pinNo}`}
                          disabled={busyId === c.id}
                          onClick={async () => {
                            setBusyId(c.id);
                            try {
                              await onToggleResolve(
                                c.id,
                                c.status === "RESOLVED" ? "OPEN" : "RESOLVED"
                              );
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className={`inline-flex items-center gap-0.5 rounded px-2 py-0.5 text-[10px] font-bold border ${
                            c.status !== "RESOLVED"
                              ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100"
                              : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100"
                          }`}
                        >
                          {c.status !== "RESOLVED" ? (
                            <>
                              <CheckCircle2 className="h-3 w-3" />
                              <span>クローズ</span>
                            </>
                          ) : (
                            <>
                              <RotateCcw className="h-3 w-3" />
                              <span>再開</span>
                            </>
                          )}
                        </button>
                      )}
                      {canDelete && onDeleteComment && (
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          title="コメントを削除"
                          onClick={async () => {
                            if (
                              !window.confirm(
                                `コメント #${c.pinNo} を削除しますか？`
                              )
                            ) {
                              return;
                            }
                            setBusyId(c.id);
                            try {
                              await onDeleteComment(c.id);
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="rounded p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <p className="text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                  {c.body}
                </p>

                <div className="text-[10px] font-mono text-slate-400 flex items-center justify-between">
                  <span>
                    座標 X:{Math.round(c.worldX)} / Y:{Math.round(c.worldY)} mm
                  </span>
                  {c.status === "RESOLVED" && (
                    <span className="text-emerald-600 dark:text-emerald-400 font-sans font-semibold">
                      クローズ済
                      {c.resolvedByName ? ` (${c.resolvedByName})` : ""}
                    </span>
                  )}
                  {c.status === "ANSWERED" && (
                    <span className="text-amber-700 dark:text-amber-400 font-sans font-semibold">
                      確認待ち
                    </span>
                  )}
                </div>

                {/* Replies Thread */}
                {c.replies.length > 0 && (
                  <div className="space-y-1.5 border-t border-slate-200/80 dark:border-slate-800 pt-2 pl-2">
                    {c.replies.map((r) => (
                      <div
                        key={r.id}
                        className="rounded-lg bg-slate-50 dark:bg-slate-950/70 px-2.5 py-1.5"
                      >
                        <div className="flex items-center justify-between text-[10px] text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <b className="text-slate-700 dark:text-slate-200">
                              {r.authorName}
                            </b>
                            {r.isGuestAuthor && (
                              <span className="rounded bg-slate-200 dark:bg-slate-700 px-1 py-0.2 text-[9px]">
                                ゲスト
                              </span>
                            )}
                          </span>
                          <span>
                            {new Date(r.createdAt).toLocaleString("ja-JP", {
                              month: "numeric",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        <div className="mt-0.5 text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                          {r.body}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Reply Input */}
                {canComment && (
                  <form
                    onClick={(e) => e.stopPropagation()}
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!draft.trim() || busyId === c.id) return;
                      setBusyId(c.id);
                      try {
                        await onReply(
                          c.id,
                          draft.trim(),
                          guestMode ? guestReplyName.trim() : undefined,
                          guestMode ? guestReplyTitle.trim() : undefined
                        );
                        setReplyDrafts((prev) => ({ ...prev, [c.id]: "" }));
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className="flex items-center gap-1 pt-1"
                  >
                    <input
                      type="text"
                      data-testid={`comment-reply-input-${c.pinNo}`}
                      value={draft}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({
                          ...prev,
                          [c.id]: e.target.value,
                        }))
                      }
                      placeholder="返信を入力（送信で「回答あり」に自動切替）"
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-[11px]"
                    />
                    <button
                      type="submit"
                      data-testid={`comment-reply-submit-${c.pinNo}`}
                      disabled={!draft.trim() || busyId === c.id}
                      className="rounded-lg bg-slate-800 dark:bg-blue-600 text-white px-2.5 py-1 font-bold disabled:opacity-40"
                      title="返信を送信"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </form>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}

/**
 * エディタ上部バーの図面即時切替ドロップダウン
 * - 現在開いている同じプロジェクト内のフォルダ・図面を最優先表示
 * - 図面番号・名称・フォルダ名でのインクリメンタル検索で他プロジェクトの図面にも即切替
 */
export function InEditorDrawingSwitcher({
  currentDrawingId,
  currentProject,
  drawingNumber,
  title,
  isProtected = false,
  switcherData,
  onRequestSwitch,
}: {
  currentDrawingId: string;
  currentProject: {
    id: string;
    name: string;
    isDefaultWork: boolean;
  };
  drawingNumber: string;
  title: string;
  isProtected?: boolean;
  switcherData: SwitcherDataPayload;
  onRequestSwitch: (targetDrawingId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const tId = setTimeout(() => searchInputRef.current?.focus(), 20);
    const onDocClick = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => {
      clearTimeout(tId);
      document.removeEventListener("mousedown", onDocClick);
    };
  }, [open]);

  const folderMap = useMemo(
    () => new Map(switcherData.folders.map((f) => [f.id, f])),
    [switcherData.folders]
  );

  const q = query.trim().toLowerCase();

  const { sameProjectDrawings, otherProjectGroups } = useMemo(() => {
    const matchesQuery = (d: SwitcherDataPayload["drawings"][number]) => {
      if (!q) return true;
      const folderName = d.folderId ? folderMap.get(d.folderId)?.name || "" : "";
      const projName =
        switcherData.projects.find((p) => p.id === d.projectId)?.name || "";
      return (
        d.title.toLowerCase().includes(q) ||
        d.drawingNumber.toLowerCase().includes(q) ||
        folderName.toLowerCase().includes(q) ||
        projName.toLowerCase().includes(q)
      );
    };

    const same = switcherData.drawings.filter(
      (d) => d.projectId === currentProject.id && matchesQuery(d)
    );

    const othersMap = new Map<
      string,
      {
        projectName: string;
        items: SwitcherDataPayload["drawings"];
      }
    >();
    for (const p of switcherData.projects) {
      if (p.id === currentProject.id) continue;
      const list = switcherData.drawings.filter(
        (d) => d.projectId === p.id && matchesQuery(d)
      );
      if (list.length > 0) {
        othersMap.set(p.id, { projectName: p.name, items: list });
      }
    }

    return {
      sameProjectDrawings: same,
      otherProjectGroups: Array.from(othersMap.entries()).map(([id, g]) => ({
        projectId: id,
        ...g,
      })),
    };
  }, [switcherData, currentProject.id, folderMap, q]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        data-testid="drawing-switcher-trigger"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-2.5 py-1 text-left transition max-w-[340px]"
        title="クリックして同じプロジェクトまたは別プロジェクトの図面へ即座に切り替え"
      >
        <span className="rounded bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-200 shrink-0 max-w-[96px] truncate">
          {currentProject.name}
        </span>
        <span className="font-mono font-bold text-blue-700 dark:text-blue-300 shrink-0">
          [{drawingNumber}]
        </span>
        <span className="font-bold truncate">{title}</span>
        {isProtected && (
          <span
            data-testid="editor-protected-badge"
            title="保護中（編集と削除はロックされています）"
            className="inline-flex items-center gap-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 px-1.5 py-0.2 text-[10px] font-bold shrink-0"
          >
            <Lock className="h-2.5 w-2.5" />
            <span>保護</span>
          </span>
        )}
        <ChevronDown className="h-3.5 w-3.5 text-slate-500 shrink-0" />
      </button>

      {open && (
        <div
          data-testid="drawing-switcher-menu"
          className="absolute left-0 top-full mt-1.5 z-50 w-96 max-w-[92vw] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden text-xs select-auto"
        >
          <div className="p-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
            <div className="relative flex items-center">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="図面番号・名称・フォルダ・プロジェクトで検索..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-8 pr-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto fitcad-table-scroll p-2 space-y-3">
            {/* Same Project Prioritized */}
            <div>
              <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300 flex items-center gap-1">
                <Briefcase className="h-3 w-3" />
                <span>現在のプロジェクト: {currentProject.name}</span>
              </div>
              {sameProjectDrawings.length === 0 ? (
                <div className="px-2 py-2 text-[11px] text-slate-400">
                  該当する図面がありません
                </div>
              ) : (
                <div className="space-y-0.5">
                  {sameProjectDrawings.map((d) => {
                    const isCurrent = d.id === currentDrawingId;
                    const folderName = d.folderId
                      ? folderMap.get(d.folderId)?.name
                      : null;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        data-switcher-drawing-id={d.id}
                        onClick={() => {
                          setOpen(false);
                          if (!isCurrent) {
                            onRequestSwitch(d.id);
                          }
                        }}
                        className={`w-full text-left rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 transition ${
                          isCurrent
                            ? "bg-blue-600 text-white font-bold"
                            : "hover:bg-slate-100 dark:hover:bg-slate-800"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 truncate">
                            <span className="font-mono text-[11px] shrink-0">
                              [{d.drawingNumber}]
                            </span>
                            <span className="truncate">{d.title}</span>
                          </div>
                          {folderName && (
                            <div
                              className={`text-[10px] truncate ${
                                isCurrent ? "text-blue-100" : "text-slate-400"
                              }`}
                            >
                              📁 {folderName}
                            </div>
                          )}
                        </div>
                        <span
                          className={`text-[10px] shrink-0 ${
                            isCurrent ? "text-blue-100" : "text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          {isCurrent ? "表示中" : d.isProtected ? "保護" : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Other Projects */}
            {otherProjectGroups.map((group) => (
              <div
                key={group.projectId}
                className="border-t border-slate-200 dark:border-slate-800 pt-2"
              >
                <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  他プロジェクト: {group.projectName}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((d) => {
                    const folderName = d.folderId
                      ? folderMap.get(d.folderId)?.name
                      : null;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        data-switcher-drawing-id={d.id}
                        onClick={() => {
                          setOpen(false);
                          onRequestSwitch(d.id);
                        }}
                        className="w-full text-left rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 truncate">
                            <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400 shrink-0">
                              [{d.drawingNumber}]
                            </span>
                            <span className="font-medium truncate">
                              {d.title}
                            </span>
                          </div>
                          {folderName && (
                            <div className="text-[10px] text-slate-400 truncate">
                              📁 {folderName}
                            </div>
                          )}
                        </div>
                        <span className="text-[10px] text-amber-700 dark:text-amber-300 shrink-0">
                          {d.isProtected ? "保護" : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * 未保存変更がある状態での図面切替確認ダイアログ（保存して切替 / 破棄して切替 / キャンセル）
 */
export function UnsavedSwitchConfirmDialog({
  busy,
  onSaveAndSwitch,
  onDiscardAndSwitch,
  onCancel,
}: {
  busy: boolean;
  onSaveAndSwitch: () => Promise<void>;
  onDiscardAndSwitch: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 select-auto">
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4 text-xs shadow-2xl">
        <h2 className="font-bold text-base">未保存の変更があります</h2>
        <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
          現在の図面に保存されていない編集内容があります。変更を保存してから別の図面へ切り替えますか？（現在の編集/閲覧モードとコメント一覧パネルの表示状態はそのまま引き継がれます）
        </p>
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2"
          >
            キャンセル
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onDiscardAndSwitch}
            className="rounded-lg border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 px-3.5 py-2 font-bold hover:bg-red-50 dark:hover:bg-red-950/50"
          >
            破棄して切替
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onSaveAndSwitch()}
            className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 font-bold text-white"
          >
            {busy ? "保存中..." : "保存して切替"}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * エディタからのJWW形式ダウンロード時・出力用紙サイズ＆縮尺指定ダイアログ
 */
export function EditorJwwExportDialog({
  drawingNumber,
  title,
  defaultPaperSize,
  defaultScale,
  onClose,
  onExported,
}: {
  drawingId: string;
  drawingNumber: string;
  title: string;
  defaultPaperSize: PaperSize;
  defaultScale: string;
  onClose: () => void;
  onExported: (paperSize: PaperSize, scale: string) => void;
}) {
  const [paper, setPaper] = useState<PaperSize>(defaultPaperSize);
  const [scale, setScale] = useState<string>(defaultScale);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 select-auto">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onExported(paper, scale);
        }}
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4 text-xs shadow-2xl"
      >
        <div>
          <h2 className="font-bold text-base">
            JWW形式ダウンロード設定 — [{drawingNumber}] {title}
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            マイページ（個人設定）の既定値（{defaultPaperSize} / {defaultScale}
            ）を初期表示しています。その場限りで用紙サイズと縮尺を変更して出力できます。
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block mb-1 font-semibold">
              出力用紙サイズ（A系）
            </label>
            <select
              value={paper}
              onChange={(e) => setPaper(e.target.value as PaperSize)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
            >
              {(["A4", "A3", "A2", "A1"] as const).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block mb-1 font-semibold">出力縮尺</label>
            <select
              value={scale}
              onChange={(e) => setScale(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
            >
              {[
                "1:10",
                "1:20",
                "1:30",
                "1:50",
                "1:100",
                "1:200",
                "1:500",
              ].map((sc) => (
                <option key={sc} value={sc}>
                  {sc}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2"
          >
            キャンセル
          </button>
          <button
            type="submit"
            className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 font-bold text-white"
          >
            JWW形式をダウンロード
          </button>
        </div>
      </form>
    </div>
  );
}
