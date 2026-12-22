"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { FolderOpen, MapPin, Maximize2, MessageSquare, QrCode, Share2 } from "lucide-react";
import {
  LanguageThemeControls,
  useAppPreferences,
} from "@/components/AppPreferencesProvider";
import {
  CommentsListDrawer,
  NewPinCommentDialog,
  type DrawingCommentItem,
  type DrawingCommentStatus,
} from "@/components/EditorCommentsAndModals";
import type { CadDocument, Point2D } from "@/lib/cad/types";
import { findBestSnapPoint } from "@/lib/cad/geometry";
import { recordGuestShareVisitInLocalStorage } from "@/lib/guest-promotion-client";
import {
  computeDynamicZoomLimits,
  computeFitViewport,
  hitTestTeardropPinScreen,
  renderCadScene,
  screenToWorld,
  worldToScreen,
  type CommentDisplayMode,
  type OverlayCommentItem,
  type ViewportTransform,
} from "@/lib/cad/renderer";

interface SharedDrawingPayload {
  title: string;
  drawingNumber: string;
  scale: string;
  paperSize: string;
  currentRevisionNo: number;
  isPinnedRevision?: boolean;
  pinnedRevisionNo?: number | null;
  companyName: string;
  cadData: Record<string, unknown>;
}

