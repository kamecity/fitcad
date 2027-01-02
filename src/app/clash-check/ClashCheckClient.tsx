"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Crop,
  ExternalLink,
  FilePlus2,
  LayoutGrid,
  List,
  Lock,
  MapPin,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Plus,
  QrCode,
  Send,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import { MemberHeader, type NavUserSummary } from "@/components/MemberHeader";
import { ModelViewer3DCanvas } from "@/components/ModelViewer3DCanvas";
import { DrawingViewExtractorModal } from "@/components/DrawingViewExtractorModal";
import { PreModelLayoutCanvas } from "@/components/PreModelLayoutCanvas";
import type { DrawingViewDefinition, DrawingViewKind } from "@/lib/cad/drawing-views";
import { getDrawingViewKindMeta } from "@/lib/cad/drawing-views";
import {
  appendUniqueLibraryTemplates,
  buildLibraryTemplateFromPart,
} from "@/lib/cad/model-parts-isolation";
import {
  attachSourceGeometryHashToView,
  detectSourceLineChangesForViews,
} from "@/lib/cad/source-line-hash";
import {
  build25DScene,
  DISCIPLINE_OPTIONS,
  DRAWING_KIND_OPTIONS,
  getDisciplineMeta,
  isModelPartPlaced,
  type DrawingDiscipline,
  type DrawingKind,
  type ModelClashItem,
  type ModelDrawingInput,
  type NonOrthoAnnotation3D,
  type Vec3,
} from "@/lib/cad/model-25d";
import {
  buildClashCheckHistoryUrl,
  parseClashCheckHistorySearch,
  type ClashCheckHistoryView,
} from "@/lib/clash-history-url";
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
  drawingCount?: number;
  partCount?: number;
  clashCount?: number;
  lastClashCheckedAt?: string | null;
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
  partCount?: number;
  libraryParts?: {
    id: string;
    label: string;
    kind: DrawingViewKind;
    discipline: DrawingDiscipline;
    partStatus?: string;
  }[];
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

const ALL_DISCIPLINES = new Set<DrawingDiscipline>(
  DISCIPLINE_OPTIONS.map((d) => d.value)
);

