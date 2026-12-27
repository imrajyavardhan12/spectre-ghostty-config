"use client";

import { useEffect, useLayoutEffect, useRef, useState, useCallback, useMemo } from "react";
import { Loader2, MonitorX, RefreshCw, Monitor } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConfigStore } from "@/lib/store/config-store";
import { initGhostty } from "@/lib/ghostty/init";
import {
  getPreviewSignature,
  mapConfigToTerminalOptions,
  resolvePreviewColors,
  resolveTitleColor,
  resolveWindowColors,
} from "@/lib/ghostty/config-mapper";
import { generateDemoContent, isCompactDemoWidth } from "@/lib/ghostty/demo-content";
import { loadGhosttyFont } from "@/lib/ghostty/preview-font";
import { getPreviewThemeNotice, mergePreviewTheme } from "@/lib/ghostty/preview-theme";
import { REDUCED_MOTION_QUERY, useMediaQuery } from "@/lib/hooks/use-media-query";
import { usePreviewTheme } from "./use-preview-theme";
import { cn } from "@/lib/utils";
import { detectClientOS, type ClientOS } from "@/lib/platform";
import type { ITerminalAddon, Terminal as GhosttyTerminal } from "ghostty-web";

interface GhosttyPreviewProps {
  /** Offered beside Retry when the preview can't start, so the config is one click away. */
  onViewConfig?: () => void;
}

/** `loading` is what starts the terminal: at first, on Retry, and when the effects run again. */
type LoadingState = "loading" | "ready" | "error";
type FitAddonLike = ITerminalAddon & { fit: () => void };

// ghostty-web ignores fit() for 50 ms after a resize; wait a little longer before the last one.
const FIT_SETTLE_MS = 60;
const DEBOUNCE_MS = 300;

