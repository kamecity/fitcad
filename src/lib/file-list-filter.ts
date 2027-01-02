export type FileSearchScope = "all_projects" | "current_project";
export type FileTypeFilter = "all" | "drawing" | "model" | "schedule";

export interface FilterableProject {
  id: string;
  name: string;
  isDefaultWork?: boolean;
}

export interface FilterableFolder {
  id: string;
  name: string;
  projectId: string;
}

export interface FilterableDrawing {
  id: string;
  title: string;
  drawingTitle: string;
  drawingNumber: string;
  projectId: string | null;
  folderId: string | null;
  ownershipKind?: string | null;
  ownerTenantName?: string | null;
}

export interface FilterableModel {
  id: string;
  name: string;
  projectId: string | null;
  folderId: string | null;
}

export interface FilterableSchedule {
  id: string;
  title: string;
  projectId: string | null;
  folderId: string | null;
}

export interface FileLocationBadge {
  projectName: string;
  folderName: string | null;
  badgeText: string;
  isShared: boolean;
}

export interface FileScopeFilterOptions {
  scope: FileSearchScope;
  selectedProjectId: string | null;
  selectedFolderId: string | null;
  sharedVirtualProjectId: string;
  query: string;
  projectMap: Map<string, FilterableProject>;
  folderMap: Map<string, FilterableFolder>;
}

function isExternalSharedDrawing(drawing: FilterableDrawing): boolean {
  return (
    drawing.ownershipKind === "REFERENCE" || drawing.ownershipKind === "SYNCED"
  );
}

export function resolveFileLocationLabel(
  item: {
    projectId: string | null;
    folderId: string | null;
    ownershipKind?: string | null;
    ownerTenantName?: string | null;
  },
  projectMap: Map<string, FilterableProject>,
  folderMap: Map<string, FilterableFolder>
): FileLocationBadge {
  if (item.ownershipKind === "REFERENCE" || item.ownershipKind === "SYNCED") {
    const ownerLabel = item.ownerTenantName?.trim() || null;
    return {
      projectName: "他者から共有",
      folderName: ownerLabel,
      badgeText: ownerLabel ? `他者から共有 / ${ownerLabel}` : "他者から共有",
      isShared: true,
    };
  }

  const project = item.projectId ? projectMap.get(item.projectId) : undefined;
  const folder = item.folderId ? folderMap.get(item.folderId) : undefined;
  const projectName = project?.name?.trim() || "作業用";
  const folderName = folder?.name?.trim() || null;
  return {
    projectName,
    folderName,
    badgeText: folderName ? `${projectName} / ${folderName}` : projectName,
    isShared: false,
  };
}

export function filterDrawingsByScopeAndQuery<T extends FilterableDrawing>(
  drawings: T[],
  opts: FileScopeFilterOptions
): T[] {
  const q = opts.query.trim().toLowerCase();
  const hasSelection = Boolean(opts.selectedProjectId || opts.selectedFolderId);

  let scoped: T[];
  if (opts.scope === "all_projects" || !hasSelection) {
    scoped = drawings;
  } else if (opts.selectedProjectId === opts.sharedVirtualProjectId) {
    scoped = drawings.filter((d) => isExternalSharedDrawing(d));
  } else if (opts.selectedFolderId) {
    scoped = drawings.filter(
      (d) => !isExternalSharedDrawing(d) && d.folderId === opts.selectedFolderId
    );
  } else if (opts.selectedProjectId) {
    scoped = drawings.filter(
      (d) =>
        !isExternalSharedDrawing(d) &&
        d.projectId === opts.selectedProjectId &&
        (q.length > 0 ? true : d.folderId === null)
    );
  } else {
    scoped = drawings;
  }

  if (!q) return scoped;

  return scoped.filter((d) => {
    const loc = resolveFileLocationLabel(d, opts.projectMap, opts.folderMap);
    return (
      d.title.toLowerCase().includes(q) ||
      d.drawingTitle.toLowerCase().includes(q) ||
      d.drawingNumber.toLowerCase().includes(q) ||
      loc.projectName.toLowerCase().includes(q) ||
      (loc.folderName ? loc.folderName.toLowerCase().includes(q) : false)
    );
  });
}

export function filterModelsByScopeAndQuery<T extends FilterableModel>(
  models: T[],
  opts: FileScopeFilterOptions
): T[] {
  const q = opts.query.trim().toLowerCase();
  const hasSelection = Boolean(opts.selectedProjectId || opts.selectedFolderId);

  let scoped: T[];
  if (opts.scope === "all_projects" || !hasSelection) {
    scoped = models;
  } else if (opts.selectedProjectId === opts.sharedVirtualProjectId) {
    return [];
  } else if (opts.selectedFolderId) {
    scoped = models.filter((m) => m.folderId === opts.selectedFolderId);
  } else if (opts.selectedProjectId) {
    scoped = models.filter(
      (m) =>
        m.projectId === opts.selectedProjectId &&
        (q.length > 0 ? true : m.folderId === null)
    );
  } else {
    scoped = models;
  }

  if (!q) return scoped;

  return scoped.filter((m) => {
    const loc = resolveFileLocationLabel(m, opts.projectMap, opts.folderMap);
    return (
      m.name.toLowerCase().includes(q) ||
      loc.projectName.toLowerCase().includes(q) ||
      (loc.folderName ? loc.folderName.toLowerCase().includes(q) : false)
    );
  });
}

export function filterSchedulesByScopeAndQuery<T extends FilterableSchedule>(
  schedules: T[],
  opts: FileScopeFilterOptions
): T[] {
  const q = opts.query.trim().toLowerCase();
  const hasSelection = Boolean(opts.selectedProjectId || opts.selectedFolderId);

  let scoped: T[];
  if (opts.scope === "all_projects" || !hasSelection) {
    scoped = schedules;
  } else if (opts.selectedProjectId === opts.sharedVirtualProjectId) {
    return [];
  } else if (opts.selectedFolderId) {
    scoped = schedules.filter((s) => s.folderId === opts.selectedFolderId);
  } else if (opts.selectedProjectId) {
    scoped = schedules.filter(
      (s) =>
        s.projectId === opts.selectedProjectId &&
        (q.length > 0 ? true : s.folderId === null)
    );
  } else {
    scoped = schedules;
  }

  if (!q) return scoped;

  return scoped.filter((s) => {
    const loc = resolveFileLocationLabel(s, opts.projectMap, opts.folderMap);
    return (
      s.title.toLowerCase().includes(q) ||
      loc.projectName.toLowerCase().includes(q) ||
      (loc.folderName ? loc.folderName.toLowerCase().includes(q) : false)
    );
  });
}
