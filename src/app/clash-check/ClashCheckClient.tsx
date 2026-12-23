"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Crop,
  ExternalLink,
  LayoutGrid,
  Lock,
  MapPin,
  MessageSquare,
  Plus,
  QrCode,
  Save,
  Send,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import { MemberHeader, type NavUserSummary } from "@/components/MemberHeader";
import { ModelViewer3DCanvas } from "@/components/ModelViewer3DCanvas";
import { DrawingViewExtractorModal } from "@/components/DrawingViewExtractorModal";
import { PreModelLayoutCanvas } from "@/components/PreModelLayoutCanvas";
import type { DrawingViewDefinition } from "@/lib/cad/drawing-views";
import {
  build25DScene,
  DISCIPLINE_OPTIONS,
  DRAWING_KIND_OPTIONS,
  getDisciplineMeta,
  type DrawingDiscipline,
  type DrawingKind,
  type ModelClashItem,
  type ModelDrawingInput,
  type Vec3,
} from "@/lib/cad/model-25d";
import { runClashCheckInWorker } from "@/lib/cad/clash-worker-client";
import {
  computeFitCamera3D,
  type Camera3D,
  type SpatialCommentOverlayItem,
} from "@/lib/cad/model-viewer-3d";
import type { CommentDisplayMode } from "@/lib/cad/renderer";

type CommentStatus = "OPEN" | "ANSWERED" | "RESOLVED";

interface ModelSetSummary {
  id: string;
  name: string;
  projectId: string | null;
  folderId: string | null;
  drawingIds: string[];
  excludedDrawingIds: string[];
  isProtected: boolean;
  shareToken: string | null;
  shareActive: boolean;
  allowComments: boolean;
  commentCount: number;
  updatedAt: string;
}

interface DrawingCatalogItem {
  id: string;
  title: string;
  drawingNumber: string;
  projectId: string | null;
  folderId: string | null;
  drawingKind: DrawingKind;
  discipline: DrawingDiscipline;
  floorLabel: string;
  baseElevationMm: number;
  extrusionHeightMm: number;
  originX: number;
  originY: number;
  isProtected: boolean;
  updatedAt: string;
}

interface SpatialCommentItem {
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
  authorId: string | null;
  isGuestAuthor: boolean;
  authorName: string;
  resolvedAt: string | null;
  resolvedByName: string | null;
  createdAt: string;
  updatedAt: string;
  replies: {
    id: string;
    body: string;
    authorId: string | null;
    isGuestAuthor: boolean;
    authorName: string;
    createdAt: string;
  }[];
}

const STATUS_META: Record<CommentStatus, { label: string; badgeClass: string }> = {
  OPEN: {
    label: "依頼中",
    badgeClass: "bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300",
  },
  ANSWERED: {
    label: "回答あり",
    badgeClass: "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300",
  },
  RESOLVED: {
    label: "クローズ",
    badgeClass: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300",
  },
};

