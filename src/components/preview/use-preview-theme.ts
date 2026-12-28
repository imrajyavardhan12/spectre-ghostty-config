"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { ThemeCatalogEntry } from "@/lib/utils/theme-catalog";
import { DARK_QUERY } from "@/lib/hooks/use-media-query";
import { findTheme, loadThemes, themeToConfig } from "@/lib/utils/themes";
import { resolvePreviewThemeName, type PreviewTheme } from "@/lib/ghostty/preview-theme";

function subscribeToAppearance(onChange: () => void) {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * Resolve the `theme` option for the preview only; the exported config is
 * unaffected. Light/dark pairs follow the system appearance, as in Ghostty.
 */
export function usePreviewTheme(themeValue: unknown): PreviewTheme {
  const prefersDark = useSyncExternalStore(
    subscribeToAppearance,
    () => window.matchMedia(DARK_QUERY).matches,
    () => true
  );
  const name = resolvePreviewThemeName(themeValue, prefersDark);
  const [themes, setThemes] = useState<ThemeCatalogEntry[] | null>(null);
  // Only the theme that was waiting when loading failed: choosing another one tries again.
  const [failedName, setFailedName] = useState<string | null>(null);

  useEffect(() => {
    if (!name) return;
    let cancelled = false;
    loadThemes().then(
      (loaded) => !cancelled && setThemes(loaded),
      () => !cancelled && setFailedName(name)
    );
    return () => {
      cancelled = true;
    };
  }, [name]);

  const theme = useMemo(() => (themes && name ? findTheme(themes, name) : undefined), [themes, name]);
  const themeConfig = useMemo(() => (theme ? themeToConfig(theme) : null), [theme]);

  if (!name) return { themeConfig, themeName: null, status: name === null ? "unreadable" : "none" };
  if (theme) return { themeConfig, themeName: theme.name, status: theme.name === name ? "ready" : "other-case" };
  if (themes) return { themeConfig, themeName: name, status: "unknown" };
  return { themeConfig, themeName: name, status: failedName === name ? "failed" : "loading" };
}