export function PublicQrViewerClient({
  token,
  requiresPasscode,
  initialFocusCommentId,
  initialDrawing,
}: {
  token: string;
  requiresPasscode: boolean;
  initialFocusCommentId?: string;
  initialDrawing: SharedDrawingPayload | null;
}) {
  const { t, resolvedDark, showGrid, lineWidthMode } = useAppPreferences();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [unlocked, setUnlocked] = useState(!requiresPasscode);
  const [passcode, setPasscode] = useState("");
  const [passError, setPassError] = useState(false);
  const [drawing, setDrawing] = useState<SharedDrawingPayload | null>(
    initialDrawing
  );
  const [doc, setDoc] = useState<CadDocument | null>(
    initialDrawing ? (initialDrawing.cadData as unknown as CadDocument) : null
  );
  const [qrImg, setQrImg] = useState<HTMLImageElement | null>(null);

  const [vp, setVp] = useState<ViewportTransform>({
    panX: 260,
    panY: 500,
    zoom: 0.065,
  });
  const [measureActive, setMeasureActive] = useState(false);
  const [measurePts, setMeasurePts] = useState<Point2D[]>([]);
  const initialFitDoneRef = useRef(false);
  const focusAppliedRef = useRef(false);

  // Guest Device Session & Comments
  const [guestDisplayName, setGuestDisplayName] = useState("");
  const [guestRawName, setGuestRawName] = useState("");
  const [guestTitle, setGuestTitle] = useState("");
  const [authenticatedAuthorLabel, setAuthenticatedAuthorLabel] = useState<
    string | null
  >(null);
  const [guestSessionReady, setGuestSessionReady] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [allowComments, setAllowComments] = useState(true);
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareQrDataUrl, setShareQrDataUrl] = useState("");
  const [shareUrlCopied, setShareUrlCopied] = useState(false);
  const [guestSharedCount, setGuestSharedCount] = useState(0);
  const [guestTaskCount, setGuestTaskCount] = useState(0);
  const [comments, setComments] = useState<DrawingCommentItem[]>([]);
  const [commentsPanelOpen, setCommentsPanelOpen] = useState(
    Boolean(initialFocusCommentId)
  );
  const [commentFilterMode, setCommentFilterMode] = useState<
    "all" | DrawingCommentStatus
  >("all");
  const [activeCommentId, setActiveCommentId] = useState<string | null>(
    initialFocusCommentId || null
  );
  const [hoveredCommentId, setHoveredCommentId] = useState<string | null>(null);
  const [commentDisplayMode, setCommentDisplayMode] =
    useState<CommentDisplayMode>(initialFocusCommentId ? "balloons" : "pins");
  const [pinAddMode, setPinAddMode] = useState(false);
  const [pendingPinPoint, setPendingPinPoint] = useState<Point2D | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const dragRef = useRef<{
    panning: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    pinchDist?: number;
    midSx?: number;
    midSy?: number;
  }>({ panning: false, moved: false, startX: 0, startY: 0, lastX: 0, lastY: 0 });

  const unresolvedCount = useMemo(
    () => comments.filter((c) => c.status !== "RESOLVED").length,
    [comments]
  );

  const overlayComments = useMemo<OverlayCommentItem[]>(() => {
    const filtered =
      commentFilterMode === "all"
        ? comments
        : comments.filter((c) => c.status === commentFilterMode);
    return filtered.map((c) => ({
      id: c.id,
      pinNo: c.pinNo,
      worldX: c.worldX,
      worldY: c.worldY,
      body: c.body,
      status: c.status,
      authorName: c.authorName,
      replyCount: c.replies.length,
    }));
  }, [comments, commentFilterMode]);

  // Register/refresh anonymous guest device cookie & load comments
  useEffect(() => {
    if (!unlocked) return;
    let cancelled = false;
    fetch(`/api/public/share/${token}/session`, {
      method: "POST",
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            guestDisplayName?: string | null;
            guestRawName?: string | null;
            guestTitle?: string | null;
            authenticatedAuthorLabel?: string | null;
            isAuthenticated?: boolean;
            allowComments?: boolean;
            sharedCount?: number;
            taskCount?: number;
            comments?: DrawingCommentItem[];
          } | null
        ) => {
          if (cancelled || !data) return;
          setGuestDisplayName(data.guestDisplayName || "");
          setGuestRawName(data.guestRawName || "");
          setGuestTitle(data.guestTitle || "");
          setAuthenticatedAuthorLabel(data.authenticatedAuthorLabel || null);
          setIsAuthenticated(Boolean(data.isAuthenticated));
          if (typeof data.allowComments === "boolean") {
            setAllowComments(data.allowComments);
          }
          setGuestSharedCount(data.sharedCount || 0);
          setGuestTaskCount(data.taskCount || 0);
          setComments(data.comments || []);
          setGuestSessionReady(true);
        }
      )
      .catch(() => {
        if (!cancelled) setGuestSessionReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [unlocked, token]);

  const handleZoomFit = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !canvas.parentElement || !doc) return;
    const { clientWidth, clientHeight } = canvas.parentElement;
    if (clientWidth > 20 && clientHeight > 20) {
      setVp(computeFitViewport(doc, clientWidth, clientHeight));
    }
  }, [doc]);

  // Initial fit once canvas & doc are ready
  useEffect(() => {
    if (!unlocked || !doc || initialFitDoneRef.current) return;
    const id = requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      if (canvas?.parentElement) {
        const { clientWidth, clientHeight } = canvas.parentElement;
        if (clientWidth > 20 && clientHeight > 20) {
          setVp(computeFitViewport(doc, clientWidth, clientHeight));
          initialFitDoneRef.current = true;
        }
      }
    });
    return () => cancelAnimationFrame(id);
  }, [unlocked, doc]);

  // Deep-link focus once comments are loaded
  useEffect(() => {
    if (!initialFocusCommentId || focusAppliedRef.current || comments.length === 0) return;
    const target = comments.find((c) => c.id === initialFocusCommentId);
    const canvas = canvasRef.current;
    if (!target || !canvas?.parentElement) return;
    focusAppliedRef.current = true;
    const cw = canvas.parentElement.clientWidth || 800;
    const ch = canvas.parentElement.clientHeight || 600;
    queueMicrotask(() => {
      setActiveCommentId(target.id);
      setCommentsPanelOpen(true);
      setCommentDisplayMode("balloons");
      setVp((prev) => ({
        ...prev,
        panX: cw / 2 - target.worldX * prev.zoom,
        panY: ch / 2 + target.worldY * prev.zoom,
      }));
    });
  }, [initialFocusCommentId, comments]);

  // Generate QR image if frame embeds QR
  useEffect(() => {
    let cancelled = false;
    if (!doc?.titleBlock?.qrEmbed?.enabled || typeof window === "undefined") {
      queueMicrotask(() => {
        if (!cancelled) setQrImg(null);
      });
      return () => {
        cancelled = true;
      };
    }
    const shareTok = doc.titleBlock.qrEmbed.shareToken || token;
    const url = `${window.location.origin}/v/${shareTok}`;
    void QRCode.toDataURL(url, {
      margin: 1,
      width: 240,
      errorCorrectionLevel: "M",
    }).then((dataUrl) => {
      if (cancelled) return;
      const img = new Image();
      img.onload = () => {
        if (!cancelled) setQrImg(img);
      };
      img.src = dataUrl;
    });
    return () => {
      cancelled = true;
    };
  }, [doc?.titleBlock?.qrEmbed?.enabled, doc?.titleBlock?.qrEmbed?.shareToken, token]);

  // Prevent browser page-wide pinch zoom
  useEffect(() => {
    const preventGesture = (ev: Event) => {
      ev.preventDefault();
    };
    const preventPageMultiTouch = (ev: TouchEvent) => {
      if (ev.touches.length >= 2) ev.preventDefault();
    };
    const preventPageCtrlWheel = (ev: WheelEvent) => {
      if (ev.ctrlKey) ev.preventDefault();
    };

    document.addEventListener("gesturestart", preventGesture, { passive: false });
    document.addEventListener("gesturechange", preventGesture, { passive: false });
    document.addEventListener("gestureend", preventGesture, { passive: false });
    document.addEventListener("touchmove", preventPageMultiTouch, { passive: false });
    document.addEventListener("wheel", preventPageCtrlWheel, { passive: false });

    return () => {
      document.removeEventListener("gesturestart", preventGesture);
      document.removeEventListener("gesturechange", preventGesture);
      document.removeEventListener("gestureend", preventGesture);
      document.removeEventListener("touchmove", preventPageMultiTouch);
      document.removeEventListener("wheel", preventPageCtrlWheel);
    };
  }, []);

  // Non-passive Canvas-only Wheel + 2-Finger Midpoint Pinch-Zoom & Pan
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !unlocked || !doc) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const stepFactor = e.ctrlKey
        ? Math.exp(-e.deltaY * 0.01)
        : e.deltaY < 0
          ? 1.15
          : 0.87;
      setVp((prev) => {
        const limits = computeDynamicZoomLimits(
          doc,
          rect.width || 800,
          rect.height || 600
        );
        const worldX = (sx - prev.panX) / prev.zoom;
        const worldY = (prev.panY - sy) / prev.zoom;
        const nextZoom = Math.max(
          limits.minZoom,
          Math.min(limits.maxZoom, prev.zoom * stepFactor)
        );
        return {
          zoom: nextZoom,
          panX: sx - worldX * nextZoom,
          panY: sy + worldY * nextZoom,
        };
      });
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
        e.stopPropagation();
        const rect = canvas.getBoundingClientRect();
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const curDist = Math.hypot(
          t1.clientX - t0.clientX,
          t1.clientY - t0.clientY
        );
        const curMidSx = (t0.clientX + t1.clientX) / 2 - rect.left;
        const curMidSy = (t0.clientY + t1.clientY) / 2 - rect.top;

        const prevDist = dragRef.current.pinchDist || curDist;
        const prevMidSx = dragRef.current.midSx ?? curMidSx;
        const prevMidSy = dragRef.current.midSy ?? curMidSy;

        const ratio = prevDist > 1 ? curDist / prevDist : 1;
        dragRef.current.pinchDist = curDist;
        dragRef.current.midSx = curMidSx;
        dragRef.current.midSy = curMidSy;

        setVp((prev) => {
          const limits = computeDynamicZoomLimits(
            doc,
            rect.width || 800,
            rect.height || 600
          );
          const worldX = (prevMidSx - prev.panX) / prev.zoom;
          const worldY = (prev.panY - prevMidSy) / prev.zoom;
          const nextZoom = Math.max(
            limits.minZoom,
            Math.min(limits.maxZoom, prev.zoom * ratio)
          );
          return {
            zoom: nextZoom,
            panX: curMidSx - worldX * nextZoom,
            panY: curMidSy + worldY * nextZoom,
          };
        });
      } else if (e.touches.length === 1 && dragRef.current.panning) {
        e.preventDefault();
        const t0 = e.touches[0];
        const dx = t0.clientX - dragRef.current.lastX;
        const dy = t0.clientY - dragRef.current.lastY;
        if (Math.hypot(t0.clientX - dragRef.current.startX, t0.clientY - dragRef.current.startY) > 4) {
          dragRef.current.moved = true;
        }
        dragRef.current.lastX = t0.clientX;
        dragRef.current.lastY = t0.clientY;
        setVp((prev) => ({
          ...prev,
          panX: prev.panX + dx,
          panY: prev.panY + dy,
        }));
      }
    };

    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("touchmove", onTouchMove);
    };
  }, [unlocked, doc]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassError(false);
    const res = await fetch(`/api/public/share/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passcode }),
    });
    if (!res.ok) {
      setPassError(true);
      return;
    }
    const json = (await res.json()) as {
      validPasscode: boolean;
      drawing?: SharedDrawingPayload;
    };
    if (!json.validPasscode || !json.drawing) {
      setPassError(true);
      return;
    }
    initialFitDoneRef.current = false;
    setDrawing(json.drawing);
    setDoc(json.drawing.cadData as unknown as CadDocument);
    setUnlocked(true);
  };

  const hitTestPin = useCallback(
    (sx: number, sy: number): OverlayCommentItem | null => {
      if (commentDisplayMode === "none") return null;
      for (let i = overlayComments.length - 1; i >= 0; i--) {
        const c = overlayComments[i];
        const sp = worldToScreen({ x: c.worldX, y: c.worldY }, vp);
        if (hitTestTeardropPinScreen(sx, sy, sp.x, sp.y)) {
          return c;
        }
      }
      return null;
    },
    [commentDisplayMode, overlayComments, vp]
  );

  const handleCreateGuestComment = useCallback(
    async (
      bodyText: string,
      guestNameInput?: string,
      guestTitleInput?: string
    ) => {
      if (!pendingPinPoint) return;
      setPinBusy(true);
      setNotice(null);
      try {
        const res = await fetch(`/api/public/share/${token}/comments`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            worldX: pendingPinPoint.x,
            worldY: pendingPinPoint.y,
            body: bodyText,
            guestName: guestNameInput ?? "",
            guestTitle: guestTitleInput ?? "",
          }),
        });
        const out = (await res.json()) as {
          ok?: boolean;
          guestDisplayName?: string;
          guestRawName?: string;
          guestTitle?: string;
          comment?: DrawingCommentItem;
          error?: string;
        };
        if (!res.ok || !out.comment) {
          setNotice(out.error || "コメント投稿に失敗しました。");
          return;
        }
        if (out.guestDisplayName !== undefined) {
          setGuestDisplayName(out.guestDisplayName);
        }
        if (out.guestRawName !== undefined) {
          setGuestRawName(out.guestRawName);
        }
        if (out.guestTitle !== undefined) {
          setGuestTitle(out.guestTitle);
        }
        const created = out.comment;
        setComments((prev) => [...prev, created]);
        setGuestTaskCount((n) => n + 1);
        setActiveCommentId(created.id);
        setPendingPinPoint(null);
        setPinAddMode(false);
        setCommentsPanelOpen(true);
        setNotice(`コメント #${created.pinNo} を投稿しました（依頼中）。`);
      } finally {
        setPinBusy(false);
      }
    },
    [token, pendingPinPoint]
  );

  const handleReplyGuestComment = useCallback(
    async (
      commentId: string,
      bodyText: string,
      guestNameInput?: string,
      guestTitleInput?: string
    ) => {
      const res = await fetch(
        `/api/public/share/${token}/comments/${commentId}`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            body: bodyText,
            guestName: guestNameInput ?? "",
            guestTitle: guestTitleInput ?? "",
          }),
        }
      );
      const out = (await res.json()) as {
        ok?: boolean;
        guestDisplayName?: string;
        guestRawName?: string;
        guestTitle?: string;
        commentStatus?: DrawingCommentStatus;
        commentUpdatedAt?: string;
        reply?: DrawingCommentItem["replies"][number];
        error?: string;
      };
      if (!res.ok || !out.reply) {
        setNotice(out.error || "返信送信に失敗しました。");
        return;
      }
      if (out.guestDisplayName !== undefined) {
        setGuestDisplayName(out.guestDisplayName);
      }
      if (out.guestRawName !== undefined) {
        setGuestRawName(out.guestRawName);
      }
      if (out.guestTitle !== undefined) {
        setGuestTitle(out.guestTitle);
      }
      const added = out.reply;
      const nextStatus: DrawingCommentStatus = out.commentStatus || "ANSWERED";
      setComments((prev) =>
        prev.map((c) =>
          c.id === commentId
            ? {
                ...c,
                status: nextStatus,
                resolvedAt: null,
                resolvedByName: null,
                updatedAt: out.commentUpdatedAt || added.createdAt,
                replies: [...c.replies, added],
              }
            : c
        )
      );
      setNotice("返信を送信しました（ステータスが「回答あり」へ更新されました）。");
    },
    [token]
  );

  const handleToggleGuestResolve = useCallback(
    async (commentId: string, nextStatus: DrawingCommentStatus) => {
      const res = await fetch(
        `/api/public/share/${token}/comments/${commentId}`,
        {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      const out = (await res.json()) as {
        ok?: boolean;
        status?: DrawingCommentStatus;
        resolvedAt?: string | null;
        resolvedByName?: string | null;
        error?: string;
      };
      if (!res.ok || !out.status) {
        setNotice(out.error || "ステータス変更に失敗しました。");
        return;
      }
      setComments((prev) =>
        prev.map((c) =>
          c.id === commentId
            ? {
                ...c,
                status: out.status!,
                resolvedAt: out.resolvedAt ?? null,
                resolvedByName: out.resolvedByName ?? null,
              }
            : c
        )
      );
    },
    [token]
  );

  const handleJumpToComment = useCallback((c: DrawingCommentItem) => {
    setActiveCommentId(c.id);
    const parent = canvasRef.current?.parentElement;
    if (!parent) return;
    const cw = parent.clientWidth || 800;
    const ch = parent.clientHeight || 600;
    setVp((prev) => ({
      ...prev,
      panX: cw / 2 - c.worldX * prev.zoom,
      panY: ch / 2 + c.worldY * prev.zoom,
    }));
  }, []);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      if (!canvas || !doc) return;
      const parent = canvas.parentElement;
      if (!parent) return;

      const dpr = window.devicePixelRatio || 1;
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      if (w <= 0 || h <= 0) return;
      const tw = Math.round(w * dpr);
      const th = Math.round(h * dpr);
      if (canvas.width !== tw || canvas.height !== th) {
        canvas.width = tw;
        canvas.height = th;
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      renderCadScene(ctx, w, h, doc, vp, {
        darkCanvas: resolvedDark,
        hideBackgroundGrid: !showGrid,
        lineWidthMode,
        selectedIds: new Set(),
        measurePoints: measurePts,
        qrImageElement: qrImg,
        overlayComments,
        hoveredCommentId,
        activeCommentId,
        commentDisplayMode,
      });
    });
    return () => cancelAnimationFrame(rafId);
  }, [
    doc,
    vp,
    resolvedDark,
    showGrid,
    lineWidthMode,
    measurePts,
    qrImg,
    overlayComments,
    hoveredCommentId,
    activeCommentId,
    commentDisplayMode,
  ]);

  if (!unlocked || !drawing || !doc) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-lg"
        >
          <div className="font-bold text-lg">{t("viewer.readonlyBadge")}</div>
          <p className="text-xs text-slate-500">{t("viewer.passcodePrompt")}</p>
          {passError && (
            <div className="text-xs text-red-600 font-semibold">
              パスコードが一致しません。
            </div>
          )}
          <input
            type="password"
            required
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-blue-600 hover:bg-blue-700 py-2.5 text-sm font-bold text-white"
          >
            図面を開く
          </button>
        </form>
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className="h-screen w-screen overflow-hidden flex flex-col bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 select-none"
    >
      <header className="shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="rounded bg-emerald-600 text-white px-2 py-0.5 text-xs font-bold">
            {t("viewer.readonlyBadge")}
          </span>
          <span
            className={`rounded px-2 py-0.5 text-[11px] font-bold ${
              drawing.isPinnedRevision
                ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                : "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300"
            }`}
          >
            {drawing.isPinnedRevision
              ? `版固定 (Rev.${drawing.pinnedRevisionNo})`
              : `最新版追従 (現在 Rev.${drawing.currentRevisionNo})`}
          </span>
          <div>
            <div className="font-bold text-sm">
              [{drawing.drawingNumber}] {drawing.title} (Rev.
              {drawing.currentRevisionNo})
            </div>
            <div className="text-[11px] text-slate-500">
              {drawing.companyName} | {drawing.paperSize} / {drawing.scale}
              {guestDisplayName ? ` | 閲覧名: ${guestDisplayName}` : ""}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {guestSessionReady && (
            <Link
              href={isAuthenticated ? "/projects" : "/guest"}
              data-testid="guest-portal-link"
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>
                {isAuthenticated
                  ? "図面一覧へ"
                  : `共有図面とタスク (${guestSharedCount}/${guestTaskCount})`}
              </span>
            </Link>
          )}
          {!isAuthenticated && (
            <Link
              href="/login?promote=1"
              data-testid="guest-promote-login-link"
              onClick={() =>
                recordGuestShareVisitInLocalStorage({
                  drawingToken: token,
                  displayName: guestDisplayName,
                })
              }
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 hover:bg-blue-700 px-2.5 py-1.5 text-xs font-bold text-white shadow-xs"
            >
              <span>アカウントで保存して管理</span>
            </Link>
          )}
          <button
            type="button"
            data-testid="viewer-share-qr-btn"
            onClick={async () => {
              setShowShareModal(true);
              setShareUrlCopied(false);
              if (typeof window !== "undefined") {
                const cleanUrl = `${window.location.origin}/v/${token}`;
                const dataUrl = await QRCode.toDataURL(cleanUrl, {
                  margin: 2,
                  width: 320,
                });
                setShareQrDataUrl(dataUrl);
              }
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-400 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100"
          >
            <QrCode className="h-3.5 w-3.5" />
            <span>共有</span>
          </button>
          {allowComments && (
            <button
              type="button"
              data-testid="guest-pin-add-toggle"
              onClick={() => {
                setMeasureActive(false);
                setPinAddMode((v) => !v);
              }}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                pinAddMode
                  ? "border-rose-600 bg-rose-600 text-white"
                  : "border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
              }`}
            >
              <MapPin className="h-3.5 w-3.5" />
              <span>{pinAddMode ? "コメント追加: ON" : "コメント追加"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              setCommentDisplayMode((v) =>
                v === "none" ? "pins" : v === "pins" ? "balloons" : "none"
              )
            }
            className={`rounded-lg border px-2 py-1.5 text-xs font-bold ${
              commentDisplayMode === "balloons"
                ? "border-amber-500 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300"
                : commentDisplayMode === "pins"
                  ? "border-blue-400 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300"
                  : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500"
            }`}
            title="コメント表示を切替（表示なし / ピン表示 / 吹き出し表示）"
          >
            {commentDisplayMode === "none"
              ? "表示なし"
              : commentDisplayMode === "pins"
                ? "ピン表示"
                : "吹き出し表示"}
          </button>
          <button
            type="button"
            data-testid="guest-comments-toggle"
            onClick={() => setCommentsPanelOpen((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
              commentsPanelOpen
                ? "border-rose-600 bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300"
                : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>コメント</span>
            {unresolvedCount > 0 && (
              <span className="rounded-full bg-rose-600 text-white px-1.5 text-[10px] font-extrabold">
                {unresolvedCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={handleZoomFit}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span>全体表示</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPinAddMode(false);
              setMeasureActive((v) => !v);
              setMeasurePts([]);
            }}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
              measureActive
                ? "bg-pink-600 text-white"
                : "border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            }`}
          >
            📏 {t("viewer.measureTool")}
          </button>
          <LanguageThemeControls />
        </div>
      </header>

      {notice && (
        <div className="shrink-0 bg-blue-50 dark:bg-blue-950/60 border-b border-blue-200 dark:border-blue-900 px-4 py-1 text-[11px] text-blue-800 dark:text-blue-200 flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="font-bold opacity-70 hover:opacity-100"
          >
            ×
          </button>
        </div>
      )}

      <div className="flex-1 flex overflow-hidden">
        {/* Layer Visibility Toggle Panel */}
        <aside className="hidden sm:block w-48 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 overflow-y-auto space-y-1 text-xs">
          <div className="font-bold text-[11px] text-slate-500 uppercase tracking-wider mb-1">
            レイヤー表示切替 ({doc.layers.length})
          </div>
          {doc.layers.map((layer) => (
            <label
              key={layer.id}
              className="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={layer.visible}
                onChange={(e) => {
                  setDoc({
                    ...doc,
                    layers: doc.layers.map((l) =>
                      l.id === layer.id
                        ? { ...l, visible: e.target.checked }
                        : l
                    ),
                  });
                }}
              />
              <span
                className="inline-block h-3 w-3 rounded-xs border border-slate-400 shrink-0"
                style={{ backgroundColor: layer.color }}
              />
              <span className="truncate">{layer.name}</span>
            </label>
          ))}
        </aside>

        {/* Interactive Read-Only Canvas (Canvas-Only Pinch-Zoom, Pan, Measure, Comment Pins) */}
        <div className="flex-1 relative overflow-hidden">
          <canvas
            ref={canvasRef}
            data-testid="guest-viewer-canvas"
            style={{ touchAction: "none" }}
            className={`touch-none block ${
              pinAddMode
                ? "cursor-cell"
                : "cursor-grab active:cursor-grabbing"
            }`}
            onMouseDown={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const sx = e.clientX - rect.left;
              const sy = e.clientY - rect.top;

              if (measureActive && e.button === 0) {
                const rawWorld = screenToWorld({ x: sx, y: sy }, vp);
                const snap = findBestSnapPoint(doc, rawWorld, 16 / vp.zoom);
                const pt = snap ? snap.point : rawWorld;
                setMeasurePts((prev) =>
                  prev.length >= 2 ? [pt] : [...prev, pt]
                );
                return;
              }
              if (!pinAddMode && e.button === 0) {
                const hit = hitTestPin(sx, sy);
                if (hit) {
                  setActiveCommentId(hit.id);
                  setCommentsPanelOpen(true);
                  return;
                }
              }
              dragRef.current = {
                panning: true,
                moved: false,
                startX: e.clientX,
                startY: e.clientY,
                lastX: e.clientX,
                lastY: e.clientY,
              };
            }}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const sx = e.clientX - rect.left;
              const sy = e.clientY - rect.top;
              if (!dragRef.current.panning) {
                const hit = hitTestPin(sx, sy);
                const nextId = hit ? hit.id : null;
                if (nextId !== hoveredCommentId) {
                  setHoveredCommentId(nextId);
                }
                return;
              }
              const dx = e.clientX - dragRef.current.lastX;
              const dy = e.clientY - dragRef.current.lastY;
              if (Math.hypot(e.clientX - dragRef.current.startX, e.clientY - dragRef.current.startY) > 4) {
                dragRef.current.moved = true;
              }
              dragRef.current.lastX = e.clientX;
              dragRef.current.lastY = e.clientY;
              if (!pinAddMode || dragRef.current.moved) {
                setVp((prev) => ({
                  ...prev,
                  panX: prev.panX + dx,
                  panY: prev.panY + dy,
                }));
              }
            }}
            onMouseUp={(e) => {
              const wasMoved = dragRef.current.moved;
              dragRef.current.panning = false;
              if (pinAddMode && !wasMoved && e.button === 0) {
                const rect = e.currentTarget.getBoundingClientRect();
                const wp = screenToWorld(
                  { x: e.clientX - rect.left, y: e.clientY - rect.top },
                  vp
                );
                setPendingPinPoint({
                  x: Math.round(wp.x * 10) / 10,
                  y: Math.round(wp.y * 10) / 10,
                });
              }
            }}
            onTouchStart={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              if (e.touches.length === 1) {
                const t0 = e.touches[0];
                if (measureActive) {
                  const rawWorld = screenToWorld(
                    { x: t0.clientX - rect.left, y: t0.clientY - rect.top },
                    vp
                  );
                  const snap = findBestSnapPoint(doc, rawWorld, 24 / vp.zoom);
                  const pt = snap ? snap.point : rawWorld;
                  setMeasurePts((prev) =>
                    prev.length >= 2 ? [pt] : [...prev, pt]
                  );
                  return;
                }
                dragRef.current = {
                  panning: true,
                  moved: false,
                  startX: t0.clientX,
                  startY: t0.clientY,
                  lastX: t0.clientX,
                  lastY: t0.clientY,
                };
              } else if (e.touches.length >= 2) {
                const t0 = e.touches[0];
                const t1 = e.touches[1];
                dragRef.current.panning = false;
                dragRef.current.pinchDist = Math.hypot(
                  t1.clientX - t0.clientX,
                  t1.clientY - t0.clientY
                );
                dragRef.current.midSx =
                  (t0.clientX + t1.clientX) / 2 - rect.left;
                dragRef.current.midSy =
                  (t0.clientY + t1.clientY) / 2 - rect.top;
              }
            }}
            onTouchEnd={(e) => {
              const wasMoved = dragRef.current.moved;
              if (e.touches.length < 2) {
                dragRef.current.pinchDist = undefined;
                dragRef.current.midSx = undefined;
                dragRef.current.midSy = undefined;
              }
              if (e.touches.length === 0) {
                dragRef.current.panning = false;
                if (pinAddMode && !wasMoved && e.changedTouches.length > 0) {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const t0 = e.changedTouches[0];
                  const wp = screenToWorld(
                    { x: t0.clientX - rect.left, y: t0.clientY - rect.top },
                    vp
                  );
                  setPendingPinPoint({
                    x: Math.round(wp.x * 10) / 10,
                    y: Math.round(wp.y * 10) / 10,
                  });
                }
              }
            }}
          />

          {commentsPanelOpen && (
            <CommentsListDrawer
              comments={comments}
              filterMode={commentFilterMode}
              onChangeFilterMode={(next) => {
                setCommentFilterMode(next);
                if (next !== "all" && activeCommentId) {
                  const cur = comments.find((c) => c.id === activeCommentId);
                  if (cur && cur.status !== next) setActiveCommentId(null);
                }
              }}
              activeCommentId={activeCommentId}
              canEditCad={false}
              canComment={allowComments}
              currentUserId=""
              guestMode={!isAuthenticated}
              savedGuestName={guestRawName}
              savedGuestTitle={guestTitle}
              authenticatedAuthorLabel={authenticatedAuthorLabel}
              commentDisplayMode={commentDisplayMode}
              onChangeCommentDisplayMode={setCommentDisplayMode}
              pinAddMode={pinAddMode}
              onTogglePinAddMode={
                allowComments
                  ? () => {
                      setMeasureActive(false);
                      setPinAddMode((v) => !v);
                    }
                  : undefined
              }
              onJumpToComment={handleJumpToComment}
              onReply={handleReplyGuestComment}
              onToggleResolve={handleToggleGuestResolve}
              onClose={() => setCommentsPanelOpen(false)}
            />
          )}
        </div>
      </div>

      {pendingPinPoint && allowComments && (
        <NewPinCommentDialog
          point={pendingPinPoint}
          busy={pinBusy}
          isGuestViewer={!isAuthenticated}
          authenticatedAuthorLabel={authenticatedAuthorLabel}
          initialGuestName={guestRawName}
          initialGuestTitle={guestTitle}
          onSubmit={handleCreateGuestComment}
          onCancel={() => setPendingPinPoint(null)}
        />
      )}

      {showShareModal && (
        <div
          data-testid="viewer-share-qr-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 select-auto"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 text-xs shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-bold text-base flex items-center gap-1.5">
                  <Share2 className="h-4 w-4 text-emerald-600" />
                  <span>この図面を共有（QR）</span>
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[240px]">
                  [{drawing.drawingNumber}] {drawing.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="shrink-0 whitespace-nowrap rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1"
              >
                閉じる
              </button>
            </div>
            {shareQrDataUrl && (
              <div className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={shareQrDataUrl}
                  alt="共有QRコード"
                  className="h-52 w-52 object-contain"
                />
                <div className="text-[11px] text-slate-600 font-semibold">
                  カメラで読み取って同じ図面を開けます
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={async () => {
                if (typeof window === "undefined") return;
                const cleanUrl = `${window.location.origin}/v/${token}`;
                await navigator.clipboard.writeText(cleanUrl);
                setShareUrlCopied(true);
                setTimeout(() => setShareUrlCopied(false), 1800);
              }}
              className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 py-2 font-bold text-white"
            >
              {shareUrlCopied ? "URLをコピーしました" : "共有URLをコピー"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
