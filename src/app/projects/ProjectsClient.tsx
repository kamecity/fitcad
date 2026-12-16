"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MemberHeader, type NavUserSummary } from "@/components/MemberHeader";
import { useAppPreferences } from "@/components/AppPreferencesProvider";
import type { EffectiveQuotaSummary } from "@/lib/quota";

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

interface AdBanner {
  id: string;
  title: string;
  sponsorName: string;
  bannerText: string;
  targetUrl: string;
}

interface ShareLinkItem {
  id: string;
  token: string;
  label: string;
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
  const [ads, setAds] = useState<AdBanner[]>([]);

  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [checkedDrawingIds, setCheckedDrawingIds] = useState<Set<string>>(
    new Set()
  );

  // Modals
  const [showNewDrawingModal, setShowNewDrawingModal] = useState(false);
  const [newTitle, setNewTitle] = useState("2階 躯体施工図");
  const [newNumber, setNewNumber] = useState("S-201");
  const [newScale, setNewScale] = useState("1:50");
  const [newPaper, setNewPaper] = useState<"A1" | "A2" | "A3" | "A4">("A3");

  // Copy modal
  const [copySource, setCopySource] = useState<DrawingRow | null>(null);
  const [copyTargetFolderId, setCopyTargetFolderId] = useState<string>("");
  const [copyTitle, setCopyTitle] = useState("");

  // QR share modal
  const [qrDrawing, setQrDrawing] = useState<DrawingRow | null>(null);
  const [qrLinks, setQrLinks] = useState<ShareLinkItem[]>([]);
  const [qrLabel, setQrLabel] = useState("");
  const [qrPasscode, setQrPasscode] = useState("");
  const [qrExpireDays, setQrExpireDays] = useState("14");

