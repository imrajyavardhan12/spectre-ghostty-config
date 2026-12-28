"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Ghostty } from "ghostty-web";
import { Loader2, MonitorX, RefreshCw, Monitor } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useConfigStore } from "@/lib/store/config-store";
import { initGhostty } from "@/lib/ghostty/init";
import { getPreviewSignature, mapConfigToTerminalOptions } from "@/lib/ghostty/config-mapper";
import { generateDemoContent } from "@/lib/ghostty/demo-content";
import { getShownBackground, resolvePreviewColors } from "@/lib/ghostty/preview-colors";
import { loadGhosttyFont } from "@/lib/ghostty/preview-font";
import { drawPreview } from "@/lib/ghostty/preview-renderer";
import { getPreviewThemeNotice, mergePreviewTheme } from "@/lib/ghostty/preview-theme";
import { resolvePreviewWindow } from "@/lib/ghostty/preview-window";
import { DARK_QUERY, REDUCED_MOTION_QUERY, useMediaQuery } from "@/lib/hooks/use-media-query";
import { PREVIEW_PLATFORMS, usePreviewPlatform } from "@/lib/hooks/use-preview-platform";
import { PreviewTitleBar } from "./PreviewTitleBar";
import { usePreviewTheme } from "./use-preview-theme";
import { cn } from "@/lib/utils";

interface GhosttyPreviewProps {
  /** Offered beside Retry when the preview can't start, so the config is one click away. */
  onViewConfig?: () => void;
}

/** `loading` is what starts the engine: at first, and on Retry. */
type LoadingState = "loading" | "ready" | "error";

// Ghostty's cursor blink interval.
const CURSOR_BLINK_MS = 600;

export function GhosttyPreview({ onViewConfig }: GhosttyPreviewProps) {
  const [loadingState, setLoadingState] = useState<LoadingState>("loading");
  const [ghostty, setGhostty] = useState<Ghostty | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [platform, choosePlatform] = usePreviewPlatform();
  const [fontArrivals, setFontArrivals] = useState(0);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [gridSize, setGridSize] = useState<{ cols: number; rows: number } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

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
  const previewSignature = getPreviewSignature(config, appliedTheme, reducedMotion, platform);
  // A layout effect, so the drawing effect below always sees the values its signature was made from.
  const latestRef = useRef({ config, appliedTheme, reducedMotion, platform });
  useLayoutEffect(() => {
    latestRef.current = { config, appliedTheme, reducedMotion, platform };
  }, [config, appliedTheme, reducedMotion, platform]);

  const fail = useCallback((reason: unknown) => {
    console.error("Failed to initialize Ghostty preview:", reason);
    setError(reason instanceof Error ? reason.message : "Failed to load preview");
    setLoadingState("error");
  }, []);

  useEffect(() => {
    if (loadingState !== "loading") return;
    let isCurrent = true;
    const font = loadGhosttyFont();
    Promise.all([initGhostty(), font.ready]).then(
      ([engine]) => {
        if (!isCurrent) return;
        setGhostty(engine);
        setLoadingState("ready");
      },
      (reason: unknown) => {
        if (isCurrent) fail(reason);
      }
    );
    return () => {
      isCurrent = false;
    };
  }, [loadingState, fail]);

  // The first drawing waits only so long for the font. Draw again for each of its files that comes after that.
  useEffect(() => {
    const font = loadGhosttyFont();
    if (font.settled) return;
    let isCurrent = true;
    for (const file of font.files) {
      void file.then((loaded) => {
        if (loaded && isCurrent) setFontArrivals((count) => count + 1);
      });
    }
    return () => {
      isCurrent = false;
    };
  }, []);

  // Follow the size of the terminal's box: the window resizing, and the pane opening or changing width.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = container;
      setBox((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (loadingState !== "ready" || !ghostty || !canvas) return;

    const latest = latestRef.current;
    const options = mapConfigToTerminalOptions(latest.config, latest.reducedMotion, latest.platform);
    let drawing;
    try {
      drawing = drawPreview(canvas, ghostty, options, box, (cols, rows, fillsWindow) =>
        generateDemoContent(latest.appliedTheme, latest.platform, cols, rows, fillsWindow)
      );
    } catch (reason) {
      // Only drawing can tell that it doesn't work.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      fail(reason);
      return;
    }
    if (!drawing) return;
    const { cols, rows, paint } = drawing;
    setGridSize((prev) => (prev?.cols === cols && prev.rows === rows ? prev : { cols, rows }));

    if (!options.cursorBlink) return;
    let cursorShown = true;
    const blink = setInterval(() => {
      cursorShown = !cursorShown;
      paint(cursorShown);
    }, CURSOR_BLINK_MS);
    return () => clearInterval(blink);
  }, [loadingState, ghostty, box, previewSignature, fontArrivals, fail]);

  const colors = resolvePreviewColors(config);
  const background = getShownBackground(colors);
  const prefersDark = useMediaQuery(DARK_QUERY);
  const { bars, radius } = resolvePreviewWindow(config, platform, colors, prefersDark);

  return (
    <div className="flex h-full w-full flex-col gap-2.5">
      <div
        data-preview-window={platform}
        className="flex min-h-0 flex-1 flex-col overflow-hidden border border-border transition-[background-color,border-radius] duration-300 motion-reduce:transition-none"
        style={{ backgroundColor: background, borderRadius: radius }}
      >
        {bars.map((bar) => (
          <PreviewTitleBar key={bar.kind} bar={bar} />
        ))}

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

          {/* The canvas is taken out of the flow, so its own size never holds the box open. */}
          <div ref={containerRef} className="absolute inset-0 overflow-hidden">
            <canvas
              ref={canvasRef}
              role="img"
              aria-label="Sample terminal text drawn with your settings"
              className={cn("absolute left-0 top-0", loadingState !== "ready" && "invisible")}
            />
          </div>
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
        {loadingState === "ready" && gridSize && (
          <span className="font-mono text-subtle-foreground">
            {gridSize.cols}×{gridSize.rows}
          </span>
        )}
        <SegmentedControl
          aria-label="Show the preview as on"
          value={platform}
          onValueChange={choosePlatform}
          options={PREVIEW_PLATFORMS}
        />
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
