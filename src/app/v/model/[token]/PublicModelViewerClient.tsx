"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Box, Lock, MapPin, MessageSquare, Send, X } from "lucide-react";
import { ModelViewer3DCanvas } from "@/components/ModelViewer3DCanvas";
import {
  build25DScene,
  DISCIPLINE_OPTIONS,
  getDisciplineMeta,
  type DrawingDiscipline,
  type ModelClashItem,
  type ModelDrawingInput,
  type Vec3,
} from "@/lib/cad/model-25d";
import { runClashCheckInWorker } from "@/lib/cad/clash-worker-client";
import {
  recordGuestShareVisitInLocalStorage,
  recordGuestViewHistory,
} from "@/lib/guest-promotion-client";
import {
  computeFitCamera3D,
  type Camera3D,
  type SpatialCommentOverlayItem,
} from "@/lib/cad/model-viewer-3d";
import type { CommentDisplayMode } from "@/lib/cad/renderer";

type CommentStatus = "OPEN" | "ANSWERED" | "RESOLVED";

interface PublicComment {
  id: string;
  pinNo: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  cameraYaw: number;
  cameraPitch: number;
  cameraDist: number;
  cameraTargetX: number;
  cameraTargetY: number;
  cameraTargetZ: number;
  body: string;
  status: CommentStatus;
  authorName: string;
  replies: { id: string; body: string; authorName: string; createdAt: string }[];
}

const STATUS_META: Record<CommentStatus, { label: string; badgeClass: string }> = {
  OPEN: { label: "依頼中", badgeClass: "bg-rose-100 text-rose-700" },
  ANSWERED: { label: "回答あり", badgeClass: "bg-amber-100 text-amber-800" },
  RESOLVED: { label: "クローズ", badgeClass: "bg-emerald-100 text-emerald-700" },
};

