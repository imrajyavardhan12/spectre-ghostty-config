"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { CloudOff, Moon, RefreshCw, Search, SearchX, Sparkles, Sun, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeCard, ThemeCardSkeleton } from "./ThemeCard";
import { cn } from "@/lib/utils";
import type { ThemeCatalogEntry } from "@/lib/utils/theme-catalog";
import { FEATURED_THEMES, loadThemes, themeToConfig } from "@/lib/utils/themes";
import { THEME_CONFIG_KEYS } from "@/lib/utils/theme-config";
import { useConfigStore } from "@/lib/store/config-store";

type FilterType = "all" | "dark" | "light" | "featured";

const GRID_CLASS = "grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

const FILTERS: { value: FilterType; label: string; icon?: React.ReactNode }[] = [
  { value: "all", label: "All" },
  { value: "featured", label: "Featured", icon: <Sparkles className="size-3.5" aria-hidden="true" /> },
  { value: "dark", label: "Dark", icon: <Moon className="size-3.5" aria-hidden="true" /> },
  { value: "light", label: "Light", icon: <Sun className="size-3.5" aria-hidden="true" /> },
];

const isFeatured = (theme: ThemeCatalogEntry) => FEATURED_THEMES.includes(theme.name);

/** The themes to show, featured ones first. A search covers every theme while Featured is selected. */
function findThemes(themes: ThemeCatalogEntry[], query: string, filter: FilterType): ThemeCatalogEntry[] {
  const lowered = query.toLowerCase();
  const matches = themes.filter((theme) => {
    if (!theme.name.toLowerCase().includes(lowered)) return false;
    if (filter === "all") return true;
    if (filter === "featured") return query !== "" || isFeatured(theme);
    return theme.appearance === filter;
  });
  return [...matches.filter(isFeatured), ...matches.filter((theme) => !isFeatured(theme))];
}

interface ThemeBrowserProps {
  /** Called after a theme is written to the config. */
  onApplied?: (theme: ThemeCatalogEntry) => void;
}

