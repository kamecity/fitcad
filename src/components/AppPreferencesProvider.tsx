"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  isSupportedLanguage,
  LANGUAGE_LABELS,
  SUPPORTED_LANGUAGES,
  translate,
  type SupportedLanguage,
  type TranslationKey,
} from "@/i18n/dictionaries";
import {
  detectDefaultLineWidthMode,
  LINE_WIDTH_MODE_STORAGE_KEY,
  readLineWidthModeOverride,
  saveLineWidthModeOverride,
  type LineWidthDisplayMode,
} from "@/lib/cad/line-width-mode";
import {
  DEVICE_SETTINGS_STORAGE_KEY,
  detectCurrentDeviceKind,
  normalizeUserDeviceSettings,
  type DeviceKind,
  type UserDeviceSettingsMatrix,
} from "@/lib/device-settings";
import {
  DEFAULT_EDITOR_LAYOUT,
  readEditorLayoutFromStorage,
  readOperationModeFromStorage,
  saveEditorLayoutToStorage,
  saveOperationModeToStorage,
  type CadOperationMode,
  type EditorLayoutPreferences,
} from "@/lib/editor-layout";
import {
  applyFontSizeToDocument,
  DEFAULT_FONT_SIZE_PERCENT,
  FONT_SIZE_STORAGE_KEY,
  normalizeFontSizePercent,
  readFontSizeFromStorage,
  saveFontSizeToStorage,
  type UiFontSizePercent,
} from "@/lib/font-size";

export type {
  LineWidthDisplayMode,
  DeviceKind,
  UserDeviceSettingsMatrix,
  EditorLayoutPreferences,
  CadOperationMode,
  UiFontSizePercent,
};
export type ThemePreference = "light" | "dark" | "system";
export type InputModePreference = "auto" | "pc" | "tablet";

interface PreferencesContextValue {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  t: (key: TranslationKey) => string;
  theme: ThemePreference;
  resolvedDark: boolean;
  setTheme: (theme: ThemePreference) => void;
  showGrid: boolean;
  setShowGrid: (show: boolean) => void;
  shortcutsEnabled: boolean;
  setShortcutsEnabled: (enabled: boolean) => void;
  showUndoRedoButtons: boolean;
  inputMode: InputModePreference;
  setInputMode: (mode: InputModePreference) => void;
  lineWidthMode: LineWidthDisplayMode;
  lineWidthOverride: LineWidthDisplayMode | null;
  detectedLineWidthMode: LineWidthDisplayMode;
  setLineWidthOverride: (mode: LineWidthDisplayMode | null) => void;
  editorLayout: EditorLayoutPreferences;
  setEditorLayout: (
    next:
      | EditorLayoutPreferences
      | ((prev: EditorLayoutPreferences) => EditorLayoutPreferences)
  ) => void;
  operationMode: CadOperationMode;
  setOperationMode: (mode: CadOperationMode) => void;
  fontSizePercent: UiFontSizePercent;
  setFontSizePercent: (percent: UiFontSizePercent) => void;
  currentDeviceKind: DeviceKind;
  deviceSettings: UserDeviceSettingsMatrix | null;
  setDeviceSettings: (next: UserDeviceSettingsMatrix) => void;
}

const PreferencesContext = createContext<PreferencesContextValue>({
  language: "ja",
  setLanguage: () => {},
  t: (key) => translate("ja", key),
  theme: "system",
  resolvedDark: false,
  setTheme: () => {},
  showGrid: false,
  setShowGrid: () => {},
  shortcutsEnabled: true,
  setShortcutsEnabled: () => {},
  showUndoRedoButtons: false,
  inputMode: "auto",
  setInputMode: () => {},
  lineWidthMode: "standard",
  lineWidthOverride: null,
  detectedLineWidthMode: "standard",
  setLineWidthOverride: () => {},
  editorLayout: DEFAULT_EDITOR_LAYOUT,
  setEditorLayout: () => {},
  operationMode: "standard",
  setOperationMode: () => {},
  fontSizePercent: DEFAULT_FONT_SIZE_PERCENT,
  setFontSizePercent: () => {},
  currentDeviceKind: "pc",
  deviceSettings: null,
  setDeviceSettings: () => {},
});

