"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MemberHeader, type NavUserSummary } from "@/components/MemberHeader";
import { AdSlot } from "@/components/AdSlot";
import { useAppPreferences } from "@/components/AppPreferencesProvider";
import type { EffectiveQuotaSummary } from "@/lib/quota";
import type {
  CadDocument,
  NewDrawingInitialState,
  PaperSize,
  PrintConfig,
} from "@/lib/cad/types";
import { exportCadDocumentToPdf } from "@/lib/cad/pdf-print";

export interface ProjectMemberItem {
  userId: string;
  role: "EDITOR" | "VIEWER_COMMENTER";
  displayName: string;
  email: string;
}

export interface ProjectRow {
  id: string;
  name: string;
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
  title: string;
  drawingNumber: string;
  scale: string;
  paperSize: string;
  currentRevisionNo: number;
  dataSizeBytes: number;
  authorName: string;
  revisionCount: number;
  shareCount: number;
  openCommentCount: number;
  canEditCad: boolean;
  updatedAt: string;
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
  accessCount: number;
}

interface RevisionItem {
  id: string;
  revisionNo: number;
  comment: string;
  dataSizeBytes: number;
  authorName: string;
  createdAt: string;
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

export function ProjectsClient({ navUser }: { navUser: NavUserSummary }) {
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

  // Tree selection: null projectId + null folderId = "すべての図面"
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    null
  );
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [collapsedProjects, setCollapsedProjects] = useState<Set<string>>(
    new Set()
  );

  const [checkedDrawingIds, setCheckedDrawingIds] = useState<Set<string>>(
    new Set()
  );

  // HTML5 Drag & Drop state
  const [draggedIds, setDraggedIds] = useState<string[]>([]);
  const [dropHoverTarget, setDropHoverTarget] = useState<{
    key: string;
    mode: "move" | "copy";
  } | null>(null);

  // Project create / share / manage modals
  const [showCreateProjectModal, setShowCreateProjectModal] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [shareProjectModal, setShareProjectModal] = useState<ProjectRow | null>(
    null
  );
  const [shareRestrictEnabled, setShareRestrictEnabled] = useState(false);
  const [shareDraftMembers, setShareDraftMembers] = useState<
    Record<string, "EDITOR" | "VIEWER_COMMENTER" | "OFF">
  >({});

  // New Drawing Modal (Paper & Scale selectors abolished -> immediate 1:1 real-world mm canvas!)
  const [showNewDrawingModal, setShowNewDrawingModal] = useState(false);
  const [newTitle, setNewTitle] = useState("新規図面");
  const [newNumber, setNewNumber] = useState("D-001");
  const [newInitialState, setNewInitialState] =
    useState<NewDrawingInitialState>("framed");
  const [newTargetProjectId, setNewTargetProjectId] = useState<string>("");
  const [newTargetFolderId, setNewTargetFolderId] = useState<string>("");

  // JWW One-Time Output Dialog (pre-filled with user's /settings defaultOutputPaperSize & defaultOutputScale)
  const [jwwDialogTarget, setJwwDialogTarget] = useState<DrawingRow | null>(
    null
  );
  const [jwwPaperSize, setJwwPaperSize] = useState<PaperSize>("A3");
  const [jwwScale, setJwwScale] = useState<string>("1:100");

  // Rename Drawing Title & Drawing Number modal
  const [renameTarget, setRenameTarget] = useState<DrawingRow | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [renameNumber, setRenameNumber] = useState("");

  // Single / Bulk Delete Confirmation modal
  const [deleteConfirm, setDeleteConfirm] = useState<{
    mode: "single" | "bulk";
    ids: string[];
    summary: string;
  } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Copy modal (Project + Folder 3-tier support)
  const [copySource, setCopySource] = useState<DrawingRow | null>(null);
  const [copyTargetProjectId, setCopyTargetProjectId] = useState<string>("");
  const [copyTargetFolderId, setCopyTargetFolderId] = useState<string>("");
  const [copyTitle, setCopyTitle] = useState("");

  // QR share modal
  const [qrDrawing, setQrDrawing] = useState<DrawingRow | null>(null);
  const [qrLinks, setQrLinks] = useState<ShareLinkItem[]>([]);
  const [qrLabel, setQrLabel] = useState("");
  const [qrRevisionMode, setQrRevisionMode] = useState<"latest" | "pinned">(
    "latest"
  );
  const [qrPinnedRevNo, setQrPinnedRevNo] = useState<number>(1);
  const [qrPasscode, setQrPasscode] = useState("");
  const [qrExpireDays, setQrExpireDays] = useState("14");
  const [pdfBusyId, setPdfBusyId] = useState<string | null>(null);

  // Revision modal
  const [revDrawing, setRevDrawing] = useState<DrawingRow | null>(null);
  const [revisions, setRevisions] = useState<RevisionItem[]>([]);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const applyProjectsApiPayload = useCallback(
    (json: {
      hasCadAccess: boolean;
      workProjectId: string;
      userOutputDefaults?: { paperSize?: string; scale?: string };
      projects: ProjectRow[];
      folders: FolderRow[];
      drawings: DrawingRow[];
      tenantUsers: TenantUserOption[];
      quota: EffectiveQuotaSummary;
    }) => {
      setHasCadAccess(json.hasCadAccess);
      setWorkProjectId(json.workProjectId);
      setProjects(json.projects || []);
      setFolders(json.folders || []);
      setDrawings(json.drawings || []);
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
    const map = new Map<string, Array<FolderRow & { depth: number }>>();
    for (const proj of projects) {
      const pFolders = folders.filter((f) => f.projectId === proj.id);
      const list: Array<FolderRow & { depth: number }> = [];
      const visit = (parentId: string | null, depth: number) => {
        for (const f of pFolders.filter((x) => x.parentId === parentId)) {
          list.push({ ...f, depth });
          visit(f.id, depth + 1);
        }
      };
      visit(null, 0);
      map.set(proj.id, list);
    }
    return map;
  }, [projects, folders]);