export function ClashCheckClient({
  user,
  currentUserId,
  modelShareAllowed = true,
  initialProjectId,
  initialFolderId,
  initialModelId,
  initialView = null,
  initialDrawingId = null,
}: {
  user: NavUserSummary;
  currentUserId: string;
  modelShareAllowed?: boolean;
  initialProjectId: string | null;
  initialFolderId: string | null;
  initialModelId: string | null;
  initialView?: "layout" | "parts" | null;
  initialDrawingId?: string | null;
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

  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());
  const [leftPaneOpen, setLeftPaneOpen] = useState(true);
  const [rightPaneOpen, setRightPaneOpen] = useState(true);
  // 3-tier navigation: "models" = Tier 1 (model list + 3D clash check), "builder" = Tier 2 (free-placement canvas), Tier 3 = DrawingViewExtractorModal
  const [activeTier, setActiveTier] = useState<"models" | "builder">(() =>
    initialView === "layout" || initialView === "parts" ? "builder" : "models"
  );
  const [modelListViewMode, setModelListViewMode] = useState<"card" | "list">("card");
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
  const [showNonOrthoAnnotations, setShowNonOrthoAnnotations] = useState(true);
  const [activeNonOrthoId, setActiveNonOrthoId] = useState<string | null>(null);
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

  // Create Model modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newSetName, setNewSetName] = useState("");
  const [newSetProjectId, setNewSetProjectId] = useState(initialProjectId || "");
  const [newSetFolderId, setNewSetFolderId] = useState(initialFolderId || "");
  const [newSetDrawingIds, setNewSetDrawingIds] = useState<Set<string>>(new Set());
  const [newSetSelectedParts, setNewSetSelectedParts] = useState<Set<string>>(new Set());
  const [createDrawingSearch, setCreateDrawingSearch] = useState("");

  // Edit Linked Drawings modal
  const [showEditDrawingsModal, setShowEditDrawingsModal] = useState(false);
  const [editModelName, setEditModelName] = useState("");
  const [editDrawingIds, setEditDrawingIds] = useState<Set<string>>(new Set());
  const [editDrawingFilterProject, setEditDrawingFilterProject] = useState("");
  const [editDrawingSearch, setEditDrawingSearch] = useState("");
  const [savingEditDrawings, setSavingEditDrawings] = useState(false);

  // Share QR Modal
  const [showShareModal, setShowShareModal] = useState(false);
  const [extractorDrawingId, setExtractorDrawingId] = useState<string | null>(() =>
    initialView === "parts" && initialDrawingId ? initialDrawingId : null
  );
  const [extractorInitViewId, setExtractorInitViewId] = useState<string | null>(null);
  const [extractorInitCleanup, setExtractorInitCleanup] = useState(false);

  // Browser / mouse Back & Forward history integration refs
  const selectedModelIdRef = useRef<string | null>(initialModelId);
  const loadedDrawingsRef = useRef<ModelDrawingInput[]>([]);
  const tier2PushedRef = useRef(false);
  const tier3PushedRef = useRef(false);
  const pendingInitialPartsRef = useRef<string | null>(
    initialView === "parts" ? initialDrawingId || "__FIRST__" : null
  );
  const initialUrlSyncedRef = useRef(false);

  useEffect(() => {
    selectedModelIdRef.current = selectedModelId;
  }, [selectedModelId]);

  useEffect(() => {
    loadedDrawingsRef.current = loadedDrawings;
  }, [loadedDrawings]);

  const syncHistoryUrl = useCallback(
    (
      next: {
        modelId: string | null;
        view: ClashCheckHistoryView;
        drawingId?: string | null;
      },
      mode: "push" | "replace"
    ) => {
      if (typeof window === "undefined") return;
      const targetUrl = buildClashCheckHistoryUrl(next);
      const currentUrl = window.location.pathname + window.location.search;
      if (currentUrl === targetUrl) return;
      if (mode === "push") {
        window.history.pushState({ fitcadClashNav: true, ...next }, "", targetUrl);
      } else {
        window.history.replaceState({ fitcadClashNav: true, ...next }, "", targetUrl);
      }
    },
    []
  );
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
      const resolved =
        prev && json.modelSets.some((m) => m.id === prev)
          ? prev
          : json.modelSets[0]?.id || null;
      if (!initialUrlSyncedRef.current) {
        initialUrlSyncedRef.current = true;
        if (typeof window !== "undefined") {
          const parsed = parseClashCheckHistorySearch(window.location.search);
          syncHistoryUrl(
            {
              modelId: resolved,
              view: parsed.view,
              drawingId: parsed.drawingId,
            },
            "replace"
          );
        }
      }
      return resolved;
    });
    setLoading(false);
  }, [syncHistoryUrl]);

  const loadModelDetail = useCallback(
    async (modelId: string) => {
      const res = await fetch(`/api/models/${modelId}`);
      if (!res.ok) return;
      const json = (await res.json()) as {
        modelSet: ModelSetSummary;
        drawings: ModelDrawingInput[];
        comments: SpatialCommentItem[];
      };
      const nextDrawings = json.drawings || [];
      setActiveModel(json.modelSet);
      setLoadedDrawings(nextDrawings);
      setComments(json.comments || []);
      setExcludedIds(new Set(json.modelSet.excludedDrawingIds || []));

      if (pendingInitialPartsRef.current) {
        const wanted = pendingInitialPartsRef.current;
        pendingInitialPartsRef.current = null;
        const resolvedDrawing =
          (wanted !== "__FIRST__"
            ? nextDrawings.find((d) => d.id === wanted)?.id
            : null) ||
          nextDrawings[0]?.id ||
          null;
        if (resolvedDrawing) {
          setActiveTier("builder");
          setExtractorDrawingId(resolvedDrawing);
          syncHistoryUrl(
            {
              modelId: json.modelSet.id,
              view: "parts",
              drawingId: resolvedDrawing,
            },
            "replace"
          );
        }
      }

      const drafts: typeof metaDrafts = {};
      for (const d of nextDrawings) {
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
        nextDrawings,
        ALL_DISCIPLINES,
        new Set(json.modelSet.excludedDrawingIds || [])
      );
      setCamera(computeFitCamera3D(sc.bounds));
    },
    [syncHistoryUrl]
  );

  // Listen to browser / mouse Back & Forward (popstate) for Tier 3 -> Tier 2 -> Tier 1 navigation
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseClashCheckHistorySearch(window.location.search);
      if (parsed.modelId && parsed.modelId !== selectedModelIdRef.current) {
        setSelectedModelId(parsed.modelId);
      }
      if (parsed.view === "models") {
        tier2PushedRef.current = false;
        tier3PushedRef.current = false;
        setExtractorDrawingId(null);
        setExtractorInitViewId(null);
        setExtractorInitCleanup(false);
        setActiveTier("models");
      } else if (parsed.view === "layout") {
        tier3PushedRef.current = false;
        setExtractorDrawingId(null);
        setExtractorInitViewId(null);
        setExtractorInitCleanup(false);
        setActiveTier("builder");
      } else if (parsed.view === "parts") {
        setActiveTier("builder");
        const resolvedId =
          (parsed.drawingId &&
          loadedDrawingsRef.current.some((d) => d.id === parsed.drawingId)
            ? parsed.drawingId
            : loadedDrawingsRef.current[0]?.id) || parsed.drawingId;
        setExtractorDrawingId(resolvedId || null);
        setExtractorInitViewId(null);
        setExtractorInitCleanup(false);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const selectModelFromList = useCallback(
    (modelId: string) => {
      setSelectedModelId(modelId);
      setActiveClashId(null);
      setActiveNonOrthoId(null);
      tier2PushedRef.current = false;
      tier3PushedRef.current = false;
      syncHistoryUrl({ modelId, view: "models" }, "replace");
    },
    [syncHistoryUrl]
  );

  const navigateToBuilder = useCallback(() => {
    const mid = selectedModelIdRef.current;
    setExtractorDrawingId(null);
    setExtractorInitViewId(null);
    setExtractorInitCleanup(false);
    setActiveTier("builder");
    tier2PushedRef.current = true;
    tier3PushedRef.current = false;
    syncHistoryUrl({ modelId: mid, view: "layout" }, "push");
  }, [syncHistoryUrl]);

  const returnToModelsList = useCallback(() => {
    void loadCatalog();
    if (tier2PushedRef.current && typeof window !== "undefined") {
      tier2PushedRef.current = false;
      tier3PushedRef.current = false;
      window.history.back();
      return;
    }
    tier2PushedRef.current = false;
    tier3PushedRef.current = false;
    setExtractorDrawingId(null);
    setActiveTier("models");
    syncHistoryUrl({ modelId: selectedModelIdRef.current, view: "models" }, "push");
  }, [loadCatalog, syncHistoryUrl]);

  const openPartsManager = useCallback(
    (drawingId: string | null, viewId: string | null = null, cleanup = false) => {
      const targetId = drawingId || loadedDrawingsRef.current[0]?.id || null;
      if (!targetId) return;
      setActiveTier("builder");
      setExtractorDrawingId(targetId);
      setExtractorInitViewId(viewId);
      setExtractorInitCleanup(cleanup);
      tier3PushedRef.current = true;
      syncHistoryUrl(
        { modelId: selectedModelIdRef.current, view: "parts", drawingId: targetId },
        "push"
      );
    },
    [syncHistoryUrl]
  );

  const closePartsManager = useCallback(() => {
    if (tier3PushedRef.current && typeof window !== "undefined") {
      tier3PushedRef.current = false;
      window.history.back();
      return;
    }
    tier3PushedRef.current = false;
    setExtractorDrawingId(null);
    setExtractorInitViewId(null);
    setExtractorInitCleanup(false);
    setActiveTier("builder");
    syncHistoryUrl({ modelId: selectedModelIdRef.current, view: "layout" }, "push");
  }, [syncHistoryUrl]);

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
    () => build25DScene(loadedDrawings, ALL_DISCIPLINES, excludedIds),
    [loadedDrawings, excludedIds]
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
    setStatusNotice("図面の種別、区分、高さ、基準点を保存し、3Dモデルを更新しました。");
  };

  const handleCreateModelSet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSetName.trim()) return;
    const selectedParts = Array.from(newSetSelectedParts)
      .map((key) => {
        const sep = key.indexOf("::");
        if (sep < 0) return null;
        const drawingId = key.slice(0, sep);
        const partId = key.slice(sep + 2);
        return newSetDrawingIds.has(drawingId) && partId
          ? { drawingId, partId }
          : null;
      })
      .filter((item): item is { drawingId: string; partId: string } => item !== null);
    const res = await fetch("/api/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newSetName.trim(),
        projectId: newSetProjectId || null,
        folderId: newSetFolderId || null,
        drawingIds: Array.from(newSetDrawingIds),
        selectedParts,
      }),
    });
    const out = (await res.json()) as {
      ok?: boolean;
      modelSet?: ModelSetSummary;
      error?: string;
    };
    if (!res.ok || !out.modelSet) {
      setStatusNotice(out.error || "モデルの作成に失敗しました。");
      return;
    }
    setShowCreateModal(false);
    setNewSetName("");
    setNewSetDrawingIds(new Set());
    setNewSetSelectedParts(new Set());
    setCreateDrawingSearch("");
    await loadCatalog();
    setSelectedModelId(out.modelSet.id);
    setActiveTier("models");
    tier2PushedRef.current = false;
    tier3PushedRef.current = false;
    syncHistoryUrl({ modelId: out.modelSet.id, view: "models" }, "replace");
    setStatusNotice(
      selectedParts.length > 0
        ? `モデル「${out.modelSet.name}」を作成し、選択パーツ${selectedParts.length}件を取り込みました。`
        : `モデル「${out.modelSet.name}」を作成しました（パーツ未選択の白紙状態）。`
    );
  };

  const openEditDrawingsModal = () => {
    if (!activeModel) return;
    setEditModelName(activeModel.name);
    const currentIds =
      activeModel.drawingIds.length > 0
        ? activeModel.drawingIds
        : loadedDrawings.map((d) => d.id);
    setEditDrawingIds(new Set(currentIds));
    setEditDrawingFilterProject("");
    setEditDrawingSearch("");
    setExpandedDrawingId(null);
    setShowEditDrawingsModal(true);
  };

  const handleSaveEditDrawings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeModel || activeModel.isProtected) return;
    const trimmedName = editModelName.trim();
    if (!trimmedName) {
      setStatusNotice("モデル名を入力してください。");
      return;
    }
    setSavingEditDrawings(true);
    try {
      const res = await fetch(`/api/models/${activeModel.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          drawingIds: Array.from(editDrawingIds),
        }),
      });
      const out = (await res.json()) as { error?: string };
      if (!res.ok) {
        setStatusNotice(out.error || "紐づけ図面の保存に失敗しました。");
        return;
      }
      setShowEditDrawingsModal(false);
      await Promise.all([loadModelDetail(activeModel.id), loadCatalog()]);
      setStatusNotice(
        `モデル「${trimmedName}」の紐づけ図面（${editDrawingIds.size}件）を更新しました。`
      );
    } finally {
      setSavingEditDrawings(false);
    }
  };

  const focusNonOrtho = (ann: NonOrthoAnnotation3D) => {
    setActiveNonOrthoId(ann.id);
    setActiveClashId(null);
    setCamera((prev) => ({
      ...prev,
      targetX: ann.x,
      targetY: ann.y,
      targetZ: ann.z,
      dist: Math.max(3000, Math.min(8500, prev.dist * 0.7)),
    }));
  };

  const totalPartsCount = useMemo(
    () => loadedDrawings.reduce((acc, d) => acc + (d.drawingViews?.length || 0), 0),
    [loadedDrawings]
  );

  const placedPartsCount = useMemo(
    () =>
      loadedDrawings.reduce(
        (acc, d) =>
          acc + (d.drawingViews || []).filter((v) => isModelPartPlaced(v)).length,
        0
      ),
    [loadedDrawings]
  );

  const sourceLineChanges = useMemo(() => {
    const cadMap: Record<string, ModelDrawingInput["cadData"]> = {};
    const allViews: DrawingViewDefinition[] = [];
    for (const d of loadedDrawings) {
      cadMap[d.id] = d.cadData;
      for (const v of d.drawingViews || []) {
        allViews.push(v);
      }
    }
    return detectSourceLineChangesForViews(allViews, cadMap);
  }, [loadedDrawings]);

  const filteredCreateDrawings = useMemo(() => {
    const q = createDrawingSearch.trim().toLowerCase();
    return catalogDrawings.filter((d) => {
      if (newSetFolderId && d.folderId !== newSetFolderId) return false;
      if (!newSetFolderId && newSetProjectId && d.projectId !== newSetProjectId) return false;
      if (q) {
        const hay = `${d.title} ${d.drawingNumber} ${d.floorLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalogDrawings, newSetProjectId, newSetFolderId, createDrawingSearch]);

  const filteredEditDrawings = useMemo(() => {
    const q = editDrawingSearch.trim().toLowerCase();
    return catalogDrawings.filter((d) => {
      if (editDrawingFilterProject && d.projectId !== editDrawingFilterProject) return false;
      if (q) {
        const hay = `${d.title} ${d.drawingNumber} ${d.floorLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalogDrawings, editDrawingFilterProject, editDrawingSearch]);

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
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      setShareState((prev) => ({ ...prev, busy: false }));
      setShowShareModal(false);
      setStatusNotice(err.error || "共有リンクの発行に失敗しました。");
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
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      setShareState((prev) => ({ ...prev, busy: false }));
      setShowShareModal(false);
      setStatusNotice(err.error || "共有リンクの発行に失敗しました。");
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
    <div className="h-[100dvh] w-full max-w-full overflow-hidden flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="shrink-0 w-full">
        <MemberHeader user={user} activeRoute="clash-check" />
      </div>

      {/* Tier-specific Header Toolbar */}
      {activeTier === "models" ? (
        <div className="shrink-0 w-full border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <button
              type="button"
              data-testid="toggle-left-pane-btn"
              aria-expanded={leftPaneOpen}
              onClick={() => setLeftPaneOpen((v) => !v)}
              className={`inline-flex items-center justify-center rounded-md border p-1 transition shrink-0 ${
                leftPaneOpen
                  ? "border-blue-400 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                  : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
              title={leftPaneOpen ? "モデル一覧ペインを閉じる" : "モデル一覧ペインを開く"}
            >
              {leftPaneOpen ? (
                <PanelLeftClose className="h-3.5 w-3.5" />
              ) : (
                <PanelLeftOpen className="h-3.5 w-3.5" />
              )}
            </button>
            <div className="inline-flex items-center gap-1.5 font-bold text-sm text-slate-900 dark:text-white shrink-0">
              <Box className="h-4 w-4 text-amber-600" />
              <span>3Dモデル</span>
            </div>
            {activeModel && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-2.5 py-0.5 text-xs font-bold">
                {activeModel.isProtected && <Lock className="h-3 w-3 text-amber-500" />}
                <span className="max-w-[200px] truncate">{activeModel.name}</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {activeModel && (
              <>
              <button
                type="button"
                data-testid="btn-enter-model-builder"
                onClick={navigateToBuilder}
                className="inline-flex items-center gap-1 rounded-md bg-cyan-600 hover:bg-cyan-700 text-white px-2.5 py-1 font-bold"
                title="モデルパーツの配置や通り芯接続を行います"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>モデル編集（配置と組立）</span>
              </button>
              <button
                type="button"
                data-testid="btn-open-edit-drawings"
                disabled={Boolean(activeModel.isProtected)}
                onClick={openEditDrawingsModal}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-2.5 py-1 font-bold disabled:opacity-40"
                title="モデルに紐づく図面を追加または解除します"
              >
                <FilePlus2 className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                <span>紐づけ図面を編集</span>
              </button>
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
                data-testid="toggle-non-ortho-annotations"
                aria-pressed={showNonOrthoAnnotations}
                onClick={() => setShowNonOrthoAnnotations((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-bold ${
                  showNonOrthoAnnotations
                    ? "border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                    : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                }`}
                title="90度や180度以外の接合角度の注記バッジを表示します"
              >
                <span>非直交注記 ({scene.nonOrthoAnnotations.length})</span>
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
                data-testid="model-btn-share-qr"
                disabled={!modelShareAllowed}
                title={
                  modelShareAllowed
                    ? "QR共有"
                    : "モデル共有はPersonal以上のプランで利用できます"
                }
                onClick={() => void openShareModal()}
                className="inline-flex items-center gap-1 rounded-md border border-blue-400 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 px-2.5 py-1 font-bold hover:bg-blue-100 disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-blue-50"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>QR共有</span>
              </button>
              {!activeModel.isProtected && (
                <button
                  type="button"
                  onClick={() => void handleDeleteModelSet()}
                  className="rounded-md border border-slate-300 dark:border-slate-700 p-1 text-slate-500 hover:text-red-600"
                  title="モデル削除"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
              </>
            )}
            <button
              type="button"
              data-testid="toggle-right-pane-btn"
              aria-expanded={rightPaneOpen}
              onClick={() => setRightPaneOpen((v) => !v)}
              className={`inline-flex items-center justify-center rounded-md border p-1 transition shrink-0 ${
                rightPaneOpen
                  ? "border-blue-400 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                  : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
              title={rightPaneOpen ? "右ペインを閉じる" : "右ペインを開く"}
            >
              {rightPaneOpen ? (
                <PanelRightClose className="h-3.5 w-3.5" />
              ) : (
                <PanelRightOpen className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      ) : (
        <div
          data-testid="model-builder-header"
          className="shrink-0 w-full border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              data-testid="btn-back-to-model-list"
              onClick={returnToModelsList}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 px-2.5 py-1 font-bold shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>モデル一覧へ戻る</span>
            </button>
            <div className="inline-flex items-center gap-1.5 font-bold text-sm text-slate-900 dark:text-white min-w-0">
              <LayoutGrid className="h-4 w-4 text-cyan-600 shrink-0" />
              <span className="max-w-[260px] truncate">{activeModel?.name || "モデル作成"}</span>
            </div>
            <span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-semibold text-slate-600 dark:text-slate-300 shrink-0">
              図面 {loadedDrawings.length}件
            </span>
            <span className="rounded bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-800 px-2 py-0.5 text-xs font-semibold text-cyan-700 dark:text-cyan-300 shrink-0">
              パーツ {totalPartsCount}件
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="builder-btn-edit-drawings"
              disabled={!activeModel || Boolean(activeModel.isProtected)}
              onClick={openEditDrawingsModal}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-2.5 py-1 font-bold disabled:opacity-40"
            >
              <FilePlus2 className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              <span>紐づけ図面を編集</span>
            </button>
            <button
              type="button"
              data-testid="builder-btn-open-extractor"
              disabled={loadedDrawings.length === 0}
              onClick={() => openPartsManager(loadedDrawings[0]?.id || null, null, false)}
              className="inline-flex items-center gap-1 rounded-md bg-sky-600 hover:bg-sky-700 text-white px-2.5 py-1 font-bold disabled:opacity-40"
              title="紐づけ図面からモデルパーツを切り出して通り芯と設計実線を選別します"
            >
              <Crop className="h-3.5 w-3.5" />
              <span>パーツを作成 / 編集</span>
            </button>
          </div>
        </div>
      )}

      {sourceLineChanges.length > 0 && (
        <div
          data-testid="source-line-change-alert"
          className="shrink-0 w-full bg-amber-50 dark:bg-amber-950/60 border-b border-amber-300 dark:border-amber-800 px-4 py-1.5 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
            <span>
              元2D図面の線分が変更されています（{sourceLineChanges.length}件のモデルパーツ）
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              const first = sourceLineChanges[0];
              if (first) {
                openPartsManager(first.sourceDrawingId, first.viewId, true);
              }
            }}
            className="rounded border border-amber-500 bg-white dark:bg-slate-900 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50"
          >
            モデルパーツ管理で確認
          </button>
        </div>
      )}

      {statusNotice && (
        <div className="shrink-0 w-full bg-emerald-50 dark:bg-emerald-950/60 border-b border-emerald-200 dark:border-emerald-800 px-4 py-1 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between">
          <span>{statusNotice}</span>
          <button type="button" onClick={() => setStatusNotice(null)} className="text-emerald-600">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Layout: Tier 2 (Free-Placement Model Builder) OR Tier 1 (Model List + 3D Clash Check) */}
      {activeTier === "builder" && activeModel && !loading ? (
        loadedDrawings.length === 0 ? (
          <div className="flex-1 min-h-0 min-w-0 w-full overflow-hidden flex flex-col items-center justify-center gap-3 p-8 text-center bg-slate-950 text-slate-300">
            <FilePlus2 className="h-10 w-10 text-sky-400" />
            <div className="font-bold text-base text-white">
              紐づけ図面がまだありません
            </div>
            <p className="text-xs text-slate-400 max-w-md">
              まずはモデルに紐づける図面を追加し、パーツを作成して配置してください。
            </p>
            <button
              type="button"
              onClick={openEditDrawingsModal}
              disabled={Boolean(activeModel.isProtected)}
              className="rounded-lg bg-sky-600 hover:bg-sky-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
            >
              紐づけ図面を編集
            </button>
          </div>
        ) : (
          <div className="flex-1 min-h-0 min-w-0 w-full max-w-full overflow-hidden flex flex-col">
            <PreModelLayoutCanvas
              sources={loadedDrawings.map((d) => ({
                drawingId: d.id,
                drawingTitle: d.title,
                cadData: d.cadData,
                views: d.drawingViews || [],
                libraryViews: d.libraryViews || [],
              }))}
              onChangeSources={(updates) => {
                const map = new Map(updates.map((u) => [u.drawingId, u.views]));
                setLoadedDrawings((prev) =>
                  prev.map((item) =>
                    map.has(item.id)
                      ? { ...item, drawingViews: map.get(item.id)! }
                      : item
                  )
                );
              }}
              onEditPart={(drawingId, viewId) => {
                openPartsManager(drawingId, viewId, true);
              }}
              onCreatePart={(drawingId) => {
                openPartsManager(drawingId || loadedDrawings[0]?.id || null, null, false);
              }}
              onSaveAll={() => {
                void (async () => {
                  setSavingPreModel(true);
                  try {
                    const partsByDrawing: Record<string, DrawingViewDefinition[]> = {};
                    const nowIso = new Date().toISOString();
                    for (const d of loadedDrawings) {
                      partsByDrawing[d.id] = (d.drawingViews || []).map((v) =>
                        attachSourceGeometryHashToView(v, d.cadData, nowIso)
                      );
                    }
                    const res = await fetch(`/api/models/${activeModel.id}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ partsByDrawing }),
                    });
                    const out = (await res.json().catch(() => ({}))) as {
                      ok?: boolean;
                      error?: string;
                      savedPartsByDrawing?: Record<string, DrawingViewDefinition[]>;
                    };
                    if (!res.ok || !out.ok) {
                      setStatusNotice(out.error || "モデルパーツの保存に失敗しました。");
                      return;
                    }
                    if (out.savedPartsByDrawing) {
                      const savedMap = out.savedPartsByDrawing;
                      setLoadedDrawings((prev) =>
                        prev.map((item) =>
                          savedMap[item.id]
                            ? { ...item, drawingViews: savedMap[item.id] }
                            : item
                        )
                      );
                    }
                    void loadCatalog();
                    setStatusNotice(
                      "モデル専用のパーツ構成と通り芯接続を保存し、3Dモデルへ反映しました。"
                    );
                  } finally {
                    setSavingPreModel(false);
                  }
                })();
              }}
              saving={savingPreModel}
              readOnly={Boolean(activeModel.isProtected)}
              onSwitchTo3D={returnToModelsList}
            />
          </div>
        )
      ) : (
        <div className="flex-1 min-h-0 min-w-0 w-full overflow-hidden flex flex-col lg:flex-row">
          {/* Left: Slim Persistent Model List (Card / List Toggle) */}
          {leftPaneOpen && (
          <aside
            data-testid="model-list-pane"
            className="w-full lg:w-[220px] lg:shrink-0 max-h-[30dvh] lg:max-h-none min-h-0 min-w-0 overflow-hidden border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col text-xs"
          >
            <div className="shrink-0 p-2 border-b border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between gap-1.5">
                <div className="font-bold text-slate-800 dark:text-slate-100 truncate">
                  モデル一覧 ({modelSets.length})
                </div>
                <button
                  type="button"
                  data-testid="btn-open-create-model"
                  onClick={() => {
                    setNewSetName("");
                    setNewSetProjectId(initialProjectId || "");
                    setNewSetFolderId(initialFolderId || "");
                    setNewSetDrawingIds(new Set());
                    setNewSetSelectedParts(new Set());
                    setCreateDrawingSearch("");
                    setShowCreateModal(true);
                  }}
                  className="inline-flex items-center gap-0.5 rounded-md bg-blue-600 hover:bg-blue-700 px-1.5 py-0.5 text-xs font-bold text-white shrink-0"
                >
                  <Plus className="h-3 w-3" />
                  <span>新規</span>
                </button>
              </div>
              <div className="grid grid-cols-2 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5 text-xs font-bold">
                <button
                  type="button"
                  data-testid="model-view-mode-card"
                  aria-pressed={modelListViewMode === "card"}
                  onClick={() => setModelListViewMode("card")}
                  className={`inline-flex items-center justify-center gap-1 rounded px-1.5 py-0.5 transition ${
                    modelListViewMode === "card"
                      ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  <LayoutGrid className="h-3 w-3" />
                  <span>カード</span>
                </button>
                <button
                  type="button"
                  data-testid="model-view-mode-list"
                  aria-pressed={modelListViewMode === "list"}
                  onClick={() => setModelListViewMode("list")}
                  className={`inline-flex items-center justify-center gap-1 rounded px-1.5 py-0.5 transition ${
                    modelListViewMode === "list"
                      ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  <List className="h-3 w-3" />
                  <span>一覧</span>
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto fitcad-table-scroll p-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] space-y-1.5">
              {loading ? (
                <div className="py-6 text-center text-slate-400 text-xs">読み込み中...</div>
              ) : modelSets.length === 0 ? (
                <div className="py-8 px-2 text-center text-slate-400 text-xs space-y-1.5">
                  <p>モデルがまだ作成されていません。</p>
                  <p>上の「新規」から対象図面を選んで作成してください。</p>
                </div>
              ) : modelListViewMode === "card" ? (
                modelSets.map((m) => {
                  const isSelected = m.id === selectedModelId;
                  const dCount = isSelected && activeModel?.id === m.id ? loadedDrawings.length : (m.drawingCount ?? m.drawingIds.length);
                  const pCount = isSelected && activeModel?.id === m.id ? totalPartsCount : (m.partCount ?? 0);
                  const cCount = isSelected && activeModel?.id === m.id ? clashes.length : (m.clashCount ?? 0);
                  return (
                    <div
                      key={m.id}
                      data-testid={`model-item-${m.id}`}
                      onClick={() => selectModelFromList(m.id)}
                      className={`rounded-lg border p-2 cursor-pointer transition space-y-1.5 ${
                        isSelected
                          ? "border-blue-500 bg-blue-50/70 dark:bg-blue-950/40"
                          : "border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 hover:border-blue-300 dark:hover:border-blue-700"
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="min-w-0 font-bold text-xs leading-snug text-slate-900 dark:text-white flex items-start gap-1">
                          {m.isProtected && <Lock className="h-3 w-3 mt-0.5 text-amber-500 shrink-0" />}
                          <span className="break-words">{m.name}</span>
                        </div>
                        <div className="text-xs text-slate-400">
                          {new Date(m.updatedAt).toLocaleDateString("ja-JP")}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1 text-xs font-bold">
                        <span className="rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-1 py-0.5">
                          図面{dCount}
                        </span>
                        <span className="rounded bg-cyan-100 dark:bg-cyan-950/70 text-cyan-800 dark:text-cyan-300 px-1 py-0.5">
                          パーツ{pCount}
                        </span>
                        <span
                          className={`rounded px-1 py-0.5 ${
                            cCount > 0
                              ? "bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300"
                              : "bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300"
                          }`}
                        >
                          干渉{cCount}
                        </span>
                      </div>
                      {isSelected && (
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigateToBuilder();
                            }}
                            className="inline-flex items-center gap-1 rounded bg-cyan-600 hover:bg-cyan-700 text-white px-1.5 py-0.5 text-xs font-bold"
                          >
                            <LayoutGrid className="h-2.5 w-2.5" />
                            <span>編集</span>
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(m.isProtected)}
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditDrawingsModal();
                            }}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 px-1.5 py-0.5 text-xs font-bold disabled:opacity-40"
                          >
                            <Pencil className="h-2.5 w-2.5" />
                            <span>図面変更</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  {modelSets.map((m) => {
                    const isSelected = m.id === selectedModelId;
                    const dCount = isSelected && activeModel?.id === m.id ? loadedDrawings.length : (m.drawingCount ?? m.drawingIds.length);
                    const pCount = isSelected && activeModel?.id === m.id ? totalPartsCount : (m.partCount ?? 0);
                    const cCount = isSelected && activeModel?.id === m.id ? clashes.length : (m.clashCount ?? 0);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        data-testid={`model-item-${m.id}`}
                        onClick={() => selectModelFromList(m.id)}
                        className={`w-full text-left px-2 py-1.5 flex flex-col gap-0.5 transition ${
                          isSelected
                            ? "bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-100"
                            : "bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                        }`}
                      >
                        <div className="min-w-0 flex items-center gap-1 font-bold text-xs">
                          {m.isProtected && <Lock className="h-2.5 w-2.5 text-amber-500 shrink-0" />}
                          <span className="truncate">{m.name}</span>
                        </div>
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          図{dCount} パ{pCount} 干{cCount}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
          )}

          {/* Center: Maximized Interactive 3D Viewport */}
          <main className="flex-1 min-h-0 min-w-0 overflow-hidden flex flex-col bg-slate-900">
            <div className="relative flex-1 min-h-0 overflow-hidden">
              {loading ? (
                <div className="flex h-full items-center justify-center text-sm text-slate-300">
                  読み込み中...
                </div>
              ) : !activeModel ? (
                <div className="flex flex-col h-full items-center justify-center gap-3 text-slate-300 p-6 text-center">
                  <Box className="h-10 w-10 text-amber-500" />
                  <div className="font-bold text-base text-white">
                    モデルを作成して3Dモデル確認を開始
                  </div>
                  <p className="text-xs text-slate-400 max-w-md">
                    左ペインの「新規モデル作成」から対象図面を選ぶと、モデル配置や立体表示と干渉チェックを行えます。
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setNewSetName("");
                      setNewSetProjectId(initialProjectId || "");
                      setNewSetFolderId(initialFolderId || "");
                      setNewSetDrawingIds(new Set());
                      setNewSetSelectedParts(new Set());
                      setCreateDrawingSearch("");
                      setShowCreateModal(true);
                    }}
                    className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-bold text-white"
                  >
                    + 新規モデル作成
                  </button>
                </div>
              ) : placedPartsCount === 0 ? (
                <div
                  data-testid="empty-model-parts-guidance"
                  className="flex flex-col h-full items-center justify-center p-6 text-center"
                >
                  <div className="max-w-md rounded-2xl border border-slate-700 bg-slate-950/90 p-6 shadow-2xl space-y-4">
                    <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-xl bg-cyan-950 border border-cyan-700/70 text-cyan-300">
                      <Crop className="h-6 w-6" />
                    </div>
                    <p className="text-sm font-bold text-white leading-relaxed">
                      {totalPartsCount === 0
                        ? "「モデル編集」画面で図面パーツ候補から必要なパーツを選択して取り込むか、新規に切り出してください。"
                        : "「モデル編集」機能で、モデルパーツを図面から切り出して配置してください。"}
                    </p>
                    {totalPartsCount > 0 && (
                      <p className="text-xs text-slate-400 leading-relaxed">
                        取り込み済みのモデルパーツ（{totalPartsCount}件）が未配置です。モデル編集画面で自由配置キャンバスへ配置すると3Dモデルが生成されます。
                      </p>
                    )}
                    <button
                      type="button"
                      data-testid="empty-guidance-enter-builder-btn"
                      onClick={navigateToBuilder}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 px-4 py-2 text-xs font-bold text-white shadow"
                    >
                      <LayoutGrid className="h-4 w-4" />
                      <span>モデル編集（配置と組立）</span>
                    </button>
                  </div>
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
                  showNonOrthoAnnotations={showNonOrthoAnnotations}
                  showLegend
                  activeClashId={activeClashId}
                  activeNonOrthoId={activeNonOrthoId}
                  commentDisplayMode={commentDisplayMode}
                  activeCommentId={activeCommentId}
                  commentAddMode={commentAddMode}
                  canDragPins={!activeModel.isProtected && commentDisplayMode !== "none"}
                  onSelectClash={(cl) => {
                    setActiveNonOrthoId(null);
                    focusClash(cl);
                    setRightTab("clashes");
                    setRightPaneOpen(true);
                  }}
                  onSelectNonOrtho={(ann) => {
                    focusNonOrtho(ann);
                    setRightTab("clashes");
                    setRightPaneOpen(true);
                  }}
                  onSelectComment={(c) => {
                    restoreCommentCamera(c);
                    setRightTab("comments");
                    setRightPaneOpen(true);
                  }}
                  onPickCommentPoint={(pt, cam) => {
                    setPendingComment({ point: pt, camera: cam, defaultBody: "" });
                    setPendingBody("");
                  }}
                  onMoveCommentPin={(id, x, y, z) => void handleMoveCommentPin(id, x, y, z)}
                />
              )}
            </div>
          </main>

          {/* Right: Slim Clash List (+ Angle Check List) & Spatial Comments Drawer */}
          {rightPaneOpen && (
          <aside
            data-testid="clash-right-pane"
            className="w-full lg:w-[240px] lg:shrink-0 max-h-[32dvh] lg:max-h-none min-h-0 min-w-0 overflow-hidden border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col text-xs"
          >
            <div className="shrink-0 grid grid-cols-2 border-b border-slate-200 dark:border-slate-800 font-bold">
              <button
                type="button"
                data-testid="tab-clashes"
                onClick={() => setRightTab("clashes")}
                className={`py-1.5 px-1.5 min-w-0 truncate text-center text-xs border-b-2 transition whitespace-nowrap ${
                  rightTab === "clashes"
                    ? "border-red-600 text-red-700 dark:text-red-400"
                    : "border-transparent text-slate-500"
                }`}
              >
                干渉 ({clashes.length})
              </button>
              <button
                type="button"
                data-testid="tab-spatial-comments"
                onClick={() => setRightTab("comments")}
                className={`py-1.5 px-1.5 min-w-0 truncate text-center text-xs border-b-2 transition whitespace-nowrap ${
                  rightTab === "comments"
                    ? "border-rose-600 text-rose-700 dark:text-rose-400"
                    : "border-transparent text-slate-500"
                }`}
              >
                コメント ({comments.length})
              </button>
            </div>

            {rightTab === "clashes" ? (
              <div className="flex-1 min-h-0 overflow-y-auto fitcad-table-scroll p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] space-y-1.5">
                {clashes.length === 0 ? (
                  <div className="py-6 text-center text-slate-400 text-xs">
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
                        className={`rounded-lg border p-2 space-y-1 cursor-pointer transition ${
                          isActive
                            ? "border-red-500 bg-red-50 dark:bg-red-950/40"
                            : "border-slate-200 dark:border-slate-800 hover:border-red-300"
                        }`}
                        onClick={() => {
                          setActiveNonOrthoId(null);
                          focusClash(cl);
                        }}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`rounded px-1.5 py-0.5 text-xs font-bold text-white ${
                              cl.severity === "HIGH" ? "bg-red-600" : "bg-orange-500"
                            }`}
                          >
                            干渉 {cl.index}
                          </span>
                          <span className="font-mono text-xs text-slate-500">
                            Z重複 {cl.overlapZMm}mm
                          </span>
                        </div>
                        <div className="flex items-center gap-1 flex-wrap text-xs">
                          <span
                            className="rounded px-1 py-0.5 font-bold text-white"
                            style={{ backgroundColor: metaA.color }}
                          >
                            {metaA.label}
                          </span>
                          <span>×</span>
                          <span
                            className="rounded px-1 py-0.5 font-bold text-white"
                            style={{ backgroundColor: metaB.color }}
                          >
                            {metaB.label}
                          </span>
                        </div>
                        <div className="text-xs leading-snug text-slate-700 dark:text-slate-200 break-words">
                          {cl.drawingTitleA} ({cl.floorLabelA}) / {cl.drawingTitleB} ({cl.floorLabelB})
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5">
                          <span className="font-mono text-xs text-slate-500">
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
                            className="inline-flex items-center gap-0.5 rounded bg-rose-600 hover:bg-rose-700 px-1.5 py-0.5 text-xs font-bold text-white shrink-0"
                          >
                            <MessageSquare className="h-2.5 w-2.5" />
                            <span>コメント</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}

                {scene.nonOrthoAnnotations.length > 0 && (
                  <div className="border-t border-slate-200 dark:border-slate-800 pt-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-1 text-xs font-bold text-amber-700 dark:text-amber-300">
                      <span>角度確認 ({scene.nonOrthoAnnotations.length}件)</span>
                      <button
                        type="button"
                        onClick={() => setShowNonOrthoAnnotations((v) => !v)}
                        className="text-xs underline shrink-0"
                      >
                        {showNonOrthoAnnotations ? "非表示" : "表示"}
                      </button>
                    </div>
                    <div className="space-y-1">
                      {scene.nonOrthoAnnotations.map((ann) => {
                        const isActive = activeNonOrthoId === ann.id;
                        return (
                          <button
                            key={ann.id}
                            type="button"
                            onClick={() => focusNonOrtho(ann)}
                            className={`w-full text-left rounded-md border px-2 py-1 transition ${
                              isActive
                                ? "border-amber-500 bg-amber-50 dark:bg-amber-950/50"
                                : "border-slate-200 dark:border-slate-800 hover:border-amber-300"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-bold text-amber-800 dark:text-amber-200 text-xs">
                                {ann.label}
                              </span>
                              <span className="font-mono text-xs text-slate-500">
                                ずれ {ann.deviationDeg.toFixed(1)}°
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 truncate">
                              {ann.drawingTitle} | X:{ann.x} Y:{ann.y}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
            <div className="flex-1 flex flex-col min-h-0">
              {/* Sub-header: Add Comment + 3-stage display */}
              <div className="shrink-0 p-2 border-b border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <button
                    type="button"
                    data-testid="model-comment-add-btn"
                    onClick={() => setCommentAddMode((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-bold ${
                      commentAddMode
                        ? "border-rose-600 bg-rose-600 text-white"
                        : "border-rose-300 bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                    }`}
                  >
                    <MapPin className="h-3 w-3" />
                    <span>{commentAddMode ? "モデル上をクリック" : "コメント追加"}</span>
                  </button>
                  <div className="inline-flex rounded-md border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5 text-xs font-bold">
                    {(
                      [
                        { mode: "none", label: "なし" },
                        { mode: "pins", label: "ピン" },
                        { mode: "balloons", label: "吹出" },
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
                <div className="grid grid-cols-2 gap-1 text-xs font-bold">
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
                      className={`rounded py-1 border transition whitespace-nowrap ${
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

              <div className="flex-1 min-h-0 overflow-y-auto fitcad-table-scroll p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] space-y-2">
                {filteredComments.length === 0 ? (
                  <div className="py-10 text-center text-slate-400 text-xs">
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
                            <span className={`rounded px-1.5 py-0.5 text-xs font-bold ${sm.badgeClass}`}>
                              {sm.label}
                            </span>
                          </div>
                          <div className="text-xs text-slate-800 dark:text-slate-100 whitespace-pre-wrap">
                            {c.body}
                          </div>
                          <div className="font-mono text-xs text-slate-400">
                            X:{Math.round(c.worldX)} Y:{Math.round(c.worldY)} Z:{Math.round(c.worldZ)} (クリックで視点復元)
                          </div>
                        </button>

                        {/* Replies */}
                        {c.replies.length > 0 && (
                          <div className="pl-2 border-l-2 border-slate-200 dark:border-slate-700 space-y-1">
                            {c.replies.map((r) => (
                              <div key={r.id} className="text-xs">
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
                            className="flex-1 min-w-0 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-xs"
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
                            className="rounded border border-emerald-500 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.5 text-xs font-bold"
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
                              className="text-xs text-slate-400 hover:text-red-500"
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
        )}
      </div>
      )}

      {/* Create Model Modal */}
      {showCreateModal && (
        <div
          data-testid="create-model-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <form
            onSubmit={handleCreateModelSet}
            className="w-full max-w-lg max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-sm">新規モデル作成</h2>
              <button type="button" onClick={() => setShowCreateModal(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="block space-y-1">
              <span className="font-bold">モデル名</span>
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
                <span className="font-bold">プロジェクト（絞込）</span>
                <select
                  value={newSetProjectId}
                  onChange={(e) => {
                    setNewSetProjectId(e.target.value);
                    setNewSetFolderId("");
                  }}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                >
                  <option value="">すべて表示</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-bold">フォルダ（絞込）</span>
                <select
                  value={newSetFolderId}
                  onChange={(e) => setNewSetFolderId(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                >
                  <option value="">すべて表示</option>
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
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold">
                  紐づける図面（複数選択可 / 選択中 {newSetDrawingIds.size}件）
                </span>
                <input
                  value={createDrawingSearch}
                  onChange={(e) => setCreateDrawingSearch(e.target.value)}
                  placeholder="図面名で検索"
                  className="w-40 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-0.5 text-xs"
                />
              </div>
              <div className="max-h-48 overflow-y-auto fitcad-table-scroll border border-slate-200 dark:border-slate-800 rounded p-2 space-y-1">
                {filteredCreateDrawings.length === 0 ? (
                  <div className="py-4 text-center text-slate-400 text-xs">
                    該当する図面がありません。
                  </div>
                ) : (
                  filteredCreateDrawings.map((d) => (
                    <label key={d.id} className="flex items-center justify-between gap-2 cursor-pointer py-0.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded px-1">
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={newSetDrawingIds.has(d.id)}
                          onChange={() => {
                            const removing = newSetDrawingIds.has(d.id);
                            setNewSetDrawingIds((prev) => {
                              const next = new Set(prev);
                              if (removing) next.delete(d.id);
                              else next.add(d.id);
                              return next;
                            });
                            if (removing) {
                              setNewSetSelectedParts((prev) => {
                                const next = new Set(prev);
                                for (const k of prev) {
                                  if (k.startsWith(`${d.id}::`)) next.delete(k);
                                }
                                return next;
                              });
                            }
                          }}
                        />
                        <span className="truncate font-medium">{d.title}</span>
                      </span>
                      <span className="text-xs text-slate-400 shrink-0">
                        {getDisciplineMeta(d.discipline).label} / {d.floorLabel} / 候補{d.partCount ?? 0}
                      </span>
                    </label>
                  ))
                )}
              </div>
            </div>
            {(() => {
              const drawingsWithLib = catalogDrawings.filter(
                (d) => newSetDrawingIds.has(d.id) && (d.libraryParts?.length || 0) > 0
              );
              if (drawingsWithLib.length === 0) return null;
              return (
                <div
                  data-testid="create-model-parts-picker"
                  className="space-y-1.5 rounded-lg border border-sky-200 dark:border-sky-800/70 bg-sky-50/40 dark:bg-sky-950/20 p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-800 dark:text-slate-100">
                      取り込むモデルパーツ（任意 / 選択中 {newSetSelectedParts.size}件）
                    </span>
                    {newSetSelectedParts.size > 0 && (
                      <button
                        type="button"
                        onClick={() => setNewSetSelectedParts(new Set())}
                        className="text-xs text-sky-700 dark:text-sky-300 underline"
                      >
                        選択解除
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    未チェックのまま作成すると白紙のモデルになり、後から必要なパーツだけを取り込めます。
                  </p>
                  <div className="max-h-40 overflow-y-auto fitcad-table-scroll space-y-1.5">
                    {drawingsWithLib.map((d) => (
                      <div
                        key={d.id}
                        className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden"
                      >
                        <div className="flex items-center justify-between gap-2 bg-slate-100 dark:bg-slate-800 px-2 py-1 text-xs font-bold">
                          <span className="truncate">{d.title}</span>
                          <span className="shrink-0 text-slate-500 dark:text-slate-400">
                            {d.libraryParts?.length || 0}件
                          </span>
                        </div>
                        <div className="p-1.5 space-y-0.5">
                          {(d.libraryParts || []).map((p) => {
                            const key = `${d.id}::${p.id}`;
                            const kindMeta = getDrawingViewKindMeta(p.kind);
                            return (
                              <label
                                key={key}
                                className="flex items-center justify-between gap-2 cursor-pointer rounded px-1.5 py-0.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-xs"
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <input
                                    type="checkbox"
                                    data-testid={`create-model-part-checkbox-${p.id}`}
                                    checked={newSetSelectedParts.has(key)}
                                    onChange={() =>
                                      setNewSetSelectedParts((prev) => {
                                        const next = new Set(prev);
                                        if (next.has(key)) next.delete(key);
                                        else next.add(key);
                                        return next;
                                      })
                                    }
                                  />
                                  <span className="truncate">{p.label}</span>
                                </span>
                                <span
                                  className="shrink-0 rounded px-1.5 py-0.5 text-xs font-bold text-slate-950"
                                  style={{ backgroundColor: kindMeta.color }}
                                >
                                  {kindMeta.label}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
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

      {/* Edit Linked Drawings Modal */}
      {showEditDrawingsModal && activeModel && (
        <div
          data-testid="edit-drawings-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <form
            onSubmit={handleSaveEditDrawings}
            className="w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between shrink-0">
              <h2 className="font-bold text-sm flex items-center gap-1.5">
                <FilePlus2 className="h-4 w-4 text-sky-600" />
                <span>紐づけ図面を編集</span>
              </h2>
              <button type="button" onClick={() => setShowEditDrawingsModal(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 shrink-0">
              <label className="sm:col-span-2 block space-y-1">
                <span className="font-bold">モデル名</span>
                <input
                  required
                  value={editModelName}
                  onChange={(e) => setEditModelName(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-bold">プロジェクト（絞込）</span>
                <select
                  value={editDrawingFilterProject}
                  onChange={(e) => setEditDrawingFilterProject(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                >
                  <option value="">すべて表示</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex items-center justify-between gap-2 shrink-0">
              <span className="font-bold">
                対象図面（選択中 {editDrawingIds.size}件）
              </span>
              <input
                value={editDrawingSearch}
                onChange={(e) => setEditDrawingSearch(e.target.value)}
                placeholder="図面名で検索"
                className="w-48 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
              />
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto fitcad-table-scroll border border-slate-200 dark:border-slate-800 rounded-lg p-2 space-y-1.5">
              {filteredEditDrawings.length === 0 ? (
                <div className="py-6 text-center text-slate-400 text-xs">
                  該当する図面がありません。
                </div>
              ) : (
                filteredEditDrawings.map((d) => {
                  const checked = editDrawingIds.has(d.id);
                  const isExcluded = excludedIds.has(d.id);
                  const isOpen = expandedDrawingId === d.id;
                  const draft = metaDrafts[d.id];
                  const discMeta = getDisciplineMeta(d.discipline);
                  return (
                    <div
                      key={d.id}
                      className={`rounded-lg border ${
                        checked
                          ? "border-sky-400 bg-sky-50/40 dark:bg-sky-950/30"
                          : "border-slate-200 dark:border-slate-800"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                        <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setEditDrawingIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(d.id)) next.delete(d.id);
                                else next.add(d.id);
                                return next;
                              })
                            }
                          />
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: discMeta.color }}
                          />
                          <span className="font-bold truncate">{d.title}</span>
                          <span className="text-xs text-slate-500 shrink-0">
                            {discMeta.label} / {d.floorLabel} / パーツ{d.partCount ?? 0}
                          </span>
                        </label>
                        {checked && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            {draft && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void toggleExcludeDrawing(d.id)}
                                  className={`rounded border px-1.5 py-0.5 text-xs font-bold ${
                                    isExcluded
                                      ? "border-amber-400 text-amber-700 dark:text-amber-300"
                                      : "border-emerald-400 text-emerald-700 dark:text-emerald-300"
                                  }`}
                                >
                                  {isExcluded ? "3D非表示中" : "3D表示中"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setExpandedDrawingId(isOpen ? null : d.id)}
                                  className="inline-flex items-center gap-0.5 rounded border border-slate-300 dark:border-slate-700 px-1.5 py-0.5 text-xs font-bold"
                                >
                                  <span>高さと基準点</span>
                                  {isOpen ? (
                                    <ChevronDown className="h-3 w-3" />
                                  ) : (
                                    <ChevronRight className="h-3 w-3" />
                                  )}
                                </button>
                              </>
                            )}
                            <Link
                              href={`/editor/${d.id}`}
                              className="text-xs text-blue-600 hover:underline"
                            >
                              2D図面
                            </Link>
                          </div>
                        )}
                      </div>

                      {checked && isOpen && draft && (
                        <div className="border-t border-slate-200 dark:border-slate-800 p-2 space-y-1.5 bg-white dark:bg-slate-900 rounded-b-lg">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                            <label className="space-y-0.5">
                              <span className="text-xs text-slate-500">図面種別</span>
                              <select
                                value={draft.drawingKind}
                                onChange={(e) =>
                                  setMetaDrafts((prev) => ({
                                    ...prev,
                                    [d.id]: { ...draft, drawingKind: e.target.value as DrawingKind },
                                  }))
                                }
                                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-xs"
                              >
                                {DRAWING_KIND_OPTIONS.map((k) => (
                                  <option key={k.value} value={k.value}>
                                    {k.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-xs text-slate-500">分野区分</span>
                              <select
                                value={draft.discipline}
                                onChange={(e) =>
                                  setMetaDrafts((prev) => ({
                                    ...prev,
                                    [d.id]: { ...draft, discipline: e.target.value as DrawingDiscipline },
                                  }))
                                }
                                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-xs"
                              >
                                {DISCIPLINE_OPTIONS.map((k) => (
                                  <option key={k.value} value={k.value}>
                                    {k.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-xs text-slate-500">基準高さmm</span>
                              <input
                                type="number"
                                value={draft.baseElevationMm}
                                onChange={(e) =>
                                  setMetaDrafts((prev) => ({
                                    ...prev,
                                    [d.id]: { ...draft, baseElevationMm: e.target.value },
                                  }))
                                }
                                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-xs"
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-xs text-slate-500">押出しmm</span>
                              <input
                                type="number"
                                value={draft.extrusionHeightMm}
                                onChange={(e) =>
                                  setMetaDrafts((prev) => ({
                                    ...prev,
                                    [d.id]: { ...draft, extrusionHeightMm: e.target.value },
                                  }))
                                }
                                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-xs"
                              />
                            </label>
                          </div>
                          <div className="grid grid-cols-3 gap-1.5 items-end">
                            <label className="space-y-0.5">
                              <span className="text-xs text-slate-500">階ラベル</span>
                              <input
                                value={draft.floorLabel}
                                onChange={(e) =>
                                  setMetaDrafts((prev) => ({
                                    ...prev,
                                    [d.id]: { ...draft, floorLabel: e.target.value },
                                  }))
                                }
                                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-xs"
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-xs text-slate-500">基準点X(mm)</span>
                              <input
                                type="number"
                                value={draft.originX}
                                onChange={(e) =>
                                  setMetaDrafts((prev) => ({
                                    ...prev,
                                    [d.id]: { ...draft, originX: e.target.value },
                                  }))
                                }
                                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-xs"
                              />
                            </label>
                            <div className="flex items-end gap-1.5">
                              <label className="space-y-0.5 flex-1">
                                <span className="text-xs text-slate-500">基準点Y(mm)</span>
                                <input
                                  type="number"
                                  value={draft.originY}
                                  onChange={(e) =>
                                    setMetaDrafts((prev) => ({
                                      ...prev,
                                      [d.id]: { ...draft, originY: e.target.value },
                                    }))
                                  }
                                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-xs"
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => void handleSaveDrawingMeta(d.id)}
                                className="rounded bg-slate-700 hover:bg-slate-800 px-2 py-1 text-xs font-bold text-white shrink-0"
                              >
                                属性保存
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowEditDrawingsModal(false)}
                className="rounded border border-slate-300 dark:border-slate-700 px-3 py-1.5"
              >
                キャンセル
              </button>
              <button
                type="submit"
                data-testid="edit-drawings-submit-btn"
                disabled={savingEditDrawings}
                className="rounded bg-sky-600 hover:bg-sky-700 disabled:opacity-50 px-4 py-1.5 font-bold text-white"
              >
                {savingEditDrawings ? "保存中..." : "紐づけ図面を保存"}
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
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3 text-xs shadow-2xl"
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
            <div className="font-mono text-xs bg-slate-100 dark:bg-slate-800 rounded px-2 py-1">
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
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-sm flex items-center gap-1.5">
                <QrCode className="h-4 w-4 text-blue-600" />
                <span>3DモデルのQR共有</span>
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
                    alt="3Dモデル共有QRコード"
                    data-testid="model-share-qr-img"
                    className="h-48 w-48"
                  />
                </div>
                <div className="w-full flex items-center gap-1.5">
                  <input
                    readOnly
                    data-testid="model-share-url-input"
                    value={shareState.shareUrl}
                    className="flex-1 min-w-0 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 font-mono text-xs"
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
            key={activeModel?.id || "parts-manager"}
            drawing={target}
            allDrawings={loadedDrawings}
            initialSelectedViewId={extractorInitViewId}
            initialCleanupMode={extractorInitCleanup}
            onSelectDrawing={(id) => {
              setExtractorDrawingId(id);
              setExtractorInitViewId(null);
              setExtractorInitCleanup(false);
              syncHistoryUrl(
                { modelId: selectedModelId, view: "parts", drawingId: id },
                "replace"
              );
            }}
            readOnly={Boolean(activeModel?.isProtected)}
            onSaved={(drawingId, savedViews: DrawingViewDefinition[]) => {
              setLoadedDrawings((prev) => {
                const next = prev.map((item) =>
                  item.id === drawingId ? { ...item, drawingViews: savedViews } : item
                );
                const nextParts = next.reduce(
                  (acc, item) => acc + (item.drawingViews?.length || 0),
                  0
                );
                if (activeModel) {
                  setModelSets((ms) =>
                    ms.map((m) =>
                      m.id === activeModel.id ? { ...m, partCount: nextParts } : m
                    )
                  );
                }
                return next;
              });
              void loadCatalog();
              setStatusNotice(
                `モデルパーツ（${savedViews.length}件）を保存し、モデルへ反映しました。`
              );
            }}
            onSavedAll={(updates) => {
              const updateMap = new Map(updates.map((u) => [u.drawingId, u.views]));
              setLoadedDrawings((prev) => {
                const next = prev.map((item) =>
                  updateMap.has(item.id)
                    ? { ...item, drawingViews: updateMap.get(item.id) || [] }
                    : item
                );
                const nextParts = next.reduce(
                  (acc, item) => acc + (item.drawingViews?.length || 0),
                  0
                );
                if (activeModel) {
                  setModelSets((ms) =>
                    ms.map((m) =>
                      m.id === activeModel.id ? { ...m, partCount: nextParts } : m
                    )
                  );
                }
                return next;
              });
              void loadCatalog();
              const totalSaved = updates.reduce((acc, u) => acc + u.views.length, 0);
              setStatusNotice(
                `モデルパーツ（計${totalSaved}件）を保存し、モデルへ反映しました。`
              );
            }}
            onPersistModelParts={async (allByDrawing, newPartsByDrawing) => {
              if (!activeModel) {
                return { ok: false, error: "対象モデルが見つかりません。" };
              }
              const res = await fetch(`/api/models/${activeModel.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  partsByDrawing: allByDrawing,
                  registerLibraryPartsByDrawing: newPartsByDrawing,
                }),
              });
              const out = (await res.json().catch(() => ({}))) as {
                ok?: boolean;
                error?: string;
                savedPartsByDrawing?: Record<string, DrawingViewDefinition[]>;
              };
              if (!res.ok || !out.ok) {
                return {
                  ok: false,
                  error: out.error || "モデルパーツの保存に失敗しました。",
                };
              }
              const savedMap = out.savedPartsByDrawing || allByDrawing;
              setLoadedDrawings((prev) => {
                const next = prev.map((item) => {
                  const nextViews = savedMap[item.id] ?? item.drawingViews ?? [];
                  const newAdditions = newPartsByDrawing[item.id] || [];
                  const nextLib =
                    newAdditions.length > 0
                      ? appendUniqueLibraryTemplates(
                          item.libraryViews || [],
                          newAdditions.map((p) =>
                            buildLibraryTemplateFromPart(p, activeModel.id)
                          )
                        )
                      : item.libraryViews || [];
                  return {
                    ...item,
                    drawingViews: nextViews,
                    libraryViews: nextLib,
                  };
                });
                const nextParts = next.reduce(
                  (acc, item) => acc + (item.drawingViews?.length || 0),
                  0
                );
                setModelSets((ms) =>
                  ms.map((m) =>
                    m.id === activeModel.id ? { ...m, partCount: nextParts } : m
                  )
                );
                return next;
              });
              void loadCatalog();
              const totalSaved = Object.values(savedMap).reduce(
                (acc, list) => acc + list.length,
                0
              );
              setStatusNotice(
                `モデル専用パーツ（計${totalSaved}件）を保存しました。`
              );
              return { ok: true, savedByDrawing: savedMap };
            }}
            onClose={closePartsManager}
          />
        );
      })()}
    </div>
  );
}
