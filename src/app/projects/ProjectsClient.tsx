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
  PaperOrientation,
  PaperSize,
  PrintConfig,
} from "@/lib/cad/types";
import { exportCadDocumentToPdf } from "@/lib/cad/pdf-print";

interface FolderRow {
  id: string;
  parentId: string | null;
  name: string;
  sortOrder: number;
}

interface DrawingRow {
  id: string;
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

export function ProjectsClient({ navUser }: { navUser: NavUserSummary }) {
  const { t } = useAppPreferences();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [folders, setFolders] = useState<FolderRow[]>([]);
  const [drawings, setDrawings] = useState<DrawingRow[]>([]);
  const [quota, setQuota] = useState<EffectiveQuotaSummary | null>(null);
  const [hasCadAccess, setHasCadAccess] = useState(true);

  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [checkedDrawingIds, setCheckedDrawingIds] = useState<Set<string>>(
    new Set()
  );

  // New Drawing Modal (with initialState: "blank" | "framed" & sequential auto-numbering)
  const [showNewDrawingModal, setShowNewDrawingModal] = useState(false);
  const [newTitle, setNewTitle] = useState("新規図面");
  const [newNumber, setNewNumber] = useState("D-001");
  const [newInitialState, setNewInitialState] =
    useState<NewDrawingInitialState>("framed");
  const [newPaper, setNewPaper] = useState<PaperSize>("A3");
  const [newOrientation, setNewOrientation] =
    useState<PaperOrientation>("landscape");
  const [newScale, setNewScale] = useState("1:50");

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

  // Copy modal
  const [copySource, setCopySource] = useState<DrawingRow | null>(null);
  const [copyTargetFolderId, setCopyTargetFolderId] = useState<string>("");
  const [copyTitle, setCopyTitle] = useState("");

  // QR share modal (with "latest" vs "pinned" revision mode + one-click pinned PDF)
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

  const loadProjects = useCallback(async () => {
    const projRes = await fetch("/api/projects");
    if (projRes.ok) {
      const json = (await projRes.json()) as {
        hasCadAccess: boolean;
        folders: FolderRow[];
        drawings: DrawingRow[];
        quota: EffectiveQuotaSummary;
      };
      setHasCadAccess(json.hasCadAccess);
      setFolders(json.folders);
      setDrawings(json.drawings);
      setQuota(json.quota);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void fetch("/api/projects").then(async (projRes) => {
      if (!active) return;
      if (projRes.ok) {
        const json = (await projRes.json()) as {
          hasCadAccess: boolean;
          folders: FolderRow[];
          drawings: DrawingRow[];
          quota: EffectiveQuotaSummary;
        };
        setHasCadAccess(json.hasCadAccess);
        setFolders(json.folders);
        setDrawings(json.drawings);
        setQuota(json.quota);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const folderTree = useMemo(() => {
    const result: Array<FolderRow & { depth: number }> = [];
    const visit = (parentId: string | null, depth: number) => {
      for (const f of folders.filter((x) => x.parentId === parentId)) {
        result.push({ ...f, depth });
        visit(f.id, depth + 1);
      }
    };
    visit(null, 0);
    return result;
  }, [folders]);

  const visibleDrawings = useMemo(() => {
    if (!selectedFolderId) return drawings;
    return drawings.filter((d) => d.folderId === selectedFolderId);
  }, [drawings, selectedFolderId]);

  const handleCreateFolder = async () => {
    const name = window.prompt(
      "新規フォルダ名を入力してください",
      "新規現場フォルダ"
    );
    if (!name?.trim()) return;
    const res = await fetch("/api/folders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim(), parentId: selectedFolderId }),
    });
    if (res.ok) {
      setStatusMsg("フォルダを作成しました。");
      await loadProjects();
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

  const handleMoveFolder = async (
    folder: FolderRow,
    nextParentId: string | null
  ) => {
    const res = await fetch(`/api/folders/${folder.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ parentId: nextParentId }),
    });
    if (res.ok) {
      setStatusMsg("フォルダ階層を移動しました。");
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

    setNewTitle(suggestedTitle);
    setNewNumber(suggestedNumber);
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
        paperSize: newPaper,
        orientation: newOrientation,
        scale: newScale,
        folderId: selectedFolderId,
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
    if (selectedFolderId) fd.append("folderId", selectedFolderId);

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
      setStatusMsg(err instanceof Error ? err.message : "削除処理に失敗しました");
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleExportZip = async (byFolderOnly = false) => {
    const ids = Array.from(checkedDrawingIds);
    const payload =
      !byFolderOnly && ids.length > 0
        ? { drawingIds: ids, format: "both" }
        : { folderId: selectedFolderId, format: "both" };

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
        pinnedRevisionNo:
          qrRevisionMode === "pinned"
            ? qrPinnedRevNo
            : null,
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

  /**
   * ワンクリック「版固定PDF（QR埋め込み済）」ダウンロード
   * 対象図面（または指定Rev固定QRリンク）がない場合は現在の版で固定したQRトークンを自動取得して図面枠に合成しPDF保存する
   */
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
        // Issue or reuse an active pinned share link for this revision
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
        if (!shareUrl && hasCadAccess) {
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
        paperSize: (detailJson.drawing.paperSize as PaperSize) || "A3",
        orientation: cadDoc.titleBlock?.orientation || "landscape",
        scaleMode: "fixed",
        scale: detailJson.drawing.scale || "1:50",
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
                MB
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
                  onClick={handleCreateFolder}
                  className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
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
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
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
                        summary: `選択中の図面 ${ids.length} 件（および関連するリビジョン履歴・共有QRリンク）を一括削除します。この操作は元に戻せません。`,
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
                管理者専用ロール（CAD利用権なし）のため閲覧と出力のみ可能です
              </span>
            )}
          </div>
        </div>

        {statusMsg && (
          <div className="rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-3 py-1.5 text-xs text-emerald-800 dark:text-emerald-200">
            {statusMsg}
          </div>
        )}

        {/* Main 2-Column Explorer */}
        <div className="grid lg:grid-cols-12 gap-4">
          {/* Compact Folder Hierarchy Sidebar */}
          <aside className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-1">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                階層フォルダ
              </span>
              {selectedFolderId && (
                <button
                  type="button"
                  onClick={() => handleExportZip(true)}
                  className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
                >
                  フォルダZIP
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSelectedFolderId(null)}
              className={`w-full text-left rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                selectedFolderId === null
                  ? "bg-blue-600 text-white"
                  : "hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              {t("projects.allDrawings")} ({drawings.length})
            </button>

            <div className="space-y-0.5">
              {folderTree.map((folder) => (
                <div
                  key={folder.id}
                  style={{ paddingLeft: `${folder.depth * 10}px` }}
                  className="group flex items-center justify-between gap-1"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedFolderId(folder.id)}
                    className={`flex-1 truncate text-left rounded-md px-2 py-1 text-xs font-medium transition ${
                      selectedFolderId === folder.id
                        ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 font-bold"
                        : "hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    📁 {folder.name}
                  </button>
                  {hasCadAccess && (
                    <div className="hidden group-hover:flex items-center gap-0.5 text-[10px]">
                      <button
                        type="button"
                        onClick={() => handleRenameFolder(folder)}
                        className="rounded px-1 py-0.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200"
                      >
                        名変
                      </button>
                      {folder.parentId && (
                        <button
                          type="button"
                          onClick={() => handleMoveFolder(folder, null)}
                          className="rounded px-1 py-0.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200"
                        >
                          上へ
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteFolder(folder)}
                        className="rounded px-1 py-0.5 bg-red-50 text-red-600 dark:bg-red-950 dark:text-red-300"
                      >
                        削除
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </aside>

          {/* High-Density 1-Line Compact Drawing Table */}
          <section className="lg:col-span-9 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            {visibleDrawings.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                このフォルダには図面がありません。「新規図面作成」または「JWW/DXF読込」から追加してください。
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
                      <th className="py-2 px-2">図面名称</th>
                      <th className="py-2 px-2 whitespace-nowrap">最新Rev</th>
                      <th className="py-2 px-2 whitespace-nowrap">更新日</th>
                      <th className="py-2 pr-3 pl-2 text-right whitespace-nowrap">
                        操作
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {visibleDrawings.map((d) => (
                      <tr
                        key={d.id}
                        className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition"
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
                        <td className="py-1.5 px-2 align-middle max-w-[240px]">
                          <div className="flex items-center gap-1.5 truncate">
                            <span className="font-bold truncate">{d.title}</span>
                            <span className="text-[10px] text-slate-400 shrink-0">
                              ({d.paperSize}/{d.scale})
                            </span>
                          </div>
                        </td>
                        <td className="py-1.5 px-2 align-middle whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openRevisionModal(d)}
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
                            {hasCadAccess && (
                              <Link
                                href={`/editor/${d.id}`}
                                className="rounded bg-blue-600 hover:bg-blue-700 px-2.5 py-1 text-[11px] font-bold text-white"
                              >
                                開く
                              </Link>
                            )}
                            {hasCadAccess && (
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
                              onClick={() => openQrModal(d)}
                              className="rounded border border-emerald-400 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 px-2 py-1 text-[11px] font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950"
                            >
                              QR
                            </button>
                            <button
                              type="button"
                              disabled={pdfBusyId === d.id}
                              onClick={() => handleDownloadPinnedQrPdf(d)}
                              className="rounded border border-amber-400 dark:border-amber-700 text-amber-800 dark:text-amber-300 px-2 py-1 text-[11px] font-semibold hover:bg-amber-50 dark:hover:bg-amber-950 disabled:opacity-40"
                              title="QRコード埋め込み済みの版固定PDFを出力"
                            >
                              {pdfBusyId === d.id ? "生成中..." : "版固定PDF"}
                            </button>
                            <a
                              href={`/api/drawings/${d.id}/export?format=jww`}
                              className="rounded border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-[11px] font-mono hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="JWW形式(.jww)ダウンロード"
                            >
                              JWW
                            </a>
                            <a
                              href={`/api/drawings/${d.id}/export?format=dxf`}
                              className="rounded border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-[11px] font-mono hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="DXF形式(CP932/AC1009)ダウンロード"
                            >
                              DXF
                            </a>
                            {hasCadAccess && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteConfirm({
                                    mode: "single",
                                    ids: [d.id],
                                    summary: `図面「${d.title}」（図面番号: ${d.drawingNumber || "-"}）および関連するリビジョン履歴・共有QRリンクを削除します。この操作は元に戻せません。`,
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
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Non-intrusive Bottom External Ad Slot (Null/0px by default when NEXT_PUBLIC_ENABLE_ADS !== "true" or on Paid plans) */}
        <AdSlot placement="projects-bottom" planType={navUser.planType} />
      </main>

      {/* Modal: New Drawing (Initial State Choice: Blank vs Framed) */}
      {showNewDrawingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleCreateDrawing}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <h2 className="font-bold text-lg">新規2D図面の作成</h2>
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
                      サンプル図形も外枠もなし、初期1レイヤー（0）のみで起動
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
                    <div className="font-bold text-sm">図面枠あり</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      外枠四角と下端帯状表題欄のみ配置（初期1レイヤー）
                    </div>
                  </button>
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

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block mb-1 font-medium">基準用紙</label>
                  <select
                    value={newPaper}
                    onChange={(e) => setNewPaper(e.target.value as PaperSize)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm"
                  >
                    <option value="A4">A4</option>
                    <option value="A3">A3</option>
                    <option value="A2">A2</option>
                    <option value="A1">A1</option>
                  </select>
                </div>
                <div>
                  <label className="block mb-1 font-medium">用紙の向き</label>
                  <select
                    value={newOrientation}
                    onChange={(e) =>
                      setNewOrientation(e.target.value as PaperOrientation)
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm"
                  >
                    <option value="landscape">横 (Landscape)</option>
                    <option value="portrait">縦 (Portrait)</option>
                  </select>
                </div>
                <div>
                  <label className="block mb-1 font-medium">基準縮尺</label>
                  <select
                    value={newScale}
                    onChange={(e) => setNewScale(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm"
                  >
                    <option value="1:20">1:20</option>
                    <option value="1:50">1:50</option>
                    <option value="1:100">1:100</option>
                    <option value="1:200">1:200</option>
                  </select>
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
                変更内容はキャンバス・印刷・PDF・JWW/DXF出力の下端表題欄へ即座に連動反映されます。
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

      {/* Modal: Copy Drawing */}
      {copySource && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleExecuteCopy}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 text-xs"
          >
            <h2 className="font-bold text-base">
              図面の複製（同フォルダ複製 / 別フォルダコピー）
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
              <label className="block mb-1 font-medium">コピー先フォルダ</label>
              <select
                value={copyTargetFolderId}
                onChange={(e) => setCopyTargetFolderId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              >
                <option value="">（ルート直下）</option>
                {folderTree.map((f) => (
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

      {/* Modal: QR Share (Latest Auto-Follow vs Pinned Revision + Pinned PDF Download) */}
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
                  「最新版に自動追従」または「この版（Rev.{qrDrawing.currentRevisionNo}）で固定」を選んでQRを発行できます。
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pdfBusyId === qrDrawing.id}
                  onClick={() => handleDownloadPinnedQrPdf(qrDrawing)}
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

            {hasCadAccess && (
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
                      onClick={() => handleDownloadPinnedQrPdf(qrDrawing, link)}
                      className="rounded-lg border border-amber-400 text-amber-800 dark:text-amber-300 px-2.5 py-1.5 font-bold hover:bg-amber-50 dark:hover:bg-amber-950"
                    >
                      このQRでPDF出力
                    </button>
                    {hasCadAccess && (
                      <button
                        type="button"
                        onClick={() => toggleShareActive(link)}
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
                  {hasCadAccess && (
                    <button
                      type="button"
                      onClick={() => handleRestoreRevision(r.revisionNo)}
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
