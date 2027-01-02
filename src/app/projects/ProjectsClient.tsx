"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpDown,
  Box,
  Briefcase,
  CalendarDays,
  ChevronRight,
  Copy,
  Download,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Layers,
  Link2,
  Loader2,
  Lock,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Share2,
  Trash2,
  Unlock,
  Upload,
  Users,
  X,
} from "lucide-react";
import { MemberHeader, type NavUserSummary } from "@/components/MemberHeader";
import { AdSlot } from "@/components/AdSlot";
import { useAppPreferences } from "@/components/AppPreferencesProvider";
import { formatUpdatedAtJst } from "@/lib/format-jst-date";
import {
  filterDrawingsByScopeAndQuery,
  filterModelsByScopeAndQuery,
  filterSchedulesByScopeAndQuery,
  resolveFileLocationLabel,
  type FileSearchScope,
  type FileTypeFilter,
} from "@/lib/file-list-filter";
import type { EffectiveQuotaSummary } from "@/lib/quota";
import type { AppMemberRole, ClientPlanEntitlements } from "@/lib/plan-entitlements";
import { getMaxNonWorkProjectsForPlan } from "@/lib/plans";
import { normalizeSysadminPlanCode } from "@/lib/sysadmin-plans";
import {
  resolveEffectiveDrawingTitle,
  type NewDrawingInitialState,
  type PaperSize,
} from "@/lib/cad/types";

export interface ProjectMemberItem {
  userId: string;
  role: "EDITOR" | "VIEWER_COMMENTER";
  displayName: string;
  email: string;
}

export interface ProjectRow {
  id: string;
  name: string;
  externalCode: string;
  isDefaultWork: boolean;
  isExternallyManaged: boolean;
  externalSyncedAt: string | null;
  canEditCad: boolean;
  canComment: boolean;
  canManageProject: boolean;
  effectiveRole: "EDITOR" | "VIEWER_COMMENTER" | "NONE";
  members: ProjectMemberItem[];
}

export interface TenantUserOption {
  id: string;
  displayName: string;
  email: string;
  tenantRole: string;
}

interface FolderRow {
  id: string;
  projectId: string;
  parentId: string | null;
  name: string;
  sortOrder: number;
}

interface DrawingRow {
  id: string;
  projectId: string;
  folderId: string | null;
  ownershipKind?: "OWNER" | "REFERENCE" | "SYNCED" | "DUPLICATED";
  ownerTenantName?: string;
  sharedProjectName?: string;
  sourceDeleted?: boolean;
  title: string; // ファイル名（一覧表示・検索・ダウンロード時の管理名）
  drawingTitle: string; // 図面名称（表題欄用。空欄時は title をフォールバック表示）
  drawingNumber: string;
  scale: string;
  paperSize: string;
  currentRevisionNo: number;
  isProtected?: boolean;
  canToggleProtect?: boolean;
  dataSizeBytes: number;
  authorName: string;
  revisionCount: number;
  shareCount: number;
  openCommentCount: number;
  canEditCad: boolean;
  updatedAt: string;
}

interface ModelFileRow {
  id: string;
  projectId: string;
  folderId: string | null;
  name: string;
  drawingCount: number;
  partCount: number;
  clashCount: number;
  isProtected?: boolean;
  shareToken: string | null;
  shareActive: boolean;
  authorName: string;
  openCommentCount: number;
  canEditCad: boolean;
  updatedAt: string;
}

interface ScheduleFileRow {
  id: string;
  projectId: string;
  folderId: string | null;
  title: string;
  startDate: string;
  endDate: string;
  rowCount: number;
  shareToken: string | null;
  shareActive: boolean;
  authorName: string;
  canEditCad: boolean;
  updatedAt: string;
}

interface DrawingCollaboratorItem {
  id: string;
  userId: string;
  email: string;
  displayName: string;
  tenantName: string;
  tenantCode: string;
  role: string;
  createdAt: string;
}

const SHARED_VIRTUAL_PROJECT_ID = "__SHARED__";