  const activeSelectedProject = useMemo(() => {
    if (selectedProjectId) return projectMap.get(selectedProjectId) || null;
    if (selectedFolderId) {
      const f = folderMap.get(selectedFolderId);
      if (f) return projectMap.get(f.projectId) || null;
    }
    return null;
  }, [selectedProjectId, selectedFolderId, projectMap, folderMap]);

  const visibleDrawings = useMemo(() => {
    if (selectedFolderId) {
      return drawings.filter((d) => d.folderId === selectedFolderId);
    }
    if (selectedProjectId) {
      return drawings.filter((d) => d.projectId === selectedProjectId);
    }
    return drawings;
  }, [drawings, selectedProjectId, selectedFolderId]);

  const editableProjects = useMemo(
    () => projects.filter((p) => p.canEditCad),
    [projects]
  );

  // ---- Project CRUD & Sharing ----
  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newProjectName.trim();
    if (!trimmed) return;
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: trimmed }),
    });
    const out = (await res.json()) as {
      ok?: boolean;
      project?: { id: string; name: string };
      error?: string;
    };
    if (!res.ok || !out.project) {
      setStatusMsg(out.error || "プロジェクトの作成に失敗しました");
      return;
    }
    setNewProjectName("");
    setShowCreateProjectModal(false);
    setSelectedProjectId(out.project.id);
    setSelectedFolderId(null);
    setStatusMsg(`プロジェクト「${out.project.name}」を作成しました。`);
    await loadProjects();
  };

  const handleRenameProject = async (proj: ProjectRow) => {
    if (proj.isDefaultWork || proj.isExternallyManaged) return;
    const nextName = window.prompt("プロジェクト名を変更", proj.name);
    if (!nextName?.trim() || nextName.trim() === proj.name) return;
    const res = await fetch(`/api/projects/${proj.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: nextName.trim() }),
    });
    const out = (await res.json()) as { error?: string };
    if (!res.ok) {
      setStatusMsg(out.error || "プロジェクト名の変更に失敗しました");
      return;
    }
    setStatusMsg(`プロジェクト名を「${nextName.trim()}」へ変更しました。`);
    await loadProjects();
  };

  const handleDeleteProject = async (proj: ProjectRow) => {
    if (proj.isDefaultWork || proj.isExternallyManaged) return;
    if (
      !window.confirm(
        `プロジェクト「${proj.name}」を削除しますか？（配下に残っている図面は既定の「work」プロジェクトへ退避されます）`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/projects/${proj.id}`, { method: "DELETE" });
    const out = (await res.json()) as { error?: string };
    if (!res.ok) {
      setStatusMsg(out.error || "プロジェクトの削除に失敗しました");
      return;
    }
    if (selectedProjectId === proj.id) {
      setSelectedProjectId(workProjectId || null);
      setSelectedFolderId(null);
    }
    setStatusMsg(
      `プロジェクト「${proj.name}」を削除しました（残存図面は work へ移動）。`
    );
    await loadProjects();
  };

  const openShareModal = (proj: ProjectRow) => {
    setShareProjectModal(proj);
    const hasExplicitList = proj.members.length > 0;
    setShareRestrictEnabled(hasExplicitList);
    const map: Record<string, "EDITOR" | "VIEWER_COMMENTER" | "OFF"> = {};
    for (const u of tenantUsers) {
      const existing = proj.members.find((m) => m.userId === u.id);
      if (existing) {
        map[u.id] = existing.role;
      } else {
        map[u.id] = hasExplicitList ? "OFF" : "EDITOR";
      }
    }
    setShareDraftMembers(map);
  };

  const handleSaveProjectMembers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shareProjectModal || shareProjectModal.isExternallyManaged) return;
    const membersPayload = shareRestrictEnabled
      ? Object.entries(shareDraftMembers)
          .filter(([, role]) => role !== "OFF")
          .map(([userId, role]) => ({
            userId,
            role: role as "EDITOR" | "VIEWER_COMMENTER",
          }))
      : [];
    const res = await fetch(`/api/projects/${shareProjectModal.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ members: membersPayload }),
    });
    const out = (await res.json()) as { error?: string };
    if (!res.ok) {
      setStatusMsg(out.error || "共有設定の更新に失敗しました");
      return;
    }
    setShareProjectModal(null);
    setStatusMsg("プロジェクトの共有メンバーと権限を更新しました。");
    await loadProjects();
  };

  // ---- Folder CRUD ----
  const handleCreateFolder = async (explicitProjectId?: string) => {
    const targetPid =
      explicitProjectId ||
      activeSelectedProject?.id ||
      workProjectId ||
      projects[0]?.id;
    if (!targetPid) return;
    const parentId =
      !explicitProjectId &&
      selectedFolderId &&
      folderMap.get(selectedFolderId)?.projectId === targetPid
        ? selectedFolderId
        : null;

    const name = window.prompt(
      "新規フォルダ名を入力してください",
      "新規フォルダ"
    );
    if (!name?.trim()) return;
    const res = await fetch("/api/folders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: name.trim(),
        projectId: targetPid,
        parentId,
      }),
    });
    const out = (await res.json()) as { error?: string };
    if (res.ok) {
      setStatusMsg("フォルダを作成しました。");
      await loadProjects();
    } else {
      setStatusMsg(out.error || "フォルダ作成に失敗しました");
    }
  };

  const handleRenameFolder = async (folder: FolderRow) => {
    const name = window.prompt("フォルダ名を変更", folder.name);
    if (!name?.trim()) return;
    const res = await fetch(`/api/folders/${folder.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim() }),
    });
    if (res.ok) {
      setStatusMsg("フォルダ名を変更しました。");
      await loadProjects();
    }
  };

  const handleMoveFolderUp = async (folder: FolderRow) => {
    const res = await fetch(`/api/folders/${folder.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ parentId: null }),
    });
    if (res.ok) {
      setStatusMsg("フォルダをプロジェクト直下へ移動しました。");
      await loadProjects();
    }
  };

  const handleDeleteFolder = async (folder: FolderRow) => {
    if (
      !window.confirm(
        `フォルダ「${folder.name}」を削除しますか？（配下の図面は親階層へ移動します）`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/folders/${folder.id}`, { method: "DELETE" });
    if (res.ok) {
      if (selectedFolderId === folder.id) setSelectedFolderId(null);
      setStatusMsg("フォルダを削除しました。");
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

  // ---- New Drawing (1:1 Real-World mm, defaults to work project if unspecified) ----
  const openNewDrawingModalWithAutoMeta = () => {
    const usedTitles = new Set(drawings.map((d) => d.title.trim()));
    const usedNumbers = new Set(
      drawings.map((d) => d.drawingNumber.trim().toUpperCase())
    );

    let suggestedTitle = "新規図面";
    if (usedTitles.has(suggestedTitle)) {
      for (let n = 1; n < 100000; n++) {
        const candidate = `新規図面 ${n}`;
        if (!usedTitles.has(candidate)) {
          suggestedTitle = candidate;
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

    setNewTitle(suggestedTitle);
    setNewNumber(suggestedNumber);
    setNewTargetProjectId(defaultPid);
    setNewTargetFolderId(defaultFid);
    setShowNewDrawingModal(true);
  };

  const handleCreateDrawing = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/drawings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: newTitle.trim(),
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

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    const targetPid =
      (activeSelectedProject?.canEditCad ? activeSelectedProject.id : null) ||
      workProjectId;
    if (targetPid) fd.append("projectId", targetPid);
    if (
      selectedFolderId &&
      folderMap.get(selectedFolderId)?.projectId === targetPid
    ) {
      fd.append("folderId", selectedFolderId);
    }

    const res = await fetch("/api/drawings/import", {
      method: "POST",
      body: fd,
    });
    const out = (await res.json()) as {
      ok?: boolean;
      drawingId?: string;
      importedEntities?: number;
      error?: string;
    };
    e.target.value = "";
    if (!res.ok) {
      setStatusMsg(out.error || "インポートに失敗しました");
      return;
    }
    setStatusMsg(
      `「${file.name}」を読み込みました（要素数: ${out.importedEntities}件）。`
    );
    await loadProjects();
  };

  const handleExecuteCopy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!copySource) return;
    const res = await fetch(`/api/drawings/${copySource.id}/copy`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetProjectId: copyTargetProjectId || workProjectId || null,
        targetFolderId: copyTargetFolderId || null,
        newTitle: copyTitle,
      }),
    });
    const out = (await res.json()) as { error?: string };
    if (!res.ok) {
      setStatusMsg(out.error || "複製に失敗しました");
      return;
    }
    setCopySource(null);
    setStatusMsg("図面を複製しました。");
    await loadProjects();
  };

  const openRenameModal = (d: DrawingRow) => {
    setRenameTarget(d);
    setRenameTitle(d.title);
    setRenameNumber(d.drawingNumber === "-" ? "" : d.drawingNumber);
  };

  const handleExecuteRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget) return;
    if (!renameTitle.trim()) {
      setStatusMsg("図面名称を入力してください");
      return;
    }
    const res = await fetch(`/api/drawings/${renameTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: renameTitle.trim(),
        drawingNumber: renameNumber.trim() || "-",
      }),
    });
    const out = (await res.json()) as { error?: string };
    if (!res.ok) {
      setStatusMsg(out.error || "名称変更に失敗しました");
      return;
    }
    setRenameTarget(null);
    setStatusMsg("図面名称および図面番号を更新しました（図面枠へ自動反映）。");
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
          throw new Error("図面の削除に失敗しました");
        }
        setCheckedDrawingIds((prev) => {
          const next = new Set(prev);
          next.delete(targetId);
          return next;
        });
        setStatusMsg("図面を削除し、利用クォータを更新しました。");
      } else {
        const res = await fetch("/api/drawings/bulk-delete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ drawingIds: deleteConfirm.ids }),
        });
        const out = (await res.json()) as {
          deletedCount?: number;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(out.error || "一括削除に失敗しました");
        }
        setCheckedDrawingIds(new Set());
        setStatusMsg(
          `選択した${out.deletedCount ?? deleteConfirm.ids.length}件の図面を一括削除し、利用クォータを更新しました。`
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

  const openQrModal = async (d: DrawingRow) => {
    setQrDrawing(d);
    setQrRevisionMode("latest");
    setQrPinnedRevNo(d.currentRevisionNo);
    setQrLabel(`${d.title} 現場閲覧QR`);
    setQrPasscode("");
    const res = await fetch(`/api/drawings/${d.id}/share`);
    if (res.ok) {
      const json = (await res.json()) as { links: ShareLinkItem[] };
      setQrLinks(json.links);
    }
  };

  const handleIssueQrLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrDrawing) return;
    const res = await fetch(`/api/drawings/${qrDrawing.id}/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        label: qrLabel,
        revisionMode: qrRevisionMode,
        pinnedRevisionNo: qrRevisionMode === "pinned" ? qrPinnedRevNo : null,
        passcode: qrPasscode || undefined,
        expiresInDays: qrExpireDays ? Number(qrExpireDays) : null,
      }),
    });
    if (res.ok) {
      const json = (await res.json()) as { link: ShareLinkItem };
      setQrLinks((prev) => [json.link, ...prev]);
      setQrPasscode("");
      await loadProjects();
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

  const handleDownloadPinnedQrPdf = async (
    d: DrawingRow,
    existingLink?: ShareLinkItem
  ) => {
    setPdfBusyId(d.id);
    setStatusMsg(null);
    try {
      const detailRes = await fetch(`/api/drawings/${d.id}`);
      if (!detailRes.ok) throw new Error("図面データの取得に失敗しました");
      const detailJson = (await detailRes.json()) as {
        drawing: {
          title: string;
          drawingNumber: string;
          scale: string;
          paperSize: PaperSize;
          currentRevisionNo: number;
          cadData: CadDocument;
        };
      };
      const cadDoc = detailJson.drawing.cadData;
      const targetRev =
        existingLink?.pinnedRevisionNo ?? detailJson.drawing.currentRevisionNo;

      let shareUrl = existingLink?.url || "";
      if (!shareUrl) {
        const shareListRes = await fetch(`/api/drawings/${d.id}/share`);
        if (shareListRes.ok) {
          const sl = (await shareListRes.json()) as { links: ShareLinkItem[] };
          const found = sl.links.find(
            (l) =>
              l.isActive &&
              !l.hasPasscode &&
              l.pinnedRevisionNo === targetRev
          );
          if (found) {
            shareUrl = found.url;
          }
        }
        if (!shareUrl && d.canEditCad) {
          const createRes = await fetch(`/api/drawings/${d.id}/share`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              label: `${d.title} (Rev.${targetRev} 版固定PDF証跡QR)`,
              revisionMode: "pinned",
              pinnedRevisionNo: targetRev,
              expiresInDays: 0,
            }),
          });
          if (createRes.ok) {
            const createdJson = (await createRes.json()) as {
              link: ShareLinkItem;
            };
            shareUrl = createdJson.link.url;
            if (qrDrawing?.id === d.id) {
              setQrLinks((prev) => [createdJson.link, ...prev]);
            }
          }
        }
      }

      const printCfg: PrintConfig = cadDoc.printConfig || {
        paperSize: userOutputDefaults.paperSize || "A3",
        orientation: "landscape",
        scaleMode: "fit",
        scale: userOutputDefaults.scale || "1:100",
        includeTitleFrame: true,
        includeQrCode: true,
      };

      const badgeLabel =
        existingLink && existingLink.pinnedRevisionNo === null
          ? `QR:最新版追従`
          : `QR:Rev.${targetRev}版固定`;

      await exportCadDocumentToPdf({
        doc: cadDoc,
        printConfig: {
          ...printCfg,
          orientation: "landscape",
          includeTitleFrame: true,
          includeQrCode: Boolean(shareUrl),
        },
        shareUrl: shareUrl || null,
        qrBadgeLabel: badgeLabel,
        fileName: `${d.drawingNumber}_${d.title}_Rev${targetRev}_固定版.pdf`,
      });
      setStatusMsg(
        `QR埋め込み済み版固定PDF（Rev.${targetRev}）をダウンロードしました。`
      );
      await loadProjects();
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? err.message : "PDF出力中にエラーが発生しました"
      );
    } finally {
      setPdfBusyId(null);
    }
  };

  const openRevisionModal = async (d: DrawingRow) => {
    setRevDrawing(d);
    const res = await fetch(`/api/drawings/${d.id}/revisions`);
    if (res.ok) {
      const json = (await res.json()) as { revisions: RevisionItem[] };
      setRevisions(json.revisions);
    }
  };

  const handleRestoreRevision = async (revNo: number) => {
    if (!revDrawing) return;
    const res = await fetch(`/api/drawings/${revDrawing.id}/revisions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revisionNo: revNo }),
    });
    if (res.ok) {
      setStatusMsg(`第${revNo}版の内容を最新リビジョンとして復元しました。`);
      await openRevisionModal(revDrawing);
      await loadProjects();
    }
  };

  const canCreateInCurrentContext =
    hasCadAccess &&
    (activeSelectedProject ? activeSelectedProject.canEditCad : editableProjects.length > 0);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <MemberHeader user={navUser} activeRoute="projects" />

      <main className="mx-auto max-w-7xl px-4 py-5 space-y-4">
        {/* Top Bar & Quota Meter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold">{t("projects.title")}</h1>
            {quota && (
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t("projects.quotaLabel")}: 図面{" "}
                <b>{quota.tenantUsedDrawings}</b> /{" "}
                {quota.userEffectiveMaxDrawings.toLocaleString()}枚 | DB容量{" "}
                <b>{(quota.tenantUsedDbBytes / (1024 * 1024)).toFixed(2)}</b> /{" "}
                {Math.round(
                  quota.userEffectiveMaxDbBytes / (1024 * 1024)
                ).toLocaleString()}
                MB | 出力既定:{" "}
                <b>
                  {userOutputDefaults.paperSize} / {userOutputDefaults.scale}
                </b>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Link
              href="/manual"
              className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              ? {t("nav.manual")}
            </Link>
            {hasCadAccess ? (
              <>
                <button
                  type="button"
                  onClick={() => setShowCreateProjectModal(true)}
                  className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  + プロジェクト
                </button>
                <button
                  type="button"
                  disabled={!canCreateInCurrentContext}
                  onClick={() => handleCreateFolder()}
                  className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  + {t("projects.newFolder")}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".dxf,.jww"
                  className="hidden"
                  onChange={handleImportFile}
                />
                <button
                  type="button"
                  disabled={!canCreateInCurrentContext}
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  {t("projects.importCad")}
                </button>
                <button
                  type="button"
                  onClick={() => handleExportZip(false)}
                  className="rounded-md border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100"
                >
                  {t("projects.exportZip")} (JWW+DXF)
                </button>
                {checkedDrawingIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const ids = Array.from(checkedDrawingIds);
                      setDeleteConfirm({
                        mode: "bulk",
                        ids,
                        summary: `選択中の図面 ${ids.length} 件（および関連するリビジョン履歴・コメント・共有QRリンク）を一括削除します。この操作は元に戻せません。`,
                      });
                    }}
                    className="rounded-md border border-red-400 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-3 py-1.5 text-xs font-bold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/60"
                  >
                    選択図面を削除（{checkedDrawingIds.size}件）
                  </button>
                )}
                <button
                  type="button"
                  onClick={openNewDrawingModalWithAutoMeta}
                  className="rounded-md bg-blue-600 hover:bg-blue-700 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs"
                >
                  + {t("projects.newDrawing")}
                </button>
              </>
            ) : (
              <span className="rounded-md bg-slate-200 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium">
                閲覧とコメントモード（CAD編集対象外ロール）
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
        <div className="grid lg:grid-cols-12 gap-4">
          {/* Left Pane: 3-Tier Project -> Folder Tree with Drag & Drop Dropzones */}
          <aside className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                プロジェクト / フォルダ
              </span>
              {(selectedProjectId || selectedFolderId) && (
                <button
                  type="button"
                  onClick={() => handleExportZip(true)}
                  className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
                >
                  一括ZIP
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectedProjectId(null);
                setSelectedFolderId(null);
              }}
              className={`w-full text-left rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                selectedProjectId === null && selectedFolderId === null
                  ? "bg-blue-600 text-white"
                  : "hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              {t("projects.allDrawings")} ({drawings.length})
            </button>

            <div className="text-[10px] text-slate-400 px-1">
              図面行をD&amp;Dで移動（Ctrl/Alt+D&amp;Dで複製）
            </div>

            <div className="space-y-1.5">
              {projects.map((proj) => {
                const projKey = `proj:${proj.id}`;
                const projFolders = foldersByProject.get(proj.id) || [];
                const projDrawingCount = drawings.filter(
                  (d) => d.projectId === proj.id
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
                    {/* Project Node (also D&D target for placing directly under Project root) */}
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
                          `プロジェクト: ${proj.name}`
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
                          className="text-[10px] px-0.5 opacity-75 hover:opacity-100"
                          title={isCollapsed ? "展開" : "折りたたむ"}
                        >
                          {isCollapsed ? "▸" : "▾"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedProjectId(proj.id);
                            setSelectedFolderId(null);
                          }}
                          className="flex-1 min-w-0 text-left flex items-center gap-1 text-xs font-bold truncate"
                        >
                          <span className="truncate">
                            {proj.isDefaultWork ? "🗂️ work" : `🏗️ ${proj.name}`}
                          </span>
                          {proj.isDefaultWork && (
                            <span
                              className={`shrink-0 rounded px-1 py-0.2 text-[9px] font-semibold ${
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
                              className={`shrink-0 rounded px-1 py-0.2 text-[9px] font-semibold ${
                                isProjSelected
                                  ? "bg-amber-300 text-slate-900"
                                  : "bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300"
                              }`}
                            >
                              外部同期
                            </span>
                          )}
                          <span className="text-[10px] font-normal opacity-75 shrink-0">
                            ({projDrawingCount})
                          </span>
                        </button>
                      </div>

                      {hoverState ? (
                        <span className="text-[10px] font-bold px-1 rounded bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300">
                          {hoverState.mode === "copy" ? "+複製" : "移動"}
                        </span>
                      ) : (
                        <div className="hidden group-hover:flex items-center gap-0.5 text-[10px] shrink-0">
                          {proj.canEditCad && (
                            <button
                              type="button"
                              onClick={() => void handleCreateFolder(proj.id)}
                              className="rounded px-1 py-0.5 bg-slate-200/90 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-300"
                              title="このプロジェクト内にフォルダ追加"
                            >
                              +フォルダ
                            </button>
                          )}
                          {!proj.isDefaultWork && (
                            <button
                              type="button"
                              onClick={() => openShareModal(proj)}
                              className="rounded px-1 py-0.5 bg-slate-200/90 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-300"
                              title={
                                proj.isExternallyManaged
                                  ? "外部同期メンバーを確認"
                                  : "共有メンバーと権限設定"
                              }
                            >
                              共有
                            </button>
                          )}
                          {!proj.isDefaultWork &&
                            !proj.isExternallyManaged &&
                            proj.canManageProject && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleRenameProject(proj)}
                                  className="rounded px-1 py-0.5 bg-slate-200/90 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-300"
                                >
                                  名変
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteProject(proj)}
                                  className="rounded px-1 py-0.5 bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
                                >
                                  削除
                                </button>
                              </>
                            )}
                        </div>
                      )}
                    </div>

                    {/* Nested Folders inside Project */}
                    {!isCollapsed && projFolders.length > 0 && (
                      <div className="space-y-0.5 pt-0.5 pl-3">
                        {projFolders.map((folder) => {
                          const folderKey = `folder:${folder.id}`;
                          const fHover =
                            dropHoverTarget?.key === folderKey
                              ? dropHoverTarget
                              : null;
                          const isFolderSelected =
                            selectedFolderId === folder.id;

                          return (
                            <div
                              key={folder.id}
                              data-drop-folder-id={folder.id}
                              style={{ paddingLeft: `${folder.depth * 10}px` }}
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
                                }}
                                className="flex-1 truncate text-left py-0.5 text-xs font-medium"
                              >
                                📁 {folder.name}
                              </button>
                              {fHover ? (
                                <span className="text-[10px] font-bold px-1 rounded bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300">
                                  {fHover.mode === "copy" ? "+複製" : "移動"}
                                </span>
                              ) : (
                                proj.canEditCad && (
                                  <div className="hidden group-hover:flex items-center gap-0.5 text-[10px]">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleRenameFolder(folder)
                                      }
                                      className="rounded px-1 py-0.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200"
                                    >
                                      名変
                                    </button>
                                    {folder.parentId && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleMoveFolderUp(folder)
                                        }
                                        className="rounded px-1 py-0.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200"
                                      >
                                        上へ
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleDeleteFolder(folder)
                                      }
                                      className="rounded px-1 py-0.5 bg-red-50 text-red-600 dark:bg-red-950 dark:text-red-300"
                                    >
                                      削除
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

          {/* Right Pane: Selected Project Status Banner + High-Density Drawing Table */}
          <section className="lg:col-span-9 space-y-2.5">
            {activeSelectedProject?.isExternallyManaged && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/40 px-3.5 py-2 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <b>外部連携により同期管理されています</b> —
                  プロジェクト名・参加メンバー・権限（編集可 / 閲覧＋コメント可）は社内ポータル側の正本から自動反映され、FitCAD側での手動変更はロックされています。
                </div>
                <button
                  type="button"
                  onClick={() => openShareModal(activeSelectedProject)}
                  className="rounded border border-amber-400 dark:border-amber-700 px-2.5 py-1 text-[11px] font-bold hover:bg-amber-100 dark:hover:bg-amber-900/50"
                >
                  同期メンバーを確認
                </button>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              {visibleDrawings.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  この階層には図面がありません。「新規図面作成」または「JWW/DXF読込」、あるいは左ツリーへのドラッグ＆ドロップで図面を配置できます。
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold text-slate-500">
                        <th className="w-8 py-2 pl-3 pr-1">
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
                        <th className="py-2 px-2 whitespace-nowrap">図面番号</th>
                        <th className="py-2 px-2">図面名称 / 格納先</th>
                        <th className="py-2 px-2 whitespace-nowrap">最新Rev</th>
                        <th className="py-2 px-2 whitespace-nowrap">更新日</th>
                        <th className="py-2 pr-3 pl-2 text-right whitespace-nowrap">
                          操作
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {visibleDrawings.map((d) => {
                        const proj = projectMap.get(d.projectId);
                        const folder = d.folderId
                          ? folderMap.get(d.folderId)
                          : null;
                        const isDragging = draggedIds.includes(d.id);

                        return (
                          <tr
                            key={d.id}
                            data-drawing-id={d.id}
                            draggable={hasCadAccess}
                            onDragStart={(e) => handleDrawingDragStart(e, d)}
                            onDragEnd={handleDrawingDragEnd}
                            className={`hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition ${
                              isDragging ? "opacity-45" : ""
                            } ${hasCadAccess ? "cursor-grab active:cursor-grabbing" : ""}`}
                          >
                            <td className="py-1.5 pl-3 pr-1 align-middle">
                              <input
                                type="checkbox"
                                checked={checkedDrawingIds.has(d.id)}
                                onChange={(e) => {
                                  const next = new Set(checkedDrawingIds);
                                  if (e.target.checked) next.add(d.id);
                                  else next.delete(d.id);
                                  setCheckedDrawingIds(next);
                                }}
                                className="h-3.5 w-3.5 rounded border-slate-300"
                              />
                            </td>
                            <td className="py-1.5 px-2 align-middle whitespace-nowrap">
                              <span className="rounded bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 px-1.5 py-0.5 font-mono text-[11px] font-bold">
                                {d.drawingNumber}
                              </span>
                            </td>
                            <td className="py-1.5 px-2 align-middle max-w-[280px]">
                              <div className="flex items-center gap-1.5 truncate">
                                <span className="font-bold truncate">
                                  {d.title}
                                </span>
                                {d.openCommentCount > 0 && (
                                  <span
                                    title={`未解決ピンコメント ${d.openCommentCount}件`}
                                    className="rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 px-1.5 py-0.2 text-[10px] font-bold shrink-0"
                                  >
                                    💬{d.openCommentCount}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">
                                {proj?.name || "work"}
                                {folder ? ` / ${folder.name}` : ""}
                              </div>
                            </td>
                            <td className="py-1.5 px-2 align-middle whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => void openRevisionModal(d)}
                                className="rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 px-1.5 py-0.5 text-[11px] font-semibold"
                                title="版履歴を表示"
                              >
                                Rev.{d.currentRevisionNo}
                              </button>
                            </td>
                            <td className="py-1.5 px-2 align-middle whitespace-nowrap text-[11px] text-slate-500 font-mono">
                              {new Date(d.updatedAt).toLocaleDateString("ja-JP")}
                            </td>
                            <td className="py-1.5 pr-3 pl-2 align-middle">
                              <div className="flex items-center justify-end gap-1 whitespace-nowrap">
                                <Link
                                  href={`/editor/${d.id}`}
                                  className="rounded bg-blue-600 hover:bg-blue-700 px-2.5 py-1 text-[11px] font-bold text-white"
                                >
                                  {d.canEditCad ? "開く" : "閲覧"}
                                </Link>
                                {d.canEditCad && (
                                  <button
                                    type="button"
                                    onClick={() => openRenameModal(d)}
                                    className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                                    title="図面名称および図面番号を変更"
                                  >
                                    名称変更
                                  </button>
                                )}
                                {hasCadAccess && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCopySource(d);
                                      setCopyTargetProjectId(
                                        d.projectId || workProjectId
                                      );
                                      setCopyTargetFolderId(d.folderId || "");
                                      setCopyTitle(`${d.title} (コピー)`);
                                    }}
                                    className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                                  >
                                    コピー
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => void openQrModal(d)}
                                  className="rounded border border-emerald-400 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 px-2 py-1 text-[11px] font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950"
                                >
                                  QR
                                </button>
                                <button
                                  type="button"
                                  disabled={pdfBusyId === d.id}
                                  onClick={() =>
                                    void handleDownloadPinnedQrPdf(d)
                                  }
                                  className="rounded border border-amber-400 dark:border-amber-700 text-amber-800 dark:text-amber-300 px-2 py-1 text-[11px] font-semibold hover:bg-amber-50 dark:hover:bg-amber-950 disabled:opacity-40"
                                  title="QRコード埋め込み済みの版固定PDFを出力"
                                >
                                  {pdfBusyId === d.id
                                    ? "生成中..."
                                    : "版固定PDF"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openJwwOutputModal(d)}
                                  className="rounded border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-[11px] font-mono hover:bg-slate-100 dark:hover:bg-slate-800"
                                  title="出力時の用紙サイズと縮尺を指定してJWW形式ダウンロード"
                                >
                                  JWW
                                </button>
                                <a
                                  href={`/api/drawings/${d.id}/export?format=dxf`}
                                  className="rounded border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-[11px] font-mono hover:bg-slate-100 dark:hover:bg-slate-800"
                                  title="DXF形式ダウンロード"
                                >
                                  DXF
                                </a>
                                {d.canEditCad && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDeleteConfirm({
                                        mode: "single",
                                        ids: [d.id],
                                        summary: `図面「${d.title}」（図面番号: ${d.drawingNumber || "-"}）および関連するリビジョン履歴・コメント・共有QRリンクを削除します。この操作は元に戻せません。`,
                                      })
                                    }
                                    className="rounded border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 px-2 py-1 text-[11px] font-semibold hover:bg-red-50 dark:hover:bg-red-950/60"
                                    title="この図面を削除"
                                  >
                                    削除
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </div>

        <AdSlot placement="projects-bottom" planType={navUser.planType} />
      </main>

      {/* Modal: Create New Project */}
      {showCreateProjectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleCreateProject}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 text-xs shadow-2xl"
          >
            <div>
              <h2 className="font-bold text-base">新規プロジェクトの作成</h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                工事案件ごとに「プロジェクト ＞ フォルダ ＞ 図面」の3階層で整理できます（未指定の作業図面は work に格納されます）。
              </p>
            </div>
            <div>
              <label className="block mb-1 font-medium">プロジェクト名</label>
              <input
                type="text"
                required
                placeholder="例: 大井町駅前RCマンション新築工事"
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateProjectModal(false)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2"
              >
                キャンセル
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 font-bold text-white"
              >
                プロジェクトを作成
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Project Member Sharing / External Sync Read-Only View */}
      {shareProjectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveProjectMembers}
            className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 text-xs shadow-2xl"
          >
            <div>
              <h2 className="font-bold text-base">
                プロジェクト共有設定 — {shareProjectModal.name}
              </h2>
              {shareProjectModal.isExternallyManaged ? (
                <div className="mt-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 p-2.5 text-[11px] text-amber-900 dark:text-amber-200">
                  <b>外部連携により同期管理されています</b> —
                  社内ポータル側が正本のため、メンバーと権限は読み取り専用です。
                </div>
              ) : (
                <p className="text-[11px] text-slate-500 mt-0.5">
                  参加メンバーごとに「編集可」または「閲覧＋コメント可」を設定できます。
                </p>
              )}
            </div>

            {!shareProjectModal.isExternallyManaged && (
              <label className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 bg-slate-50 dark:bg-slate-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={shareRestrictEnabled}
                  onChange={(e) => setShareRestrictEnabled(e.target.checked)}
                />
                <span className="font-semibold">
                  参加メンバーと権限を個別に指定する（OFFの場合はワークスペース全員に開放）
                </span>
              </label>
            )}

            <div className="space-y-2">
              {tenantUsers.map((u) => {
                const currentRole = shareDraftMembers[u.id] || "OFF";
                return (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">
                        {u.displayName}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {u.email}
                      </div>
                    </div>
                    {shareProjectModal.isExternallyManaged ? (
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
                        value={shareRestrictEnabled ? currentRole : "EDITOR"}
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
                        <option value="VIEWER_COMMENTER">閲覧＋コメント可</option>
                        <option value="OFF">アクセスなし</option>
                      </select>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShareProjectModal(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2"
              >
                閉じる
              </button>
              {!shareProjectModal.isExternallyManaged &&
                shareProjectModal.canManageProject && (
                  <button
                    type="submit"
                    className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 font-bold text-white"
                  >
                    共有設定を保存
                  </button>
                )}
            </div>
          </form>
        </div>
      )}

      {/* Modal: New Drawing (Paper & Scale removed -> 1:1 real-world mm canvas immediate start) */}
      {showNewDrawingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleCreateDrawing}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl"
          >
            <div>
              <h2 className="font-bold text-lg">新規2D図面の作成（1:1実寸）</h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                実寸座標（1:1 mm）キャンバスで即座に描き始められます。用紙サイズと縮尺は出力時（印刷PDF・JWW形式ダウンロード）にいつでも指定できます。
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
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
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
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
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
                        {p.isDefaultWork ? "work（作業用既定）" : p.name}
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
                          {"　".repeat(f.depth)}📁 {f.name}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block mb-1 font-medium">図面名称</label>
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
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

      {/* Modal: JWW One-Time Output Paper & Scale Dialog */}
      {jwwDialogTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleConfirmJwwDownload}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 text-xs shadow-2xl"
          >
            <div>
              <h2 className="font-bold text-base">
                JWW形式ダウンロード設定 — [{jwwDialogTarget.drawingNumber}]{" "}
                {jwwDialogTarget.title}
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                個人設定の既定値（{userOutputDefaults.paperSize} /{" "}
                {userOutputDefaults.scale}）を初期表示しています。このダウンロード限りで用紙サイズと縮尺を変更して出力できます。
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

      {/* Modal: Rename Drawing Title & Drawing Number */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleExecuteRename}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 text-xs shadow-2xl"
          >
            <div>
              <h2 className="font-bold text-base">図面名称と図面番号の変更</h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                変更内容はキャンバス・印刷・PDF・JWW形式/DXF形式出力の下端表題欄へ即座に連動反映されます。
              </p>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block mb-1 font-medium">図面名称</label>
                <input
                  type="text"
                  required
                  value={renameTitle}
                  onChange={(e) => setRenameTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">
                  図面番号（空欄の場合は「-」）
                </label>
                <input
                  type="text"
                  placeholder="例: D-001（空欄で未設定 - ）"
                  value={renameNumber}
                  onChange={(e) => setRenameNumber(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2"
              >
                キャンセル
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 font-bold text-white"
              >
                変更を保存
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Single / Bulk Delete Confirmation */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 text-xs shadow-2xl">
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

      {/* Modal: Copy Drawing (Across Projects & Folders) */}
      {copySource && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleExecuteCopy}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 text-xs shadow-2xl"
          >
            <h2 className="font-bold text-base">
              図面の複製（別プロジェクト / 別フォルダ対応）
            </h2>
            <div>
              <label className="block mb-1 font-medium">複製後の図面名</label>
              <input
                type="text"
                required
                value={copyTitle}
                onChange={(e) => setCopyTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block mb-1 font-medium">
                コピー先プロジェクト
              </label>
              <select
                value={copyTargetProjectId}
                onChange={(e) => {
                  setCopyTargetProjectId(e.target.value);
                  setCopyTargetFolderId("");
                }}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              >
                {editableProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.isDefaultWork ? "work（作業用既定）" : p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block mb-1 font-medium">コピー先フォルダ</label>
              <select
                value={copyTargetFolderId}
                onChange={(e) => setCopyTargetFolderId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              >
                <option value="">（プロジェクト直下）</option>
                {(foldersByProject.get(copyTargetProjectId) || []).map((f) => (
                  <option key={f.id} value={f.id}>
                    {"　".repeat(f.depth)}📁 {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCopySource(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2"
              >
                キャンセル
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 font-bold text-white"
              >
                コピーを実行
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: QR Share */}
      {qrDrawing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-base">
                  QR図面共有と版固定PDF出力 — [{qrDrawing.drawingNumber}]{" "}
                  {qrDrawing.title}
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  「最新版に自動追従」または「この版（Rev.
                  {qrDrawing.currentRevisionNo}）で固定」を選んでQRを発行できます。
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pdfBusyId === qrDrawing.id}
                  onClick={() => void handleDownloadPinnedQrPdf(qrDrawing)}
                  className="rounded-lg bg-amber-600 hover:bg-amber-700 px-3 py-1.5 font-bold text-white disabled:opacity-50"
                >
                  {pdfBusyId === qrDrawing.id
                    ? "PDF生成中..."
                    : `QR埋込済 版固定PDFをダウンロード (Rev.${qrDrawing.currentRevisionNo})`}
                </button>
                <button
                  type="button"
                  onClick={() => setQrDrawing(null)}
                  className="rounded-lg px-2.5 py-1.5 border border-slate-300 dark:border-slate-700"
                >
                  閉じる
                </button>
              </div>
            </div>

            {qrDrawing.canEditCad && (
              <form
                onSubmit={handleIssueQrLink}
                className="space-y-3 rounded-xl bg-slate-50 dark:bg-slate-950 p-4 border border-slate-200 dark:border-slate-800"
              >
                <div className="grid sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setQrRevisionMode("latest")}
                    className={`rounded-lg border p-2.5 text-left ${
                      qrRevisionMode === "latest"
                        ? "border-blue-600 bg-blue-50 dark:bg-blue-950/60 font-bold"
                        : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    }`}
                  >
                    <div>最新版に自動追従</div>
                    <div className="text-[10px] text-slate-500 font-normal mt-0.5">
                      図面が版更新されても同一QRで常に最新Revを表示
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQrRevisionMode("pinned");
                      setQrPinnedRevNo(qrDrawing.currentRevisionNo);
                    }}
                    className={`rounded-lg border p-2.5 text-left ${
                      qrRevisionMode === "pinned"
                        ? "border-amber-600 bg-amber-50 dark:bg-amber-950/60 font-bold"
                        : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    }`}
                  >
                    <div>
                      この版（Rev.{qrDrawing.currentRevisionNo}）で固定
                    </div>
                    <div className="text-[10px] text-slate-500 font-normal mt-0.5">
                      承認時や配布証跡として特定のRev内容に固定して表示
                    </div>
                  </button>
                </div>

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
                    QRコード新規発行
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2.5">
              {qrLinks.map((link) => (
                <div
                  key={link.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={link.qrDataUrl}
                      alt="QR Code"
                      className="h-20 w-20 rounded border border-slate-200 bg-white p-1"
                    />
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-sm">{link.label}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            link.pinnedRevisionNo !== null
                              ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                              : "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300"
                          }`}
                        >
                          {link.pinnedRevisionNo !== null
                            ? `Rev.${link.pinnedRevisionNo} 版固定`
                            : "最新版追従"}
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
                        パスコード: {link.hasPasscode ? "あり" : "なし"} | 閲覧数:{" "}
                        {link.accessCount}回 | 期限:{" "}
                        {link.expiresAt
                          ? new Date(link.expiresAt).toLocaleDateString()
                          : "無期限"}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={pdfBusyId === qrDrawing.id}
                      onClick={() =>
                        void handleDownloadPinnedQrPdf(qrDrawing, link)
                      }
                      className="rounded-lg border border-amber-400 text-amber-800 dark:text-amber-300 px-2.5 py-1.5 font-bold hover:bg-amber-50 dark:hover:bg-amber-950"
                    >
                      このQRでPDF出力
                    </button>
                    {qrDrawing.canEditCad && (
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
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Revisions */}
      {revDrawing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base">
                リビジョン版履歴 — {revDrawing.title}
              </h2>
              <button
                type="button"
                onClick={() => setRevDrawing(null)}
                className="rounded px-2.5 py-1 border border-slate-300 dark:border-slate-700"
              >
                閉じる
              </button>
            </div>
            <div className="space-y-2">
              {revisions.map((r) => (
                <div
                  key={r.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-bold">
                      第{r.revisionNo}版 — {r.comment}
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      {new Date(r.createdAt).toLocaleString()} / {r.authorName}
                    </div>
                  </div>
                  {revDrawing.canEditCad && (
                    <button
                      type="button"
                      onClick={() => void handleRestoreRevision(r.revisionNo)}
                      className="rounded bg-blue-600 hover:bg-blue-700 px-2.5 py-1 font-bold text-white"
                    >
                      この版に切替
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