export function GhosttyPreview({ onViewConfig }: GhosttyPreviewProps) {
  const [loadingState, setLoadingState] = useState<LoadingState>("loading");
  const [error, setError] = useState<string | null>(null);
  const [clientOS] = useState<ClientOS>(() => detectClientOS());
  const [fontArrivedLate, setFontArrivedLate] = useState(false);
  const [gridSize, setGridSize] = useState<{ cols: number; rows: number } | null>(null);
  
  const containerRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<GhosttyTerminal | null>(null);
  const fitAddonRef = useRef<FitAddonLike | null>(null);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const fitTimerRef = useRef<NodeJS.Timeout | null>(null);
  const creationRequestRef = useRef(0);
  const isInitializedRef = useRef(false);
  
  // Use selectors to properly subscribe to config changes
  const storeConfig = useConfigStore((state) => state.config);
  const appliedThemeName = useConfigStore((state) => state.appliedTheme);
  // Ghostty's `theme` option, resolved for the preview only.
  const previewTheme = usePreviewTheme(storeConfig.theme);
  const config = useMemo(
    () => mergePreviewTheme(storeConfig, previewTheme.themeConfig),
    [storeConfig, previewTheme.themeConfig]
  );
  const themeNotice = getPreviewThemeNotice(previewTheme);
  // Label shown in the demo: a theme applied from the browser, else `theme`.
  const appliedTheme = appliedThemeName ?? previewTheme.themeName;
  const reducedMotion = useMediaQuery(REDUCED_MOTION_QUERY);
  const previewSignature = useMemo(
    () => `${getPreviewSignature(config, appliedTheme, reducedMotion)}${fontArrivedLate ? " with font" : ""}`,
    [config, appliedTheme, reducedMotion, fontArrivedLate]
  );
  const configRef = useRef(config);
  const reducedMotionRef = useRef(reducedMotion);
  const appliedThemeRef = useRef(appliedTheme);
  const previewSignatureRef = useRef(previewSignature);
  const lastCreatedSignatureRef = useRef<string | null>(null);
  // Which sample layout is on screen, so a resize across the width threshold can swap it.
  const writtenCompactRef = useRef<boolean | null>(null);
  // A layout effect, so the effects below and the async terminal setup always see the latest values.
  useLayoutEffect(() => {
    configRef.current = config;
    reducedMotionRef.current = reducedMotion;
    appliedThemeRef.current = appliedTheme;
    previewSignatureRef.current = previewSignature;
  }, [config, reducedMotion, appliedTheme, previewSignature]);

  // Fit the terminal to its box, then report the grid it ended up with.
  const fitAndMeasure = useCallback((fitAddon: FitAddonLike | null) => {
    fitAddon?.fit();
    const term = terminalRef.current;
    if (!term || typeof term.cols !== "number" || typeof term.rows !== "number") return;
    const { cols, rows } = term;
    setGridSize((prev) => (prev?.cols === cols && prev.rows === rows ? prev : { cols, rows }));
  }, []);

  const writeContent = useCallback(
    (term: GhosttyTerminal, fitAddon: FitAddonLike) => {
      if (terminalRef.current !== term || fitAddonRef.current !== fitAddon) return;

      term.write("\x1bc");
      const { selectionBackground, selectionForeground } = resolvePreviewColors(configRef.current);
      const colors = { ...resolveWindowColors(configRef.current), selectionBackground, selectionForeground };
      term.write(generateDemoContent(appliedThemeRef.current, clientOS, term.cols, colors));
      writtenCompactRef.current = isCompactDemoWidth(term.cols);

      if (fitTimerRef.current) {
        clearTimeout(fitTimerRef.current);
      }
      fitTimerRef.current = setTimeout(() => {
        if (terminalRef.current === term && fitAddonRef.current === fitAddon) {
          fitAndMeasure(fitAddon);
        }
      }, 10);
    },
    [clientOS, fitAndMeasure]
  );

  const disposeTerminal = useCallback(() => {
    if (fitTimerRef.current) {
      clearTimeout(fitTimerRef.current);
      fitTimerRef.current = null;
    }
    writtenCompactRef.current = null;
    if (terminalRef.current) {
      terminalRef.current.dispose();
      terminalRef.current = null;
    }
    if (fitAddonRef.current) {
      fitAddonRef.current.dispose();
      fitAddonRef.current = null;
    }
    // Clear the container
    if (containerRef.current) {
      containerRef.current.innerHTML = "";
    }
  }, []);

  const createTerminal = useCallback(async () => {
    if (!containerRef.current) return;

    const requestId = ++creationRequestRef.current;
    const isCurrentRequest = () =>
      requestId === creationRequestRef.current &&
      containerRef.current !== null;

    let createdTerm: GhosttyTerminal | null = null;
    let createdFitAddon: FitAddonLike | null = null;
    const disposeCreatedResources = () => {
      const term = createdTerm;
      const fitAddon = createdFitAddon;
      createdTerm = null;
      createdFitAddon = null;
      term?.dispose();
      fitAddon?.dispose();
    };

    try {
      const font = loadGhosttyFont();
      const [ghostty] = await Promise.all([initGhostty(), font.ready]);
      if (!isCurrentRequest()) return;

      const { Terminal, FitAddon } = await import("ghostty-web");
      if (!isCurrentRequest()) return;

      // Dispose existing terminal first. A request id prevents an older
      // in-flight initialization from attaching itself after an unmount or a
      // newer config change.
      disposeTerminal();

      const configForTerminal = configRef.current;
      const signatureForTerminal = previewSignatureRef.current;
      const options = mapConfigToTerminalOptions(configForTerminal, reducedMotionRef.current);

      if (!font.settled) {
        // Opening without the font: its arrival changes the signature, which draws the preview again.
        void font.loaded.then((loaded) => {
          if (loaded) setFontArrivedLate(true);
        });
      }
      createdTerm = new Terminal({ ...options, ghostty });
      createdFitAddon = new FitAddon();

      createdTerm.loadAddon(createdFitAddon);
      const container = containerRef.current;
      if (!container || !isCurrentRequest()) {
        disposeCreatedResources();
        return;
      }
      // ghostty-web's open() ends with this.focus(). The preview is created and
      // re-created while the user edits settings, so that would move keyboard
      // focus out of the field they're typing in. Suppress it for open() only;
      // clicking the terminal still focuses it directly.
      const term = createdTerm;
      Object.defineProperty(term, "focus", { value: () => {}, configurable: true });
      try {
        term.open(container);
      } finally {
        delete (term as { focus?: unknown }).focus;
      }

      if (!isCurrentRequest()) {
        disposeCreatedResources();
        return;
      }

      terminalRef.current = createdTerm;
      fitAddonRef.current = createdFitAddon;
      isInitializedRef.current = true;
      lastCreatedSignatureRef.current = signatureForTerminal;

      setTimeout(() => {
        if (terminalRef.current !== createdTerm || !containerRef.current) return;
        fitAndMeasure(createdFitAddon);
        if (createdTerm && createdFitAddon) {
          writeContent(createdTerm, createdFitAddon);
        }
      }, 50);

      setLoadingState("ready");
    } catch (err) {
      // A stale request may have been invalidated by unmounting the preview or
      // starting another initialization. It must not overwrite the current
      // UI state, but any locally-created resources still need cleanup.
      if (!isCurrentRequest()) {
        disposeCreatedResources();
        return;
      }

      disposeCreatedResources();
      setGridSize(null);
      console.error("Failed to initialize Ghostty preview:", err);
      setError(err instanceof Error ? err.message : "Failed to load preview");
      setLoadingState("error");
    }
  }, [disposeTerminal, fitAndMeasure, writeContent]);

  useEffect(() => {
    if (loadingState === "loading") {
      // It sets state only after awaiting the engine, which the rule can't see.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void createTerminal();
    }
  }, [loadingState, createTerminal]);

  // Debounced recreation when preview-relevant config changes (after initial load)
  useEffect(() => {
    // Skip if not yet initialized. Comparing the mapped preview signature avoids
    // tearing down the terminal when unmapped options (keybinds, scrollback,
    // font-style) change, or when the initial loading
    // state simply flips to ready.
    if (!isInitializedRef.current || loadingState !== "ready") {
      return;
    }

    if (lastCreatedSignatureRef.current === previewSignature) {
      // Cancel any in-flight rebuild for a superseded signature without touching the live terminal.
      creationRequestRef.current += 1;
      return;
    }

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      if (lastCreatedSignatureRef.current !== previewSignatureRef.current) {
        void createTerminal();
      }
    }, DEBOUNCE_MS);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [previewSignature, loadingState, createTerminal]);

  // Cleanup on unmount. Invalidate pending initialization before disposing,
  // otherwise a late WASM import could attach a terminal to a container that
  // is no longer mounted. Fast Refresh and <Activity> also run this, then run
  // the effects again with state kept: going back to loading makes the effect above
  // create a new terminal instead of leaving a "ready" preview with nothing in it.
  useEffect(() => {
    return () => {
      creationRequestRef.current += 1;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      disposeTerminal();
      setLoadingState("loading");
    };
  }, [disposeTerminal]);

  // Refit whenever the terminal's box changes size: window resizes, and the
  // pane opening, collapsing, or changing width.
  useEffect(() => {
    const container = containerRef.current;
    if (loadingState !== "ready" || !container) return;

    const refit = () => {
      const fitAddon = fitAddonRef.current;
      fitAndMeasure(fitAddon);
      // The sample is laid out for the width it was written at. Rewrite it when
      // a resize crosses the narrow/wide threshold.
      const term = terminalRef.current;
      const written = writtenCompactRef.current;
      if (term && fitAddon && written !== null && isCompactDemoWidth(term.cols) !== written) {
        writeContent(term, fitAddon);
      }
    };
    // ghostty-web's fit() does nothing for 50 ms after a resize, so a resize that
    // lands inside that window would never be applied. Refit once more after it.
    let trailingRefit: ReturnType<typeof setTimeout> | undefined;
    const observer = new ResizeObserver(() => {
      refit();
      clearTimeout(trailingRefit);
      trailingRefit = setTimeout(refit, FIT_SETTLE_MS);
    });
    observer.observe(container);
    return () => {
      clearTimeout(trailingRefit);
      observer.disconnect();
    };
  }, [loadingState, fitAndMeasure, writeContent]);

  const { background, foreground } = resolvePreviewColors(config);
  const isGtkDecoration = clientOS === "linux";
  const softTitleColor = resolveTitleColor(background, foreground, 0.6);

  return (
    <div className="flex h-full w-full flex-col gap-2.5">
      <div
        className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border transition-all duration-300"
        style={{ backgroundColor: background }}
      >
        {/* Window chrome */}
        <div className="flex items-center justify-between px-3 py-2.5 border-b border-white/10">
          <div className="flex w-full items-center gap-2">
            {!isGtkDecoration && (
              <div className="flex gap-1.5" aria-hidden="true">
                {[0, 1, 2].map((dot) => (
                  <span
                    key={dot}
                    className="size-[9px] rounded-full"
                    style={{ backgroundColor: foreground, opacity: 0.25 }}
                  />
                ))}
              </div>
            )}
            <span
              className={cn("text-xs", !isGtkDecoration && "ml-1")}
              style={{ color: isGtkDecoration ? resolveTitleColor(background, foreground, 1) : softTitleColor }}
            >
              Ghostty Preview
            </span>
            <span className="flex-1" />
            {loadingState === "ready" && gridSize && (
              <span className="font-mono text-[11px]" style={{ color: softTitleColor }}>
                {gridSize.cols}×{gridSize.rows}
              </span>
            )}
          </div>
        </div>

        {/* Terminal content */}
        <div
          className="relative min-h-0 flex-1"
          style={{ backgroundColor: background }}
        >
          {loadingState === "loading" && (
            <div
              role="status"
              aria-live="polite"
              aria-atomic="true"
              className="absolute inset-0 z-10 flex flex-col gap-2.5 bg-card p-4 text-foreground"
            >
              {["46%", "68%", "38%"].map((width, i) => (
                <div
                  key={width}
                  aria-hidden="true"
                  className="h-2.5 rounded-[3px] bg-muted motion-safe:animate-pulse"
                  style={{ width, animationDelay: `${i * 150}ms` }}
                />
              ))}
              <div className="flex flex-1 flex-col items-center justify-center gap-2.5 text-center">
                <Loader2
                  aria-hidden="true"
                  className="size-5 text-muted-foreground motion-safe:animate-spin"
                />
                <p className="text-[13px]">Starting Ghostty…</p>
                <p className="text-xs text-muted-foreground">Loading the terminal engine. First run only.</p>
              </div>
            </div>
          )}

          {loadingState === "error" && (
            <div
              role="alert"
              aria-atomic="true"
              className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-card p-6 text-center text-foreground"
            >
              <span className="grid size-10 place-items-center rounded-[10px] bg-destructive-soft text-destructive-foreground">
                <MonitorX aria-hidden="true" className="size-5" />
              </span>
              <p className="text-[15px] font-semibold">Preview couldn&apos;t start</p>
              <p className="max-w-[300px] text-[13px] leading-normal text-pretty text-muted-foreground">
                The terminal engine failed to load. Your settings are safe and the config is still up to date.
              </p>
              {error && <p className="font-mono text-[11px] text-subtle-foreground">{error}</p>}
              <div className="mt-1 flex gap-2">
                <Button
                  size="sm"
                  onClick={() => setLoadingState("loading")}
                >
                  <RefreshCw aria-hidden="true" className="size-3.5" />
                  Retry
                </Button>
                {onViewConfig && (
                  <Button variant="outline" size="sm" onClick={onViewConfig}>
                    View config
                  </Button>
                )}
              </div>
            </div>
          )}

          <div
            ref={containerRef}
            className={cn(
              "w-full h-full",
              loadingState !== "ready" && "invisible"
            )}
            style={{ padding: "8px" }}
          />
        </div>

        {loadingState === "ready" && themeNotice && (
          <p
            role="status"
            // Spectre's own colors: a theme's may be too close to each other to read small text in.
            className="shrink-0 border-t border-border bg-card px-3 py-2 text-[11px] text-muted-foreground"
          >
            {themeNotice}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span
          aria-hidden="true"
          className={cn(
            "size-1.5 rounded-full",
            loadingState === "ready" ? "bg-success" : loadingState === "error" ? "bg-destructive" : "bg-warning"
          )}
        />
        {loadingState === "ready"
          ? "Live — updates as you edit"
          : loadingState === "error"
            ? "Preview unavailable"
            : "Loading preview"}
        <span className="flex-1" />
        <span className="font-mono text-subtle-foreground">libghostty · wasm</span>
      </div>
    </div>
  );
}

// Opens the preview pane; it sits in the floating pill with the config button.
export function PreviewToggleButton({ onOpen }: { onOpen: (opener: HTMLElement) => void }) {
  return (
    <Button
      data-focus-fallback="preview"
      onClick={(event) => onOpen(event.currentTarget)}
      aria-label="Open Preview"
      variant="ghost"
      className="h-9 gap-2 px-3.5"
    >
      <Monitor className="size-4" />
      <span className="hidden sm:inline">Preview</span>
    </Button>
  );
}