function formatBytesCompact(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(0.1, bytes / 1024).toFixed(1)} KB`;
}

interface ShareLinkItem {
  id: string;
  token: string;
  label: string;
  pinnedRevisionNo: number | null;
  url: string;
  qrDataUrl: string;
  hasPasscode: boolean;
  expiresAt: string | null;
  isActive: boolean;
  allowComments?: boolean;
  accessCount: number;
}

const JWW_PAPER_OPTIONS: PaperSize[] = ["A4", "A3", "A2", "A1"];
const JWW_SCALE_OPTIONS = [
  "1:10",
  "1:20",
  "1:30",
  "1:50",
  "1:100",
  "1:200",
  "1:500",
];

function ProjectIcon({
  className = "h-3.5 w-3.5 shrink-0",
}: {
  isDefaultWork?: boolean;
  className?: string;
}) {
  return <Briefcase className={className} />;
}

export function ProjectsClient({
  navUser,
  hasCorporateWorkspace = false,
  isPersonalWorkspace = true,
  showsAds,
  planCode,
  externalApiEnabled = false,
  initialAppRole = "editor",
  initialPlanEntitlements,
}: {
  navUser: NavUserSummary;
  hasCorporateWorkspace?: boolean;
  isPersonalWorkspace?: boolean;
  showsAds?: boolean;
  planCode?: string;
  externalApiEnabled?: boolean;
  initialAppRole?: AppMemberRole;
  initialPlanEntitlements?: ClientPlanEntitlements;
}) {
  const showDrawingNumberColumn =
    normalizeSysadminPlanCode(planCode) === "CORP_PRO";
  const [effectiveExternalApiEnabled, setEffectiveExternalApiEnabled] =
    useState(externalApiEnabled);
  const [appRole, setAppRole] = useState<AppMemberRole>(initialAppRole);
  const [planEntitlements, setPlanEntitlements] =
    useState<ClientPlanEntitlements | null>(initialPlanEntitlements || null);
  const [models, setModels] = useState<ModelFileRow[]>([]);
  const [schedules, setSchedules] = useState<ScheduleFileRow[]>([]);
  const [creatingSchedule, setCreatingSchedule] = useState(false);
  const [fileTypeFilter, setFileTypeFilter] = useState<FileTypeFilter>("all");
  const [searchScope, setSearchScope] =
    useState<FileSearchScope>("all_projects");
  const [modelShareModal, setModelShareModal] = useState<{
    model: ModelFileRow;
    shareUrl: string;
    qrDataUrl: string;
    shareActive: boolean;
    busy: boolean;
    copied: boolean;
  } | null>(null);
  const [scheduleShareModal, setScheduleShareModal] = useState<{
    schedule: ScheduleFileRow;
    shareUrl: string;
    qrDataUrl: string;
    shareActive: boolean;
    busy: boolean;
    copied: boolean;
  } | null>(null);
  const { t } = useAppPreferences();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [workProjectId, setWorkProjectId] = useState<string>("");
  const [folders, setFolders] = useState<FolderRow[]>([]);
  const [drawings, setDrawings] = useState<DrawingRow[]>([]);
  const [tenantUsers, setTenantUsers] = useState<TenantUserOption[]>([]);
  const [quota, setQuota] = useState<EffectiveQuotaSummary | null>(null);
  const [hasCadAccess, setHasCadAccess] = useState(true);
  const [userOutputDefaults, setUserOutputDefaults] = useState<{
    paperSize: PaperSize;
    scale: string;
  }>({ paperSize: "A3", scale: "1:100" });

  // Tree selection:
  // - selectedProjectId === null && selectedFolderId === null => "すべての図面"
  // - selectedProjectId !== null && selectedFolderId === null => プロジェクト直下 (folderId === null)
  // - selectedFolderId !== null => 指定フォルダ内
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    null
  );
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [collapsedProjects, setCollapsedProjects] = useState<Set<string>>(
    new Set()
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [sortField, setSortField] = useState<
    "drawingNumber" | "title" | "updatedAt"
  >("updatedAt");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  const handleToggleSort = (field: "drawingNumber" | "title" | "updatedAt") => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection(field === "updatedAt" ? "desc" : "asc");
    }
  };

  const [checkedDrawingIds, setCheckedDrawingIds] = useState<Set<string>>(
    new Set()
  );

  // HTML5 Drag & Drop state
  const [draggedIds, setDraggedIds] = useState<string[]>([]);
  const [dropHoverTarget, setDropHoverTarget] = useState<{
    key: string;
    mode: "move" | "copy";
  } | null>(null);
  const [isFileDragOver, setIsFileDragOver] = useState(false);
  const fileDragCounterRef = useRef(0);

  useEffect(() => {
    const resetFileDrag = () => {
      fileDragCounterRef.current = 0;
      setIsFileDragOver(false);
    };
    window.addEventListener("dragend", resetFileDrag);
    window.addEventListener("blur", resetFileDrag);
    return () => {
      window.removeEventListener("dragend", resetFileDrag);
      window.removeEventListener("blur", resetFileDrag);
    };
  }, []);

  // Unified Project Create / Edit Modal (Project Name + External Code + Member Sharing)
  const [projectFormModal, setProjectFormModal] = useState<{
    mode: "create" | "edit";
    target: ProjectRow | null;
  } | null>(null);
  const [projFormName, setProjFormName] = useState("");
  const [projFormExternalCode, setProjFormExternalCode] = useState("");
  const [shareRestrictEnabled, setShareRestrictEnabled] = useState(false);
  const [shareDraftMembers, setShareDraftMembers] = useState<
    Record<string, "EDITOR" | "VIEWER_COMMENTER" | "OFF">
  >({});

  // Project Delete Confirmation Modal
  const [projectDeleteTarget, setProjectDeleteTarget] =
    useState<ProjectRow | null>(null);

  // Folder Create / Edit (Rename + Delete) Modals (2-tier strict: always direct child of a project)
  const [folderCreateModal, setFolderCreateModal] = useState<{
    projectId: string;
  } | null>(null);
  const [folderCreateName, setFolderCreateName] = useState("新規フォルダ");

  const [folderEditTarget, setFolderEditTarget] = useState<FolderRow | null>(
    null
  );
  const [folderEditName, setFolderEditName] = useState("");

  const [folderDeleteTarget, setFolderDeleteTarget] =
    useState<FolderRow | null>(null);

  // New Drawing Modal (1:1 real-world mm canvas; File Name + Drawing Title separated)
  const [showNewDrawingModal, setShowNewDrawingModal] = useState(false);
  const [newFileName, setNewFileName] = useState("新規図面");
  const [newDrawingTitle, setNewDrawingTitle] = useState("");
  const [newNumber, setNewNumber] = useState("D-001");
  const [newInitialState, setNewInitialState] =
    useState<NewDrawingInitialState>("framed");
  const [newTargetProjectId, setNewTargetProjectId] = useState<string>("");
  const [newTargetFolderId, setNewTargetFolderId] = useState<string>("");

  // JWW One-Time Output Dialog
  const [jwwDialogTarget, setJwwDialogTarget] = useState<DrawingRow | null>(
    null
  );
  const [jwwPaperSize, setJwwPaperSize] = useState<PaperSize>("A3");
  const [jwwScale, setJwwScale] = useState<string>("1:100");

  // Unified "編集" Modal (File Name + Drawing Title + Drawing Number + Copy + Delete)
  const [editModalDrawing, setEditModalDrawing] = useState<DrawingRow | null>(
    null
  );
  const [editFileName, setEditFileName] = useState("");
  const [editDrawingTitle, setEditDrawingTitle] = useState("");
  const [editDrawingNumber, setEditDrawingNumber] = useState("");
  const [showCopySectionInEdit, setShowCopySectionInEdit] = useState(false);
  const [copyTargetProjectId, setCopyTargetProjectId] = useState<string>("");
  const [copyTargetFolderId, setCopyTargetFolderId] = useState<string>("");
  const [copyNewFileName, setCopyNewFileName] = useState("");
  const [copyProtectNew, setCopyProtectNew] = useState(false);

  // Single / Bulk Delete Confirmation Modal
  const [deleteConfirm, setDeleteConfirm] = useState<{
    mode: "single" | "bulk";
    ids: string[];
    summary: string;
  } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [importingFiles, setImportingFiles] = useState(false);
  const [importingFileCount, setImportingFileCount] = useState(0);

  // Unified "共有" Modal (QR issue & display + Pinned PDF download + Share URL copy)
  const [shareModalDrawing, setShareModalDrawing] = useState<DrawingRow | null>(
    null
  );
  const [qrLinks, setQrLinks] = useState<ShareLinkItem[]>([]);
  const [qrLabel, setQrLabel] = useState("");
  const [qrPasscode, setQrPasscode] = useState("");
  const [qrExpireDays, setQrExpireDays] = useState("14");
  const [qrAllowComments, setQrAllowComments] = useState(true);
  const [copiedUrlToken, setCopiedUrlToken] = useState<string | null>(null);
  const [sharedWithMeCount, setSharedWithMeCount] = useState(0);

  // Collaborator account sharing inside "共有" modal
  const [collaborators, setCollaborators] = useState<DrawingCollaboratorItem[]>(
    []
  );
  const [collabEmailInput, setCollabEmailInput] = useState("");
  const [collabBusy, setCollabBusy] = useState(false);
  const [collabError, setCollabError] = useState<string | null>(null);

  // Sync / Duplicate capacity confirmation modal (for REFERENCE / SYNCED drawings)
  const [capacityModal, setCapacityModal] = useState<{
    mode: "sync" | "duplicate";
    drawing: DrawingRow;
  } | null>(null);
  const [copyConfirmTargetProjectId, setCopyConfirmTargetProjectId] =
    useState("");
  const [copyConfirmNewTitle, setCopyConfirmNewTitle] = useState("");
  const [copyConfirmBusy, setCopyConfirmBusy] = useState(false);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [maxNonWorkProjects, setMaxNonWorkProjects] = useState<number | null>(() =>
    getMaxNonWorkProjectsForPlan(planCode)
  );
  const [projectFormError, setProjectFormError] = useState<string | null>(null);

  const applyProjectsApiPayload = useCallback(
    (json: {
      hasCadAccess: boolean;
      appRole?: AppMemberRole;
      planEntitlements?: ClientPlanEntitlements;
      externalApiEnabled?: boolean;
      workProjectId: string;
      nonWorkProjectCount?: number;
      maxNonWorkProjects?: number | null;
      userOutputDefaults?: { paperSize?: string; scale?: string };
      projects: ProjectRow[];
      folders: FolderRow[];
      drawings: DrawingRow[];
      models?: ModelFileRow[];
      sharedWithMeCount?: number;
      tenantUsers: TenantUserOption[];
      quota: EffectiveQuotaSummary;
    }) => {
      setHasCadAccess(json.hasCadAccess);
      if (json.appRole) {
        setAppRole(json.appRole);
      }
      if (json.planEntitlements) {
        setPlanEntitlements(json.planEntitlements);
      }
      if (typeof json.externalApiEnabled === "boolean") {
        setEffectiveExternalApiEnabled(json.externalApiEnabled);
      }
      if ("maxNonWorkProjects" in json) {
        setMaxNonWorkProjects(json.maxNonWorkProjects ?? null);
      }
      setWorkProjectId(json.workProjectId);
      setProjects(json.projects || []);
      setFolders(json.folders || []);
      const list = json.drawings || [];
      setDrawings(list);
      setModels(json.models || []);
      setSchedules(
        (json as { schedules?: ScheduleFileRow[] }).schedules || []
      );
      setSharedWithMeCount(
        typeof json.sharedWithMeCount === "number"
          ? json.sharedWithMeCount
          : list.filter(
              (d) =>
                d.ownershipKind === "REFERENCE" || d.ownershipKind === "SYNCED"
            ).length
      );
      setTenantUsers(json.tenantUsers || []);
      setQuota(json.quota);
      if (json.userOutputDefaults) {
        const p = JWW_PAPER_OPTIONS.includes(
          json.userOutputDefaults.paperSize as PaperSize
        )
          ? (json.userOutputDefaults.paperSize as PaperSize)
          : "A3";
        setUserOutputDefaults({
          paperSize: p,
          scale: json.userOutputDefaults.scale || "1:100",
        });
      }
    },
    []
  );

  const loadProjects = useCallback(async () => {
    const projRes = await fetch("/api/projects");
    if (projRes.ok) {
      const json = await projRes.json();
      applyProjectsApiPayload(json);
    }
  }, [applyProjectsApiPayload]);

  useEffect(() => {
    let active = true;
    void fetch("/api/projects").then(async (projRes) => {
      if (!active) return;
      if (projRes.ok) {
        const json = await projRes.json();
        applyProjectsApiPayload(json);
      }
    });
    return () => {
      active = false;
    };
  }, [applyProjectsApiPayload]);

  const projectMap = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  const folderMap = useMemo(
    () => new Map(folders.map((f) => [f.id, f])),
    [folders]
  );

  const foldersByProject = useMemo(() => {
    const map = new Map<string, FolderRow[]>();
    for (const proj of projects) {
      map.set(
        proj.id,
        folders.filter((f) => f.projectId === proj.id)
      );
    }
    return map;
  }, [projects, folders]);

  const activeSelectedProject = useMemo(() => {
    if (selectedFolderId) {
      const f = folderMap.get(selectedFolderId);
      if (f) return projectMap.get(f.projectId) || null;
    }
    if (selectedProjectId) return projectMap.get(selectedProjectId) || null;
    return null;
  }, [selectedProjectId, selectedFolderId, projectMap, folderMap]);

  // 2-tier strict breadcrumb folder (at most 1 folder directly beneath the selected project)
  const breadcrumbFolders = useMemo(() => {
    if (!selectedFolderId) return [];
    const cur = folderMap.get(selectedFolderId);
    return cur ? [cur] : [];
  }, [selectedFolderId, folderMap]);

  // Direct folders under the selected project (only shown on project root view)
  const currentChildFolders = useMemo(() => {
    if (selectedProjectId && !selectedFolderId) {
      return folders.filter((f) => f.projectId === selectedProjectId);
    }
    return [];
  }, [folders, selectedProjectId, selectedFolderId]);

  const visibleDrawings = useMemo(() => {
    const filtered = filterDrawingsByScopeAndQuery(drawings, {
      scope: searchScope,
      selectedProjectId,
      selectedFolderId,
      sharedVirtualProjectId: SHARED_VIRTUAL_PROJECT_ID,
      query: searchQuery,
      projectMap,
      folderMap,
    });

    const dir = sortDirection === "asc" ? 1 : -1;
    const sorted = [...filtered].sort((a, b) => {
      if (sortField === "drawingNumber") {
        const cmp = (a.drawingNumber || "")
          .trim()
          .localeCompare((b.drawingNumber || "").trim(), "ja", {
            numeric: true,
            sensitivity: "base",
          });
        if (cmp !== 0) return cmp * dir;
        const tCmp = (a.title || "")
          .trim()
          .localeCompare((b.title || "").trim(), "ja", {
            numeric: true,
            sensitivity: "base",
          });
        if (tCmp !== 0) return tCmp;
        return (
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
      }
      if (sortField === "title") {
        const cmp = (a.title || "")
          .trim()
          .localeCompare((b.title || "").trim(), "ja", {
            numeric: true,
            sensitivity: "base",
          });
        if (cmp !== 0) return cmp * dir;
        return (
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
      }
      const timeCmp =
        new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
      if (timeCmp !== 0) return timeCmp * dir;
      return (a.title || "")
        .trim()
        .localeCompare((b.title || "").trim(), "ja", {
          numeric: true,
          sensitivity: "base",
        });
    });

    return sorted;
  }, [
    drawings,
    searchScope,
    selectedProjectId,
    selectedFolderId,
    searchQuery,
    projectMap,
    folderMap,
    sortField,
    sortDirection,
  ]);

  const visibleModels = useMemo(() => {
    const filtered = filterModelsByScopeAndQuery(models, {
      scope: searchScope,
      selectedProjectId,
      selectedFolderId,
      sharedVirtualProjectId: SHARED_VIRTUAL_PROJECT_ID,
      query: searchQuery,
      projectMap,
      folderMap,
    });

    const dir = sortDirection === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortField === "title") {
        return (
          a.name.localeCompare(b.name, "ja", {
            numeric: true,
            sensitivity: "base",
          }) * dir
        );
      }
      return (
        (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()) *
        dir
      );
    });
  }, [
    models,
    searchScope,
    selectedProjectId,
    selectedFolderId,
    searchQuery,
    projectMap,
    folderMap,
    sortField,
    sortDirection,
  ]);

  const visibleSchedules = useMemo(() => {
    const filtered = filterSchedulesByScopeAndQuery(schedules, {
      scope: searchScope,
      selectedProjectId,
      selectedFolderId,
      sharedVirtualProjectId: SHARED_VIRTUAL_PROJECT_ID,
      query: searchQuery,
      projectMap,
      folderMap,
    });
    const dir = sortDirection === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortField === "title") {
        return (
          a.title.localeCompare(b.title, "ja", {
            numeric: true,
            sensitivity: "base",
          }) * dir
        );
      }
      return (
        (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()) *
        dir
      );
    });
  }, [
    schedules,
    searchScope,
    selectedProjectId,
    selectedFolderId,
    searchQuery,
    projectMap,
    folderMap,
    sortField,
    sortDirection,
  ]);

  const hasTreeSelection = Boolean(selectedProjectId || selectedFolderId);
  const showLocationBadge =
    searchScope === "all_projects" ||
    !hasTreeSelection ||
    searchQuery.trim().length > 0;

  const displayedDrawingRows =
    fileTypeFilter === "all" || fileTypeFilter === "drawing"
      ? visibleDrawings
      : [];
  const displayedModelRows =
    fileTypeFilter === "all" || fileTypeFilter === "model" ? visibleModels : [];
  const displayedScheduleRows =
    fileTypeFilter === "all" || fileTypeFilter === "schedule"
      ? visibleSchedules
      : [];
  const totalVisibleFileCount =
    visibleDrawings.length + visibleModels.length + visibleSchedules.length;
  const foldersAllowed = planEntitlements
    ? planEntitlements.foldersAllowed
    : maxNonWorkProjects === null || maxNonWorkProjects > 0;
  const isViewerRole = appRole === "viewer";

  const handleCreateScheduleMemo = async () => {
    if (creatingSchedule) return;
    setCreatingSchedule(true);
    try {
      const targetProjectId =
        selectedProjectId && selectedProjectId !== SHARED_VIRTUAL_PROJECT_ID
          ? selectedProjectId
          : workProjectId || null;
      const res = await fetch("/api/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: targetProjectId,
          folderId: selectedFolderId || null,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as { schedule?: { id: string } };
        if (json.schedule?.id) {
          router.push(`/schedules/${json.schedule.id}`);
          return;
        }
        await loadProjects();
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setStatusMsg(err.error || "工程メモの作成に失敗しました。");
      }
    } finally {
      setCreatingSchedule(false);
    }
  };

  const openShareScheduleModal = async (s: ScheduleFileRow) => {
    setScheduleShareModal({
      schedule: s,
      shareUrl: "",
      qrDataUrl: "",
      shareActive: s.shareActive,
      busy: true,
      copied: false,
    });
    const res = await fetch(`/api/schedules/${s.id}/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shareActive: true }),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        shareUrl?: string;
        qrDataUrl?: string;
        shareActive?: boolean;
      };
      setScheduleShareModal({
        schedule: s,
        shareUrl: json.shareUrl || "",
        qrDataUrl: json.qrDataUrl || "",
        shareActive: Boolean(json.shareActive),
        busy: false,
        copied: false,
      });
      await loadProjects();
    } else {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      setScheduleShareModal(null);
      setStatusMsg(err.error || "共有リンクの発行に失敗しました。");
    }
  };

  const handleDeleteScheduleRow = async (s: ScheduleFileRow) => {
    if (!window.confirm(`工程メモ「${s.title}」を削除しますか？`)) return;
    const res = await fetch(`/api/schedules/${s.id}`, { method: "DELETE" });
    if (res.ok) {
      setStatusMsg(`工程メモ「${s.title}」を削除しました。`);
      await loadProjects();
    } else {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      setStatusMsg(err.error || "工程メモの削除に失敗しました。");
    }
  };

  const openShareModelModal = async (m: ModelFileRow) => {
    setModelShareModal({
      model: m,
      shareUrl: "",
      qrDataUrl: "",
      shareActive: m.shareActive,
      busy: true,
      copied: false,
    });
    const res = await fetch(`/api/models/${m.id}/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shareActive: true }),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        shareUrl?: string;
        qrDataUrl?: string;
        shareActive?: boolean;
      };
      setModelShareModal({
        model: m,
        shareUrl: json.shareUrl || "",
        qrDataUrl: json.qrDataUrl || "",
        shareActive: Boolean(json.shareActive),
        busy: false,
        copied: false,
      });
      await loadProjects();
    } else {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      setModelShareModal(null);
      setStatusMsg(err.error || "共有リンクの発行に失敗しました。");
    }
  };

  const handleDeleteModelRow = async (m: ModelFileRow) => {
    if (!window.confirm(`3Dモデル「${m.name}」を削除しますか？`)) return;
    const res = await fetch(`/api/models/${m.id}`, { method: "DELETE" });
    if (res.ok) {
      setStatusMsg(`3Dモデル「${m.name}」を削除しました。`);
      await loadProjects();
    } else {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      setStatusMsg(err.error || "3Dモデルの削除に失敗しました。");
    }
  };

  const editableProjects = useMemo(
    () => projects.filter((p) => p.canEditCad),
    [projects]
  );

  const nonWorkProjectCount = useMemo(
    () => projects.filter((p) => !p.isDefaultWork).length,
    [projects]
  );
  const isAtProjectLimit =
    maxNonWorkProjects !== null && nonWorkProjectCount >= maxNonWorkProjects;

  // ---- Project Create / Edit / Delete ----
  const openCreateProjectModal = () => {
    setProjFormName("");
    setProjFormExternalCode("");
    setProjectFormError(null);
    setShareRestrictEnabled(false);
    const map: Record<string, "EDITOR" | "VIEWER_COMMENTER" | "OFF"> = {};
    for (const u of tenantUsers) {
      map[u.id] = "EDITOR";
    }
    setShareDraftMembers(map);
    setProjectFormModal({ mode: "create", target: null });
  };

  const openEditProjectModal = (proj: ProjectRow) => {
    if (proj.isDefaultWork) return;
    setProjFormName(proj.name);
    setProjFormExternalCode(proj.externalCode || "");
    setProjectFormError(null);
    const hasExplicitList = proj.members.length > 0;
    setShareRestrictEnabled(hasExplicitList);
    const map: Record<string, "EDITOR" | "VIEWER_COMMENTER" | "OFF"> = {};
    for (const u of tenantUsers) {
      const existing = proj.members.find((m) => m.userId === u.id);
      map[u.id] = existing ? existing.role : hasExplicitList ? "OFF" : "EDITOR";
    }
    setShareDraftMembers(map);
    setProjectFormModal({ mode: "edit", target: proj });
  };

  const handleSubmitProjectForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectFormModal) return;

    const trimmedName = projFormName.trim();
    const trimmedExtCode = projFormExternalCode.trim();
    if (!trimmedName) return;

    const membersPayload = shareRestrictEnabled
      ? Object.entries(shareDraftMembers)
          .filter(([, role]) => role !== "OFF")
          .map(([userId, role]) => ({
            userId,
            role: role as "EDITOR" | "VIEWER_COMMENTER",
          }))
      : [];

    if (projectFormModal.mode === "create") {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          ...(effectiveExternalApiEnabled
            ? { externalCode: trimmedExtCode || null }
            : {}),
          members: membersPayload,
        }),
      });
      const out = (await res.json()) as {
        ok?: boolean;
        project?: { id: string; name: string };
        error?: string;
      };
      if (!res.ok || !out.project) {
        const msg = out.error || "プロジェクトの作成に失敗しました";
        setProjectFormError(msg);
        setStatusMsg(msg);
        return;
      }
      setProjectFormError(null);
      setProjectFormModal(null);
      setSelectedProjectId(out.project.id);
      setSelectedFolderId(null);
      setStatusMsg(`プロジェクト「${out.project.name}」を作成しました。`);
      await loadProjects();
      return;
    }

    const target = projectFormModal.target;
    if (!target || target.isDefaultWork || target.isExternallyManaged) return;

    const res = await fetch(`/api/projects/${target.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: trimmedName,
        ...(effectiveExternalApiEnabled
          ? { externalCode: trimmedExtCode || null }
          : {}),
        members: membersPayload,
      }),
    });
    const out = (await res.json()) as { error?: string };
    if (!res.ok) {
      setStatusMsg(out.error || "プロジェクト設定の保存に失敗しました");
      return;
    }
    setProjectFormModal(null);
    setStatusMsg(
      `プロジェクト「${trimmedName}」の設定を保存しました（表題欄の工事名へ自動連動）。`
    );
    await loadProjects();
  };

  const handleConfirmDeleteProject = async () => {
    if (
      !projectDeleteTarget ||
      projectDeleteTarget.isDefaultWork ||
      projectDeleteTarget.isExternallyManaged
    ) {
      return;
    }
    const target = projectDeleteTarget;
    const res = await fetch(`/api/projects/${target.id}`, { method: "DELETE" });
    const out = (await res.json()) as { error?: string };
    if (!res.ok) {
      setStatusMsg(out.error || "プロジェクトの削除に失敗しました");
      return;
    }
    setProjectDeleteTarget(null);
    setProjectFormModal(null);
    if (selectedProjectId === target.id) {
      setSelectedProjectId(workProjectId || null);
      setSelectedFolderId(null);
    }
    setStatusMsg(
      `プロジェクト「${target.name}」を削除しました（残存図面は「作業用」直下へ退避済み）。`
    );
    await loadProjects();
  };

  // ---- Folder CRUD (strict 2-tier: parentId always null) ----
  const openCreateFolderModal = (explicitProjectId: string) => {
    setFolderCreateName("新規フォルダ");
    setFolderCreateModal({ projectId: explicitProjectId });
  };

  const handleSubmitCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderCreateModal || !folderCreateName.trim()) return;
    const res = await fetch("/api/folders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: folderCreateName.trim(),
        projectId: folderCreateModal.projectId,
        parentId: null,
      }),
    });
    const out = (await res.json()) as {
      folder?: { id: string; projectId: string };
      error?: string;
    };
    if (!res.ok) {
      setStatusMsg(out.error || "フォルダ作成に失敗しました");
      return;
    }
    const createdFolder = out.folder;
    setFolderCreateModal(null);
    setCollapsedProjects((prev) => {
      const next = new Set(prev);
      next.delete(folderCreateModal.projectId);
      return next;
    });
    if (createdFolder) {
      setSelectedProjectId(folderCreateModal.projectId);
      setSelectedFolderId(createdFolder.id);
    }
    setStatusMsg("フォルダを作成しました。");
    await loadProjects();
  };

  const handleSubmitEditFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderEditTarget || !folderEditName.trim()) return;
    const res = await fetch(`/api/folders/${folderEditTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: folderEditName.trim() }),
    });
    const out = (await res.json()) as { error?: string };
    if (!res.ok) {
      setStatusMsg(out.error || "フォルダ名の更新に失敗しました");
      return;
    }
    setFolderEditTarget(null);
    setStatusMsg("フォルダ名を変更しました。");
    await loadProjects();
  };

  const handleConfirmDeleteFolder = async () => {
    if (!folderDeleteTarget) return;
    const target = folderDeleteTarget;
    const res = await fetch(`/api/folders/${target.id}`, { method: "DELETE" });
    if (res.ok) {
      setFolderDeleteTarget(null);
      setFolderEditTarget(null);
      if (selectedFolderId === target.id) {
        setSelectedProjectId(target.projectId);
        setSelectedFolderId(null);
      }
      setStatusMsg(
        `フォルダ「${target.name}」を削除しました（フォルダ内の図面は親プロジェクト直下へ移動しました）。`
      );
      await loadProjects();
    }
  };

  // ---- Drag & Drop (Move & Ctrl/Alt Copy across Folders and Projects) ----
  const handleDrawingDragStart = (
    e: React.DragEvent<HTMLTableRowElement>,
    drawing: DrawingRow
  ) => {
    const ids =
      checkedDrawingIds.has(drawing.id) && checkedDrawingIds.size > 1
        ? Array.from(checkedDrawingIds)
        : [drawing.id];
    setDraggedIds(ids);
    e.dataTransfer.effectAllowed = "copyMove";
    e.dataTransfer.setData(
      "application/x-fitcad-drawings",
      JSON.stringify({ drawingIds: ids })
    );
    e.dataTransfer.setData("text/plain", ids.join(","));
  };

  const handleDrawingDragEnd = () => {
    setDraggedIds([]);
    setDropHoverTarget(null);
  };

  const handleContainerDragOver = (
    e: React.DragEvent<HTMLElement>,
    targetKey: string,
    canDrop: boolean
  ) => {
    if (!canDrop) return;
    e.preventDefault();
    const isCopy = e.ctrlKey || e.altKey;
    e.dataTransfer.dropEffect = isCopy ? "copy" : "move";
    setDropHoverTarget((prev) =>
      prev?.key === targetKey && prev.mode === (isCopy ? "copy" : "move")
        ? prev
        : { key: targetKey, mode: isCopy ? "copy" : "move" }
    );
  };

  const handleContainerDrop = async (
    e: React.DragEvent<HTMLElement>,
    targetProjectId: string,
    targetFolderId: string | null,
    targetLabel: string
  ) => {
    e.preventDefault();
    setDropHoverTarget(null);
    const isCopy = e.ctrlKey || e.altKey;
    const mode: "move" | "copy" = isCopy ? "copy" : "move";

    let ids: string[] = draggedIds;
    const payloadRaw = e.dataTransfer.getData("application/x-fitcad-drawings");
    if (payloadRaw) {
      try {
        const parsed = JSON.parse(payloadRaw) as { drawingIds?: string[] };
        if (Array.isArray(parsed.drawingIds) && parsed.drawingIds.length > 0) {
          ids = parsed.drawingIds;
        }
      } catch {
        // Fallback to draggedIds state
      }
    }
    setDraggedIds([]);
    if (ids.length === 0) return;

    const res = await fetch("/api/drawings/batch-transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode,
        drawingIds: ids,
        targetProjectId,
        targetFolderId,
      }),
    });
    const out = (await res.json()) as {
      ok?: boolean;
      count?: number;
      error?: string;
    };
    if (!res.ok) {
      setStatusMsg(
        out.error ||
          (mode === "copy" ? "D&D複製に失敗しました" : "D&D移動に失敗しました")
      );
      return;
    }

    setStatusMsg(
      mode === "copy"
        ? `${out.count ?? ids.length}件の図面を「${targetLabel}」へ複製しました。`
        : `${out.count ?? ids.length}件の図面を「${targetLabel}」へ移動しました。`
    );
    await loadProjects();
  };

  // ---- New Drawing & Import (defaults to current breadcrumb project/folder, or work root) ----
  const resolveDefaultCreationDestination = (): {
    projectId: string;
    folderId: string;
  } => {
    const defaultPid =
      (activeSelectedProject?.canEditCad ? activeSelectedProject.id : null) ||
      workProjectId ||
      editableProjects[0]?.id ||
      "";
    const defaultFid =
      selectedFolderId &&
      folderMap.get(selectedFolderId)?.projectId === defaultPid
        ? selectedFolderId
        : "";
    return { projectId: defaultPid, folderId: defaultFid };
  };

  const openNewDrawingModalWithAutoMeta = () => {
    const usedTitles = new Set(drawings.map((d) => d.title.trim()));
    const usedNumbers = new Set(
      drawings.map((d) => d.drawingNumber.trim().toUpperCase())
    );

    let suggestedFileName = "新規図面";
    if (usedTitles.has(suggestedFileName)) {
      for (let n = 1; n < 100000; n++) {
        const candidate = `新規図面 ${n}`;
        if (!usedTitles.has(candidate)) {
          suggestedFileName = candidate;
          break;
        }
      }
    }

    let suggestedNumber = "D-001";
    for (let n = 1; n < 100000; n++) {
      const candidate = `D-${String(n).padStart(3, "0")}`;
      if (!usedNumbers.has(candidate)) {
        suggestedNumber = candidate;
        break;
      }
    }

    const dest = resolveDefaultCreationDestination();
    setNewFileName(suggestedFileName);
    setNewDrawingTitle("");
    setNewNumber(suggestedNumber);
    setNewTargetProjectId(dest.projectId);
    setNewTargetFolderId(dest.folderId);
    setShowNewDrawingModal(true);
  };

  const handleCreateDrawing = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/drawings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: newFileName.trim(),
        drawingTitle: newDrawingTitle.trim(),
        drawingNumber: newNumber.trim() || "-",
        initialState: newInitialState,
        projectId: newTargetProjectId || workProjectId || null,
        folderId: newTargetFolderId || null,
      }),
    });
    const out = (await res.json()) as {
      ok?: boolean;
      drawing?: { id: string };
      error?: string;
    };
    if (!res.ok || !out.drawing) {
      setStatusMsg(out.error || "作成に失敗しました");
      return;
    }
    setShowNewDrawingModal(false);
    router.push(`/editor/${out.drawing.id}`);
  };

  const isExternalFileDrag = (e: React.DragEvent): boolean => {
    if (draggedIds.length > 0) return false;
    const types = Array.from(e.dataTransfer?.types || []);
    if (types.includes("application/x-fitcad-drawings")) return false;
    return types.includes("Files");
  };

  const handleFileListDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasCadAccess || !isExternalFileDrag(e)) return;
    e.preventDefault();
    fileDragCounterRef.current += 1;
    setIsFileDragOver(true);
  };

  const handleFileListDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasCadAccess || !isExternalFileDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    if (!isFileDragOver) {
      setIsFileDragOver(true);
    }
  };

  const handleFileListDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    fileDragCounterRef.current = Math.max(0, fileDragCounterRef.current - 1);
    if (fileDragCounterRef.current === 0) {
      setIsFileDragOver(false);
    }
  };

  const handleFileListDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    fileDragCounterRef.current = 0;
    setIsFileDragOver(false);
    if (!hasCadAccess || importingFiles) return;
    const droppedFiles = Array.from(e.dataTransfer.files || []);
    if (droppedFiles.length > 0) {
      void importDrawingFiles(droppedFiles);
    }
  };

  const importDrawingFiles = async (selectedFiles: File[]) => {
    if (selectedFiles.length === 0) return;
    if (!hasCadAccess) {
      setStatusMsg("図面取込の権限がありません");
      return;
    }
    if (importingFiles) return;

    try {
      const validFiles: File[] = [];
      const invalidFiles: File[] = [];
      for (const f of selectedFiles) {
        if (/\.(dxf|jww)$/i.test(f.name)) {
          validFiles.push(f);
        } else {
          invalidFiles.push(f);
        }
      }

      if (validFiles.length === 0) {
        setStatusMsg(
          `対象外のファイル形式のためスキップしました（${invalidFiles.length}件: DXF形式またはJWW形式のみ対応）`
        );
        return;
      }

      const fd = new FormData();
      for (const f of validFiles) {
        fd.append("files", f);
      }
      const dest = resolveDefaultCreationDestination();
      if (dest.projectId) fd.append("projectId", dest.projectId);
      if (dest.folderId) fd.append("folderId", dest.folderId);

      setImportingFiles(true);
      setImportingFileCount(validFiles.length);
      setStatusMsg(null);
      const res = await fetch("/api/drawings/import", {
        method: "POST",
        body: fd,
      });
      const out = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        drawingId?: string;
        importedEntities?: number;
        importedCount?: number;
        skippedCount?: number;
        quotaStopped?: boolean;
        warnings?: string[];
        error?: string;
      };
      if (!res.ok) {
        setStatusMsg(out.error || "図面取込に失敗しました");
        return;
      }

      const importedCount = out.importedCount ?? (out.drawingId ? 1 : 0);
      const totalSkippedCount = invalidFiles.length + (out.skippedCount ?? 0);
      const parts: string[] = [`取込完了: ${importedCount}件`];
      if (totalSkippedCount > 0) {
        parts.push(`スキップ: ${totalSkippedCount}件`);
      }
      if (invalidFiles.length > 0) {
        parts.push(
          `対象外形式 ${invalidFiles.length}件: DXF形式またはJWW形式のみ対応`
        );
      }
      if (out.quotaStopped) {
        parts.push("上限到達のため途中停止しました");
      }
      if (Array.isArray(out.warnings) && out.warnings.length > 0) {
        parts.push(out.warnings[0]);
      }
      setStatusMsg(parts.join(" / "));
      await loadProjects();
    } finally {
      setImportingFiles(false);
      setImportingFileCount(0);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const selectedFiles = Array.from(e.target.files || []);
    try {
      await importDrawingFiles(selectedFiles);
    } finally {
      inputEl.value = "";
    }
  };

  // ---- Unified "編集" Modal (File Name / Drawing Title / Number / Copy / Delete) ----
  const openEditModal = (d: DrawingRow) => {
    setEditModalDrawing(d);
    setEditFileName(d.title);
    setEditDrawingTitle(d.drawingTitle || "");
    setEditDrawingNumber(d.drawingNumber === "-" ? "" : d.drawingNumber);
    setShowCopySectionInEdit(false);
    setCopyTargetProjectId(d.projectId || workProjectId);
    setCopyTargetFolderId(d.folderId || "");
    setCopyNewFileName(`${d.title} (コピー)`);
    setCopyProtectNew(false);
  };

  const handleToggleProtectDrawing = async (d: DrawingRow) => {
    const next = !d.isProtected;
    setStatusMsg(null);
    const res = await fetch(`/api/drawings/${d.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isProtected: next }),
    });
    const out = (await res.json()) as {
      ok?: boolean;
      isProtected?: boolean;
      error?: string;
    };
    if (!res.ok) {
      setStatusMsg(out.error || "保護設定の変更に失敗しました。");
      return;
    }
    const updatedFlag = Boolean(out.isProtected);
    setDrawings((prev) =>
      prev.map((item) =>
        item.id === d.id ? { ...item, isProtected: updatedFlag } : item
      )
    );
    setEditModalDrawing((prev) =>
      prev && prev.id === d.id ? { ...prev, isProtected: updatedFlag } : prev
    );
    setStatusMsg(
      updatedFlag
        ? `「${d.title}」を保護（編集と削除をロック）しました。`
        : `「${d.title}」の保護を解除しました。`
    );
  };

  const handleSaveDrawingEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editModalDrawing) return;
    if (!editFileName.trim()) {
      setStatusMsg("ファイル名を入力してください");
      return;
    }
    const res = await fetch(`/api/drawings/${editModalDrawing.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: editFileName.trim(),
        drawingTitle: editDrawingTitle.trim(),
        drawingNumber: editDrawingNumber.trim() || "-",
      }),
    });
    const out = (await res.json()) as { error?: string };
    if (!res.ok) {
      setStatusMsg(out.error || "図面情報の保存に失敗しました");
      return;
    }
    setEditModalDrawing(null);
    setStatusMsg(
      "ファイル名・図面名称（表題欄用）・図面番号を保存しました。"
    );
    await loadProjects();
  };

  const handleExecuteCopyFromEditModal = async () => {
    if (!editModalDrawing) return;
    const res = await fetch(`/api/drawings/${editModalDrawing.id}/copy`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetProjectId: copyTargetProjectId || workProjectId || null,
        targetFolderId: copyTargetFolderId || null,
        newTitle:
          copyNewFileName.trim() || `${editModalDrawing.title} (コピー)`,
        newDrawingTitle: editDrawingTitle.trim(),
        protectCopy: copyProtectNew,
      }),
    });
    const out = (await res.json()) as { error?: string; isProtected?: boolean };
    if (!res.ok) {
      setStatusMsg(out.error || "複製に失敗しました");
      return;
    }
    setEditModalDrawing(null);
    setStatusMsg(
      copyProtectNew
        ? "図面を保護（ロック）状態で複製しました。"
        : "図面を複製しました。"
    );
    await loadProjects();
  };

  const handleConfirmDeleteExecute = async () => {
    if (!deleteConfirm || deleteConfirm.ids.length === 0) return;
    setDeleteBusy(true);
    setStatusMsg(null);
    try {
      if (deleteConfirm.mode === "single") {
        const targetId = deleteConfirm.ids[0];
        const res = await fetch(`/api/drawings/${targetId}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const errOut = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(errOut.error || "図面の削除に失敗しました");
        }
        setCheckedDrawingIds((prev) => {
          const next = new Set(prev);
          next.delete(targetId);
          return next;
        });
        setEditModalDrawing(null);
        setStatusMsg("図面を削除し、利用件数を更新しました。");
      } else {
        const res = await fetch("/api/drawings/bulk-delete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ drawingIds: deleteConfirm.ids }),
        });
        const out = (await res.json()) as {
          deletedCount?: number;
          skippedProtectedCount?: number;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(out.error || "一括削除に失敗しました");
        }
        setCheckedDrawingIds(new Set());
        const skipNote =
          out.skippedProtectedCount && out.skippedProtectedCount > 0
            ? `（保護中の ${out.skippedProtectedCount} 件はスキップ）`
            : "";
        setStatusMsg(
          `選択した${out.deletedCount ?? deleteConfirm.ids.length}件の図面を一括削除し、利用件数を更新しました。${skipNote}`
        );
      }
      setDeleteConfirm(null);
      await loadProjects();
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? err.message : "削除処理に失敗しました"
      );
    } finally {
      setDeleteBusy(false);
    }
  };

  // ---- Export ZIP & JWW Dialog ----
  const handleExportZip = async (byContainerOnly = false) => {
    const ids = Array.from(checkedDrawingIds);
    const payload =
      !byContainerOnly && ids.length > 0
        ? {
            drawingIds: ids,
            format: "both",
            paperSize: userOutputDefaults.paperSize,
            scale: userOutputDefaults.scale,
          }
        : {
            projectId: selectedProjectId,
            folderId: selectedFolderId,
            format: "both",
            paperSize: userOutputDefaults.paperSize,
            scale: userOutputDefaults.scale,
          };

    const res = await fetch("/api/drawings/export-zip", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      setStatusMsg("ZIP出力対象の図面がありません");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fitcad_bundle_${Date.now()}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openJwwOutputModal = (d: DrawingRow) => {
    setJwwDialogTarget(d);
    setJwwPaperSize(userOutputDefaults.paperSize);
    setJwwScale(userOutputDefaults.scale);
  };

  const handleConfirmJwwDownload = (e: React.FormEvent) => {
    e.preventDefault();
    if (!jwwDialogTarget) return;
    const url = `/api/drawings/${jwwDialogTarget.id}/export?format=jww&paperSize=${encodeURIComponent(
      jwwPaperSize
    )}&scale=${encodeURIComponent(jwwScale)}`;
    const a = document.createElement("a");
    a.href = url;
    a.click();
    setStatusMsg(
      `「${jwwDialogTarget.title}」をJWW形式（${jwwPaperSize} / ${jwwScale}）で出力しました。`
    );
    setJwwDialogTarget(null);
  };

  // ---- Unified "共有" Modal (QR / Share URL Copy / Comment Permission / Account Collaborators) ----
  const openShareDrawingModal = async (d: DrawingRow) => {
    setShareModalDrawing(d);
    setQrLabel(`${d.title} 共有QR`);
    setQrPasscode("");
    setQrAllowComments(true);
    setCopiedUrlToken(null);
    setCollaborators([]);
    setCollabEmailInput("");
    setCollabError(null);
    const [shareRes, collabRes] = await Promise.all([
      fetch(`/api/drawings/${d.id}/share`),
      d.canEditCad && d.ownershipKind !== "REFERENCE" && d.ownershipKind !== "SYNCED"
        ? fetch(`/api/drawings/${d.id}/collaborators`)
        : Promise.resolve(null),
    ]);
    if (shareRes.ok) {
      const json = (await shareRes.json()) as { links: ShareLinkItem[] };
      setQrLinks(json.links);
    }
    if (collabRes && collabRes.ok) {
      const cJson = (await collabRes.json()) as {
        collaborators: DrawingCollaboratorItem[];
      };
      setCollaborators(cJson.collaborators || []);
    }
  };

  const handleInviteCollaborator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shareModalDrawing || !collabEmailInput.trim()) return;
    setCollabBusy(true);
    setCollabError(null);
    try {
      const res = await fetch(
        `/api/drawings/${shareModalDrawing.id}/collaborators`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: collabEmailInput.trim() }),
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        collaborator?: DrawingCollaboratorItem;
        error?: string;
      };
      if (!res.ok || !data.collaborator) {
        setCollabError(data.error || "招待に失敗しました。");
        return;
      }
      const added = data.collaborator;
      setCollaborators((prev) => [
        added,
        ...prev.filter((c) => c.userId !== added.userId),
      ]);
      setCollabEmailInput("");
      setStatusMsg(
        `${added.displayName} (${added.email}) へ共有招待しました。`
      );
    } finally {
      setCollabBusy(false);
    }
  };

  const handleRemoveCollaborator = async (userId: string) => {
    if (!shareModalDrawing) return;
    setCollabBusy(true);
    setCollabError(null);
    try {
      const res = await fetch(
        `/api/drawings/${shareModalDrawing.id}/collaborators?userId=${encodeURIComponent(userId)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setCollaborators((prev) => prev.filter((c) => c.userId !== userId));
      }
    } finally {
      setCollabBusy(false);
    }
  };

  const openCapacityActionModal = (
    mode: "sync" | "duplicate",
    d: DrawingRow
  ) => {
    const editableProjects = projects.filter((p) => p.canEditCad);
    setCapacityModal({ mode, drawing: d });
    setCopyConfirmTargetProjectId(
      editableProjects.find((p) => p.id === workProjectId)?.id ||
        editableProjects[0]?.id ||
        workProjectId
    );
    setCopyConfirmNewTitle(`${d.title} (複製)`);
  };

  const handleConfirmCapacityAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!capacityModal) return;
    setCopyConfirmBusy(true);
    try {
      if (capacityModal.mode === "sync") {
        const res = await fetch(`/api/drawings/${capacityModal.drawing.id}/sync`, {
          method: "POST",
        });
        const out = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok) {
          setStatusMsg(out.error || "同期設定に失敗しました。");
          return;
        }
        setStatusMsg(
          `「${capacityModal.drawing.title}」を「同期」状態に切り替えました（元削除時もデータを保持します）。`
        );
      } else {
        const res = await fetch(`/api/drawings/${capacityModal.drawing.id}/copy`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetProjectId: copyConfirmTargetProjectId || null,
            newTitle:
              copyConfirmNewTitle.trim() ||
              `${capacityModal.drawing.title} (複製)`,
          }),
        });
        const out = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok) {
          setStatusMsg(out.error || "複製に失敗しました。");
          return;
        }
        setStatusMsg(
          `「${capacityModal.drawing.title}」を独立ファイル「複製」として作成しました。`
        );
      }
      setCapacityModal(null);
      await loadProjects();
    } finally {
      setCopyConfirmBusy(false);
    }
  };

  const handleUnsyncDrawing = async (d: DrawingRow) => {
    const msg = d.sourceDeleted
      ? `共有元が削除済みのため、同期解除すると「${d.title}」は一覧から完全に削除されます。よろしいですか？`
      : `「${d.title}」の同期を解除し「参照」状態へ戻しますか？（DB容量を解放します）`;
    if (!window.confirm(msg)) return;
    const res = await fetch(`/api/drawings/${d.id}/sync`, { method: "DELETE" });
    if (res.ok) {
      setStatusMsg(
        d.sourceDeleted
          ? `「${d.title}」の同期を解除し削除しました。`
          : `「${d.title}」を「参照」状態へ戻しました。`
      );
      await loadProjects();
    }
  };

  const handleToggleShareLinkAllowComments = async (
    link: ShareLinkItem,
    nextAllow: boolean
  ) => {
    const res = await fetch(`/api/share/${link.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allowComments: nextAllow }),
    });
    if (res.ok) {
      setQrLinks((prev) =>
        prev.map((l) =>
          l.id === link.id ? { ...l, allowComments: nextAllow } : l
        )
      );
    }
  };

  const handleIssueQrLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shareModalDrawing) return;
    const res = await fetch(`/api/drawings/${shareModalDrawing.id}/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        label: qrLabel,
        passcode: qrPasscode || undefined,
        expiresInDays: qrExpireDays ? Number(qrExpireDays) : null,
        allowComments: qrAllowComments,
      }),
    });
    if (res.ok) {
      const json = (await res.json()) as { link: ShareLinkItem };
      setQrLinks((prev) => [json.link, ...prev]);
      setQrPasscode("");
      await loadProjects();
    }
  };

  const handleCopyShareUrl = async (link: ShareLinkItem) => {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopiedUrlToken(link.token);
      setTimeout(() => {
        setCopiedUrlToken((cur) => (cur === link.token ? null : cur));
      }, 2200);
    } catch {
      setStatusMsg(`共有URL: ${link.url}`);
    }
  };

  const toggleShareActive = async (link: ShareLinkItem) => {
    const res = await fetch(`/api/share/${link.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !link.isActive }),
    });
    if (res.ok) {
      setQrLinks((prev) =>
        prev.map((item) =>
          item.id === link.id ? { ...item, isActive: !link.isActive } : item
        )
      );
    }
  };

  const canCreateInCurrentContext =
    hasCadAccess &&
    (activeSelectedProject
      ? activeSelectedProject.canEditCad
      : editableProjects.length > 0);

  const deleteTargetFolderCount = projectDeleteTarget
    ? folders.filter((f) => f.projectId === projectDeleteTarget.id).length
    : 0;
  const deleteTargetDrawingCount = projectDeleteTarget
    ? drawings.filter((d) => d.projectId === projectDeleteTarget.id).length
    : 0;
  const folderDeleteDrawingCount = folderDeleteTarget
    ? drawings.filter((d) => d.folderId === folderDeleteTarget.id).length
    : 0;

  return (
    <div className="min-h-screen overflow-x-clip bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <MemberHeader user={navUser} activeRoute="projects" />

      <main className="w-full px-3 sm:px-4 py-4 sm:py-5 space-y-4">
        {/* Top Bar & Quota Meter (Project / Folder creation buttons consolidated into Left Tree!) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 max-w-full">
            <h1 className="text-xl font-bold">{t("projects.title")}</h1>
            {quota && (
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed break-words">
                {t("projects.quotaLabel")}: ファイル{" "}
                <b>{quota.tenantUsedFiles}</b> /{" "}
                {quota.isUnlimitedOverride || quota.tenantMaxFiles === null
                  ? "無制限"
                  : `${quota.tenantMaxFiles.toLocaleString()}件`}
                （2D図面 {quota.tenantUsedDrawings2d}件 + 3Dモデル{" "}
                {quota.tenantUsedModels3d}件）
                {quota.userAllocatedMaxFiles !== null && (
                  <>
                    {" "}
                    | 個別上限: <b>{quota.userUsedFiles}</b> /{" "}
                    {quota.userAllocatedMaxFiles.toLocaleString()}件
                  </>
                )}
                {" "}
                | DB容量{" "}
                <b>{(quota.tenantUsedDbBytes / (1024 * 1024)).toFixed(2)}</b> /{" "}
                {quota.isUnlimitedOverride
                  ? "無制限"
                  : `${Math.round(
                      quota.userEffectiveMaxDbBytes / (1024 * 1024)
                    ).toLocaleString()}MB`}{" "}
                | 出力既定:{" "}
                <b>
                  {userOutputDefaults.paperSize} / {userOutputDefaults.scale}
                </b>
              </div>
            )}
            {quota &&
              !quota.isUnlimitedOverride &&
              ((quota.tenantMaxFiles !== null &&
                quota.tenantUsedFiles >= quota.tenantMaxFiles) ||
                (quota.userAllocatedMaxFiles !== null &&
                  quota.userUsedFiles >= quota.userAllocatedMaxFiles) ||
                quota.tenantUsedDbBytes >= quota.userEffectiveMaxDbBytes) && (
                <div
                  data-testid="quota-limit-guidance-banner"
                  className="mt-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-3 py-1.5 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center gap-2"
                >
                  <span>
                    {hasCorporateWorkspace && isPersonalWorkspace
                      ? "ファイル数または保管容量の上限に達しています。不要なファイルを削除するか、上部ヘッダーから所属法人ワークスペースへ切り替えてご利用ください。"
                      : "ファイル数または保管容量の上限に達しています。不要なファイルを削除して空き枠を確保してください。"}
                  </span>
                </div>
              )}
          </div>

          <div
            data-testid="right-top-actions"
            className="flex flex-wrap items-center gap-1.5"
          >
            {/* 一括エクスポートは Free を含む全プラン共通で開放 */}
            <button
              type="button"
              data-testid="projects-export-btn"
              onClick={() => handleExportZip(false)}
              className="inline-flex items-center gap-1.5 min-h-[36px] whitespace-nowrap rounded-md border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span>一括エクスポート</span>
            </button>
            {hasCadAccess && !isViewerRole ? (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={handleImportFile}
                />
                <button
                  type="button"
                  data-testid="projects-import-btn"
                  disabled={!canCreateInCurrentContext || importingFiles}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 min-h-[36px] whitespace-nowrap rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  {importingFiles ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                  ) : (
                    <Upload className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>
                    {importingFiles
                      ? importingFileCount > 1
                        ? `取込中 (${importingFileCount}件)...`
                        : "取込中..."
                      : "図面取込"}
                  </span>
                </button>
                {checkedDrawingIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const ids = Array.from(checkedDrawingIds);
                      setDeleteConfirm({
                        mode: "bulk",
                        ids,
                        summary: `選択中の図面 ${ids.length} 件（および関連するコメントと共有QRリンク）を一括削除します。保護中の図面はスキップされます。この操作は元に戻せません。`,
                      });
                    }}
                    className="min-h-[36px] whitespace-nowrap rounded-md border border-red-400 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-3 py-1.5 text-xs font-bold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/60"
                  >
                    選択図面を削除（{checkedDrawingIds.size}件）
                  </button>
                )}
                <button
                  type="button"
                  data-testid="projects-new-schedule-btn"
                  disabled={!canCreateInCurrentContext || creatingSchedule}
                  onClick={() => void handleCreateScheduleMemo()}
                  className="inline-flex items-center gap-1.5 min-h-[36px] whitespace-nowrap rounded-md border border-teal-400 dark:border-teal-700 bg-teal-50 dark:bg-teal-950/60 px-3 py-1.5 text-xs font-bold text-teal-700 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/60 disabled:opacity-40"
                >
                  <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                  <span>{creatingSchedule ? "作成中..." : "新規工程メモ"}</span>
                </button>
                <Link
                  href="/clash-check"
                  data-testid="projects-new-model-btn"
                  className="inline-flex items-center gap-1.5 min-h-[36px] whitespace-nowrap rounded-md border border-indigo-400 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/60 px-3 py-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60"
                >
                  <Box className="h-3.5 w-3.5 shrink-0" />
                  <span>新規モデル</span>
                </Link>
                <button
                  type="button"
                  data-testid="projects-new-drawing-btn"
                  disabled={!canCreateInCurrentContext}
                  onClick={openNewDrawingModalWithAutoMeta}
                  className="inline-flex items-center gap-1.5 min-h-[36px] whitespace-nowrap rounded-md bg-blue-600 hover:bg-blue-700 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" />
                  <span>新規図面</span>
                </button>
              </>
            ) : (
              <span className="rounded-md bg-slate-200 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium">
                閲覧モード（参照とコメントおよび3D操作可）
              </span>
            )}
          </div>
        </div>

        {statusMsg && (
          <div className="rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-3 py-1.5 text-xs text-emerald-800 dark:text-emerald-200">
            {statusMsg}
          </div>
        )}

        {/* Main 2-Column 3-Tier Explorer (Project > Folder > Drawing) */}
        <div className="flex flex-col lg:flex-row items-start gap-4">
          {/* Left Pane: 3-Tier Project -> Folder Tree with Distinct Icons, Inline Actions & D&D Dropzones */}
          <aside
            data-testid="left-project-tree"
            className="w-full lg:w-[18rem] xl:w-[19.5rem] lg:shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                プロジェクト / フォルダ
              </span>
              {hasCadAccess && !isViewerRole && foldersAllowed && (
                <button
                  type="button"
                  data-testid="btn-add-project"
                  onClick={openCreateProjectModal}
                  className="inline-flex items-center gap-0.5 rounded-md border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 text-xs font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60"
                >
                  <Plus className="h-3 w-3" />
                  <span>プロジェクト</span>
                </button>
              )}
            </div>
            {!foldersAllowed && (
              <div
                data-testid="folders-plan-restricted-notice"
                className="rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-2.5 py-1.5 text-xs text-amber-900 dark:text-amber-200"
              >
                フォルダとプロジェクト管理はパーソナル以上のプランで利用できます。
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setSelectedProjectId(null);
                setSelectedFolderId(null);
                setSearchScope("all_projects");
              }}
              className={`w-full text-left rounded-md px-2.5 py-1.5 text-xs font-semibold flex items-center justify-between transition ${
                selectedProjectId === null && selectedFolderId === null
                  ? "bg-blue-600 text-white"
                  : "hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 shrink-0" />
                <span>{t("projects.allDrawings")}</span>
              </span>
              <span className="text-xs opacity-80">
                ({drawings.length + models.length})
              </span>
            </button>

            <button
              type="button"
              data-testid="tree-shared-with-me-btn"
              onClick={() => {
                setSelectedProjectId(SHARED_VIRTUAL_PROJECT_ID);
                setSelectedFolderId(null);
                setSearchScope("current_project");
              }}
              className={`w-full text-left rounded-md px-2.5 py-1.5 text-xs font-semibold flex items-center justify-between transition ${
                selectedProjectId === SHARED_VIRTUAL_PROJECT_ID
                  ? "bg-purple-600 text-white"
                  : "text-purple-800 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950/40"
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 shrink-0" />
                <span>他者から共有</span>
              </span>
              <span className="text-xs opacity-85">({sharedWithMeCount})</span>
            </button>

            <div className="text-xs text-slate-400 px-1">
              図面行をプロジェクト/フォルダへD&amp;Dで移動（Ctrl/Alt+D&amp;Dで複製）
            </div>

            <div className="space-y-1.5">
              {projects.map((proj) => {
                const projKey = `proj:${proj.id}`;
                const projFolders = foldersByProject.get(proj.id) || [];
                const projDirectCount = drawings.filter(
                  (d) => d.projectId === proj.id && d.folderId === null
                ).length;
                const isProjSelected =
                  selectedProjectId === proj.id && selectedFolderId === null;
                const isCollapsed = collapsedProjects.has(proj.id);
                const hoverState =
                  dropHoverTarget?.key === projKey ? dropHoverTarget : null;

                return (
                  <div
                    key={proj.id}
                    className="rounded-lg border border-slate-200/80 dark:border-slate-800 p-1.5 space-y-0.5 bg-slate-50/50 dark:bg-slate-950/30"
                  >
                    {/* Project Row (distinct Building2 / Briefcase icon + D&D drop target for project root folderId=null) */}
                    <div
                      data-drop-project-id={proj.id}
                      onDragOver={(e) =>
                        handleContainerDragOver(e, projKey, proj.canEditCad)
                      }
                      onDragLeave={() =>
                        setDropHoverTarget((prev) =>
                          prev?.key === projKey ? null : prev
                        )
                      }
                      onDrop={(e) =>
                        void handleContainerDrop(
                          e,
                          proj.id,
                          null,
                          `${proj.name}（プロジェクト直下）`
                        )
                      }
                      className={`group flex items-center justify-between gap-1 rounded-md px-1.5 py-1 transition ${
                        hoverState
                          ? hoverState.mode === "copy"
                            ? "ring-2 ring-emerald-500 bg-emerald-50 dark:bg-emerald-950/60"
                            : "ring-2 ring-blue-500 bg-blue-50 dark:bg-blue-950/60"
                          : isProjSelected
                            ? "bg-blue-600 text-white"
                            : "hover:bg-slate-100 dark:hover:bg-slate-800"
                      }`}
                    >
                      <div className="flex items-center gap-1 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => {
                            setCollapsedProjects((prev) => {
                              const next = new Set(prev);
                              if (next.has(proj.id)) next.delete(proj.id);
                              else next.add(proj.id);
                              return next;
                            });
                          }}
                          className="text-xs px-0.5 opacity-75 hover:opacity-100"
                          title={isCollapsed ? "展開" : "折りたたむ"}
                        >
                          {isCollapsed ? "▸" : "▾"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedProjectId(proj.id);
                            setSelectedFolderId(null);
                            setSearchScope("current_project");
                          }}
                          className="flex-1 min-w-0 text-left flex items-center gap-1.5 text-xs font-bold truncate"
                        >
                          <ProjectIcon
                            isDefaultWork={proj.isDefaultWork}
                            className={`h-3.5 w-3.5 shrink-0 ${
                              isProjSelected
                                ? "text-white"
                                : proj.isDefaultWork
                                  ? "text-slate-600 dark:text-slate-300"
                                  : "text-blue-600 dark:text-blue-400"
                            }`}
                          />
                          <span className="truncate">{proj.name}</span>
                          {proj.isDefaultWork && (
                            <span
                              className={`shrink-0 rounded px-1 py-0.2 text-xs font-semibold ${
                                isProjSelected
                                  ? "bg-white/20 text-white"
                                  : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                              }`}
                            >
                              既定
                            </span>
                          )}
                          {proj.isExternallyManaged && (
                            <span
                              title="外部連携により同期管理されています"
                              className={`shrink-0 rounded px-1 py-0.2 text-xs font-semibold ${
                                isProjSelected
                                  ? "bg-amber-300 text-slate-900"
                                  : "bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300"
                              }`}
                            >
                              連携
                            </span>
                          )}
                          <span className="text-xs font-normal opacity-75 shrink-0">
                            ({projDirectCount})
                          </span>
                        </button>
                      </div>

                      {hoverState ? (
                        <span className="text-xs font-bold px-1 rounded bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300">
                          {hoverState.mode === "copy" ? "+直下へ複製" : "直下へ移動"}
                        </span>
                      ) : (
                        <div className="flex items-center gap-0.5 shrink-0">
                          {proj.canEditCad && foldersAllowed && !isViewerRole && (
                            <button
                              type="button"
                              data-testid={`proj-add-folder-${proj.id}`}
                              onClick={() => openCreateFolderModal(proj.id)}
                              className={`inline-flex items-center justify-center rounded p-1 transition ${
                                isProjSelected
                                  ? "text-white/90 hover:bg-white/20"
                                  : "text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
                              }`}
                              title="新規フォルダを追加"
                              aria-label="新規フォルダを追加"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {!proj.isDefaultWork && (
                            <button
                              type="button"
                              data-testid={`proj-edit-${proj.id}`}
                              onClick={() => openEditProjectModal(proj)}
                              className={`inline-flex items-center justify-center rounded p-1 transition ${
                                isProjSelected
                                  ? "text-white/90 hover:bg-white/20"
                                  : "text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
                              }`}
                              title={
                                proj.isExternallyManaged
                                  ? "外部連携情報を確認"
                                  : "編集"
                              }
                              aria-label="プロジェクトを編集"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Tier-2 Folders inside Project (strict 2-tier; Folder icon clearly distinct from Project Briefcase icon) */}
                    {!isCollapsed && projFolders.length > 0 && (
                      <div className="space-y-0.5 pt-0.5 pl-4">
                        {projFolders.map((folder) => {
                          const folderKey = `folder:${folder.id}`;
                          const fHover =
                            dropHoverTarget?.key === folderKey
                              ? dropHoverTarget
                              : null;
                          const isFolderSelected =
                            selectedFolderId === folder.id;
                          const folderDrawingCount = drawings.filter(
                            (d) => d.folderId === folder.id
                          ).length;

                          return (
                            <div
                              key={folder.id}
                              data-drop-folder-id={folder.id}
                              onDragOver={(e) =>
                                handleContainerDragOver(
                                  e,
                                  folderKey,
                                  proj.canEditCad
                                )
                              }
                              onDragLeave={() =>
                                setDropHoverTarget((prev) =>
                                  prev?.key === folderKey ? null : prev
                                )
                              }
                              onDrop={(e) =>
                                void handleContainerDrop(
                                  e,
                                  proj.id,
                                  folder.id,
                                  `${proj.name} / ${folder.name}`
                                )
                              }
                              className={`group flex items-center justify-between gap-1 rounded-md px-1.5 py-0.5 transition ${
                                fHover
                                  ? fHover.mode === "copy"
                                    ? "ring-2 ring-emerald-500 bg-emerald-50 dark:bg-emerald-950/60"
                                    : "ring-2 ring-blue-500 bg-blue-50 dark:bg-blue-950/60"
                                  : isFolderSelected
                                    ? "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200 font-bold"
                                    : "hover:bg-slate-100 dark:hover:bg-slate-800"
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedProjectId(proj.id);
                                  setSelectedFolderId(folder.id);
                                  setSearchScope("current_project");
                                }}
                                className="flex-1 min-w-0 flex items-center gap-1.5 text-left py-0.5 text-xs font-medium truncate"
                              >
                                {isFolderSelected ? (
                                  <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                                ) : (
                                  <Folder className="h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-400" />
                                )}
                                <span className="truncate">{folder.name}</span>
                                <span className="text-xs opacity-70 shrink-0">
                                  ({folderDrawingCount})
                                </span>
                              </button>
                              {fHover ? (
                                <span className="text-xs font-bold px-1 rounded bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300">
                                  {fHover.mode === "copy" ? "+複製" : "移動"}
                                </span>
                              ) : (
                                proj.canEditCad && (
                                  <div className="flex items-center shrink-0">
                                    <button
                                      type="button"
                                      data-testid={`folder-edit-${folder.id}`}
                                      onClick={() => {
                                        setFolderEditTarget(folder);
                                        setFolderEditName(folder.name);
                                      }}
                                      className="inline-flex items-center justify-center rounded p-1 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100 transition"
                                      title="編集"
                                      aria-label="フォルダを編集"
                                    >
                                      <Pencil className="h-3 w-3" />
                                    </button>
                                  </div>
                                )
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Right Pane: Breadcrumb Location Bar + External Sync Notice + High-Density Drawing Table */}
          <section className="flex-1 min-w-0 w-full space-y-2.5">
            {/* Current Location Breadcrumb Bar */}
            <div
              data-testid="location-breadcrumb"
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2"
            >
              <nav
                aria-label="現在地パンくず"
                className="flex flex-wrap items-center gap-1.5 text-xs font-bold min-w-0"
              >
                {selectedProjectId === SHARED_VIRTUAL_PROJECT_ID ? (
                  <span className="inline-flex items-center gap-1.5 text-purple-700 dark:text-purple-300">
                    <Users className="h-4 w-4 shrink-0" />
                    <span>他者から共有</span>
                  </span>
                ) : !activeSelectedProject ? (
                  <span className="inline-flex items-center gap-1.5 text-slate-800 dark:text-slate-100">
                    <Layers className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span>すべてのファイル</span>
                  </span>
                ) : (
                  <>
                    <button
                      type="button"
                      data-testid="breadcrumb-project-btn"
                      onClick={() => {
                        setSelectedProjectId(activeSelectedProject.id);
                        setSelectedFolderId(null);
                        setSearchScope("current_project");
                      }}
                      title="クリックでこのプロジェクト直下へ戻る"
                      className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 transition ${
                        selectedFolderId
                          ? "text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 hover:underline"
                          : "text-slate-900 dark:text-slate-100"
                      }`}
                    >
                      <ProjectIcon
                        isDefaultWork={activeSelectedProject.isDefaultWork}
                        className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0"
                      />
                      <span>{activeSelectedProject.name}</span>
                    </button>

                    {breadcrumbFolders.map((bf, idx) => {
                      const isLast = idx === breadcrumbFolders.length - 1;
                      return (
                        <React.Fragment key={bf.id}>
                          <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedProjectId(activeSelectedProject.id);
                              setSelectedFolderId(bf.id);
                              setSearchScope("current_project");
                            }}
                            className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 ${
                              isLast
                                ? "text-slate-900 dark:text-slate-100"
                                : "text-blue-600 dark:text-blue-400 hover:underline"
                            }`}
                          >
                            <FolderOpen className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                            <span>{bf.name}</span>
                          </button>
                        </React.Fragment>
                      );
                    })}
                  </>
                )}
                {searchScope === "all_projects" && hasTreeSelection && (
                  <span className="inline-flex items-center rounded-full bg-blue-100 dark:bg-blue-950 px-2 py-0.5 text-xs font-bold text-blue-700 dark:text-blue-300 shrink-0">
                    全プロジェクト横断中
                  </span>
                )}
              </nav>

              <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                <div
                  data-testid="file-search-scope-toggle"
                  role="group"
                  aria-label="検索対象範囲"
                  className="inline-flex flex-wrap items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5 max-w-full"
                >
                  <button
                    type="button"
                    data-testid="search-scope-all"
                    aria-pressed={searchScope === "all_projects"}
                    onClick={() => setSearchScope("all_projects")}
                    className={`min-h-[36px] rounded-md px-2.5 py-1 text-xs font-bold whitespace-nowrap transition ${
                      searchScope === "all_projects"
                        ? "bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-xs"
                        : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
                    }`}
                  >
                    全プロジェクト横断
                  </button>
                  <button
                    type="button"
                    data-testid="search-scope-current"
                    aria-pressed={searchScope === "current_project"}
                    disabled={!hasTreeSelection}
                    title={
                      hasTreeSelection
                        ? "選択中のプロジェクトまたはフォルダ内のみ表示"
                        : "左ツリーでプロジェクトまたはフォルダを選択すると絞り込めます"
                    }
                    onClick={() => {
                      if (hasTreeSelection) {
                        setSearchScope("current_project");
                      }
                    }}
                    className={`min-h-[36px] rounded-md px-2.5 py-1 text-xs font-bold whitespace-nowrap transition ${
                      !hasTreeSelection
                        ? "text-slate-400 dark:text-slate-500 cursor-not-allowed"
                        : searchScope === "current_project"
                          ? "bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-xs"
                          : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
                    }`}
                  >
                    現在のプロジェクト内
                  </button>
                </div>

                <div className="relative w-full sm:w-64 min-w-0">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    type="search"
                    data-testid="file-search-input"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ファイル名、プロジェクト名、図番で検索..."
                    className="w-full min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Unified File Type Filter Tabs (すべて / 2D図面 / 3Dモデル) */}
            <div
              data-testid="file-type-filter-tabs"
              role="tablist"
              aria-label="ファイル種別絞り込み"
              className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 overflow-x-auto fitcad-table-scroll pb-0.5"
            >
              {(
                [
                  { id: "all", label: "すべて", count: totalVisibleFileCount },
                  { id: "drawing", label: "2D図面", count: visibleDrawings.length },
                  { id: "model", label: "3Dモデル", count: visibleModels.length },
                  { id: "schedule", label: "工程メモ", count: visibleSchedules.length },
                ] as const
              ).map((tab) => {
                const active = fileTypeFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`file-filter-tab-${tab.id}`}
                    onClick={() => setFileTypeFilter(tab.id)}
                    className={`inline-flex items-center gap-1.5 min-h-[36px] shrink-0 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? "border-blue-600 bg-blue-600 text-white shadow-xs"
                        : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    {tab.id === "drawing" && (
                      <FileText className="h-3.5 w-3.5 shrink-0" />
                    )}
                    {tab.id === "model" && (
                      <Box className="h-3.5 w-3.5 shrink-0" />
                    )}
                    {tab.id === "schedule" && (
                      <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                    )}
                    {tab.id === "all" && (
                      <Layers className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>{tab.label}</span>
                    <span className={active ? "text-blue-100" : "text-slate-500"}>
                      ({tab.count})
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Child Folder Quick Pills when viewing a Project root (or parent folder) */}
            {activeSelectedProject && currentChildFolders.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 px-0.5">
                <span className="text-xs text-slate-400">配下フォルダ:</span>
                {currentChildFolders.map((cf) => {
                  const cfCount = drawings.filter(
                    (d) => d.folderId === cf.id
                  ).length;
                  const pillKey = `pill:${cf.id}`;
                  const pillHover =
                    dropHoverTarget?.key === pillKey ? dropHoverTarget : null;
                  return (
                    <button
                      key={cf.id}
                      type="button"
                      onClick={() => {
                        setSelectedProjectId(activeSelectedProject.id);
                        setSelectedFolderId(cf.id);
                        setSearchScope("current_project");
                      }}
                      onDragOver={(e) =>
                        handleContainerDragOver(
                          e,
                          pillKey,
                          activeSelectedProject.canEditCad
                        )
                      }
                      onDragLeave={() =>
                        setDropHoverTarget((prev) =>
                          prev?.key === pillKey ? null : prev
                        )
                      }
                      onDrop={(e) =>
                        void handleContainerDrop(
                          e,
                          activeSelectedProject.id,
                          cf.id,
                          `${activeSelectedProject.name} / ${cf.name}`
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        pillHover
                          ? "border-blue-500 ring-2 ring-blue-500 bg-blue-50 dark:bg-blue-950/60"
                          : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800"
                      }`}
                    >
                      <Folder className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                      <span>{cf.name}</span>
                      <span className="text-xs text-slate-400">
                        ({cfCount})
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {activeSelectedProject?.isExternallyManaged && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/40 px-3.5 py-2 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <b>外部連携により同期管理されています</b> —
                  プロジェクト名、参加メンバー、権限（編集可 / 閲覧＋コメント可）は社内ポータル側の正本から自動反映され、手動変更はロックされています。
                </div>
                <button
                  type="button"
                  onClick={() => openEditProjectModal(activeSelectedProject)}
                  className="rounded border border-amber-400 dark:border-amber-700 px-2.5 py-1 text-xs font-bold hover:bg-amber-100 dark:hover:bg-amber-900/50"
                >
                  連携情報を確認
                </button>
              </div>
            )}

            <div
              data-testid="drawing-list-dropzone"
              onDragEnter={handleFileListDragEnter}
              onDragOver={handleFileListDragOver}
              onDragLeave={handleFileListDragLeave}
              onDrop={handleFileListDrop}
              className={`relative rounded-xl border bg-white dark:bg-slate-900 overflow-hidden transition ${
                isFileDragOver
                  ? "border-blue-500 ring-2 ring-blue-500/40"
                  : "border-slate-200 dark:border-slate-800"
              }`}
            >
              {isFileDragOver && (
                <div
                  data-testid="drawing-list-drop-overlay"
                  className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-blue-500 bg-blue-50/90 dark:bg-blue-950/85 px-6 py-8 text-center backdrop-blur-[1px]"
                >
                  <Upload className="h-8 w-8 text-blue-600 dark:text-blue-400" />
                  <p className="text-sm font-bold text-blue-800 dark:text-blue-200">
                    ここに図面ファイルをドロップしてアップロード
                  </p>
                  <p className="text-xs text-blue-700/90 dark:text-blue-300/90">
                    対応形式: DXF (.dxf) / JWW (.jww)（複数ファイル対応）
                  </p>
                </div>
              )}
              {displayedDrawingRows.length === 0 &&
              displayedModelRows.length === 0 &&
              displayedScheduleRows.length === 0 ? (
                <div className="min-h-[200px] flex items-center justify-center p-10 text-center text-xs text-slate-500">
                  {searchQuery.trim().length > 0
                    ? "検索条件に一致するファイルが見つかりません。"
                    : fileTypeFilter === "model"
                      ? "この場所には3Dモデルがありません。「新規モデル」ボタンから作成できます。"
                      : fileTypeFilter === "schedule"
                        ? "この場所には工程メモがありません。「新規工程メモ」ボタンから作成できます。"
                        : activeSelectedProject && !selectedFolderId
                        ? `「${activeSelectedProject.name}」直下にファイルはありません。「新規図面」または「図面取込」、このエリアへのDXF(.dxf) / JWW(.jww)ファイルのドロップで配置できます。`
                        : "この場所にはファイルがありません。「新規図面」または「図面取込」、このエリアへのDXF(.dxf) / JWW(.jww)ファイルのドロップで配置できます。"}
                </div>
              ) : (
                <>
                  <div className="md:hidden px-3 py-1.5 text-xs text-slate-500 border-b border-slate-100 dark:border-slate-800">
                    横スクロールで所有者、更新日、操作ボタンを確認できます。
                  </div>
                  <div className="overflow-x-auto fitcad-table-scroll">
                    <table className="w-full min-w-[620px] text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-semibold text-slate-500">
                        <th className="w-7 py-2 pl-2.5 pr-1">
                          <input
                            type="checkbox"
                            aria-label="すべて選択"
                            checked={
                              visibleDrawings.length > 0 &&
                              visibleDrawings.every((d) =>
                                checkedDrawingIds.has(d.id)
                              )
                            }
                            onChange={(e) => {
                              if (e.target.checked) {
                                setCheckedDrawingIds(
                                  new Set(visibleDrawings.map((d) => d.id))
                                );
                              } else {
                                setCheckedDrawingIds(new Set());
                              }
                            }}
                            className="h-3.5 w-3.5 rounded border-slate-300"
                          />
                        </th>
                        {showDrawingNumberColumn && (
                          <th
                            className="py-2 px-1.5 whitespace-nowrap"
                            aria-sort={
                              sortField === "drawingNumber"
                                ? sortDirection === "asc"
                                  ? "ascending"
                                  : "descending"
                                : "none"
                            }
                          >
                            <button
                              type="button"
                              data-testid="sort-col-drawingNumber"
                              data-sort-dir={
                                sortField === "drawingNumber"
                                  ? sortDirection
                                  : "none"
                              }
                              onClick={() => handleToggleSort("drawingNumber")}
                              className={`inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 transition ${
                                sortField === "drawingNumber"
                                  ? "text-blue-600 dark:text-blue-400 font-bold"
                                  : ""
                              }`}
                            >
                              <span>図面番号</span>
                              {sortField === "drawingNumber" ? (
                                <span
                                  aria-hidden="true"
                                  className="text-xs leading-none"
                                >
                                  {sortDirection === "asc" ? "▲" : "▼"}
                                </span>
                              ) : (
                                <ArrowUpDown
                                  aria-hidden="true"
                                  className="h-3 w-3 opacity-45"
                                />
                              )}
                            </button>
                          </th>
                        )}
                        <th
                          className="py-2 px-1.5 whitespace-nowrap"
                          aria-sort={
                            sortField === "title"
                              ? sortDirection === "asc"
                                ? "ascending"
                                : "descending"
                              : "none"
                          }
                        >
                          <button
                            type="button"
                            data-testid="sort-col-title"
                            data-sort-dir={
                              sortField === "title" ? sortDirection : "none"
                            }
                            onClick={() => handleToggleSort("title")}
                            className={`inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 transition ${
                              sortField === "title"
                                ? "text-blue-600 dark:text-blue-400 font-bold"
                                : ""
                            }`}
                          >
                            <span>ファイル名</span>
                            {sortField === "title" ? (
                              <span
                                aria-hidden="true"
                                className="text-xs leading-none"
                              >
                                {sortDirection === "asc" ? "▲" : "▼"}
                              </span>
                            ) : (
                              <ArrowUpDown
                                aria-hidden="true"
                                className="h-3 w-3 opacity-45"
                              />
                            )}
                          </button>
                        </th>
                        <th className="py-2 px-2 whitespace-nowrap">所有者</th>
                        <th
                          className="py-2 px-2 whitespace-nowrap"
                          aria-sort={
                            sortField === "updatedAt"
                              ? sortDirection === "asc"
                                ? "ascending"
                                : "descending"
                              : "none"
                          }
                        >
                          <button
                            type="button"
                            data-testid="sort-col-updatedAt"
                            data-sort-dir={
                              sortField === "updatedAt" ? sortDirection : "none"
                            }
                            onClick={() => handleToggleSort("updatedAt")}
                            className={`inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 transition ${
                              sortField === "updatedAt"
                                ? "text-blue-600 dark:text-blue-400 font-bold"
                                : ""
                            }`}
                          >
                            <span>更新日</span>
                            {sortField === "updatedAt" ? (
                              <span
                                aria-hidden="true"
                                className="text-xs leading-none"
                              >
                                {sortDirection === "asc" ? "▲" : "▼"}
                              </span>
                            ) : (
                              <ArrowUpDown
                                aria-hidden="true"
                                className="h-3 w-3 opacity-45"
                              />
                            )}
                          </button>
                        </th>
                        <th className="py-2 pr-3 pl-2 text-right whitespace-nowrap">
                          操作
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {displayedScheduleRows.map((sc) => {
                        const updatedJst = formatUpdatedAtJst(sc.updatedAt);
                        const schLoc = resolveFileLocationLabel(
                          sc,
                          projectMap,
                          folderMap
                        );
                        return (
                          <tr
                            key={`schedule-${sc.id}`}
                            data-testid={`schedule-row-${sc.id}`}
                            className="border-t border-slate-100 dark:border-slate-800 bg-teal-50/20 dark:bg-teal-950/10 hover:bg-teal-50/50 dark:hover:bg-teal-950/25 transition"
                          >
                            <td className="py-2 pl-2.5 pr-1 align-middle">
                              <input
                                type="checkbox"
                                disabled
                                aria-label="工程メモ一括選択対象外"
                                className="h-3.5 w-3.5 rounded border-slate-300 opacity-30"
                              />
                            </td>
                            {showDrawingNumberColumn && (
                              <td className="py-2 px-1.5 align-middle whitespace-nowrap text-xs text-slate-400">
                                —
                              </td>
                            )}
                            <td className="py-2 px-1.5 align-middle max-w-[320px]">
                              <div className="flex flex-col gap-1 min-w-0">
                                <div className="flex items-center gap-1.5 truncate">
                                  <span className="inline-flex items-center gap-1 rounded bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-300 px-1.5 py-0.5 text-xs font-bold shrink-0">
                                    <CalendarDays className="h-3 w-3 shrink-0" />
                                    <span>工程メモ</span>
                                  </span>
                                  <Link
                                    href={`/schedules/${sc.id}`}
                                    className="font-bold truncate hover:underline text-slate-900 dark:text-slate-100"
                                    title={sc.title}
                                  >
                                    {sc.title}
                                  </Link>
                                </div>
                                {showLocationBadge && (
                                  <span
                                    data-testid={`schedule-location-badge-${sc.id}`}
                                    title={schLoc.badgeText}
                                    className="inline-flex items-center gap-1 self-start rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-xs font-medium text-slate-600 dark:text-slate-300 max-w-full"
                                  >
                                    <Briefcase className="h-3 w-3 shrink-0 text-slate-500 dark:text-slate-400" />
                                    <span className="truncate">
                                      {schLoc.badgeText}
                                    </span>
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-1.5 px-2 align-middle whitespace-nowrap">
                              <span className="shrink-0 rounded border border-teal-300 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 px-1.5 py-0.5 text-xs font-bold">
                                オーナー
                              </span>
                            </td>
                            <td
                              title={updatedJst.fullTooltip}
                              className="py-1.5 px-2 align-middle whitespace-nowrap text-xs text-slate-500 font-mono"
                            >
                              {updatedJst.display}
                            </td>
                            <td className="py-1.5 pr-3 pl-2 align-middle">
                              <div className="flex items-center justify-end gap-1 whitespace-nowrap">
                                <Link
                                  href={`/schedules/${sc.id}`}
                                  className="rounded bg-teal-600 hover:bg-teal-700 px-2.5 py-1 text-xs font-bold text-white"
                                >
                                  {sc.canEditCad ? "開く" : "閲覧"}
                                </Link>
                                {!isViewerRole && (
                                  <button
                                    type="button"
                                    data-testid={`row-schedule-share-btn-${sc.id}`}
                                    onClick={() => void openShareScheduleModal(sc)}
                                    title="共有"
                                    aria-label="工程メモ共有"
                                    className="inline-flex items-center justify-center gap-1 rounded border border-emerald-400 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 p-1 xl:px-2 xl:py-1 text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950"
                                  >
                                    <Share2 className="h-3.5 w-3.5 xl:h-3 xl:w-3" />
                                    <span className="hidden xl:inline">共有</span>
                                  </button>
                                )}
                                {sc.canEditCad && (
                                  <button
                                    type="button"
                                    data-testid={`row-schedule-delete-btn-${sc.id}`}
                                    onClick={() => void handleDeleteScheduleRow(sc)}
                                    title="削除"
                                    aria-label="工程メモ削除"
                                    className="inline-flex items-center justify-center rounded border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 p-1 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {displayedModelRows.map((m) => {
                        const updatedJst = formatUpdatedAtJst(m.updatedAt);
                        const modelLoc = resolveFileLocationLabel(
                          m,
                          projectMap,
                          folderMap
                        );
                        return (
                          <tr
                            key={`model-${m.id}`}
                            data-model-id={m.id}
                            className="hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20 transition"
                          >
                            <td className="py-1.5 pl-3 pr-1 align-middle">
                              <input
                                type="checkbox"
                                disabled
                                aria-label="3Dモデル選択不可"
                                className="h-3.5 w-3.5 rounded border-slate-300 opacity-30"
                              />
                            </td>
                            {showDrawingNumberColumn && (
                              <td className="py-1.5 px-1.5 align-middle whitespace-nowrap">
                                <span className="rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-300 px-1.5 py-0.5 font-mono text-xs font-bold">
                                  3D
                                </span>
                              </td>
                            )}
                            <td className="py-1.5 px-1.5 align-middle min-w-[200px] max-w-[260px] lg:max-w-[340px]">
                              <div className="flex flex-col gap-1 min-w-0">
                                <div className="flex items-center gap-1.5 truncate">
                                  <span className="inline-flex items-center gap-1 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-300 px-1.5 py-0.5 text-xs font-bold shrink-0">
                                    <Box className="h-3 w-3 shrink-0" />
                                    <span>3Dモデル</span>
                                  </span>
                                  <Link
                                    href={`/clash-check?modelId=${m.id}`}
                                    className="font-bold truncate hover:underline text-slate-900 dark:text-slate-100"
                                    title={m.name}
                                  >
                                    {m.name}
                                  </Link>
                                  {m.openCommentCount > 0 && (
                                    <span
                                      title={`要対応コメント ${m.openCommentCount}件`}
                                      className="rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 px-1.5 py-0.2 text-xs font-bold shrink-0"
                                    >
                                      💬{m.openCommentCount}
                                    </span>
                                  )}
                                </div>
                                {showLocationBadge && (
                                  <span
                                    data-testid={`model-location-badge-${m.id}`}
                                    title={modelLoc.badgeText}
                                    className="inline-flex items-center gap-1 self-start rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-xs font-medium text-slate-600 dark:text-slate-300 max-w-full"
                                  >
                                    <Briefcase className="h-3 w-3 shrink-0 text-slate-500 dark:text-slate-400" />
                                    <span className="truncate">
                                      {modelLoc.badgeText}
                                    </span>
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-1.5 px-2 align-middle whitespace-nowrap">
                              <span className="shrink-0 rounded border border-indigo-300 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 px-1.5 py-0.5 text-xs font-bold">
                                オーナー
                              </span>
                            </td>
                            <td
                              title={updatedJst.fullTooltip}
                              className="py-1.5 px-2 align-middle whitespace-nowrap text-xs text-slate-500 font-mono"
                            >
                              {updatedJst.display}
                            </td>
                            <td className="py-1.5 pr-3 pl-2 align-middle">
                              <div className="flex items-center justify-end gap-1 whitespace-nowrap">
                                <Link
                                  href={`/clash-check?modelId=${m.id}`}
                                  className="rounded bg-indigo-600 hover:bg-indigo-700 px-2.5 py-1 text-xs font-bold text-white"
                                >
                                  {m.canEditCad ? "開く" : "閲覧"}
                                </Link>
                                {!isViewerRole && (() => {
                                  const canShareModel =
                                    !planEntitlements || planEntitlements.modelShareAllowed;
                                  return (
                                    <button
                                      type="button"
                                      data-testid={`row-model-share-btn-${m.id}`}
                                      disabled={!canShareModel}
                                      onClick={() => void openShareModelModal(m)}
                                      title={
                                        canShareModel
                                          ? "共有"
                                          : "モデル共有はPersonal以上のプランで利用できます"
                                      }
                                      aria-label="3Dモデル共有"
                                      className="inline-flex items-center justify-center gap-1 rounded border border-emerald-400 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 p-1 xl:px-2 xl:py-1 text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950 disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                                    >
                                      <Share2 className="h-3.5 w-3.5 xl:h-3 xl:w-3" />
                                      <span className="hidden xl:inline">共有</span>
                                    </button>
                                  );
                                })()}
                                {m.canEditCad && !m.isProtected && (
                                  <button
                                    type="button"
                                    data-testid={`row-model-delete-btn-${m.id}`}
                                    onClick={() => void handleDeleteModelRow(m)}
                                    title="削除"
                                    aria-label="3Dモデル削除"
                                    className="inline-flex items-center justify-center rounded border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 p-1 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {displayedDrawingRows.map((d) => {
                        const isDragging = draggedIds.includes(d.id);
                        const updatedJst = formatUpdatedAtJst(d.updatedAt);
                        const ownKind = d.ownershipKind || "OWNER";
                        const isExternalShare =
                          ownKind === "REFERENCE" || ownKind === "SYNCED";
                        const canDragRow =
                          hasCadAccess && !isExternalShare && !d.isProtected;
                        const drawingLoc = resolveFileLocationLabel(
                          d,
                          projectMap,
                          folderMap
                        );

                        return (
                          <tr
                            key={d.id}
                            data-drawing-id={d.id}
                            draggable={canDragRow}
                            onDragStart={(e) => {
                              if (!canDragRow) return;
                              handleDrawingDragStart(e, d);
                            }}
                            onDragEnd={handleDrawingDragEnd}
                            className={`hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition ${
                              isDragging ? "opacity-45" : ""
                            } ${canDragRow ? "cursor-grab active:cursor-grabbing" : ""}`}
                          >
                            <td className="py-1.5 pl-3 pr-1 align-middle">
                              <input
                                type="checkbox"
                                disabled={isExternalShare}
                                checked={checkedDrawingIds.has(d.id)}
                                onChange={(e) => {
                                  if (isExternalShare) return;
                                  const next = new Set(checkedDrawingIds);
                                  if (e.target.checked) next.add(d.id);
                                  else next.delete(d.id);
                                  setCheckedDrawingIds(next);
                                }}
                                className="h-3.5 w-3.5 rounded border-slate-300 disabled:opacity-40"
                              />
                            </td>
                            {showDrawingNumberColumn && (
                              <td className="py-1.5 px-1.5 align-middle whitespace-nowrap">
                                <span className="rounded bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 px-1.5 py-0.5 font-mono text-xs font-bold">
                                  {d.drawingNumber}
                                </span>
                              </td>
                            )}
                            <td className="py-1.5 px-1.5 align-middle min-w-[200px] max-w-[260px] lg:max-w-[340px]">
                              <div className="flex flex-col gap-1 min-w-0">
                                <div className="flex items-center gap-1.5 truncate">
                                  <span className="inline-flex items-center gap-1 rounded bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 px-1.5 py-0.5 text-xs font-bold shrink-0">
                                    <FileText className="h-3 w-3 shrink-0" />
                                    <span>2D図面</span>
                                  </span>
                                  <span
                                    className="font-bold truncate"
                                    title={d.title}
                                  >
                                    {d.title}
                                  </span>
                                  {d.isProtected && (
                                    <span
                                      data-testid={`protected-badge-${d.id}`}
                                      title="保護中（編集と削除はロックされています）"
                                      className="inline-flex items-center gap-0.5 rounded border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 px-1.5 py-0.2 text-xs font-bold shrink-0"
                                    >
                                      <Lock className="h-2.5 w-2.5" />
                                      <span>保護</span>
                                    </span>
                                  )}
                                  {d.openCommentCount > 0 && (
                                    <span
                                      title={`要対応ピンコメント ${d.openCommentCount}件`}
                                      className="rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 px-1.5 py-0.2 text-xs font-bold shrink-0"
                                    >
                                      💬{d.openCommentCount}
                                    </span>
                                  )}
                                </div>
                                {showLocationBadge && (
                                  <span
                                    data-testid={`drawing-location-badge-${d.id}`}
                                    title={drawingLoc.badgeText}
                                    className={`inline-flex items-center gap-1 self-start rounded px-1.5 py-0.5 text-xs font-medium max-w-full ${
                                      drawingLoc.isShared
                                        ? "bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300"
                                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                                    }`}
                                  >
                                    {drawingLoc.isShared ? (
                                      <Users className="h-3 w-3 shrink-0" />
                                    ) : (
                                      <Briefcase className="h-3 w-3 shrink-0 text-slate-500 dark:text-slate-400" />
                                    )}
                                    <span className="truncate">
                                      {drawingLoc.badgeText}
                                    </span>
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-1.5 px-2 align-middle whitespace-nowrap">
                              <div className="flex items-center gap-1">
                                <span
                                  data-testid={`ownership-badge-${d.id}`}
                                  title={
                                    ownKind === "REFERENCE"
                                      ? "元を更新すると最新表示／元削除で非表示／コメント同期／編集不可／DB容量消費なし"
                                      : ownKind === "SYNCED"
                                        ? "元を更新すると自動同期／元削除でもデータ保持／コメント同期／編集不可／DB容量消費あり"
                                        : ownKind === "DUPLICATED"
                                          ? "独立ファイル／元削除でも残る／コメント非同期／編集可／DB容量消費あり"
                                          : "自テナント所有"
                                  }
                                  className={`shrink-0 rounded border px-1.5 py-0.5 text-xs font-bold ${
                                    ownKind === "REFERENCE"
                                      ? "border-purple-300 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300"
                                      : ownKind === "SYNCED"
                                        ? "border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300"
                                        : ownKind === "DUPLICATED"
                                          ? "border-teal-300 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300"
                                          : "border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                                  }`}
                                >
                                  {ownKind === "REFERENCE"
                                    ? "参照"
                                    : ownKind === "SYNCED"
                                      ? "同期"
                                      : ownKind === "DUPLICATED"
                                        ? "複製"
                                        : "オーナー"}
                                </span>
                                {isExternalShare && d.ownerTenantName && (
                                  <span
                                    className="text-xs text-slate-500 max-w-[96px] truncate"
                                    title={d.ownerTenantName}
                                  >
                                    {d.sourceDeleted
                                      ? "(元削除済)"
                                      : d.ownerTenantName}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td
                              data-testid={`drawing-updated-at-${d.id}`}
                              title={updatedJst.fullTooltip}
                              className="py-1.5 px-2 align-middle whitespace-nowrap text-xs text-slate-500 font-mono"
                            >
                              {updatedJst.display}
                            </td>
                            <td className="py-1.5 pr-3 pl-2 align-middle">
                              <div className="flex items-center justify-end gap-1 whitespace-nowrap">
                                <Link
                                  href={`/editor/${d.id}`}
                                  className="rounded bg-blue-600 hover:bg-blue-700 px-2.5 py-1 text-xs font-bold text-white"
                                >
                                  {d.canEditCad && !isExternalShare && !d.isProtected
                                    ? "開く"
                                    : "閲覧"}
                                </Link>
                                {isExternalShare ? (
                                  hasCadAccess && (
                                    <>
                                      {ownKind === "REFERENCE" && (
                                        <button
                                          type="button"
                                          data-testid={`row-sync-btn-${d.id}`}
                                          onClick={() =>
                                            openCapacityActionModal("sync", d)
                                          }
                                          className="inline-flex items-center gap-1 rounded border border-sky-400 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300 px-2 py-1 text-xs font-bold hover:bg-sky-100 dark:hover:bg-sky-900/50"
                                          title="同一行のまま同期保持（DB容量を消費し、元削除後もデータを保持）"
                                        >
                                          <RefreshCw className="h-3 w-3" />
                                          <span>同期する</span>
                                        </button>
                                      )}
                                      {ownKind === "SYNCED" && (
                                        <button
                                          type="button"
                                          data-testid={`row-unsync-btn-${d.id}`}
                                          onClick={() =>
                                            void handleUnsyncDrawing(d)
                                          }
                                          className="rounded border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                                          title="同期を解除"
                                        >
                                          解除
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        data-testid={`row-duplicate-btn-${d.id}`}
                                        onClick={() =>
                                          openCapacityActionModal("duplicate", d)
                                        }
                                        className="inline-flex items-center gap-1 rounded border border-teal-400 dark:border-teal-700 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 px-2 py-1 text-xs font-bold hover:bg-teal-100 dark:hover:bg-teal-900/50"
                                        title="別ファイルとして独立複製（編集可能・コメント非同期・DB容量消費）"
                                      >
                                        <Copy className="h-3 w-3" />
                                        <span>複製する</span>
                                      </button>
                                    </>
                                  )
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      data-testid={`row-share-btn-${d.id}`}
                                      onClick={() => void openShareDrawingModal(d)}
                                      title="共有"
                                      aria-label="共有"
                                      className="inline-flex items-center justify-center gap-1 rounded border border-emerald-400 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 p-1 xl:px-2 xl:py-1 text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950"
                                    >
                                      <Share2 className="h-3.5 w-3.5 xl:h-3 xl:w-3" />
                                      <span className="hidden xl:inline">共有</span>
                                    </button>
                                    {d.canToggleProtect && (
                                      <button
                                        type="button"
                                        data-testid={`row-protect-btn-${d.id}`}
                                        aria-pressed={Boolean(d.isProtected)}
                                        onClick={() =>
                                          void handleToggleProtectDrawing(d)
                                        }
                                        title={
                                          d.isProtected
                                            ? "保護中（クリックで保護解除）"
                                            : "保護（編集と削除のロック）をONにする"
                                        }
                                        aria-label={
                                          d.isProtected
                                            ? "保護を解除"
                                            : "図面を保護"
                                        }
                                        className={`inline-flex items-center justify-center rounded border p-1.5 lg:px-1.5 lg:py-1 text-xs font-semibold transition ${
                                          d.isProtected
                                            ? "border-amber-500 bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300"
                                            : "border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                                        }`}
                                      >
                                        {d.isProtected ? (
                                          <Lock className="h-3.5 w-3.5 lg:h-3 lg:w-3" />
                                        ) : (
                                          <Unlock className="h-3.5 w-3.5 lg:h-3 lg:w-3" />
                                        )}
                                      </button>
                                    )}
                                    {hasCadAccess && (
                                      <button
                                        type="button"
                                        data-testid={`row-edit-btn-${d.id}`}
                                        onClick={() => openEditModal(d)}
                                        title="編集"
                                        aria-label="編集"
                                        className="inline-flex items-center justify-center gap-1 rounded border border-slate-300 dark:border-slate-700 p-1 xl:px-2 xl:py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                                      >
                                        <Pencil className="h-3.5 w-3.5 xl:h-3 xl:w-3" />
                                        <span className="hidden xl:inline">編集</span>
                                      </button>
                                    )}
                                  </>
                                )}
                                <a
                                  href={`/api/drawings/${d.id}/export?format=dxf`}
                                  data-testid={`row-dxf-btn-${d.id}`}
                                  className="rounded border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-xs font-mono hover:bg-slate-100 dark:hover:bg-slate-800"
                                  title="DXF形式ダウンロード"
                                >
                                  DXF
                                </a>
                                <button
                                  type="button"
                                  data-testid={`row-jww-btn-${d.id}`}
                                  onClick={() => openJwwOutputModal(d)}
                                  className="rounded border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-xs font-mono hover:bg-slate-100 dark:hover:bg-slate-800"
                                  title="出力時の用紙サイズと縮尺を指定してJWW形式ダウンロード"
                                >
                                  JWW
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </div>
          </section>
        </div>

        <AdSlot
          placement="projects-bottom"
          planType={navUser.planType}
          showsAds={showsAds}
        />

        {modelShareModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
            role="dialog"
            aria-modal="true"
            onClick={() => setModelShareModal(null)}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">
                  3Dモデル共有（{modelShareModal.model.name}）
                </h2>
                <button
                  type="button"
                  onClick={() => setModelShareModal(null)}
                  className="rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="閉じる"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {modelShareModal.busy ? (
                <div className="py-6 text-center text-xs text-slate-500">
                  共有リンクとQRコードを生成中...
                </div>
              ) : (
                <div className="space-y-3 text-xs">
                  {modelShareModal.qrDataUrl && (
                    <div className="flex justify-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={modelShareModal.qrDataUrl}
                        alt="3Dモデル共有QRコード"
                        className="h-44 w-44 rounded-lg border border-slate-200 bg-white p-1"
                      />
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <input
                      readOnly
                      value={modelShareModal.shareUrl}
                      className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(
                          modelShareModal.shareUrl
                        );
                        setModelShareModal((prev) =>
                          prev ? { ...prev, copied: true } : prev
                        );
                      }}
                      className="rounded bg-blue-600 hover:bg-blue-700 px-3 py-1.5 text-xs font-bold text-white"
                    >
                      {modelShareModal.copied ? "コピー済" : "コピー"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
        {scheduleShareModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
            role="dialog"
            aria-modal="true"
            onClick={() => setScheduleShareModal(null)}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">
                  工程メモ共有（{scheduleShareModal.schedule.title}）
                </h2>
                <button
                  type="button"
                  onClick={() => setScheduleShareModal(null)}
                  className="rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="閉じる"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {scheduleShareModal.busy ? (
                <div className="py-6 text-center text-xs text-slate-500">
                  共有リンクとQRコードを生成中...
                </div>
              ) : (
                <div className="space-y-3 text-xs">
                  {scheduleShareModal.qrDataUrl && (
                    <div className="flex justify-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={scheduleShareModal.qrDataUrl}
                        alt="工程メモ共有QRコード"
                        className="h-44 w-44 rounded-lg border border-slate-200 bg-white p-1"
                      />
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <input
                      readOnly
                      value={scheduleShareModal.shareUrl}
                      className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(
                          scheduleShareModal.shareUrl
                        );
                        setScheduleShareModal((prev) =>
                          prev ? { ...prev, copied: true } : prev
                        );
                      }}
                      className="rounded bg-blue-600 hover:bg-blue-700 px-3 py-1.5 text-xs font-bold text-white"
                    >
                      {scheduleShareModal.copied ? "コピー済" : "コピー"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Modal: Create / Edit Project (Project Name + External Code + Member Sharing) */}
      {projectFormModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSubmitProjectForm}
            className="w-full max-w-lg max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4 text-xs shadow-2xl"
          >
            {(() => {
              const locked = Boolean(
                projectFormModal.mode === "edit" &&
                  projectFormModal.target?.isExternallyManaged
              );
              const blockedByLimit =
                projectFormModal.mode === "create" && isAtProjectLimit;
              const canSave =
                (projectFormModal.mode === "create" && !blockedByLimit) ||
                (projectFormModal.mode === "edit" &&
                  !locked &&
                  projectFormModal.target?.canManageProject);

              return (
                <>
                  <div>
                    <h2 className="font-bold text-base flex items-center gap-1.5">
                      <Briefcase className="h-4 w-4 text-blue-600" />
                      <span>
                        {projectFormModal.mode === "create"
                          ? "新規プロジェクトの作成"
                          : `プロジェクトの編集 — ${projectFormModal.target?.name}`}
                      </span>
                    </h2>
                    {blockedByLimit ? (
                      <div
                        data-testid="project-limit-warning"
                        className="mt-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 p-3 text-xs text-amber-900 dark:text-amber-200 space-y-1.5"
                      >
                        <p className="font-bold">
                          プロジェクト数の上限に達しています（現在 {nonWorkProjectCount} / {maxNonWorkProjects} 件、「作業用」除く）
                        </p>
                        <p>
                          現在のプランでは「作業用」を除くプロジェクトを最大{maxNonWorkProjects}件まで作成できます。複数プロジェクトをご利用になる場合は{" "}
                          <Link
                            href="/pricing"
                            className="font-bold underline text-blue-700 dark:text-blue-300"
                          >
                            料金ページ
                          </Link>{" "}
                          または{" "}
                          <Link
                            href="/settings"
                            className="font-bold underline text-blue-700 dark:text-blue-300"
                          >
                            契約設定
                          </Link>{" "}
                          をご確認ください。
                        </p>
                      </div>
                    ) : locked ? (
                      <div className="mt-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 p-2.5 text-xs text-amber-900 dark:text-amber-200">
                        <b>外部連携により同期管理されています</b> —
                        外部コードが登録されているため、プロジェクト名、参加メンバー、権限の手動変更および削除はロックされています。
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 mt-0.5">
                        プロジェクト名は図面の表題欄「工事名」として自動参照されます。
                      </p>
                    )}
                    {projectFormError && !blockedByLimit && (
                      <div
                        data-testid="project-form-error"
                        className="mt-2 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 p-2.5 text-xs text-rose-800 dark:text-rose-200"
                      >
                        <span>{projectFormError}</span>{" "}
                        <Link
                          href="/pricing"
                          className="font-bold underline text-blue-700 dark:text-blue-300"
                        >
                          料金ページ
                        </Link>
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="block mb-1 font-semibold">
                        プロジェクト名
                      </label>
                      <input
                        type="text"
                        required
                        disabled={locked}
                        placeholder="例: 大井町RC5階建 新築工事"
                        value={projFormName}
                        onChange={(e) => setProjFormName(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm disabled:opacity-60"
                      />
                    </div>

                    {effectiveExternalApiEnabled && (
                      <div data-testid="project-external-code-field">
                        <label className="block mb-1 font-semibold">
                          外部コード（任意）
                        </label>
                        <input
                          type="text"
                          disabled={locked}
                          placeholder="未設定（社内ポータル等の案件コードを紐付ける場合に入力）"
                          value={projFormExternalCode}
                          onChange={(e) =>
                            setProjFormExternalCode(e.target.value)
                          }
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono disabled:opacity-60"
                        />
                        {!locked && (
                          <p className="text-xs text-slate-500 mt-1">
                            ※外部コードを登録して保存すると外部連携同期プロジェクトとなり、以後の名称やメンバーの変更および削除がロックされます。
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {tenantUsers.length > 1 && (
                    <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2.5">
                      <div className="font-bold">参加メンバーと権限設定</div>
                      {!locked && (
                        <label className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 bg-slate-50 dark:bg-slate-950 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={shareRestrictEnabled}
                            onChange={(e) =>
                              setShareRestrictEnabled(e.target.checked)
                            }
                          />
                          <span className="font-semibold">
                            参加メンバーと権限を個別に指定する（OFFの場合はワークスペース全員に開放）
                          </span>
                        </label>
                      )}
                      <div className="space-y-1.5 max-h-48 overflow-y-auto">
                        {tenantUsers.map((u) => {
                          const currentRole = shareDraftMembers[u.id] || "OFF";
                          return (
                            <div
                              key={u.id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-1.5"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold truncate">
                                  {u.displayName}
                                </div>
                                <div className="text-xs text-slate-500 truncate">
                                  {u.email}
                                </div>
                              </div>
                              {locked ? (
                                <span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 font-semibold">
                                  {currentRole === "EDITOR"
                                    ? "編集可"
                                    : currentRole === "VIEWER_COMMENTER"
                                      ? "閲覧＋コメント可"
                                      : "未参加"}
                                </span>
                              ) : (
                                <select
                                  disabled={!shareRestrictEnabled}
                                  value={
                                    shareRestrictEnabled
                                      ? currentRole
                                      : "EDITOR"
                                  }
                                  onChange={(e) =>
                                    setShareDraftMembers((prev) => ({
                                      ...prev,
                                      [u.id]: e.target.value as
                                        | "EDITOR"
                                        | "VIEWER_COMMENTER"
                                        | "OFF",
                                    }))
                                  }
                                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 disabled:opacity-50"
                                >
                                  <option value="EDITOR">編集可</option>
                                  <option value="VIEWER_COMMENTER">
                                    閲覧＋コメント可
                                  </option>
                                  <option value="OFF">アクセスなし</option>
                                </select>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setProjectFormModal(null)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2"
                    >
                      {locked ? "閉じる" : "キャンセル"}
                    </button>
                    {canSave && (
                      <button
                        type="submit"
                        className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 font-bold text-white"
                      >
                        {projectFormModal.mode === "create"
                          ? "プロジェクトを作成"
                          : "保存"}
                      </button>
                    )}
                  </div>

                  {projectFormModal.mode === "edit" &&
                    projectFormModal.target &&
                    !projectFormModal.target.isDefaultWork &&
                    !locked &&
                    projectFormModal.target.canManageProject && (
                      <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
                        <button
                          type="button"
                          data-testid="btn-delete-project-in-modal"
                          onClick={() =>
                            setProjectDeleteTarget(projectFormModal.target!)
                          }
                          className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-900/60 px-4 py-2 font-bold text-red-700 dark:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>このプロジェクトを削除</span>
                        </button>
                      </div>
                    )}
                </>
              );
            })()}
          </form>
        </div>
      )}

      {/* Modal: Delete Project Confirmation */}
      {projectDeleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4 text-xs shadow-2xl">
            <h2 className="font-bold text-base text-red-600 dark:text-red-400">
              プロジェクトの削除確認 — {projectDeleteTarget.name}
            </h2>
            {deleteTargetFolderCount > 0 || deleteTargetDrawingCount > 0 ? (
              <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 p-3 space-y-1 text-amber-900 dark:text-amber-200">
                <div className="font-bold">
                  配下にフォルダ {deleteTargetFolderCount} 件 / 図面{" "}
                  {deleteTargetDrawingCount} 件が含まれています
                </div>
                <p>
                  削除を実行するとフォルダ構成は解除され、配下の図面{" "}
                  {deleteTargetDrawingCount} 件は削除せず既定の{" "}
                  <b>作業用 プロジェクト直下</b>へ安全に自動退避されます。
                </p>
              </div>
            ) : (
              <p className="text-slate-700 dark:text-slate-300">
                プロジェクト「{projectDeleteTarget.name}」を削除しますか？
              </p>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setProjectDeleteTarget(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteProject()}
                className="rounded-lg bg-red-600 hover:bg-red-700 px-4 py-2 font-bold text-white"
              >
                プロジェクトを削除
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Create Folder */}
      {folderCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSubmitCreateFolder}
            className="w-full max-w-sm max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4 text-xs shadow-2xl"
          >
            <div>
              <h2 className="font-bold text-base flex items-center gap-1.5">
                <FolderPlus className="h-4 w-4 text-amber-500" />
                <span>新規フォルダの作成</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                作成先:{" "}
                <b>
                  {projectMap.get(folderCreateModal.projectId)?.name || "作業用"}
                </b>
              </p>
            </div>
            <div>
              <label className="block mb-1 font-semibold">フォルダ名</label>
              <input
                type="text"
                required
                autoFocus
                value={folderCreateName}
                onChange={(e) => setFolderCreateName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFolderCreateModal(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2"
              >
                キャンセル
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 font-bold text-white"
              >
                作成
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Edit Folder (Rename + Delete consolidated inside modal) */}
      {folderEditTarget && (
        <div
          data-testid="folder-edit-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-sm max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4 text-xs shadow-2xl">
            <h2 className="font-bold text-base flex items-center gap-1.5">
              <Folder className="h-4 w-4 text-amber-500" />
              <span>フォルダの編集</span>
            </h2>
            <form onSubmit={handleSubmitEditFolder} className="space-y-4">
              <div>
                <label className="block mb-1 font-semibold">フォルダ名</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={folderEditName}
                  onChange={(e) => setFolderEditName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFolderEditTarget(null)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 font-bold text-white"
                >
                  保存
                </button>
              </div>
            </form>
            <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
              <button
                type="button"
                data-testid="btn-delete-folder-in-modal"
                onClick={() => setFolderDeleteTarget(folderEditTarget)}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-900/60 px-4 py-2 font-bold text-red-700 dark:text-red-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>このフォルダを削除</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Delete Folder Confirmation (Safe move to parent project root folderId = null) */}
      {folderDeleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4 text-xs shadow-2xl">
            <h2 className="font-bold text-base text-red-600 dark:text-red-400">
              フォルダの削除確認 — {folderDeleteTarget.name}
            </h2>
            <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
              フォルダ「{folderDeleteTarget.name}」を削除しますか？
              {folderDeleteDrawingCount > 0 ? (
                <>
                  <br />
                  フォルダ内の図面（<b>{folderDeleteDrawingCount}件</b>
                  ）は削除されず、親プロジェクト「
                  <b>
                    {projectMap.get(folderDeleteTarget.projectId)?.name ||
                      "作業用"}
                  </b>
                  」直下へ安全に移動します。
                </>
              ) : (
                <>
                  <br />
                  フォルダ内の図面がある場合は削除されず親プロジェクト直下へ移動します。
                </>
              )}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setFolderDeleteTarget(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteFolder()}
                className="rounded-lg bg-red-600 hover:bg-red-700 px-4 py-2 font-bold text-white"
              >
                フォルダを削除
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: New Drawing (1:1 real-world mm + File Name & Drawing Title separated) */}
      {showNewDrawingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleCreateDrawing}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4 shadow-2xl"
          >
            <div>
              <h2 className="font-bold text-lg">新規2D図面の作成（1:1実寸）</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                実寸座標（1:1 mm）キャンバスで即座に描き始められます。表題欄の工事名は格納先プロジェクト名が自動反映されます。
              </p>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block mb-1 font-semibold">初期状態の選択</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewInitialState("blank")}
                    className={`rounded-xl border p-3 text-left transition ${
                      newInitialState === "blank"
                        ? "border-blue-600 bg-blue-50 dark:bg-blue-950/60 ring-1 ring-blue-600"
                        : "border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <div className="font-bold text-sm">白紙</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      外枠なし・初期1レイヤー（0）のみで即作図
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewInitialState("framed")}
                    className={`rounded-xl border p-3 text-left transition ${
                      newInitialState === "framed"
                        ? "border-blue-600 bg-blue-50 dark:bg-blue-950/60 ring-1 ring-blue-600"
                        : "border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <div className="font-bold text-sm">図面枠あり（A系）</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      A系横長（√2:1）外枠と下端帯状表題欄のみ配置
                    </div>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block mb-1 font-medium">
                    格納先プロジェクト
                  </label>
                  <select
                    value={newTargetProjectId}
                    onChange={(e) => {
                      setNewTargetProjectId(e.target.value);
                      setNewTargetFolderId("");
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm"
                  >
                    {editableProjects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.isDefaultWork ? "作業用（既定）" : p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block mb-1 font-medium">
                    フォルダ（任意）
                  </label>
                  <select
                    value={newTargetFolderId}
                    onChange={(e) => setNewTargetFolderId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm"
                  >
                    <option value="">（プロジェクト直下）</option>
                    {(foldersByProject.get(newTargetProjectId) || []).map(
                      (f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block mb-1 font-medium">
                    ファイル名（一覧と出力管理名）
                  </label>
                  <input
                    type="text"
                    required
                    value={newFileName}
                    onChange={(e) => setNewFileName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block mb-1 font-medium">図面番号</label>
                  <input
                    type="text"
                    placeholder="未設定(-)"
                    value={newNumber}
                    onChange={(e) => setNewNumber(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block mb-1 font-medium">
                  図面名称（表題欄用・空欄時はファイル名を表示）
                </label>
                <input
                  type="text"
                  placeholder={`空欄時は「${newFileName || "ファイル名"}」を表題欄に表示`}
                  value={newDrawingTitle}
                  onChange={(e) => setNewDrawingTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewDrawingModal(false)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs"
              >
                キャンセル
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-bold text-white"
              >
                作成してエディタを起動
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Unified "編集" Modal (File Name / Drawing Title / Drawing Number / Copy / Delete) */}
      {editModalDrawing && (
        <div
          data-testid="drawing-edit-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4 text-xs shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-bold text-base">図面の編集と管理</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  表題欄の工事名は所属プロジェクト「
                  <b>
                    {projectMap.get(editModalDrawing.projectId)?.name || "作業用"}
                  </b>
                  」が自動反映されます。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditModalDrawing(null)}
                className="shrink-0 whitespace-nowrap rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1"
              >
                閉じる
              </button>
            </div>

            {/* Protection (Edit & Delete Lock) Toggle */}
            {editModalDrawing.canToggleProtect && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-300/80 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2.5">
                <div>
                  <div className="font-bold flex items-center gap-1 text-amber-900 dark:text-amber-200">
                    {editModalDrawing.isProtected ? (
                      <Lock className="h-3.5 w-3.5" />
                    ) : (
                      <Unlock className="h-3.5 w-3.5" />
                    )}
                    <span>保護（編集と削除のロック）</span>
                  </div>
                  <div className="text-xs text-amber-800/90 dark:text-amber-300/90 mt-0.5">
                    保護中は閲覧・コメント・共有・複製のみ可能です
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="edit-modal-protect-toggle"
                  role="switch"
                  aria-checked={Boolean(editModalDrawing.isProtected)}
                  onClick={() => void handleToggleProtectDrawing(editModalDrawing)}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    editModalDrawing.isProtected
                      ? "bg-amber-600 hover:bg-amber-700 text-white"
                      : "border border-amber-500 bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-300 hover:bg-amber-100"
                  }`}
                >
                  {editModalDrawing.isProtected ? "保護中（解除）" : "保護をON"}
                </button>
              </div>
            )}

            {editModalDrawing.isProtected && (
              <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                この図面は保護（ロック）中のため名称変更・上書き保存・削除はできません。確定版を元に作業する場合は下の「コピー（複製）」をご利用ください。
              </div>
            )}

            {editModalDrawing.canEditCad && (
              <form onSubmit={handleSaveDrawingEdit} className="space-y-3">
                <div>
                  <label className="block mb-1 font-semibold">
                    ファイル名（一覧表示・検索・ダウンロード時の管理名）
                  </label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editModalDrawing.isProtected)}
                    value={editFileName}
                    onChange={(e) => setEditFileName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm disabled:opacity-50"
                  />
                </div>
                <div>
                  <label className="block mb-1 font-semibold">
                    図面名称（表題欄用）
                  </label>
                  <input
                    type="text"
                    disabled={Boolean(editModalDrawing.isProtected)}
                    placeholder={`空欄時はファイル名「${editFileName || editModalDrawing.title}」を表題欄に表示`}
                    value={editDrawingTitle}
                    onChange={(e) => setEditDrawingTitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm disabled:opacity-50"
                  />
                  <div className="text-xs text-slate-500 mt-1">
                    表題欄プレビュー:{" "}
                    <b>
                      {resolveEffectiveDrawingTitle(
                        editFileName,
                        editDrawingTitle
                      ) || "-"}
                    </b>
                  </div>
                </div>
                <div>
                  <label className="block mb-1 font-semibold">
                    図面番号（空欄時は「-」）
                  </label>
                  <input
                    type="text"
                    disabled={Boolean(editModalDrawing.isProtected)}
                    placeholder="例: D-001"
                    value={editDrawingNumber}
                    onChange={(e) => setEditDrawingNumber(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono disabled:opacity-50"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={Boolean(editModalDrawing.isProtected)}
                    className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 font-bold text-white disabled:opacity-50"
                  >
                    保存
                  </button>
                </div>
              </form>
            )}

            {/* Copy (Duplicate) Action */}
            <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2.5">
              {!showCopySectionInEdit ? (
                <button
                  type="button"
                  onClick={() => setShowCopySectionInEdit(true)}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 px-4 py-2 font-bold"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>コピー（複製）</span>
                </button>
              ) : (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-2.5">
                  <div className="font-bold">図面のコピー（複製）</div>
                  <div>
                    <label className="block mb-1">複製後のファイル名</label>
                    <input
                      type="text"
                      value={copyNewFileName}
                      onChange={(e) => setCopyNewFileName(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block mb-1">コピー先プロジェクト</label>
                      <select
                        value={copyTargetProjectId}
                        onChange={(e) => {
                          setCopyTargetProjectId(e.target.value);
                          setCopyTargetFolderId("");
                        }}
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                      >
                        {editableProjects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.isDefaultWork ? "作業用" : p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block mb-1">コピー先フォルダ</label>
                      <select
                        value={copyTargetFolderId}
                        onChange={(e) => setCopyTargetFolderId(e.target.value)}
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                      >
                        <option value="">（プロジェクト直下）</option>
                        {(foldersByProject.get(copyTargetProjectId) || []).map(
                          (f) => (
                            <option key={f.id} value={f.id}>
                              {f.name}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={copyProtectNew}
                      onChange={(e) => setCopyProtectNew(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 accent-amber-600"
                    />
                    <span>複製した図面を保護（ロック）状態で作成する（確定版保管）</span>
                  </label>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCopySectionInEdit(false)}
                      className="rounded border border-slate-300 dark:border-slate-700 px-3 py-1.5"
                    >
                      キャンセル
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExecuteCopyFromEditModal()}
                      className="rounded bg-blue-600 hover:bg-blue-700 px-3 py-1.5 font-bold text-white"
                    >
                      コピー（複製）を実行
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Divider + Delete Drawing Button */}
            {editModalDrawing.canEditCad && (
              <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
                <button
                  type="button"
                  disabled={Boolean(editModalDrawing.isProtected)}
                  onClick={() =>
                    setDeleteConfirm({
                      mode: "single",
                      ids: [editModalDrawing.id],
                      summary: `図面「${editModalDrawing.title}」（図面番号: ${editModalDrawing.drawingNumber || "-"}）および関連するコメント・共有QRリンクを削除します。この操作は元に戻せません。`,
                    })
                  }
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-900/60 px-4 py-2 font-bold text-red-700 dark:text-red-300 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>
                    {editModalDrawing.isProtected
                      ? "保護中のため削除不可（解除後に削除可能）"
                      : "この図面を削除"}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Unified "共有" Modal (QR Code / Comment Permission / Share URL Copy / Account Collaborators) */}
      {shareModalDrawing && (
        <div
          data-testid="drawing-share-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4 text-xs shadow-2xl">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-bold text-base flex items-center gap-1.5">
                  <QrCode className="h-4 w-4 text-emerald-600" />
                  <span>
                    図面の共有（QRコード・共有URL） — [
                    {shareModalDrawing.drawingNumber}] {shareModalDrawing.title}
                  </span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  QR閲覧リンクの発行、コメント投稿の許可切替、登録済みアカウントへの「参照」共有を行えます。固定版を独立保管する場合は「複製する」をご利用ください。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareModalDrawing(null)}
                className="shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 border border-slate-300 dark:border-slate-700"
              >
                閉じる
              </button>
            </div>

            {/* Section 1: Issue QR Code & Share Link */}
            {shareModalDrawing.canEditCad && (
              <form
                onSubmit={handleIssueQrLink}
                className="space-y-3 rounded-xl bg-slate-50 dark:bg-slate-950 p-4 border border-slate-200 dark:border-slate-800"
              >
                <div className="font-bold">QRコード・共有URLの新規発行</div>
                <div className="grid sm:grid-cols-4 gap-2.5 items-end">
                  <div>
                    <label className="block mb-1">共有ラベル</label>
                    <input
                      type="text"
                      required
                      value={qrLabel}
                      onChange={(e) => setQrLabel(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block mb-1">パスコード(任意)</label>
                    <input
                      type="text"
                      placeholder="未設定で即時閲覧"
                      value={qrPasscode}
                      onChange={(e) => setQrPasscode(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block mb-1">有効日数</label>
                    <input
                      type="number"
                      min={0}
                      placeholder="0で無期限"
                      value={qrExpireDays}
                      onChange={(e) => setQrExpireDays(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 font-bold text-white"
                  >
                    QRコードを発行
                  </button>
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={qrAllowComments}
                    onChange={(e) => setQrAllowComments(e.target.checked)}
                    className="h-3.5 w-3.5 accent-emerald-600"
                  />
                  <span>このリンクからのコメント投稿を許可する</span>
                </label>
              </form>
            )}

            {/* Section 2: Issued QR Codes & One-Click Share URL Copy */}
            <div className="space-y-2.5">
              {qrLinks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-slate-500">
                  発行済みの共有リンクはありません。上の「QRコードを発行」から発行できます。
                </div>
              ) : (
                qrLinks.map((link) => (
                  <div
                    key={link.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <a
                        href={link.qrDataUrl}
                        download={`QR_${shareModalDrawing.title}.png`}
                        title="クリックでQR画像を保存"
                        className="shrink-0"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={link.qrDataUrl}
                          alt="QR Code"
                          className="h-20 w-20 rounded border border-slate-200 bg-white p-1"
                        />
                      </a>
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-sm">
                            {link.label}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-xs font-bold ${
                              link.allowComments !== false
                                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                                : "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            }`}
                          >
                            {link.allowComments !== false
                              ? "コメント可"
                              : "閲覧のみ"}
                          </span>
                        </div>
                        <a
                          href={link.url}
                          target="_blank"
                          rel="noreferrer"
                          className="block font-mono text-blue-600 dark:text-blue-400 hover:underline break-all"
                        >
                          {link.url}
                        </a>
                        <div className="text-slate-500">
                          パスコード: {link.hasPasscode ? "あり" : "なし"} |
                          閲覧数: {link.accessCount}回 | 期限:{" "}
                          {link.expiresAt
                            ? new Date(link.expiresAt).toLocaleDateString(
                                "ja-JP"
                              )
                            : "無期限"}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyShareUrl(link)}
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-400 dark:border-blue-700 text-blue-700 dark:text-blue-300 px-2.5 py-1.5 font-bold hover:bg-blue-50 dark:hover:bg-blue-950"
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        <span>
                          {copiedUrlToken === link.token
                            ? "コピー完了"
                            : "共有URLをコピー"}
                        </span>
                      </button>
                      {shareModalDrawing.canEditCad && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void handleToggleShareLinkAllowComments(
                                link,
                                link.allowComments === false
                              )
                            }
                            className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            {link.allowComments !== false
                              ? "コメントOFF"
                              : "コメントON"}
                          </button>
                          <button
                            type="button"
                            onClick={() => void toggleShareActive(link)}
                            className={`rounded-lg px-2.5 py-1.5 font-bold ${
                              link.isActive
                                ? "bg-red-100 text-red-700 hover:bg-red-200"
                                : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {link.isActive ? "無効化" : "再有効化"}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Section 3: Account Collaborator Share (Cross-tenant registered users -> 参照) */}
            {shareModalDrawing.canEditCad &&
              shareModalDrawing.ownershipKind !== "REFERENCE" &&
              shareModalDrawing.ownershipKind !== "SYNCED" && (
                <div
                  data-testid="collaborator-share-section"
                  className="space-y-2.5 rounded-xl bg-purple-50/60 dark:bg-purple-950/20 p-4 border border-purple-200 dark:border-purple-900"
                >
                  <div>
                    <div className="font-bold text-purple-900 dark:text-purple-200 flex items-center gap-1.5">
                      <Users className="h-4 w-4" />
                      <span>アカウント指定で共有</span>
                    </div>
                    <p className="text-xs text-purple-800/80 dark:text-purple-300/80 mt-0.5">
                      登録済み他アカウントのメールアドレスを指定すると、相手のファイル一覧「他者から共有」に表示されます（閲覧とコメントが可能）。
                    </p>
                  </div>
                  <form
                    onSubmit={(e) => void handleInviteCollaborator(e)}
                    className="flex flex-wrap gap-2"
                  >
                    <input
                      type="email"
                      required
                      data-testid="collaborator-email-input"
                      value={collabEmailInput}
                      onChange={(e) => setCollabEmailInput(e.target.value)}
                      placeholder="例：partner@example.com"
                      className="flex-1 min-w-[200px] rounded-lg border border-purple-300 dark:border-purple-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      data-testid="collaborator-invite-btn"
                      disabled={collabBusy || !collabEmailInput.trim()}
                      className="rounded-lg bg-purple-600 hover:bg-purple-700 px-3.5 py-1.5 font-bold text-white disabled:opacity-50"
                    >
                      招待
                    </button>
                  </form>
                  {collabError && (
                    <div className="text-xs text-red-600 dark:text-red-400 font-semibold">
                      {collabError}
                    </div>
                  )}
                  {collaborators.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {collaborators.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-900/70 px-3 py-1.5"
                        >
                          <div className="min-w-0">
                            <div className="font-bold truncate">
                              {c.displayName}（{c.tenantName}）
                            </div>
                            <div className="text-xs text-slate-500 truncate">
                              {c.email}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={collabBusy}
                            onClick={() => void handleRemoveCollaborator(c.userId)}
                            className="rounded border border-slate-300 dark:border-slate-700 px-2 py-0.5 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0"
                          >
                            解除
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
          </div>
        </div>
      )}

      {/* Modal: Sync ("同期") / Duplicate ("複製") Capacity Confirmation */}
      {capacityModal && quota && (() => {
        const isSync = capacityModal.mode === "sync";
        const target = capacityModal.drawing;
        const addBytes = target.dataSizeBytes || 0;
        const remainDrawingsBefore = Math.max(
          0,
          Math.min(
            quota.tenantMaxDrawings - quota.tenantUsedDrawings,
            quota.userEffectiveMaxDrawings - quota.userUsedDrawings
          )
        );
        const remainDrawingsAfter = remainDrawingsBefore - 1;
        const remainBytesBefore = Math.max(
          0,
          Math.min(
            quota.tenantMaxDbBytes - quota.tenantUsedDbBytes,
            quota.userEffectiveMaxDbBytes - quota.userUsedDbBytes
          )
        );
        const remainBytesAfter = remainBytesBefore - addBytes;
        const overLimit = remainDrawingsAfter < 0 || remainBytesAfter < 0;
        const editableProjects = projects.filter((p) => p.canEditCad);

        return (
          <div
            data-testid="copy-capacity-modal"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          >
            <form
              onSubmit={(e) => void handleConfirmCapacityAction(e)}
              className="w-full max-w-md max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4 text-xs shadow-2xl"
            >
              <div>
                <h2 className="font-bold text-base flex items-center gap-1.5">
                  {isSync ? (
                    <RefreshCw className="h-4 w-4 text-sky-600" />
                  ) : (
                    <Copy className="h-4 w-4 text-teal-600" />
                  )}
                  <span>
                    {isSync
                      ? "この図面を「同期」に切り替える"
                      : "独立ファイルとして「複製」を作成"}
                  </span>
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {isSync
                    ? "同じ行のまま「同期」状態に切り替えます。元が更新されると自動同期し、元が削除されてもデータが残ります（閲覧・コメント同期・編集不可）。"
                    : "別ファイルとして新しい行を作成し、現在の版で固定します。元が削除されても残り、コメント非同期・自由に編集できます。"}
                </p>
              </div>

              {!isSync && (
                <div className="space-y-3">
                  <div>
                    <label className="block mb-1 font-semibold">
                      保存先プロジェクト
                    </label>
                    <select
                      value={copyConfirmTargetProjectId}
                      onChange={(e) =>
                        setCopyConfirmTargetProjectId(e.target.value)
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                    >
                      {editableProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block mb-1 font-semibold">
                      新しいファイル名
                    </label>
                    <input
                      type="text"
                      required
                      value={copyConfirmNewTitle}
                      onChange={(e) => setCopyConfirmNewTitle(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-2">
                <div className="font-bold text-xs text-slate-700 dark:text-slate-200">
                  {isSync ? "同期時の容量消費確認" : "複製時の容量消費確認"}
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">消費する図面数</span>
                  <span className="font-bold">+1枚</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">残り図面枠</span>
                  <span className="font-mono">
                    {remainDrawingsBefore}枚 →{" "}
                    <b
                      className={
                        remainDrawingsAfter < 0
                          ? "text-red-600"
                          : "text-emerald-700 dark:text-emerald-400"
                      }
                    >
                      {remainDrawingsAfter}枚
                    </b>
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">消費するDB容量</span>
                  <span className="font-bold">
                    +{formatBytesCompact(addBytes)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">残りDB容量</span>
                  <span className="font-mono">
                    {formatBytesCompact(remainBytesBefore)} →{" "}
                    <b
                      className={
                        remainBytesAfter < 0
                          ? "text-red-600"
                          : "text-emerald-700 dark:text-emerald-400"
                      }
                    >
                      {formatBytesCompact(Math.max(0, remainBytesAfter))}
                    </b>
                  </span>
                </div>
              </div>

              {overLimit && (
                <div className="rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/60 p-2.5 text-xs font-semibold text-red-700 dark:text-red-300">
                  {hasCorporateWorkspace && isPersonalWorkspace
                    ? "図面数または保管容量の上限を超えるため実行できません。不要な図面を削除するか、所属法人ワークスペースへ切り替えてから実行してください。"
                    : "図面数または保管容量の上限を超えるため実行できません。不要な図面を削除して空き枠を確保してください。"}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={copyConfirmBusy}
                  onClick={() => setCapacityModal(null)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  data-testid="copy-capacity-confirm-btn"
                  disabled={copyConfirmBusy || overLimit}
                  className={`rounded-lg px-4 py-2 font-bold text-white disabled:opacity-50 ${
                    isSync
                      ? "bg-sky-600 hover:bg-sky-700"
                      : "bg-teal-600 hover:bg-teal-700"
                  }`}
                >
                  {copyConfirmBusy
                    ? "処理中..."
                    : isSync
                      ? "容量消費を確認して同期"
                      : "容量消費を確認して複製"}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Modal: JWW One-Time Output Paper & Scale Dialog */}
      {jwwDialogTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleConfirmJwwDownload}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4 text-xs shadow-2xl"
          >
            <div>
              <h2 className="font-bold text-base">
                JWW形式ダウンロード設定 — [{jwwDialogTarget.drawingNumber}]{" "}
                {jwwDialogTarget.title}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                個人設定の既定値（{userOutputDefaults.paperSize} /{" "}
                {userOutputDefaults.scale}
                ）を初期表示しています。このダウンロード限りで用紙サイズと縮尺を変更して出力できます。
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block mb-1 font-semibold">
                  出力用紙サイズ（A系）
                </label>
                <select
                  value={jwwPaperSize}
                  onChange={(e) =>
                    setJwwPaperSize(e.target.value as PaperSize)
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                >
                  {JWW_PAPER_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block mb-1 font-semibold">出力縮尺</label>
                <select
                  value={jwwScale}
                  onChange={(e) => setJwwScale(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                >
                  {JWW_SCALE_OPTIONS.map((sc) => (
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
                onClick={() => setJwwDialogTarget(null)}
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
      )}

      {/* Modal: Single / Bulk Delete Confirmation */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4 text-xs shadow-2xl">
            <h2 className="font-bold text-base text-red-600 dark:text-red-400">
              {deleteConfirm.mode === "bulk"
                ? `選択図面の一括削除（${deleteConfirm.ids.length}件）`
                : "図面の削除確認"}
            </h2>
            <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
              {deleteConfirm.summary}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => setDeleteConfirm(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 disabled:opacity-50"
              >
                キャンセル
              </button>
              <button
                type="button"
                disabled={deleteBusy}
                onClick={handleConfirmDeleteExecute}
                className="rounded-lg bg-red-600 hover:bg-red-700 px-4 py-2 font-bold text-white disabled:opacity-50"
              >
                {deleteBusy ? "削除中..." : "削除を実行"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