  // Revision modal
  const [revDrawing, setRevDrawing] = useState<DrawingRow | null>(null);
  const [revisions, setRevisions] = useState<RevisionItem[]>([]);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadProjects = useCallback(async () => {
    const [projRes, adRes] = await Promise.all([
      fetch("/api/projects"),
      fetch("/api/ads?placement=DASHBOARD_TOP"),
    ]);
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
    if (adRes.ok) {
      const adJson = (await adRes.json()) as {
        showAds: boolean;
        ads: AdBanner[];
      };
      setAds(adJson.showAds ? adJson.ads : []);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetch("/api/projects"),
      fetch("/api/ads?placement=DASHBOARD_TOP"),
    ]).then(async ([projRes, adRes]) => {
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
      if (adRes.ok) {
        const adJson = (await adRes.json()) as {
          showAds: boolean;
          ads: AdBanner[];
        };
        setAds(adJson.showAds ? adJson.ads : []);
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
    const name = window.prompt("新規フォルダ名を入力してください", "新規現場フォルダ");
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

  const handleMoveFolder = async (folder: FolderRow, nextParentId: string | null) => {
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
    if (!window.confirm(`フォルダ「${folder.name}」を削除しますか？（配下の図面は親階層へ移動します）`)) {
      return;
    }
    const res = await fetch(`/api/folders/${folder.id}`, { method: "DELETE" });
    if (res.ok) {
      if (selectedFolderId === folder.id) setSelectedFolderId(null);
      setStatusMsg("フォルダを削除しました。");
      await loadProjects();
    }
  };

  const handleCreateDrawing = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/drawings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: newTitle,
        drawingNumber: newNumber,
        scale: newScale,
        paperSize: newPaper,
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

      <main className="mx-auto max-w-7xl px-4 py-6 space-y-5">
        {/* Free Plan Ad Slot */}
        {ads.length > 0 && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <span className="rounded bg-amber-500 text-white px-1.5 py-0.5 font-bold mr-2">
                AD
              </span>
              <span className="font-bold mr-2">{ads[0].title}</span>
              <span className="text-slate-600 dark:text-slate-300">
                {ads[0].bannerText}
              </span>
            </div>
            <Link
              href={ads[0].targetUrl}
              className="rounded-md bg-amber-600 hover:bg-amber-700 px-3 py-1 font-bold text-white"
            >
              詳細を見る
            </Link>
          </div>
        )}

        {/* Top Bar & Quota Meter */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">{t("projects.title")}</h1>
            {quota && (
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {t("projects.quotaLabel")}: 図面{" "}
                <b>{quota.tenantUsedDrawings}</b> /{" "}
                {quota.userEffectiveMaxDrawings.toLocaleString()}枚 ・ DB容量{" "}
                <b>{(quota.tenantUsedDbBytes / (1024 * 1024)).toFixed(2)}</b> /{" "}
                {Math.round(
                  quota.userEffectiveMaxDbBytes / (1024 * 1024)
                ).toLocaleString()}
                MB
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasCadAccess ? (
              <>
                <button
                  type="button"
                  onClick={handleCreateFolder}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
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
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {t("projects.importCad")}
                </button>
                <button
                  type="button"
                  onClick={() => handleExportZip(false)}
                  className="rounded-lg border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-3.5 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100"
                >
                  {t("projects.exportZip")} (JWW+DXF)
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewDrawingModal(true)}
                  className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-bold text-white shadow"
                >
                  + {t("projects.newDrawing")}
                </button>
              </>
            ) : (
              <span className="rounded-lg bg-slate-200 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium">
                管理者専用ロール（CAD利用権なし・課金対象外）のため閲覧・ZIP出力のみ可能です
              </span>
            )}
          </div>
        </div>

        {statusMsg && (
          <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2 text-xs text-emerald-800 dark:text-emerald-200">
            {statusMsg}
          </div>
        )}

        {/* Main 2-Column Explorer */}
        <div className="grid lg:grid-cols-12 gap-6">
          {/* Folder Hierarchy Sidebar */}
          <aside className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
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
              className={`w-full text-left rounded-lg px-3 py-2 text-xs font-semibold transition ${
                selectedFolderId === null
                  ? "bg-blue-600 text-white"
                  : "hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              {t("projects.allDrawings")} ({drawings.length})
            </button>

            <div className="space-y-1">
              {folderTree.map((folder) => (
                <div
                  key={folder.id}
                  style={{ paddingLeft: `${folder.depth * 12}px` }}
                  className="group flex items-center justify-between gap-1"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedFolderId(folder.id)}
                    className={`flex-1 truncate text-left rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                      selectedFolderId === folder.id
                        ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 font-bold"
                        : "hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    📁 {folder.name}
                  </button>
                  {hasCadAccess && (
                    <div className="hidden group-hover:flex items-center gap-1 text-[10px]">
                      <button
                        type="button"
                        title="名前変更"
                        onClick={() => handleRenameFolder(folder)}
                        className="rounded px-1 py-0.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200"
                      >
                        名変
                      </button>
                      {folder.parentId && (
                        <button
                          type="button"
                          title="ルート階層へ移動"
                          onClick={() => handleMoveFolder(folder, null)}
                          className="rounded px-1 py-0.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200"
                        >
                          上へ
                        </button>
                      )}
                      <button
                        type="button"
                        title="削除"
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

          {/* Drawings List */}
          <section className="lg:col-span-9 space-y-3">
            {visibleDrawings.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center text-sm text-slate-500">
                このフォルダには図面がありません。「新規図面作成」または「JWW/DXF読込」から追加してください。
              </div>
            ) : (
              visibleDrawings.map((d) => (
                <div
                  key={d.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-4 shadow-xs"
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={checkedDrawingIds.has(d.id)}
                      onChange={(e) => {
                        const next = new Set(checkedDrawingIds);
                        if (e.target.checked) next.add(d.id);
                        else next.delete(d.id);
                        setCheckedDrawingIds(next);
                      }}
                      className="mt-1.5 h-4 w-4 rounded border-slate-300"
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 px-2 py-0.5 font-mono text-xs font-bold">
                          {d.drawingNumber}
                        </span>
                        <span className="font-bold text-base">{d.title}</span>
                        <span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px]">
                          Rev.{d.currentRevisionNo}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        用紙: {d.paperSize} / 縮尺: {d.scale} / 作成:{" "}
                        {d.authorName} / 容量:{" "}
                        {(d.dataSizeBytes / 1024).toFixed(1)} KB
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {hasCadAccess && (
                      <Link
                        href={`/editor/${d.id}`}
                        className="rounded-lg bg-blue-600 hover:bg-blue-700 px-3.5 py-1.5 font-bold text-white"
                      >
                        {t("projects.openEditor")}
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => openRevisionModal(d)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {t("projects.revisions")} ({d.revisionCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => openQrModal(d)}
                      className="rounded-lg border border-emerald-400 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 px-2.5 py-1.5 font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950"
                    >
                      {t("projects.qrShare")}
                    </button>
                    {hasCadAccess && (
                      <button
                        type="button"
                        onClick={() => {
                          setCopySource(d);
                          setCopyTargetFolderId(d.folderId || "");
                          setCopyTitle(`${d.title} (コピー)`);
                        }}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {t("projects.copyDrawing")}
                      </button>
                    )}
                    <a
                      href={`/api/drawings/${d.id}/export?format=dxf`}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-mono hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      .dxf
                    </a>
                    <a
                      href={`/api/drawings/${d.id}/export?format=jww`}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-mono hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      .jww
                    </a>
                  </div>
                </div>
              ))
            )}
          </section>
        </div>
      </main>

      {/* Modal: New Drawing */}
      {showNewDrawingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleCreateDrawing}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <h2 className="font-bold text-lg">新規2D図面の作成</h2>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block mb-1 font-medium">図面名称</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block mb-1 font-medium">図面番号</label>
                  <input
                    type="text"
                    required
                    value={newNumber}
                    onChange={(e) => setNewNumber(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block mb-1 font-medium">用紙サイズ</label>
                  <select
                    value={newPaper}
                    onChange={(e) =>
                      setNewPaper(e.target.value as "A1" | "A2" | "A3" | "A4")
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-sm"
                  >
                    <option value="A1">A1</option>
                    <option value="A2">A2</option>
                    <option value="A3">A3</option>
                    <option value="A4">A4</option>
                  </select>
                </div>
                <div>
                  <label className="block mb-1 font-medium">縮尺</label>
                  <select
                    value={newScale}
                    onChange={(e) => setNewScale(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-sm"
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

      {/* Modal: QR Share */}
      {qrDrawing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base">
                QR図面共有発行 — {qrDrawing.title}
              </h2>
              <button
                type="button"
                onClick={() => setQrDrawing(null)}
                className="rounded px-2.5 py-1 border border-slate-300 dark:border-slate-700"
              >
                閉じる
              </button>
            </div>

            {hasCadAccess && (
              <form
                onSubmit={handleIssueQrLink}
                className="grid sm:grid-cols-4 gap-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 p-3.5 border border-slate-200 dark:border-slate-800 items-end"
              >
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
              </form>
            )}

            <div className="space-y-3">
              {qrLinks.map((link) => (
                <div
                  key={link.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={link.qrDataUrl}
                      alt="QR Code"
                      className="h-24 w-24 rounded border border-slate-200 bg-white p-1"
                    />
                    <div className="space-y-1">
                      <div className="font-bold text-sm">{link.label}</div>
                      <a
                        href={link.url}
                        target="_blank"
                        rel="noreferrer"
                        className="block font-mono text-blue-600 dark:text-blue-400 hover:underline break-all"
                      >
                        {link.url}
                      </a>
                      <div className="text-slate-500">
                        パスコード: {link.hasPasscode ? "あり" : "なし"} ・ 閲覧数:{" "}
                        {link.accessCount}回 ・ 期限:{" "}
                        {link.expiresAt
                          ? new Date(link.expiresAt).toLocaleDateString()
                          : "無期限"}
                      </div>
                    </div>
                  </div>
                  {hasCadAccess && (
                    <button
                      type="button"
                      onClick={() => toggleShareActive(link)}
                      className={`rounded-lg px-3 py-1.5 font-bold ${
                        link.isActive
                          ? "bg-red-100 text-red-700 hover:bg-red-200"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {link.isActive ? "無効化する（404遮断）" : "再有効化する"}
                    </button>
                  )}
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
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-3"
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