export function ThemeBrowser({ onApplied }: ThemeBrowserProps = {}) {
  const [themes, setThemes] = useState<ThemeCatalogEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Bumped by "Try again" to load the themes once more without reloading the page.
  const [attempt, setAttempt] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<FilterType>("featured");
  const [appliedTheme, setAppliedTheme] = useState<string | null>(null);
  const loadConfig = useConfigStore((state) => state.loadConfig);

  useEffect(() => {
    let cancelled = false;
    loadThemes().then(
      (loaded) => !cancelled && setThemes(loaded),
      (reason: unknown) =>
        !cancelled && setError(reason instanceof Error ? reason.message : "Failed to load themes")
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const handleRetry = () => {
    setError(null);
    setAttempt((current) => current + 1);
  };

  // Whitespace alone is not a search.
  const query = searchQuery.trim();
  // Several hundred cards can come or go at once, so the field and the filter buttons update first.
  const shownQuery = useDeferredValue(query);
  const shownFilter = useDeferredValue(filter);
  const shownThemes = useMemo(
    () => findThemes(themes ?? [], shownQuery, shownFilter),
    [themes, shownQuery, shownFilter]
  );

  const clearSearch = () => {
    setSearchQuery("");
    searchInputRef.current?.focus();
  };

  const handleApplyTheme = useCallback(
    (theme: ThemeCatalogEntry) => {
      // Keep every setting that isn't part of a theme.
      const newConfig = { ...useConfigStore.getState().config };
      THEME_CONFIG_KEYS.forEach((key) => {
        delete newConfig[key];
      });
      Object.assign(newConfig, themeToConfig(theme));

      // Pass theme name to store for export comment
      loadConfig(newConfig, theme.name);
      setAppliedTheme(theme.name);
      onApplied?.(theme);
    },
    [loadConfig, onApplied]
  );

  if (error) {
    return (
      <div
        role="alert"
        className="mt-8 flex flex-col items-center gap-2.5 rounded-xl border border-border bg-card px-6 py-16 text-center"
      >
        <span className="grid size-10 place-items-center rounded-[10px] bg-destructive-soft text-destructive-foreground">
          <CloudOff className="size-5" aria-hidden="true" />
        </span>
        <p className="text-[15px] font-semibold">Failed to load themes</p>
        <p className="max-w-[360px] text-[13px] leading-normal text-muted-foreground">
          The themes couldn&apos;t be loaded. Check your connection and try again. Your editor
          settings aren&apos;t affected.
        </p>
        <p className="max-w-[360px] font-mono text-xs break-words text-subtle-foreground">{error}</p>
        <Button onClick={handleRetry} className="mt-1.5">
          <RefreshCw className="size-3.5" aria-hidden="true" />
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div>
      {/* Search and filters */}
      <div className="mt-7 flex flex-wrap items-center gap-2.5">
        <div className="flex h-10 min-w-0 flex-[1_1_260px] items-center gap-2 rounded-[9px] border border-input bg-field px-3 focus-within:ring-2 focus-within:ring-ring">
          <Search className="size-4 shrink-0 text-subtle-foreground" aria-hidden="true" />
          <input
            ref={searchInputRef}
            type="search"
            aria-label="Search themes"
            placeholder="Search themes"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-full min-w-0 flex-1 appearance-none bg-transparent text-sm outline-none placeholder:text-subtle-foreground [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={clearSearch}
              className="grid size-7 shrink-0 place-items-center rounded-md text-subtle-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div
          className="flex gap-0.5 overflow-x-auto rounded-[9px] bg-muted p-[3px] max-sm:w-full"
          role="group"
          aria-label="Filter themes"
        >
          {FILTERS.map((btn) => (
            <button
              key={btn.value}
              type="button"
              onClick={() => setFilter(btn.value)}
              aria-pressed={filter === btn.value}
              className={cn(
                "flex h-[34px] flex-none items-center gap-1.5 rounded-[7px] px-3 text-[13px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring max-sm:flex-1 max-sm:justify-center max-sm:px-2",
                filter === btn.value
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {btn.icon}
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* Always mounted so screen readers announce the count when it appears. */}
      <div className={cn("text-[13px] text-muted-foreground", themes && "mt-[18px]")} aria-live="polite">
        {themes &&
          (shownThemes.length === themes.length
            ? `${themes.length} themes`
            : `${shownThemes.length} of ${themes.length} themes`)}
      </div>

      {/* Theme grid */}
      {!themes ? (
        <div
          className={cn(GRID_CLASS, "mt-3.5 max-sm:[&>*:nth-child(n+5)]:hidden")}
          aria-busy="true"
          aria-label="Loading themes"
        >
          {Array(8)
            .fill(0)
            .map((_, i) => (
              <ThemeCardSkeleton key={i} />
            ))}
        </div>
      ) : shownThemes.length > 0 ? (
        <div id="theme-results" className={cn(GRID_CLASS, "mt-3.5")}>
          {shownThemes.map((theme) => (
            <ThemeCard
              key={theme.name}
              theme={theme}
              isActive={appliedTheme === theme.name}
              onApply={handleApplyTheme}
            />
          ))}
        </div>
      ) : (
        <div className="mt-8 flex flex-col items-center gap-2.5 rounded-xl border border-dashed border-border-strong px-6 py-16 text-center">
          <SearchX className="size-[22px] text-subtle-foreground" aria-hidden="true" />
          <p className="text-[15px] font-medium">No themes found</p>
          <p className="max-w-[340px] text-[13px] leading-normal text-muted-foreground">
            Nothing matches “{shownQuery}”
            {shownFilter === "dark" || shownFilter === "light" ? ` in ${shownFilter} themes` : ""}.
          </p>
          <Button variant="outline" onClick={clearSearch} className="mt-1.5">
            Clear search
          </Button>
        </div>
      )}
    </div>
  );
}