export function ClashCheckClient({
  user,
  currentUserId,
  initialProjectId,
  initialFolderId,
  initialModelId,
}: {
  user: NavUserSummary;
  currentUserId: string;
  initialProjectId: string | null;
  initialFolderId: string | null;
  initialModelId: string | null;
}) {
  const [projects, setProjects] = useState<{ id: string; name: string; isDefaultWork: boolean }[]>([]);
  const [folders, setFolders] = useState<{ id: string; name: string; projectId: string | null }[]>([]);
  const [catalogDrawings, setCatalogDrawings] = useState<DrawingCatalogItem[]>([]);
  const [modelSets, setModelSets] = useState<ModelSetSummary[]>([]);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(initialModelId);

  const [activeModel, setActiveModel] = useState<ModelSetSummary | null>(null);
  const [loadedDrawings, setLoadedDrawings] = useState<ModelDrawingInput[]>([]);
  const [comments, setComments] = useState<SpatialCommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [visibleDisciplines, setVisibleDisciplines] = useState<Set<DrawingDiscipline>>(
    () => new Set(DISCIPLINE_OPTIONS.map((d) => d.value))
  );
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());
  const [viewportMode, setViewportMode] = useState<"3d" | "premodel">("3d");
  const [preModelDrawingId, setPreModelDrawingId] = useState<string | null>(null);
  const [savingPreModel, setSavingPreModel] = useState(false);
  const [expandedDrawingId, setExpandedDrawingId] = useState<string | null>(null);
  const [metaDrafts, setMetaDrafts] = useState<
    Record<
      string,
      {
        drawingKind: DrawingKind;
        discipline: DrawingDiscipline;
        floorLabel: string;
        baseElevationMm: string;
        extrusionHeightMm: string;
        originX: string;
        originY: string;
      }
    >
  >({});

  const [camera, setCamera] = useState<Camera3D>({
    yaw: 0.72,
    pitch: 0.5,
    dist: 15000,
    targetX: 0,
    targetY: 0,
    targetZ: 1000,
  });
  const [showClashes, setShowClashes] = useState(true);
  const [workerClashes, setWorkerClashes] = useState<ModelClashItem[]>([]);
  const [clashQuota, setClashQuota] = useState<{
    usedCount: number;
    monthlyLimit: number | null;
  }>({ usedCount: 0, monthlyLimit: null });
  const [clashLimitBlocked, setClashLimitBlocked] = useState(false);
  const clashes = useMemo(
    () => (clashLimitBlocked ? [] : workerClashes),
    [clashLimitBlocked, workerClashes]
  );
  const [activeClashId, setActiveClashId] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<"clashes" | "comments">("clashes");
  const [commentDisplayMode, setCommentDisplayMode] = useState<CommentDisplayMode>("pins");
  const [commentFilter, setCommentFilter] = useState<"all" | CommentStatus>("all");
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null);
  const [commentAddMode, setCommentAddMode] = useState(false);
  const [pendingComment, setPendingComment] = useState<{
    point: Vec3;
    camera: Camera3D;
    defaultBody: string;
  } | null>(null);
  const [pendingBody, setPendingBody] = useState("");
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Create Model Set modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newSetName, setNewSetName] = useState("");
  const [newSetProjectId, setNewSetProjectId] = useState(initialProjectId || "");
  const [newSetFolderId, setNewSetFolderId] = useState(initialFolderId || "");
  const [newSetDrawingIds, setNewSetDrawingIds] = useState<Set<string>>(new Set());

  // Share QR Modal
  const [showShareModal, setShowShareModal] = useState(false);
  const [extractorDrawingId, setExtractorDrawingId] = useState<string | null>(null);
  const [shareState, setShareState] = useState<{
    shareActive: boolean;
    allowComments: boolean;
    shareUrl: string;
    qrDataUrl: string;
    busy: boolean;
  }>({ shareActive: false, allowComments: true, shareUrl: "", qrDataUrl: "", busy: false });
  const [copiedUrl, setCopiedUrl] = useState(false);

  const loadCatalog = useCallback(async () => {
    const res = await fetch("/api/models");
    if (!res.ok) return;
    const json = (await res.json()) as {
      clashQuota?: { usedCount: number; monthlyLimit: number | null };
      projects: typeof projects;
      folders: typeof folders;
      drawings: DrawingCatalogItem[];
      modelSets: ModelSetSummary[];
    };
    if (json.clashQuota) {
      setClashQuota(json.clashQuota);
      if (
        json.clashQuota.monthlyLimit !== null &&
        json.clashQuota.usedCount >= json.clashQuota.monthlyLimit
      ) {
        setClashLimitBlocked(true);
      }
    }
    setProjects(json.projects || []);
    setFolders(json.folders || []);
    setCatalogDrawings(json.drawings || []);
    setModelSets(json.modelSets || []);
    setSelectedModelId((prev) => {
      if (prev && json.modelSets.some((m) => m.id === prev)) return prev;
      return json.modelSets[0]?.id || null;
    });
    setLoading(false);
  }, []);

  const loadModelDetail = useCallback(async (modelId: string) => {
    const res = await fetch(`/api/models/${modelId}`);
    if (!res.ok) return;
    const json = (await res.json()) as {
      modelSet: ModelSetSummary;
      drawings: ModelDrawingInput[];
      comments: SpatialCommentItem[];
    };
    setActiveModel(json.modelSet);
    setLoadedDrawings(json.drawings || []);
    setComments(json.comments || []);
    setExcludedIds(new Set(json.modelSet.excludedDrawingIds || []));

    const drafts: typeof metaDrafts = {};
    for (const d of json.drawings || []) {
      drafts[d.id] = {
        drawingKind: d.drawingKind,
        discipline: d.discipline,
        floorLabel: d.floorLabel,
        baseElevationMm: String(d.baseElevationMm),
        extrusionHeightMm: String(d.extrusionHeightMm),
        originX: String(d.originX),
        originY: String(d.originY),
      };
    }
    setMetaDrafts(drafts);

    const sc = build25DScene(
      json.drawings || [],
      new Set(DISCIPLINE_OPTIONS.map((o) => o.value)),
      new Set(json.modelSet.excludedDrawingIds || [])
    );
    setCamera(computeFitCamera3D(sc.bounds));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadCatalog();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadCatalog]);

  useEffect(() => {
    if (!selectedModelId) return;
    const timer = setTimeout(() => {
      void loadModelDetail(selectedModelId);
    }, 0);
    return () => clearTimeout(timer);
  }, [selectedModelId, loadModelDetail]);

  const scene = useMemo(
    () => build25DScene(loadedDrawings, visibleDisciplines, excludedIds),
    [loadedDrawings, visibleDisciplines, excludedIds]
  );

  // Client-side Web Worker Clash Check (zero server CPU/memory)
  useEffect(() => {
    if (clashLimitBlocked) return;
    let active = true;
    void runClashCheckInWorker(scene).then((detected) => {
      if (active) setWorkerClashes(detected);
    });
    return () => {
      active = false;
    };
  }, [scene, clashLimitBlocked]);

  const handleMeteredClashCheckRun = async () => {
    if (!activeModel) return;
    const detected = await runClashCheckInWorker(scene);
    const res = await fetch(`/api/models/${activeModel.id}/clash-run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clashSummary: detected }),
    });
    const out = (await res.json()) as {
      ok?: boolean;
      usedCount?: number;
      monthlyLimit?: number | null;
      limitReached?: boolean;
      error?: string;
    };
    if (!res.ok) {
      if (out.limitReached) {
        setClashLimitBlocked(true);
        setWorkerClashes([]);
      }
      setStatusNotice(out.error || "干渉チェック上限に達しました。");
      return;
    }
    setClashLimitBlocked(false);
    setWorkerClashes(detected);
    setShowClashes(true);
    setClashQuota({
      usedCount: out.usedCount ?? clashQuota.usedCount + 1,
      monthlyLimit:
        out.monthlyLimit !== undefined ? out.monthlyLimit : clashQuota.monthlyLimit,
    });
    setStatusNotice(
      `干渉チェックを実行し、結果サマリー（${detected.length}件）を保存しました。`
    );
  };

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
        id: c.id,
        pinNo: c.pinNo,
        worldX: c.worldX,
        worldY: c.worldY,
        worldZ: c.worldZ,
        body: c.body,
        status: c.status,
        authorName: c.authorName,
        replyCount: c.replies.length,
        cameraYaw: c.cameraYaw,
        cameraPitch: c.cameraPitch,
        cameraDist: c.cameraDist,
        cameraTargetX: c.cameraTargetX,
        cameraTargetY: c.cameraTargetY,
        cameraTargetZ: c.cameraTargetZ,
      })),
    [filteredComments]
  );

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

  const toggleDiscipline = (disc: DrawingDiscipline) => {
    setVisibleDisciplines((prev) => {
      const next = new Set(prev);
      if (next.has(disc)) next.delete(disc);
      else next.add(disc);
      return next;
    });
  };

  const toggleExcludeDrawing = async (drawingId: string) => {
    if (!activeModel || activeModel.isProtected) return;
    const next = new Set(excludedIds);
    if (next.has(drawingId)) next.delete(drawingId);
    else next.add(drawingId);
    setExcludedIds(next);
    await fetch(`/api/models/${activeModel.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ excludedDrawingIds: Array.from(next) }),
    });
  };

  const handleSaveDrawingMeta = async (drawingId: string) => {
    const draft = metaDrafts[drawingId];
    if (!draft) return;
    const payload = {
      drawingKind: draft.drawingKind,
      discipline: draft.discipline,
      floorLabel: draft.floorLabel.trim() || "1F",
      baseElevationMm: Number(draft.baseElevationMm) || 0,
      extrusionHeightMm: Number(draft.extrusionHeightMm) || 0,
      originX: Number(draft.originX) || 0,
      originY: Number(draft.originY) || 0,
    };
    const res = await fetch(`/api/drawings/${drawingId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const out = (await res.json()) as { error?: string };
    if (!res.ok) {
      setStatusNotice(out.error || "メタ情報の保存に失敗しました。");
      return;
    }
    setLoadedDrawings((prev) =>
      prev.map((d) => (d.id === drawingId ? { ...d, ...payload } : d))
    );
    setStatusNotice("図面の種別、区分、高さ、基準点を保存し、干渉チェックモデルを更新しました。");
  };

  const handleCreateModelSet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSetName.trim()) return;
    const res = await fetch("/api/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newSetName.trim(),
        projectId: newSetProjectId || null,
        folderId: newSetFolderId || null,
        drawingIds: Array.from(newSetDrawingIds),
      }),
    });
    const out = (await res.json()) as {
      ok?: boolean;
      modelSet?: ModelSetSummary;
      error?: string;
    };
    if (!res.ok || !out.modelSet) {
      setStatusNotice(out.error || "モデルセットの作成に失敗しました。");
      return;
    }
    setShowCreateModal(false);
    setNewSetName("");
    setNewSetDrawingIds(new Set());
    await loadCatalog();
    setSelectedModelId(out.modelSet.id);
    setStatusNotice(`モデルセット「${out.modelSet.name}」を作成しました。`);
  };

  const handleToggleProtect = async () => {
    if (!activeModel) return;
    const res = await fetch(`/api/models/${activeModel.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isProtected: !activeModel.isProtected }),
    });
    if (res.ok) {
      const nextP = !activeModel.isProtected;
      setActiveModel({ ...activeModel, isProtected: nextP });
      setModelSets((prev) =>
        prev.map((m) => (m.id === activeModel.id ? { ...m, isProtected: nextP } : m))
      );
      setStatusNotice(
        nextP
          ? "モデルセットを保護（ロック）しました。"
          : "モデルセットの保護を解除しました。"
      );
    }
  };

  const handleDeleteModelSet = async () => {
    if (!activeModel || activeModel.isProtected) return;
    if (!window.confirm(`モデルセット「${activeModel.name}」を削除しますか？`)) {
      return;
    }
    const res = await fetch(`/api/models/${activeModel.id}`, { method: "DELETE" });
    if (res.ok) {
      setActiveModel(null);
      setLoadedDrawings([]);
      setComments([]);
      setSelectedModelId(null);
      await loadCatalog();
      setStatusNotice("モデルセットを削除しました。");
    }
  };

  const openShareModal = async () => {
    if (!activeModel) return;
    setShowShareModal(true);
    setCopiedUrl(false);
    setShareState((prev) => ({ ...prev, busy: true }));
    const res = await fetch(`/api/models/${activeModel.id}/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        shareActive: true,
        allowComments: activeModel.allowComments,
      }),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        shareToken: string;
        shareActive: boolean;
        allowComments: boolean;
        shareUrl: string;
        qrDataUrl: string;
      };
      setShareState({
        shareActive: json.shareActive,
        allowComments: json.allowComments,
        shareUrl: json.shareUrl,
        qrDataUrl: json.qrDataUrl,
        busy: false,
      });
      setActiveModel({
        ...activeModel,
        shareToken: json.shareToken,
        shareActive: json.shareActive,
        allowComments: json.allowComments,
      });
    } else {
      setShareState((prev) => ({ ...prev, busy: false }));
    }
  };

  const updateShareOptions = async (patch: {
    shareActive?: boolean;
    allowComments?: boolean;
  }) => {
    if (!activeModel) return;
    setShareState((prev) => ({ ...prev, busy: true }));
    const res = await fetch(`/api/models/${activeModel.id}/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        shareToken: string;
        shareActive: boolean;
        allowComments: boolean;
        shareUrl: string;
        qrDataUrl: string;
      };
      setShareState({
        shareActive: json.shareActive,
        allowComments: json.allowComments,
        shareUrl: json.shareUrl,
        qrDataUrl: json.qrDataUrl,
        busy: false,
      });
      setActiveModel({
        ...activeModel,
        shareToken: json.shareToken,
        shareActive: json.shareActive,
        allowComments: json.allowComments,
      });
    } else {
      setShareState((prev) => ({ ...prev, busy: false }));
    }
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

  const restoreCommentCamera = (c: {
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

  const submitSpatialComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeModel || !pendingComment || !pendingBody.trim()) return;
    const res = await fetch(`/api/models/${activeModel.id}/comments`, {
      method: "POST",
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
      }),
    });
    const out = (await res.json()) as {
      ok?: boolean;
      comment?: SpatialCommentItem;
      error?: string;
    };
    if (!res.ok || !out.comment) {
      setStatusNotice(out.error || "空間コメントの登録に失敗しました。");
      return;
    }
    setComments((prev) => [...prev, out.comment!]);
    setActiveCommentId(out.comment.id);
    setCommentDisplayMode((prev) => (prev === "none" ? "pins" : prev));
    setPendingComment(null);
    setPendingBody("");
    setCommentAddMode(false);
    setRightTab("comments");
    setStatusNotice(`空間コメント #${out.comment.pinNo} を視点付きで保存しました。`);
  };

  const handleMoveCommentPin = async (id: string, x: number, y: number, z: number) => {
    if (!activeModel) return;
    setComments((prev) =>
      prev.map((c) => (c.id === id ? { ...c, worldX: x, worldY: y, worldZ: z } : c))
    );
    const res = await fetch(`/api/models/${activeModel.id}/comments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ worldX: x, worldY: y, worldZ: z }),
    });
    if (!res.ok) {
      await loadModelDetail(activeModel.id);
      setStatusNotice("ピンの移動保存に失敗しました。");
    } else {
      setStatusNotice(`空間ピンを移動しました（X:${x.toFixed(0)} Y:${y.toFixed(0)} Z:${z.toFixed(0)} mm）`);
    }
  };

  const handleChangeCommentStatus = async (commentId: string, nextStatus: CommentStatus) => {
    if (!activeModel) return;
    const res = await fetch(`/api/models/${activeModel.id}/comments/${commentId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      setComments((prev) =>
        prev.map((c) => (c.id === commentId ? { ...c, status: nextStatus } : c))
      );
    }
  };

  const handleReply = async (commentId: string) => {
    if (!activeModel) return;
    const text = (replyDrafts[commentId] || "").trim();
    if (!text) return;
    const res = await fetch(`/api/models/${activeModel.id}/comments/${commentId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: text }),
    });
    const out = (await res.json()) as {
      ok?: boolean;
      commentStatus?: CommentStatus;
      reply?: SpatialCommentItem["replies"][number];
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
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <MemberHeader user={user} activeRoute="clash-check" />

      {/* Action Toolbar */}
      <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 font-bold text-sm text-slate-900 dark:text-white">
            <Box className="h-4 w-4 text-amber-600" />
            <span>干渉チェック</span>
          </div>
          <select
            value={selectedModelId || ""}
            onChange={(e) => setSelectedModelId(e.target.value || null)}
            data-testid="model-set-select"
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-semibold"
          >
            {modelSets.length === 0 && <option value="">モデルセット未作成</option>}
            {modelSets.map((m) => (
              <option key={m.id} value={m.id}>
                {m.isProtected ? "🔒 " : ""}
                {m.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-testid="btn-open-create-model"
            onClick={() => {
              setNewSetName("");
              setNewSetProjectId(initialProjectId || "");
              setNewSetFolderId(initialFolderId || "");
              setShowCreateModal(true);
            }}
            className="inline-flex items-center gap-1 rounded-md bg-blue-600 hover:bg-blue-700 px-2.5 py-1 font-bold text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>新規モデルセット</span>
          </button>
        </div>

        {activeModel && (
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center rounded-md border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
              <button
                type="button"
                data-testid="clash-mode-premodel"
                aria-pressed={viewportMode === "premodel"}
                onClick={() => {
                  setViewportMode("premodel");
                  if (!preModelDrawingId && loadedDrawings[0]) {
                    setPreModelDrawingId(loadedDrawings[0].id);
                  }
                }}
                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-bold transition ${
                  viewportMode === "premodel"
                    ? "bg-cyan-600 text-white"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                <LayoutGrid className="h-3 w-3" />
                <span>モデル前配置</span>
              </button>
              <button
                type="button"
                data-testid="clash-mode-3d"
                aria-pressed={viewportMode === "3d"}
                onClick={() => setViewportMode("3d")}
                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-bold transition ${
                  viewportMode === "3d"
                    ? "bg-amber-600 text-white"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                <Box className="h-3 w-3" />
                <span>3Dモデル</span>
              </button>
            </div>
            <button
              type="button"
              data-testid="btn-run-clash-check"
              onClick={() => void handleMeteredClashCheckRun()}
              className="inline-flex items-center gap-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 font-bold"
              title="ブラウザ内で干渉チェックを実行し結果を保存します"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>
                干渉チェック実行 (
                {clashQuota.monthlyLimit === null
                  ? "無制限"
                  : `${clashQuota.usedCount}/${clashQuota.monthlyLimit}回`}
                )
              </span>
            </button>
            <button
              type="button"
              onClick={() => setShowClashes((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-bold ${
                showClashes
                  ? "border-red-400 bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300"
                  : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              }`}
            >
              <span>干渉ハイライト ({clashes.length})</span>
            </button>
            <button
              type="button"
              data-testid="model-btn-toggle-protect"
              onClick={() => void handleToggleProtect()}
              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-bold ${
                activeModel.isProtected
                  ? "border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                  : "border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              }`}
            >
              {activeModel.isProtected ? (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  <span>保護中</span>
                </>
              ) : (
                <>
                  <Unlock className="h-3.5 w-3.5" />
                  <span>保護</span>
                </>
              )}
            </button>
            <button
              type="button"
              data-testid="btn-open-view-extractor"
              disabled={loadedDrawings.length === 0}
              onClick={() => setExtractorDrawingId(loadedDrawings[0]?.id || null)}
              className="inline-flex items-center gap-1 rounded-md border border-sky-400 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 px-2.5 py-1 font-bold hover:bg-sky-100 disabled:opacity-40"
              title="レイヤー非依存の領域切り出しと縮尺校正で混在図面を3D合成"
            >
              <Crop className="h-3.5 w-3.5" />
              <span>領域切り出し3D合成</span>
            </button>
            <button
              type="button"
              data-testid="model-btn-share-qr"
              onClick={() => void openShareModal()}
              className="inline-flex items-center gap-1 rounded-md border border-blue-400 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 px-2.5 py-1 font-bold hover:bg-blue-100"
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>QR共有</span>
            </button>
            {!activeModel.isProtected && (
              <button
                type="button"
                onClick={() => void handleDeleteModelSet()}
                className="rounded-md border border-slate-300 dark:border-slate-700 p-1 text-slate-500 hover:text-red-600"
                title="モデルセット削除"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {statusNotice && (
        <div className="bg-emerald-50 dark:bg-emerald-950/60 border-b border-emerald-200 dark:border-emerald-800 px-4 py-1 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between">
          <span>{statusNotice}</span>
          <button type="button" onClick={() => setStatusNotice(null)} className="text-emerald-600">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main 3-Column Layout */}
      <div className="flex-1 grid lg:grid-cols-12 min-h-[calc(100vh-116px)]">
        {/* Left: Discipline Toggles & Drawing Metadata Editor */}
        <aside className="lg:col-span-3 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col max-h-[calc(100vh-116px)] overflow-y-auto p-3 space-y-3 text-xs">
          <div>
            <div className="text-[11px] font-bold text-slate-500 mb-1.5">
              区分表示切替（ON/OFF）
            </div>
            <div className="flex flex-wrap gap-1">
              {DISCIPLINE_OPTIONS.map((opt) => {
                const active = visibleDisciplines.has(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    data-testid={`discipline-toggle-${opt.value}`}
                    aria-pressed={active}
                    onClick={() => toggleDiscipline(opt.value)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition ${
                      active
                        ? "border-slate-400 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white"
                        : "border-slate-200 dark:border-slate-800 opacity-40"
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: opt.color }}
                    />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-2">
            <div className="text-[11px] font-bold text-slate-500 mb-1.5">
              構成図面と高さ基準設定 ({loadedDrawings.length}件)
            </div>
            {loadedDrawings.length === 0 ? (
              <p className="text-[11px] text-slate-400">
                モデルセットを作成または選択してください。
              </p>
            ) : (
              <div className="space-y-1.5">
                {loadedDrawings.map((d) => {
                  const discMeta = getDisciplineMeta(d.discipline);
                  const isExcluded = excludedIds.has(d.id);
                  const isOpen = expandedDrawingId === d.id;
                  const draft = metaDrafts[d.id];

                  return (
                    <div
                      key={d.id}
                      className={`rounded-lg border ${
                        isExcluded
                          ? "border-slate-200 dark:border-slate-800 opacity-55"
                          : "border-slate-300 dark:border-slate-700"
                      } bg-slate-50/70 dark:bg-slate-950/40`}
                    >
                      <div className="flex items-center gap-1.5 px-2 py-1.5">
                        <input
                          type="checkbox"
                          checked={!isExcluded}
                          disabled={Boolean(activeModel?.isProtected)}
                          onChange={() => void toggleExcludeDrawing(d.id)}
                          title="モデルに含める"
                        />
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: discMeta.color }}
                        />
                        <button
                          type="button"
                          data-testid={`drawing-meta-expand-${d.id}`}
                          onClick={() => setExpandedDrawingId(isOpen ? null : d.id)}
                          className="flex-1 min-w-0 text-left flex items-center justify-between gap-1"
                        >
                          <div className="truncate">
                            <div className="font-bold truncate">{d.title}</div>
                            <div className="text-[10px] text-slate-500 truncate">
                              {discMeta.label} | {d.floorLabel} | Z:{d.baseElevationMm}〜
                              {d.baseElevationMm + d.extrusionHeightMm}mm
                            </div>
                          </div>
                          {isOpen ? (
                            <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                          )}
                        </button>
                      </div>

                      {isOpen && draft && (
                        <div className="border-t border-slate-200 dark:border-slate-800 p-2 space-y-1.5 bg-white dark:bg-slate-900 rounded-b-lg">
                          <div className="grid grid-cols-2 gap-1.5">
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-slate-500">図面種別</span>
                              <select
                                value={draft.drawingKind}
                                onChange={(e) =>
                                  setMetaDrafts((prev) => ({
                                    ...prev,
                                    [d.id]: {
                                      ...draft,
                                      drawingKind: e.target.value as DrawingKind,
                                    },
                                  }))
                                }
                                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-[11px]"
                              >
                                {DRAWING_KIND_OPTIONS.map((k) => (
                                  <option key={k.value} value={k.value}>
                                    {k.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-slate-500">分野区分</span>
                              <select
                                value={draft.discipline}
                                onChange={(e) =>
                                  setMetaDrafts((prev) => ({
                                    ...prev,
                                    [d.id]: {
                                      ...draft,
                                      discipline: e.target.value as DrawingDiscipline,
                                    },
                                  }))
                                }
                                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-[11px]"
                              >
                                {DISCIPLINE_OPTIONS.map((k) => (
                                  <option key={k.value} value={k.value}>
                                    {k.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-slate-500">階ラベル</span>
                              <input
                                value={draft.floorLabel}
                                onChange={(e) =>
                                  setMetaDrafts((prev) => ({
                                    ...prev,
                                    [d.id]: { ...draft, floorLabel: e.target.value },
                                  }))
                                }
                                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-[11px]"
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-slate-500">基準高さmm</span>
                              <input
                                type="number"
                                value={draft.baseElevationMm}
                                onChange={(e) =>
                                  setMetaDrafts((prev) => ({
                                    ...prev,
                                    [d.id]: { ...draft, baseElevationMm: e.target.value },
                                  }))
                                }
                                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-[11px]"
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-slate-500">押出しmm</span>
                              <input
                                type="number"
                                value={draft.extrusionHeightMm}
                                onChange={(e) =>
                                  setMetaDrafts((prev) => ({
                                    ...prev,
                                    [d.id]: { ...draft, extrusionHeightMm: e.target.value },
                                  }))
                                }
                                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-[11px]"
                              />
                            </label>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-slate-500">基準点X(mm)</span>
                              <input
                                type="number"
                                value={draft.originX}
                                onChange={(e) =>
                                  setMetaDrafts((prev) => ({
                                    ...prev,
                                    [d.id]: { ...draft, originX: e.target.value },
                                  }))
                                }
                                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-[11px]"
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-slate-500">基準点Y(mm)</span>
                              <input
                                type="number"
                                value={draft.originY}
                                onChange={(e) =>
                                  setMetaDrafts((prev) => ({
                                    ...prev,
                                    [d.id]: { ...draft, originY: e.target.value },
                                  }))
                                }
                                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-[11px]"
                              />
                            </label>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                data-testid={`drawing-open-extractor-${d.id}`}
                                onClick={() => setExtractorDrawingId(d.id)}
                                className="inline-flex items-center gap-1 rounded bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 px-1.5 py-0.5 text-[10px] font-bold hover:bg-sky-200"
                              >
                                <Crop className="h-3 w-3" />
                                <span>切り出し設定 ({d.drawingViews?.length || 0})</span>
                              </button>
                              <Link
                                href={`/editor/${d.id}`}
                                className="text-[10px] text-blue-600 hover:underline"
                              >
                                2D図面を開く
                              </Link>
                            </div>
                            <button
                              type="button"
                              data-testid={`drawing-meta-save-${d.id}`}
                              onClick={() => void handleSaveDrawingMeta(d.id)}
                              className="rounded bg-blue-600 hover:bg-blue-700 px-2.5 py-0.5 text-[11px] font-bold text-white"
                            >
                              設定保存
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        {/* Center: Interactive 2.5D/3D Viewport */}
        <main className="lg:col-span-6 relative min-h-[460px] bg-slate-900">
          {loading ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-300">
              読み込み中...
            </div>
          ) : !activeModel ? (
            <div className="flex flex-col h-full items-center justify-center gap-3 text-slate-300 p-6 text-center">
              <Box className="h-10 w-10 text-amber-500" />
              <div className="font-bold text-base text-white">
                モデルセットを作成して干渉チェックを開始
              </div>
              <p className="text-xs text-slate-400 max-w-md">
                フォルダ単位または複数図面を選択すると、意匠 / 構造 / 設備 / 地盤などの基準高さ（FL/GL）と通り芯基準点を合わせた立体モデルを自動生成します。
              </p>
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-bold text-white"
              >
                + 新規モデルセット作成
              </button>
            </div>
          ) : viewportMode === "premodel" ? (() => {
            const targetDrawing =
              loadedDrawings.find((d) => d.id === preModelDrawingId) ||
              loadedDrawings[0];
            if (!targetDrawing) {
              return (
                <div className="flex h-full items-center justify-center text-xs text-slate-400">
                  図面が登録されていません。
                </div>
              );
            }
            const handleSavePreModelViews = async () => {
              setSavingPreModel(true);
              try {
                const res = await fetch(`/api/drawings/${targetDrawing.id}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    drawingViews: targetDrawing.drawingViews || [],
                  }),
                });
                if (!res.ok) {
                  setStatusNotice("モデル前配置の保存に失敗しました。");
                  return;
                }
                setStatusNotice("モデル前配置（スロットと通り芯接続）を保存し、3Dモデルへ反映しました。");
              } finally {
                setSavingPreModel(false);
              }
            };
            return (
              <div className="flex h-full flex-col">
                <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-3 py-1.5 text-[11px] text-slate-200">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-300">対象図面:</span>
                    {loadedDrawings.length > 1 ? (
                      <select
                        value={targetDrawing.id}
                        onChange={(e) => setPreModelDrawingId(e.target.value)}
                        className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-semibold"
                      >
                        {loadedDrawings.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.title} ({d.drawingViews?.length || 0}ビュー)
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="font-mono text-[11px]">{targetDrawing.title}</span>
                    )}
                    <button
                      type="button"
                      onClick={() => setExtractorDrawingId(targetDrawing.id)}
                      className="inline-flex items-center gap-1 rounded bg-sky-700 hover:bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white"
                    >
                      <Crop className="h-3 w-3" />
                      <span>領域切り出しを開く</span>
                    </button>
                  </div>
                  {!activeModel.isProtected && (
                    <button
                      type="button"
                      disabled={savingPreModel}
                      onClick={() => void handleSavePreModelViews()}
                      className="inline-flex items-center gap-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-2.5 py-1 text-[10px] font-bold text-white"
                    >
                      <Save className="h-3 w-3" />
                      <span>{savingPreModel ? "保存中..." : "保存"}</span>
                    </button>
                  )}
                </div>
                <div className="flex-1 min-h-0 flex flex-col">
                  <PreModelLayoutCanvas
                    cadData={targetDrawing.cadData}
                    views={targetDrawing.drawingViews || []}
                    onChangeViews={(nextViews) => {
                      setLoadedDrawings((prev) =>
                        prev.map((item) =>
                          item.id === targetDrawing.id
                            ? { ...item, drawingViews: nextViews }
                            : item
                        )
                      );
                    }}
                    readOnly={Boolean(activeModel.isProtected)}
                    onSwitchTo3D={() => setViewportMode("3d")}
                  />
                </div>
              </div>
            );
          })() : (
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
              canDragPins={!activeModel.isProtected && commentDisplayMode !== "none"}
              onSelectClash={(cl) => {
                focusClash(cl);
                setRightTab("clashes");
              }}
              onSelectComment={(c) => {
                restoreCommentCamera(c);
                setRightTab("comments");
              }}
              onPickCommentPoint={(pt, cam) => {
                setPendingComment({ point: pt, camera: cam, defaultBody: "" });
                setPendingBody("");
              }}
              onMoveCommentPin={(id, x, y, z) => void handleMoveCommentPin(id, x, y, z)}
            />
          )}
        </main>

        {/* Right: Clash List & Spatial Comments Drawer */}
        <aside className="lg:col-span-3 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col max-h-[calc(100vh-116px)] text-xs">
          <div className="grid grid-cols-2 border-b border-slate-200 dark:border-slate-800 font-bold">
            <button
              type="button"
              data-testid="tab-clashes"
              onClick={() => setRightTab("clashes")}
              className={`py-2 text-center border-b-2 transition ${
                rightTab === "clashes"
                  ? "border-red-600 text-red-700 dark:text-red-400"
                  : "border-transparent text-slate-500"
              }`}
            >
              干渉候補 ({clashes.length})
            </button>
            <button
              type="button"
              data-testid="tab-spatial-comments"
              onClick={() => setRightTab("comments")}
              className={`py-2 text-center border-b-2 transition ${
                rightTab === "comments"
                  ? "border-rose-600 text-rose-700 dark:text-rose-400"
                  : "border-transparent text-slate-500"
              }`}
            >
              空間コメント ({comments.length})
            </button>
          </div>

          {rightTab === "clashes" ? (
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {clashes.length === 0 ? (
                <div className="py-10 text-center text-slate-400 text-[11px]">
                  現在の表示条件で検出された異区分間の干渉候補はありません。
                </div>
              ) : (
                clashes.map((cl) => {
                  const isActive = activeClashId === cl.id;
                  const metaA = getDisciplineMeta(cl.disciplineA);
                  const metaB = getDisciplineMeta(cl.disciplineB);
                  return (
                    <div
                      key={cl.id}
                      data-testid={`clash-item-${cl.index}`}
                      className={`rounded-lg border p-2 space-y-1.5 cursor-pointer transition ${
                        isActive
                          ? "border-red-500 bg-red-50 dark:bg-red-950/40"
                          : "border-slate-200 dark:border-slate-800 hover:border-red-300"
                      }`}
                      onClick={() => focusClash(cl)}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${
                            cl.severity === "HIGH" ? "bg-red-600" : "bg-orange-500"
                          }`}
                        >
                          干渉 {cl.index}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">
                          Z重複 {cl.overlapZMm}mm
                        </span>
                      </div>
                      <div className="flex items-center gap-1 flex-wrap text-[10px]">
                        <span
                          className="rounded px-1.5 py-0.5 font-bold text-white"
                          style={{ backgroundColor: metaA.color }}
                        >
                          {metaA.label}
                        </span>
                        <span>×</span>
                        <span
                          className="rounded px-1.5 py-0.5 font-bold text-white"
                          style={{ backgroundColor: metaB.color }}
                        >
                          {metaB.label}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-700 dark:text-slate-200">
                        {cl.drawingTitleA} ({cl.floorLabelA}) / {cl.drawingTitleB} ({cl.floorLabelB})
                      </div>
                      <div className="flex items-center justify-between gap-1 pt-0.5">
                        <span className="font-mono text-[10px] text-slate-500">
                          X:{cl.x} Y:{cl.y} Z:{cl.z}
                        </span>
                        <button
                          type="button"
                          data-testid={`clash-comment-btn-${cl.index}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            focusClash(cl);
                            const nextCam: Camera3D = {
                              ...camera,
                              targetX: cl.x,
                              targetY: cl.y,
                              targetZ: cl.z,
                              dist: Math.max(3200, Math.min(9000, camera.dist * 0.68)),
                            };
                            setPendingComment({
                              point: { x: cl.x, y: cl.y, z: cl.z },
                              camera: nextCam,
                              defaultBody: `干渉${cl.index}（${metaA.label}×${metaB.label}）の納まりを確認してください`,
                            });
                            setPendingBody(
                              `干渉${cl.index}（${metaA.label}×${metaB.label}）の納まりを確認してください`
                            );
                          }}
                          className="inline-flex items-center gap-0.5 rounded bg-rose-600 hover:bg-rose-700 px-2 py-0.5 text-[10px] font-bold text-white"
                        >
                          <MessageSquare className="h-3 w-3" />
                          <span>コメント</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-0">
              {/* Sub-header: Add Comment + 3-stage display */}
              <div className="p-2 border-b border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <button
                    type="button"
                    data-testid="model-comment-add-btn"
                    onClick={() => setCommentAddMode((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-bold ${
                      commentAddMode
                        ? "border-rose-600 bg-rose-600 text-white"
                        : "border-rose-300 bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                    }`}
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    <span>{commentAddMode ? "モデル上をクリック" : "コメント追加"}</span>
                  </button>
                  <div className="inline-flex rounded-md border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5 text-[10px] font-bold">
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
                        data-testid={`model-display-mode-${opt.mode}`}
                        onClick={() => setCommentDisplayMode(opt.mode)}
                        className={`rounded px-1.5 py-0.5 ${
                          commentDisplayMode === opt.mode
                            ? "bg-amber-500 text-white"
                            : "text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3-Status strict filter tabs */}
                <div className="grid grid-cols-4 gap-1 text-[10px] font-bold">
                  {(
                    [
                      { key: "all", label: "すべて", count: counts.all },
                      { key: "OPEN", label: "依頼中", count: counts.open },
                      { key: "ANSWERED", label: "回答あり", count: counts.answered },
                      { key: "RESOLVED", label: "クローズ", count: counts.resolved },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      data-testid={`model-filter-${t.key}`}
                      onClick={() => setCommentFilter(t.key)}
                      className={`rounded py-1 border transition ${
                        commentFilter === t.key
                          ? "bg-slate-800 text-white border-slate-800 dark:bg-blue-600 dark:border-blue-600"
                          : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {t.label} ({t.count})
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-2 space-y-2">
                {filteredComments.length === 0 ? (
                  <div className="py-10 text-center text-slate-400 text-[11px]">
                    該当する空間コメントはありません。
                  </div>
                ) : (
                  filteredComments.map((c) => {
                    const sm = STATUS_META[c.status];
                    const isActive = activeCommentId === c.id;
                    return (
                      <div
                        key={c.id}
                        data-testid={`model-comment-card-${c.pinNo}`}
                        className={`rounded-lg border p-2 space-y-1.5 ${
                          isActive
                            ? "border-rose-500 bg-rose-50/60 dark:bg-rose-950/30"
                            : "border-slate-200 dark:border-slate-800"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => restoreCommentCamera(c)}
                          className="w-full text-left space-y-1"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold">
                              #{c.pinNo} {c.authorName}
                            </span>
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${sm.badgeClass}`}>
                              {sm.label}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-800 dark:text-slate-100 whitespace-pre-wrap">
                            {c.body}
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">
                            X:{Math.round(c.worldX)} Y:{Math.round(c.worldY)} Z:{Math.round(c.worldZ)} (クリックで視点復元)
                          </div>
                        </button>

                        {/* Replies */}
                        {c.replies.length > 0 && (
                          <div className="pl-2 border-l-2 border-slate-200 dark:border-slate-700 space-y-1">
                            {c.replies.map((r) => (
                              <div key={r.id} className="text-[11px]">
                                <span className="font-bold">{r.authorName}: </span>
                                <span>{r.body}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex items-center gap-1 pt-1">
                          <input
                            value={replyDrafts[c.id] || ""}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))
                            }
                            placeholder="返信を入力"
                            className="flex-1 min-w-0 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => void handleReply(c.id)}
                            className="rounded bg-slate-700 hover:bg-slate-800 p-1 text-white"
                            title="返信送信"
                          >
                            <Send className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleChangeCommentStatus(
                                c.id,
                                c.status === "RESOLVED" ? "OPEN" : "RESOLVED"
                              )
                            }
                            className="rounded border border-emerald-500 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.5 text-[10px] font-bold"
                          >
                            {c.status === "RESOLVED" ? "再開" : "クローズ"}
                          </button>
                        </div>
                        {c.authorId === currentUserId && (
                          <div className="text-right">
                            <button
                              type="button"
                              onClick={async () => {
                                if (!activeModel) return;
                                await fetch(`/api/models/${activeModel.id}/comments/${c.id}`, {
                                  method: "DELETE",
                                });
                                setComments((prev) => prev.filter((item) => item.id !== c.id));
                              }}
                              className="text-[10px] text-slate-400 hover:text-red-500"
                            >
                              削除
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Create Model Set Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleCreateModelSet}
            className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 space-y-3 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-sm">新規モデルセット作成</h2>
              <button type="button" onClick={() => setShowCreateModal(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="block space-y-1">
              <span className="font-bold">モデルセット名</span>
              <input
                required
                data-testid="create-model-name-input"
                value={newSetName}
                onChange={(e) => setNewSetName(e.target.value)}
                placeholder="例: 大井町新築 1F干渉確認モデル"
                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="font-bold">プロジェクト（任意）</span>
                <select
                  value={newSetProjectId}
                  onChange={(e) => {
                    setNewSetProjectId(e.target.value);
                    setNewSetFolderId("");
                  }}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                >
                  <option value="">指定なし</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-bold">フォルダ（任意）</span>
                <select
                  value={newSetFolderId}
                  onChange={(e) => setNewSetFolderId(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                >
                  <option value="">指定なし</option>
                  {folders
                    .filter((f) => !newSetProjectId || f.projectId === newSetProjectId)
                    .map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            <div className="space-y-1">
              <span className="font-bold">対象図面を個別選択（未選択時はフォルダ/プロジェクト全体）</span>
              <div className="max-h-44 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded p-2 space-y-1">
                {catalogDrawings.map((d) => (
                  <label key={d.id} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newSetDrawingIds.has(d.id)}
                      onChange={() =>
                        setNewSetDrawingIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(d.id)) next.delete(d.id);
                          else next.add(d.id);
                          return next;
                        })
                      }
                    />
                    <span className="truncate font-medium">{d.title}</span>
                    <span className="text-[10px] text-slate-400">
                      [{getDisciplineMeta(d.discipline).label} / {d.floorLabel}]
                    </span>
                  </label>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded border border-slate-300 dark:border-slate-700 px-3 py-1.5"
              >
                キャンセル
              </button>
              <button
                type="submit"
                data-testid="create-model-submit-btn"
                className="rounded bg-blue-600 hover:bg-blue-700 px-4 py-1.5 font-bold text-white"
              >
                作成
              </button>
            </div>
          </form>
        </div>
      )}

      {/* New Spatial Comment Modal */}
      {pendingComment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={submitSpatialComment}
            className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 space-y-3 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-sm flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-rose-600" />
                <span>空間コメントを起票</span>
              </h2>
              <button type="button" onClick={() => setPendingComment(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 rounded px-2 py-1">
              座標: X:{Math.round(pendingComment.point.x)} Y:{Math.round(pendingComment.point.y)} Z:
              {Math.round(pendingComment.point.z)} mm（現在のカメラ視点も自動保存）
            </div>
            <textarea
              required
              rows={3}
              data-testid="spatial-comment-textarea"
              value={pendingBody}
              onChange={(e) => setPendingBody(e.target.value)}
              placeholder="確認内容や指示を入力してください"
              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 p-2"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingComment(null)}
                className="rounded border border-slate-300 dark:border-slate-700 px-3 py-1.5"
              >
                キャンセル
              </button>
              <button
                type="submit"
                data-testid="spatial-comment-submit-btn"
                className="rounded bg-rose-600 hover:bg-rose-700 px-4 py-1.5 font-bold text-white"
              >
                ピンと視点を保存
              </button>
            </div>
          </form>
        </div>
      )}

      {/* QR Share Modal */}
      {showShareModal && activeModel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 space-y-3 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-sm flex items-center gap-1.5">
                <QrCode className="h-4 w-4 text-blue-600" />
                <span>干渉チェックモデルのQR共有</span>
              </h2>
              <button type="button" onClick={() => setShowShareModal(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 p-2.5">
              <label className="flex items-center gap-2 font-bold">
                <input
                  type="checkbox"
                  checked={shareState.shareActive}
                  onChange={(e) => void updateShareOptions({ shareActive: e.target.checked })}
                />
                <span>公開リンクを有効化</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={shareState.allowComments}
                  onChange={(e) => void updateShareOptions({ allowComments: e.target.checked })}
                />
                <span>コメント投稿を許可</span>
              </label>
            </div>

            {shareState.shareActive && shareState.qrDataUrl && (
              <div className="flex flex-col items-center gap-2 py-2">
                <div className="rounded-lg border border-slate-200 bg-white p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={shareState.qrDataUrl}
                    alt="干渉チェックモデル共有QRコード"
                    data-testid="model-share-qr-img"
                    className="h-48 w-48"
                  />
                </div>
                <div className="w-full flex items-center gap-1.5">
                  <input
                    readOnly
                    data-testid="model-share-url-input"
                    value={shareState.shareUrl}
                    className="flex-1 min-w-0 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 font-mono text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(shareState.shareUrl);
                      setCopiedUrl(true);
                    }}
                    className="inline-flex items-center gap-1 rounded bg-slate-800 text-white px-2.5 py-1 font-bold"
                  >
                    {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedUrl ? "コピー済" : "コピー"}</span>
                  </button>
                </div>
                <a
                  href={shareState.shareUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 hover:underline font-bold"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>公開モデルビューを開く</span>
                </a>
              </div>
            )}
          </div>
        </div>
      )}
      {extractorDrawingId && (() => {
        const target = loadedDrawings.find((item) => item.id === extractorDrawingId);
        if (!target) return null;
        return (
          <DrawingViewExtractorModal
            key={target.id}
            drawing={target}
            allDrawings={loadedDrawings}
            onSelectDrawing={(id) => setExtractorDrawingId(id)}
            readOnly={Boolean(activeModel?.isProtected)}
            onSaved={(drawingId, savedViews: DrawingViewDefinition[]) => {
              setLoadedDrawings((prev) =>
                prev.map((item) =>
                  item.id === drawingId ? { ...item, drawingViews: savedViews } : item
                )
              );
              setStatusNotice(
                `切り出しビュー定義（${savedViews.length}件）を保存し、3Dモデルを再合成しました。`
              );
            }}
            onClose={() => setExtractorDrawingId(null)}
          />
        );
      })()}
    </div>
  );
}