export function PublicModelViewerClient({ token }: { token: string }) {
  const [loading, setLoading] = useState(true);
  const [modelName, setModelName] = useState("");
  const [tenantName, setTenantName] = useState("");
  const [isProtected, setIsProtected] = useState(false);
  const [allowComments, setAllowComments] = useState(true);
  const [drawings, setDrawings] = useState<ModelDrawingInput[]>([]);
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());
  const [comments, setComments] = useState<PublicComment[]>([]);
  const [guestName, setGuestName] = useState("");
  const [guestTitle, setGuestTitle] = useState("");
  const [authenticatedAuthorLabel, setAuthenticatedAuthorLabel] = useState<
    string | null
  >(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [clashes, setClashes] = useState<ModelClashItem[]>([]);

  const [visibleDisciplines, setVisibleDisciplines] = useState<Set<DrawingDiscipline>>(
    () => new Set(DISCIPLINE_OPTIONS.map((o) => o.value))
  );
  const [camera, setCamera] = useState<Camera3D>({
    yaw: 0.72,
    pitch: 0.5,
    dist: 15000,
    targetX: 0,
    targetY: 0,
    targetZ: 1000,
  });
  const [showClashes, setShowClashes] = useState(true);
  const [activeClashId, setActiveClashId] = useState<string | null>(null);
  const [commentDisplayMode, setCommentDisplayMode] = useState<CommentDisplayMode>("pins");
  const [commentFilter, setCommentFilter] = useState<"all" | CommentStatus>("all");
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null);
  const [commentAddMode, setCommentAddMode] = useState(false);
  const [pendingComment, setPendingComment] = useState<{
    point: Vec3;
    camera: Camera3D;
  } | null>(null);
  const [pendingBody, setPendingBody] = useState("");
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [rightTab, setRightTab] = useState<"clashes" | "comments">("comments");

  const loadData = useCallback(async () => {
    const res = await fetch(`/api/public/model-share/${token}`, {
      credentials: "include",
    });
    if (!res.ok) return;
    const json = (await res.json()) as {
      modelSet: {
        name: string;
        tenantName: string;
        excludedDrawingIds: string[];
        isProtected: boolean;
        allowComments: boolean;
      };
      drawings: ModelDrawingInput[];
      comments: PublicComment[];
      isAuthenticated?: boolean;
      authenticatedAuthorLabel?: string | null;
      guestDisplayName: string;
      guestRawName?: string;
      guestTitle?: string;
    };
    setModelName(json.modelSet.name);
    setTenantName(json.modelSet.tenantName);
    setIsProtected(json.modelSet.isProtected);
    setAllowComments(json.modelSet.allowComments);
    setDrawings(json.drawings || []);
    setExcludedIds(new Set(json.modelSet.excludedDrawingIds || []));
    setComments(json.comments || []);
    setIsAuthenticated(Boolean(json.isAuthenticated));
    setAuthenticatedAuthorLabel(json.authenticatedAuthorLabel || null);
    setGuestName(json.guestRawName || "");
    setGuestTitle(json.guestTitle || "");
    if (!json.isAuthenticated) {
      recordGuestShareVisitInLocalStorage({
        modelToken: token,
        displayName: json.guestDisplayName || "",
      });
      recordGuestViewHistory({
        resourceType: "model",
        token,
        title: json.modelSet.name,
        drawingNumber: "",
        companyName: json.modelSet.tenantName || "",
      });
    }
    const sc = build25DScene(
      json.drawings || [],
      new Set(DISCIPLINE_OPTIONS.map((o) => o.value)),
      new Set(json.modelSet.excludedDrawingIds || [])
    );
    setCamera(computeFitCamera3D(sc.bounds));
    setLoading(false);
  }, [token]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const scene = useMemo(
    () => build25DScene(drawings, visibleDisciplines, excludedIds),
    [drawings, visibleDisciplines, excludedIds]
  );

  useEffect(() => {
    let active = true;
    void runClashCheckInWorker(scene).then((detected) => {
      if (active) setClashes(detected);
    });
    return () => {
      active = false;
    };
  }, [scene]);

  const filteredComments = useMemo(
    () =>
      commentFilter === "all"
        ? comments
        : comments.filter((c) => c.status === commentFilter),
    [comments, commentFilter]
  );

  const overlayComments = useMemo<SpatialCommentOverlayItem[]>(
    () =>
      filteredComments.map((c) => ({
        ...c,
        replyCount: c.replies.length,
      })),
    [filteredComments]
  );

  const restoreCamera = (c: {
    id: string;
    cameraYaw: number;
    cameraPitch: number;
    cameraDist: number;
    cameraTargetX: number;
    cameraTargetY: number;
    cameraTargetZ: number;
  }) => {
    setActiveCommentId(c.id);
    setCamera({
      yaw: c.cameraYaw,
      pitch: c.cameraPitch,
      dist: c.cameraDist,
      targetX: c.cameraTargetX,
      targetY: c.cameraTargetY,
      targetZ: c.cameraTargetZ,
    });
  };

  const focusClash = (cl: ModelClashItem) => {
    setActiveClashId(cl.id);
    setCamera((prev) => ({
      ...prev,
      targetX: cl.x,
      targetY: cl.y,
      targetZ: cl.z,
      dist: Math.max(3200, Math.min(9000, prev.dist * 0.68)),
    }));
  };

  const submitPublicComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingComment || !pendingBody.trim()) return;
    const res = await fetch(`/api/public/model-share/${token}/comments`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        worldX: pendingComment.point.x,
        worldY: pendingComment.point.y,
        worldZ: pendingComment.point.z,
        cameraYaw: pendingComment.camera.yaw,
        cameraPitch: pendingComment.camera.pitch,
        cameraDist: pendingComment.camera.dist,
        cameraTargetX: pendingComment.camera.targetX,
        cameraTargetY: pendingComment.camera.targetY,
        cameraTargetZ: pendingComment.camera.targetZ,
        body: pendingBody.trim(),
        guestName: guestName.trim(),
        guestTitle: guestTitle.trim(),
      }),
    });
    const out = (await res.json()) as {
      ok?: boolean;
      guestDisplayName?: string;
      guestRawName?: string;
      guestTitle?: string;
      comment?: PublicComment;
    };
    if (res.ok && out.comment) {
      if (out.guestRawName !== undefined) setGuestName(out.guestRawName);
      if (out.guestTitle !== undefined) setGuestTitle(out.guestTitle);
      setComments((prev) => [...prev, out.comment!]);
      setActiveCommentId(out.comment.id);
      setPendingComment(null);
      setPendingBody("");
      setCommentAddMode(false);
    }
  };

  const handleReply = async (commentId: string) => {
    const text = (replyDrafts[commentId] || "").trim();
    if (!text) return;
    const res = await fetch(
      `/api/public/model-share/${token}/comments/${commentId}`,
      {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          body: text,
          guestName: guestName.trim(),
          guestTitle: guestTitle.trim(),
        }),
      }
    );
    const out = (await res.json()) as {
      ok?: boolean;
      commentStatus?: CommentStatus;
      reply?: PublicComment["replies"][number];
    };
    if (res.ok && out.reply) {
      setComments((prev) =>
        prev.map((c) =>
          c.id === commentId
            ? {
                ...c,
                status: out.commentStatus || "ANSWERED",
                replies: [...c.replies, out.reply!],
              }
            : c
        )
      );
      setReplyDrafts((prev) => ({ ...prev, [commentId]: "" }));
    }
  };

  return (
    <div className="min-h-[100dvh] lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-blue-600 text-white font-bold text-xs">
            FC
          </span>
          <div>
            <div className="font-bold text-sm flex items-center gap-1.5">
              <Box className="h-3.5 w-3.5 text-amber-400" />
              <span>{modelName || "3D共有モデル"}</span>
              {isProtected && (
                <span className="inline-flex items-center gap-0.5 rounded bg-amber-900/70 text-amber-300 px-1.5 py-0.5 text-xs">
                  <Lock className="h-2.5 w-2.5" />
                  保護中
                </span>
              )}
            </div>
            <div className="text-xs text-slate-400">{tenantName}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {DISCIPLINE_OPTIONS.map((opt) => {
            const active = visibleDisciplines.has(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                data-testid={`public-discipline-toggle-${opt.value}`}
                onClick={() =>
                  setVisibleDisciplines((prev) => {
                    const next = new Set(prev);
                    if (next.has(opt.value)) next.delete(opt.value);
                    else next.add(opt.value);
                    return next;
                  })
                }
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-bold ${
                  active
                    ? "border-slate-600 bg-slate-800 text-white"
                    : "border-slate-800 opacity-40"
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: opt.color }}
                />
                <span>{opt.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setShowClashes((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-bold ${
              showClashes
                ? "border-red-500 bg-red-950/60 text-red-300"
                : "border-slate-700 text-slate-400"
            }`}
          >
            <AlertTriangle className="h-3 w-3" />
            <span>干渉 ({clashes.length})</span>
          </button>
          {!isAuthenticated && (
            <Link
              href="/login?promote=1"
              data-testid="public-model-promote-link"
              onClick={() =>
                recordGuestShareVisitInLocalStorage({
                  modelToken: token,
                  displayName: guestName,
                })
              }
              className="inline-flex items-center gap-1 rounded bg-blue-600 hover:bg-blue-700 px-2.5 py-1 text-xs font-bold text-white"
            >
              <span>アカウントで保存して管理</span>
            </Link>
          )}
        </div>
      </header>

      <div className="flex-1 min-h-0 grid lg:grid-cols-12">
        <main className="lg:col-span-9 relative min-h-[420px]">
          {loading ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-400">
              モデルを読み込み中...
            </div>
          ) : (
            <ModelViewer3DCanvas
              scene={scene}
              clashes={clashes}
              comments={overlayComments}
              camera={camera}
              onChangeCamera={setCamera}
              darkCanvas
              showClashes={showClashes}
              activeClashId={activeClashId}
              commentDisplayMode={commentDisplayMode}
              activeCommentId={activeCommentId}
              commentAddMode={commentAddMode}
              canDragPins={false}
              onSelectClash={(cl) => {
                focusClash(cl);
                setRightTab("clashes");
              }}
              onSelectComment={(c) => {
                restoreCamera(c);
                setRightTab("comments");
              }}
              onPickCommentPoint={(pt, cam) => {
                if (!allowComments) return;
                setPendingComment({ point: pt, camera: cam });
                setPendingBody("");
              }}
            />
          )}
        </main>

        <aside className="lg:col-span-3 border-l border-slate-800 bg-slate-900 flex flex-col min-h-0 max-h-[55dvh] lg:max-h-none overflow-hidden pb-[env(safe-area-inset-bottom)] text-xs">
          <div className="grid grid-cols-2 border-b border-slate-800 font-bold">
            <button
              type="button"
              onClick={() => setRightTab("clashes")}
              className={`py-2 border-b-2 ${
                rightTab === "clashes"
                  ? "border-red-500 text-red-400"
                  : "border-transparent text-slate-400"
              }`}
            >
              干渉 ({clashes.length})
            </button>
            <button
              type="button"
              onClick={() => setRightTab("comments")}
              className={`py-2 border-b-2 ${
                rightTab === "comments"
                  ? "border-rose-500 text-rose-400"
                  : "border-transparent text-slate-400"
              }`}
            >
              コメント ({comments.length})
            </button>
          </div>

          {rightTab === "clashes" ? (
            <div className="flex-1 min-h-0 overflow-y-auto fitcad-table-scroll p-2 space-y-2">
              {clashes.map((cl) => (
                <button
                  key={cl.id}
                  type="button"
                  onClick={() => focusClash(cl)}
                  className="w-full text-left rounded-lg border border-slate-800 hover:border-red-500 p-2 space-y-1 bg-slate-950/60"
                >
                  <div className="flex items-center justify-between">
                    <span className="rounded bg-red-600 text-white px-1.5 py-0.5 text-xs font-bold">
                      干渉 {cl.index}
                    </span>
                    <span className="font-mono text-xs text-slate-400">
                      Z重複 {cl.overlapZMm}mm
                    </span>
                  </div>
                  <div className="text-xs">
                    {getDisciplineMeta(cl.disciplineA).label} ×{" "}
                    {getDisciplineMeta(cl.disciplineB).label}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="p-2 border-b border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  {allowComments && (
                    <button
                      type="button"
                      onClick={() => setCommentAddMode((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-bold ${
                        commentAddMode
                          ? "border-rose-600 bg-rose-600 text-white"
                          : "border-rose-500/60 text-rose-300"
                      }`}
                    >
                      <MapPin className="h-3 w-3" />
                      <span>コメント追加</span>
                    </button>
                  )}
                  <div className="inline-flex rounded border border-slate-700 bg-slate-800 p-0.5 text-xs font-bold">
                    {(
                      [
                        { mode: "none", label: "表示なし" },
                        { mode: "pins", label: "ピン表示" },
                        { mode: "balloons", label: "吹き出し表示" },
                      ] as { mode: CommentDisplayMode; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() => setCommentDisplayMode(opt.mode)}
                        className={`rounded px-1.5 py-0.5 ${
                          commentDisplayMode === opt.mode
                            ? "bg-amber-500 text-white"
                            : "text-slate-300"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-1 text-xs">
                  {(["all", "OPEN", "ANSWERED", "RESOLVED"] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setCommentFilter(k)}
                      className={`rounded py-0.5 border font-bold ${
                        commentFilter === k
                          ? "bg-blue-600 border-blue-600 text-white"
                          : "border-slate-700 text-slate-300"
                      }`}
                    >
                      {k === "all" ? "すべて" : STATUS_META[k].label}
                    </button>
                  ))}
                </div>
                {allowComments && !isAuthenticated && (
                  <div className="grid grid-cols-2 gap-1 pt-1">
                    <input
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="名前（任意）"
                      className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-xs"
                    />
                    <input
                      value={guestTitle}
                      onChange={(e) => setGuestTitle(e.target.value)}
                      placeholder="肩書（任意）"
                      className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-xs"
                    />
                  </div>
                )}
                {allowComments && isAuthenticated && authenticatedAuthorLabel && (
                  <div className="text-xs text-slate-400 pt-0.5 truncate">
                    投稿表示: <b className="text-slate-200">{authenticatedAuthorLabel}</b>
                  </div>
                )}
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto fitcad-table-scroll p-2 space-y-2">
                {filteredComments.map((c) => (
                  <div
                    key={c.id}
                    className={`rounded-lg border p-2 space-y-1.5 bg-slate-950/60 ${
                      activeCommentId === c.id ? "border-rose-500" : "border-slate-800"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => restoreCamera(c)}
                      className="w-full text-left space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold">
                          #{c.pinNo} {c.authorName}
                        </span>
                        <span className={`rounded px-1.5 py-0.5 text-xs font-bold ${STATUS_META[c.status].badgeClass}`}>
                          {STATUS_META[c.status].label}
                        </span>
                      </div>
                      <div className="text-xs whitespace-pre-wrap">{c.body}</div>
                    </button>
                    {c.replies.length > 0 && (
                      <div className="pl-2 border-l border-slate-700 space-y-1 text-xs">
                        {c.replies.map((r) => (
                          <div key={r.id}>
                            <span className="font-bold">{r.authorName}: </span>
                            {r.body}
                          </div>
                        ))}
                      </div>
                    )}
                    {allowComments && (
                      <div className="flex items-center gap-1">
                        <input
                          value={replyDrafts[c.id] || ""}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))
                          }
                          placeholder="返信"
                          className="flex-1 min-w-0 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => void handleReply(c.id)}
                          className="rounded bg-blue-600 p-1 text-white"
                        >
                          <Send className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      {pendingComment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={submitPublicComment}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-xl bg-slate-900 border border-slate-700 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-sm flex items-center gap-1.5">
                <MessageSquare className="h-4 w-4 text-rose-500" />
                <span>空間コメント投稿</span>
              </h2>
              <button type="button" onClick={() => setPendingComment(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            {isAuthenticated && authenticatedAuthorLabel ? (
              <div className="rounded border border-slate-700 bg-slate-800/70 px-2.5 py-1.5 text-xs text-slate-300">
                投稿者表示（自動セット）: <b className="text-white">{authenticatedAuthorLabel}</b>
              </div>
            ) : (
              <div className="space-y-1">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="名前（任意）"
                    className="w-full rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5"
                  />
                  <input
                    value={guestTitle}
                    onChange={(e) => setGuestTitle(e.target.value)}
                    placeholder="肩書（任意）"
                    className="w-full rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5"
                  />
                </div>
                <p className="text-xs text-slate-400">
                  空欄のまま送信すると「ゲスト」として表示されます。
                </p>
              </div>
            )}
            <textarea
              required
              rows={3}
              value={pendingBody}
              onChange={(e) => setPendingBody(e.target.value)}
              placeholder="コメント内容を入力してください"
              className="w-full rounded border border-slate-700 bg-slate-800 p-2"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingComment(null)}
                className="rounded border border-slate-700 px-3 py-1"
              >
                キャンセル
              </button>
              <button
                type="submit"
                className="rounded bg-rose-600 px-4 py-1 font-bold text-white"
              >
                投稿
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
