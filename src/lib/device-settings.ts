import {
  isLineWidthDisplayMode,
  type LineWidthDisplayMode,
} from "@/lib/cad/line-width-mode";
import {
  isCadOperationMode,
  type CadOperationMode,
} from "@/lib/editor-layout";
import {
  DEFAULT_FONT_SIZE_PERCENT,
  normalizeFontSizePercent,
  type UiFontSizePercent,
} from "@/lib/font-size";

export type DeviceKind = "pc" | "tablet" | "mobile";
export type DeviceThemeMode = "system" | "light" | "dark";
export type DeviceInputMode = "auto" | "pc" | "tablet";
export type { CadOperationMode };

export interface SingleDeviceSettings {
  theme: DeviceThemeMode;
  lineWidthMode: LineWidthDisplayMode;
  showGrid: boolean;
  shortcutsEnabled: boolean;
  showUndoRedoButtons: boolean;
  inputMode: DeviceInputMode;
  operationMode: CadOperationMode;
}

export type DeviceSettingKey = keyof SingleDeviceSettings;

export interface UserDeviceSettingsMatrix {
  version: 1;
  fontSizePercent?: UiFontSizePercent;
  linked: Record<DeviceSettingKey, boolean>;
  profiles: Record<DeviceKind, SingleDeviceSettings>;
}

export const DEVICE_KINDS: readonly DeviceKind[] = ["pc", "tablet", "mobile"];

export const DEVICE_KIND_LABELS: Record<DeviceKind, string> = {
  pc: "PC",
  tablet: "タブレット",
  mobile: "スマホ",
};

export const DEVICE_SETTINGS_STORAGE_KEY = "fitcad_device_settings_v1";

function isThemeMode(value: unknown): value is DeviceThemeMode {
  return value === "system" || value === "light" || value === "dark";
}

function isInputMode(value: unknown): value is DeviceInputMode {
  return value === "auto" || value === "pc" || value === "tablet";
}

/**
 * 画面幅から現在の端末種別を判定（PC >= 1024px / タブレット 768〜1023px / スマホ < 768px）
 */
export function detectCurrentDeviceKind(width?: number): DeviceKind {
  const w =
    typeof width === "number"
      ? width
      : typeof window !== "undefined"
        ? window.innerWidth
        : 1280;
  if (w >= 1024) return "pc";
  if (w >= 768) return "tablet";
  return "mobile";
}

export function createDefaultDeviceSettings(legacy?: {
  preferredTheme?: string | null;
  showCanvasGrid?: boolean | null;
}): UserDeviceSettingsMatrix {
  const legacyTheme: DeviceThemeMode = isThemeMode(legacy?.preferredTheme)
    ? legacy.preferredTheme
    : "system";
  const legacyGrid = Boolean(legacy?.showCanvasGrid);

  return {
    version: 1,
    fontSizePercent: DEFAULT_FONT_SIZE_PERCENT,
    linked: {
      theme: true,
      lineWidthMode: false,
      showGrid: true,
      shortcutsEnabled: false,
      showUndoRedoButtons: false,
      inputMode: false,
      operationMode: true,
    },
    profiles: {
      pc: {
        theme: legacyTheme,
        lineWidthMode: "thin",
        showGrid: legacyGrid,
        shortcutsEnabled: true,
        showUndoRedoButtons: false,
        inputMode: "auto",
        operationMode: "standard",
      },
      tablet: {
        theme: legacyTheme,
        lineWidthMode: "standard",
        showGrid: legacyGrid,
        shortcutsEnabled: false,
        showUndoRedoButtons: true,
        inputMode: "auto",
        operationMode: "standard",
      },
      mobile: {
        theme: legacyTheme,
        lineWidthMode: "standard",
        showGrid: legacyGrid,
        shortcutsEnabled: false,
        showUndoRedoButtons: true,
        inputMode: "auto",
        operationMode: "standard",
      },
    },
  };
}