const LANG_STORAGE_KEY = "fitcad_lang";
const THEME_STORAGE_KEY = "fitcad_theme";
const GRID_STORAGE_KEY = "fitcad_show_grid";
const SHORTCUTS_ENABLED_STORAGE_KEY = "fitcad_shortcuts_enabled";
const INPUT_MODE_STORAGE_KEY = "fitcad_input_mode";

export function AppPreferencesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [language, setLanguageState] = useState<SupportedLanguage>("ja");
  const [theme, setThemeState] = useState<ThemePreference>("system");
  const [showGrid, setShowGridState] = useState<boolean>(false);
  const [shortcutsEnabled, setShortcutsEnabledState] = useState<boolean>(true);
  const [inputMode, setInputModeState] = useState<InputModePreference>("auto");
  const [lineWidthOverride, setLineWidthOverrideState] =
    useState<LineWidthDisplayMode | null>(null);
  const [detectedLineWidthMode, setDetectedLineWidthMode] =
    useState<LineWidthDisplayMode>("standard");
  const [currentDeviceKind, setCurrentDeviceKind] = useState<DeviceKind>("pc");
  const [editorLayout, setEditorLayoutState] = useState<EditorLayoutPreferences>(
    DEFAULT_EDITOR_LAYOUT
  );
  const [operationMode, setOperationModeState] =
    useState<CadOperationMode>("standard");
  const [fontSizePercent, setFontSizePercentState] =
    useState<UiFontSizePercent>(DEFAULT_FONT_SIZE_PERCENT);
  const [deviceSettings, setDeviceSettingsState] =
    useState<UserDeviceSettingsMatrix | null>(null);
  const [systemDark, setSystemDark] = useState(false);

  const persistDeviceCache = useCallback((next: UserDeviceSettingsMatrix) => {
    try {
      window.localStorage.setItem(
        DEVICE_SETTINGS_STORAGE_KEY,
        JSON.stringify(next)
      );
      const dk = detectCurrentDeviceKind();
      const active = next.profiles[dk];
      window.localStorage.setItem(THEME_STORAGE_KEY, active.theme);
      window.localStorage.setItem(
        GRID_STORAGE_KEY,
        active.showGrid ? "true" : "false"
      );
      window.localStorage.setItem(
        SHORTCUTS_ENABLED_STORAGE_KEY,
        active.shortcutsEnabled ? "true" : "false"
      );
      window.localStorage.setItem(INPUT_MODE_STORAGE_KEY, active.inputMode);
      saveLineWidthModeOverride(active.lineWidthMode);
      saveOperationModeToStorage(active.operationMode);
      saveFontSizeToStorage(normalizeFontSizePercent(next.fontSizePercent));
    } catch {
      // ignore storage errors
    }
  }, []);

  const setDeviceSettings = useCallback(
    (next: UserDeviceSettingsMatrix) => {
      setDeviceSettingsState(next);
      setOperationModeState(
        next.profiles[detectCurrentDeviceKind()].operationMode
      );
      persistDeviceCache(next);
    },
    [persistDeviceCache]
  );

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    let mounted = true;

    const syncFromStorage = () => {
      const savedLang = window.localStorage.getItem(LANG_STORAGE_KEY);
      const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
      const savedGrid = window.localStorage.getItem(GRID_STORAGE_KEY);
      const savedShortcuts = window.localStorage.getItem(
        SHORTCUTS_ENABLED_STORAGE_KEY
      );
      const savedInput = window.localStorage.getItem(INPUT_MODE_STORAGE_KEY);
      const savedDeviceJson = window.localStorage.getItem(
        DEVICE_SETTINGS_STORAGE_KEY
      );

      if (isSupportedLanguage(savedLang)) {
        setLanguageState(savedLang);
      }
      if (
        savedTheme === "light" ||
        savedTheme === "dark" ||
        savedTheme === "system"
      ) {
        setThemeState(savedTheme);
      }
      if (savedGrid === "true" || savedGrid === "false") {
        setShowGridState(savedGrid === "true");
      }
      if (savedShortcuts === "true" || savedShortcuts === "false") {
        setShortcutsEnabledState(savedShortcuts === "true");
      }
      if (
        savedInput === "auto" ||
        savedInput === "pc" ||
        savedInput === "tablet"
      ) {
        setInputModeState(savedInput);
      }
      if (savedDeviceJson) {
        try {
          const parsed = JSON.parse(savedDeviceJson) as unknown;
          setDeviceSettingsState(normalizeUserDeviceSettings(parsed));
        } catch {
          // ignore invalid cache
        }
      }
      setLineWidthOverrideState(readLineWidthModeOverride());
      setDetectedLineWidthMode(detectDefaultLineWidthMode());
      setCurrentDeviceKind(detectCurrentDeviceKind());
      setEditorLayoutState(readEditorLayoutFromStorage());
      setOperationModeState(readOperationModeFromStorage());
      setFontSizePercentState(readFontSizeFromStorage());
    };

    queueMicrotask(() => {
      syncFromStorage();
      setSystemDark(mq.matches);
    });

    // Hydrate authoritative per-user device settings matrix from DB when authenticated
    void fetch("/api/auth/me")
      .then(async (res) => {
        if (!mounted || !res.ok) return;
        const json = (await res.json()) as {
          authenticated?: boolean;
          user?: {
            preferredTheme?: string;
            showCanvasGrid?: boolean;
            deviceSettings?: unknown;
          };
        };
        if (!mounted || !json.authenticated || !json.user?.deviceSettings) {
          return;
        }
        const normalized = normalizeUserDeviceSettings(
          json.user.deviceSettings,
          {
            preferredTheme: json.user.preferredTheme,
            showCanvasGrid: json.user.showCanvasGrid,
          }
        );
        setDeviceSettingsState(normalized);
        persistDeviceCache(normalized);
        if (normalized.fontSizePercent) {
          const nextFontSize = normalizeFontSizePercent(normalized.fontSizePercent);
          setFontSizePercentState(nextFontSize);
          saveFontSizeToStorage(nextFontSize);
          applyFontSizeToDocument(nextFontSize);
        }
      })
      .catch(() => {
        // ignore network errors on offline/public view
      });

    const listener = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === LINE_WIDTH_MODE_STORAGE_KEY) {
        setLineWidthOverrideState(readLineWidthModeOverride());
      }
      if (!e.key || e.key === FONT_SIZE_STORAGE_KEY) {
        setFontSizePercentState(readFontSizeFromStorage());
      }
      syncFromStorage();
    };
    const onResize = () => {
      setDetectedLineWidthMode(detectDefaultLineWidthMode());
      setCurrentDeviceKind(detectCurrentDeviceKind());
    };
    mq.addEventListener("change", listener);
    window.addEventListener("storage", onStorage);
    window.addEventListener("resize", onResize);
    return () => {
      mounted = false;
      mq.removeEventListener("change", listener);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("resize", onResize);
    };
  }, [persistDeviceCache]);

  const activeDeviceProfile = deviceSettings
    ? deviceSettings.profiles[currentDeviceKind]
    : null;

  const effectiveTheme: ThemePreference = activeDeviceProfile
    ? activeDeviceProfile.theme
    : theme;
  const effectiveShowGrid: boolean = activeDeviceProfile
    ? activeDeviceProfile.showGrid
    : showGrid;
  const effectiveShortcutsEnabled: boolean = activeDeviceProfile
    ? activeDeviceProfile.shortcutsEnabled
    : shortcutsEnabled;
  const effectiveShowUndoRedoButtons: boolean = activeDeviceProfile
    ? activeDeviceProfile.showUndoRedoButtons
    : currentDeviceKind !== "pc";
  const effectiveInputMode: InputModePreference = activeDeviceProfile
    ? activeDeviceProfile.inputMode
    : inputMode;
  const effectiveLineWidthMode: LineWidthDisplayMode = activeDeviceProfile
    ? activeDeviceProfile.lineWidthMode
    : (lineWidthOverride ?? detectedLineWidthMode);
  const effectiveOperationMode: CadOperationMode = activeDeviceProfile
    ? activeDeviceProfile.operationMode
    : operationMode;

  const resolvedDark =
    effectiveTheme === "dark" || (effectiveTheme === "system" && systemDark);

  useEffect(() => {
    const root = document.documentElement;
    if (resolvedDark) {
      root.classList.add("dark");
      root.dataset.theme = "dark";
    } else {
      root.classList.remove("dark");
      root.dataset.theme = "light";
    }
  }, [resolvedDark]);

  useEffect(() => {
    applyFontSizeToDocument(fontSizePercent);
  }, [fontSizePercent]);

  const setLanguage = useCallback((lang: SupportedLanguage) => {
    setLanguageState(lang);
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  }, []);

  const setTheme = useCallback((nextTheme: ThemePreference) => {
    setThemeState(nextTheme);
    window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    setDeviceSettingsState((prev) => {
      if (!prev) return prev;
      const dk = detectCurrentDeviceKind();
      const val = prev.linked.theme
        ? {
            pc: { ...prev.profiles.pc, theme: nextTheme },
            tablet: { ...prev.profiles.tablet, theme: nextTheme },
            mobile: { ...prev.profiles.mobile, theme: nextTheme },
          }
        : {
            ...prev.profiles,
            [dk]: { ...prev.profiles[dk], theme: nextTheme },
          };
      const next = { ...prev, profiles: val };
      try {
        window.localStorage.setItem(
          DEVICE_SETTINGS_STORAGE_KEY,
          JSON.stringify(next)
        );
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const setShowGrid = useCallback((nextShow: boolean) => {
    setShowGridState(nextShow);
    window.localStorage.setItem(GRID_STORAGE_KEY, nextShow ? "true" : "false");
    setDeviceSettingsState((prev) => {
      if (!prev) return prev;
      const dk = detectCurrentDeviceKind();
      const val = prev.linked.showGrid
        ? {
            pc: { ...prev.profiles.pc, showGrid: nextShow },
            tablet: { ...prev.profiles.tablet, showGrid: nextShow },
            mobile: { ...prev.profiles.mobile, showGrid: nextShow },
          }
        : {
            ...prev.profiles,
            [dk]: { ...prev.profiles[dk], showGrid: nextShow },
          };
      return { ...prev, profiles: val };
    });
  }, []);

  const setShortcutsEnabled = useCallback((nextEnabled: boolean) => {
    setShortcutsEnabledState(nextEnabled);
    window.localStorage.setItem(
      SHORTCUTS_ENABLED_STORAGE_KEY,
      nextEnabled ? "true" : "false"
    );
  }, []);

  const setInputMode = useCallback((nextMode: InputModePreference) => {
    setInputModeState(nextMode);
    window.localStorage.setItem(INPUT_MODE_STORAGE_KEY, nextMode);
  }, []);

  const setLineWidthOverride = useCallback(
    (nextMode: LineWidthDisplayMode | null) => {
      setLineWidthOverrideState(nextMode);
      saveLineWidthModeOverride(nextMode);
    },
    []
  );

  const setEditorLayout = useCallback(
    (
      next:
        | EditorLayoutPreferences
        | ((prev: EditorLayoutPreferences) => EditorLayoutPreferences)
    ) => {
      setEditorLayoutState((prev) => {
        const resolved = typeof next === "function" ? next(prev) : next;
        saveEditorLayoutToStorage(resolved);
        return resolved;
      });
    },
    []
  );

  const setOperationMode = useCallback(
    (nextMode: CadOperationMode) => {
      setOperationModeState(nextMode);
      saveOperationModeToStorage(nextMode);
      setDeviceSettingsState((prev) => {
        if (!prev) return prev;
        const dk = detectCurrentDeviceKind();
        const nextProfiles = prev.linked.operationMode
          ? {
              pc: { ...prev.profiles.pc, operationMode: nextMode },
              tablet: { ...prev.profiles.tablet, operationMode: nextMode },
              mobile: { ...prev.profiles.mobile, operationMode: nextMode },
            }
          : {
              ...prev.profiles,
              [dk]: { ...prev.profiles[dk], operationMode: nextMode },
            };
        const updated: UserDeviceSettingsMatrix = {
          ...prev,
          profiles: nextProfiles,
        };
        persistDeviceCache(updated);
        // Best-effort account persistence when logged in
        void fetch("/api/settings/device", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deviceSettings: updated }),
        }).catch(() => {});
        return updated;
      });
    },
    [persistDeviceCache]
  );

  const setFontSizePercent = useCallback((nextPercent: UiFontSizePercent) => {
    const normalized = normalizeFontSizePercent(nextPercent);
    setFontSizePercentState(normalized);
    applyFontSizeToDocument(normalized);
    saveFontSizeToStorage(normalized);
    setDeviceSettingsState((prev) => {
      if (!prev) return prev;
      const updated: UserDeviceSettingsMatrix = {
        ...prev,
        fontSizePercent: normalized,
      };
      try {
        window.localStorage.setItem(
          DEVICE_SETTINGS_STORAGE_KEY,
          JSON.stringify(updated)
        );
      } catch {
        // ignore storage errors
      }
      return updated;
    });
    void fetch("/api/settings/device", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fontSizePercent: normalized }),
    }).catch(() => {});
  }, []);

  const t = useCallback(
    (key: TranslationKey) => translate(language, key),
    [language]
  );

  const value = useMemo(
    () => ({
      language,
      setLanguage,
      t,
      theme: effectiveTheme,
      resolvedDark,
      setTheme,
      showGrid: effectiveShowGrid,
      setShowGrid,
      shortcutsEnabled: effectiveShortcutsEnabled,
      setShortcutsEnabled,
      showUndoRedoButtons: effectiveShowUndoRedoButtons,
      inputMode: effectiveInputMode,
      setInputMode,
      lineWidthMode: effectiveLineWidthMode,
      lineWidthOverride,
      detectedLineWidthMode,
      setLineWidthOverride,
      editorLayout,
      setEditorLayout,
      operationMode: effectiveOperationMode,
      setOperationMode,
      fontSizePercent,
      setFontSizePercent,
      currentDeviceKind,
      deviceSettings,
      setDeviceSettings,
    }),
    [
      language,
      setLanguage,
      t,
      effectiveTheme,
      resolvedDark,
      setTheme,
      effectiveShowGrid,
      setShowGrid,
      effectiveShortcutsEnabled,
      setShortcutsEnabled,
      effectiveShowUndoRedoButtons,
      effectiveInputMode,
      setInputMode,
      effectiveLineWidthMode,
      lineWidthOverride,
      detectedLineWidthMode,
      setLineWidthOverride,
      editorLayout,
      setEditorLayout,
      effectiveOperationMode,
      setOperationMode,
      fontSizePercent,
      setFontSizePercent,
      currentDeviceKind,
      deviceSettings,
      setDeviceSettings,
    ]
  );

  return (
    <PreferencesContext.Provider value={value}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function useAppPreferences() {
  return useContext(PreferencesContext);
}

export function LanguageThemeControls() {
  const { language, setLanguage, theme, setTheme, t } = useAppPreferences();

  return (
    <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
      <select
        aria-label="Language selector"
        value={language}
        onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
        className="max-w-[9.5rem] sm:max-w-none min-w-0 truncate rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 sm:py-1 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
      >
        {SUPPORTED_LANGUAGES.map((code) => (
          <option key={code} value={code}>
            {LANGUAGE_LABELS[code]}
          </option>
        ))}
      </select>

      <div className="inline-flex shrink-0 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5 text-xs">
        {(["light", "dark", "system"] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            onClick={() => setTheme(mode)}
            className={`whitespace-nowrap rounded px-2 py-0.5 font-medium transition ${
              theme === mode
                ? "bg-blue-600 text-white"
                : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            {mode === "light"
              ? t("theme.light")
              : mode === "dark"
                ? t("theme.dark")
                : t("theme.system")}
          </button>
        ))}
      </div>
    </div>
  );
}
