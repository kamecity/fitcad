export type MainToolbarPosition = "top" | "bottom" | "hidden";
export type SubtoolPosition = "right" | "left";
export type SubtoolDisplayMode = "docked" | "overlay";
export type CadOperationMode = "standard" | "jww_style";

export interface EditorLayoutPreferences {
  mainToolbarPosition: MainToolbarPosition;
  subtoolPosition: SubtoolPosition;
  subtoolDisplayMode: SubtoolDisplayMode;
}

export const EDITOR_LAYOUT_STORAGE_KEY = "fitcad_editor_layout_v1";
export const OPERATION_MODE_STORAGE_KEY = "fitcad_operation_mode_v1";

export const DEFAULT_EDITOR_LAYOUT: EditorLayoutPreferences = {
  mainToolbarPosition: "top",
  subtoolPosition: "right",
  subtoolDisplayMode: "overlay",
};

export function isMainToolbarPosition(val: unknown): val is MainToolbarPosition {
  return val === "top" || val === "bottom" || val === "hidden";
}

export function isSubtoolPosition(val: unknown): val is SubtoolPosition {
  return val === "right" || val === "left";
}

export function isSubtoolDisplayMode(val: unknown): val is SubtoolDisplayMode {
  return val === "docked" || val === "overlay";
}

export function isCadOperationMode(val: unknown): val is CadOperationMode {
  return val === "standard" || val === "jww_style";
}

export function normalizeEditorLayout(raw: unknown): EditorLayoutPreferences {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  return {
    mainToolbarPosition: isMainToolbarPosition(obj.mainToolbarPosition)
      ? obj.mainToolbarPosition
      : DEFAULT_EDITOR_LAYOUT.mainToolbarPosition,
    subtoolPosition: isSubtoolPosition(obj.subtoolPosition)
      ? obj.subtoolPosition
      : DEFAULT_EDITOR_LAYOUT.subtoolPosition,
    subtoolDisplayMode: isSubtoolDisplayMode(obj.subtoolDisplayMode)
      ? obj.subtoolDisplayMode
      : DEFAULT_EDITOR_LAYOUT.subtoolDisplayMode,
  };
}

export function readEditorLayoutFromStorage(): EditorLayoutPreferences {
  if (typeof window === "undefined") return DEFAULT_EDITOR_LAYOUT;
  try {
    const raw = window.localStorage.getItem(EDITOR_LAYOUT_STORAGE_KEY);
    if (!raw) return DEFAULT_EDITOR_LAYOUT;
    return normalizeEditorLayout(JSON.parse(raw) as unknown);
  } catch {
    return DEFAULT_EDITOR_LAYOUT;
  }
}

export function saveEditorLayoutToStorage(prefs: EditorLayoutPreferences): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      EDITOR_LAYOUT_STORAGE_KEY,
      JSON.stringify(normalizeEditorLayout(prefs))
    );
  } catch {
    // ignore storage errors
  }
}

export function normalizeOperationMode(raw: unknown): CadOperationMode {
  return isCadOperationMode(raw) ? raw : "standard";
}

export function readOperationModeFromStorage(): CadOperationMode {
  if (typeof window === "undefined") return "standard";
  try {
    return normalizeOperationMode(
      window.localStorage.getItem(OPERATION_MODE_STORAGE_KEY)
    );
  } catch {
    return "standard";
  }
}

export function saveOperationModeToStorage(mode: CadOperationMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(OPERATION_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}