function normalizeSingleProfile(
  raw: unknown,
  fallback: SingleDeviceSettings
): SingleDeviceSettings {
  const obj =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    theme: isThemeMode(obj.theme) ? obj.theme : fallback.theme,
    lineWidthMode: isLineWidthDisplayMode(obj.lineWidthMode)
      ? obj.lineWidthMode
      : fallback.lineWidthMode,
    showGrid: typeof obj.showGrid === "boolean" ? obj.showGrid : fallback.showGrid,
    shortcutsEnabled:
      typeof obj.shortcutsEnabled === "boolean"
        ? obj.shortcutsEnabled
        : fallback.shortcutsEnabled,
    showUndoRedoButtons:
      typeof obj.showUndoRedoButtons === "boolean"
        ? obj.showUndoRedoButtons
        : fallback.showUndoRedoButtons,
    inputMode: isInputMode(obj.inputMode) ? obj.inputMode : fallback.inputMode,
    operationMode: isCadOperationMode(obj.operationMode)
      ? obj.operationMode
      : fallback.operationMode,
  };
}

export function normalizeUserDeviceSettings(
  raw: unknown,
  legacy?: {
    preferredTheme?: string | null;
    showCanvasGrid?: boolean | null;
  }
): UserDeviceSettingsMatrix {
  const defaults = createDefaultDeviceSettings(legacy);
  if (!raw || typeof raw !== "object") {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;
  const rawLinked =
    obj.linked && typeof obj.linked === "object"
      ? (obj.linked as Record<string, unknown>)
      : {};
  const rawProfiles =
    obj.profiles && typeof obj.profiles === "object"
      ? (obj.profiles as Record<string, unknown>)
      : {};

  return {
    version: 1,
    fontSizePercent: normalizeFontSizePercent(obj.fontSizePercent),
    linked: {
      theme:
        typeof rawLinked.theme === "boolean"
          ? rawLinked.theme
          : defaults.linked.theme,
      lineWidthMode:
        typeof rawLinked.lineWidthMode === "boolean"
          ? rawLinked.lineWidthMode
          : defaults.linked.lineWidthMode,
      showGrid:
        typeof rawLinked.showGrid === "boolean"
          ? rawLinked.showGrid
          : defaults.linked.showGrid,
      shortcutsEnabled:
        typeof rawLinked.shortcutsEnabled === "boolean"
          ? rawLinked.shortcutsEnabled
          : defaults.linked.shortcutsEnabled,
      showUndoRedoButtons:
        typeof rawLinked.showUndoRedoButtons === "boolean"
          ? rawLinked.showUndoRedoButtons
          : defaults.linked.showUndoRedoButtons,
      inputMode:
        typeof rawLinked.inputMode === "boolean"
          ? rawLinked.inputMode
          : defaults.linked.inputMode,
      operationMode:
        typeof rawLinked.operationMode === "boolean"
          ? rawLinked.operationMode
          : defaults.linked.operationMode,
    },
    profiles: {
      pc: normalizeSingleProfile(rawProfiles.pc, defaults.profiles.pc),
      tablet: normalizeSingleProfile(
        rawProfiles.tablet,
        defaults.profiles.tablet
      ),
      mobile: normalizeSingleProfile(
        rawProfiles.mobile,
        defaults.profiles.mobile
      ),
    },
  };
}

export function applyDeviceSettingChange<K extends DeviceSettingKey>(
  matrix: UserDeviceSettingsMatrix,
  device: DeviceKind,
  key: K,
  value: SingleDeviceSettings[K]
): UserDeviceSettingsMatrix {
  const isLinked = matrix.linked[key];
  if (isLinked) {
    return {
      ...matrix,
      profiles: {
        pc: { ...matrix.profiles.pc, [key]: value },
        tablet: { ...matrix.profiles.tablet, [key]: value },
        mobile: { ...matrix.profiles.mobile, [key]: value },
      },
    };
  }
  return {
    ...matrix,
    profiles: {
      ...matrix.profiles,
      [device]: {
        ...matrix.profiles[device],
        [key]: value,
      },
    },
  };
}

export function applyDeviceSettingLinkToggle(
  matrix: UserDeviceSettingsMatrix,
  key: DeviceSettingKey,
  nextLinked: boolean,
  sourceDevice: DeviceKind
): UserDeviceSettingsMatrix {
  const nextProfiles = nextLinked
    ? {
        pc: {
          ...matrix.profiles.pc,
          [key]: matrix.profiles[sourceDevice][key],
        },
        tablet: {
          ...matrix.profiles.tablet,
          [key]: matrix.profiles[sourceDevice][key],
        },
        mobile: {
          ...matrix.profiles.mobile,
          [key]: matrix.profiles[sourceDevice][key],
        },
      }
    : matrix.profiles;

  return {
    ...matrix,
    linked: {
      ...matrix.linked,
      [key]: nextLinked,
    },
    profiles: nextProfiles,
  };
}
