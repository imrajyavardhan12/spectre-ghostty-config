"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Ghostty } from "ghostty-web";
import type { PreviewOptions } from "@/lib/ghostty/config-mapper";
import type { PaneOverlays, ResizeLabelPosition } from "@/lib/ghostty/preview-panes";
import { drawPreview, type GetText } from "@/lib/ghostty/preview-renderer";
import type { PreviewPlatform, PreviewWindow } from "@/lib/ghostty/preview-window";
import { cn } from "@/lib/utils";
import { useResizeLabel } from "./use-resize-label";

// Ghostty's cursor blink interval.
const CURSOR_BLINK_MS = 600;

// How long a new terminal's size may change before Ghostty shows it.
const QUIET_MS: Record<PreviewPlatform, number> = { macos: 500, linux: 250 };

export interface GridSize {
  cols: number;
  rows: number;
}

interface PreviewTerminalProps {
  /** Says what the picture is to someone who can't see it. */
  label: string;
  /** Null while there is nothing to draw with. */
  ghostty: Ghostty | null;
  options: PreviewOptions;
  /** Changes whenever `options` or `getText` do in a way that has to be drawn. */
  signature: string;
  getText: GetText;
  overlays: PaneOverlays;
  panel: PreviewWindow["panel"];
  platform: PreviewPlatform;
  /** Whether it is the split in use. The others are dimmed, with a hollow cursor that doesn't blink. */
  isFocused?: boolean;
  /** Whether the window's round corners are below it. macOS keeps the scrollbar out of them. */
  isAboveCorners?: boolean;
  onGridSize?: (size: GridSize) => void;
  onError: (reason: unknown) => void;
  className?: string;
}

const LABEL_PLACES: Record<ResizeLabelPosition, string> = {
  center: "items-center justify-center",
  "top-left": "items-start justify-start",
  "top-center": "items-start justify-center",
  "top-right": "items-start justify-end",
  "bottom-left": "items-end justify-start",
  "bottom-center": "items-end justify-center",
  "bottom-right": "items-end justify-end",
};

/** One terminal of the preview's window, with what Ghostty draws over it. */
export function PreviewTerminal({
  label, ghostty, options, signature, getText, overlays, panel, platform, isFocused = true, isAboveCorners = false,
  onGridSize, onError, className,
}: PreviewTerminalProps) {
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [grid, setGrid] = useState<GridSize | null>(null);
  const [isLabelShown, showLabel] = useResizeLabel(overlays.resizeLabel, ghostty !== null, QUIET_MS[platform]);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // A layout effect, so the drawing effect below always sees the values its signature was made from.
  const latestRef = useRef({ options, getText });
  useLayoutEffect(() => {
    latestRef.current = { options, getText };
  }, [options, getText]);

  // Follow the size of the box: the window resizing, the pane opening or changing width, and a split or a bar beside it.
  // A layout effect, so that a new terminal is drawn before the browser would show it empty.
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let last = { width: 0, height: 0 };
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = container;
      if (last.width === width && last.height === height) return;
      last = { width, height };
      setBox(last);
      showLabel();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [showLabel]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!ghostty || !canvas) return;

    const { options: own, getText: getSample } = latestRef.current;
    const latest: PreviewOptions = isFocused ? own : { ...own, cursorStyle: "block_hollow", cursorBlink: false };
    let drawing;
    try {
      drawing = drawPreview(canvas, ghostty, latest, box, getSample);
    } catch (reason) {
      onError(reason);
      return;
    }
    if (!drawing) return;
    const { cols, rows, paint } = drawing;
    setGrid((prev) => (prev?.cols === cols && prev.rows === rows ? prev : { cols, rows }));
    onGridSize?.({ cols, rows });

    if (!latest.cursorBlink) return;
    let cursorShown = true;
    const blink = setInterval(() => {
      cursorShown = !cursorShown;
      paint(cursorShown);
    }, CURSOR_BLINK_MS);
    return () => clearInterval(blink);
  }, [ghostty, box, signature, isFocused, onGridSize, onError]);

  const { dim, resizeLabel } = overlays;
  const isMac = platform === "macos";
  return (
    <div className={cn("group relative min-h-0 min-w-0", className)}>
      {/* The canvas is taken out of the flow, so its own size never holds the box open. */}
      <div ref={containerRef} className="absolute inset-0 overflow-hidden">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={label}
          className={cn("absolute left-0 top-0", !ghostty && "invisible")}
        />
      </div>

      {ghostty && (
        // A picture too, like the title bar.
        <div
          aria-hidden="true"
          data-preview-overlays
          className="pointer-events-none absolute inset-0 overflow-hidden font-[system-ui]"
        >
          {overlays.hasScrollbar && (
            // As if there were more above. Ghostty shows it while you scroll, and here there is nothing to scroll.
            <span
              data-part="scrollbar"
              className={cn(
                "absolute h-2/5 rounded-full opacity-0 transition-opacity group-hover:opacity-100 group-active:opacity-100 motion-reduce:transition-none",
                isMac ? "right-[3px] w-1.5" : "right-1 bottom-[9px] w-[3px]",
                isMac && (isAboveCorners ? "bottom-[11px]" : "bottom-[3px]")
              )}
              style={{ backgroundColor: overlays.scrollbarColor }}
            />
          )}
          {isLabelShown && resizeLabel && grid && (
            <span className={cn("absolute inset-0 flex", LABEL_PLACES[resizeLabel.position])}>
              <span
                data-part="resize-label"
                className={cn(
                  "whitespace-nowrap",
                  isMac
                    ? "rounded p-[5px] text-[13px] leading-4 shadow-[0_0_6px_rgb(0_0_0/33%)]"
                    : "rounded-md px-2 py-1 text-[14.67px] leading-5 outline outline-[#555555]"
                )}
                style={{ backgroundColor: panel.background, color: panel.foreground }}
              >
                {grid.cols} {isMac ? "⨯" : "x"} {grid.rows}
              </span>
            </span>
          )}
          {!isFocused && (
            <span
              data-part="dim"
              className="absolute inset-0"
              style={{ backgroundColor: dim.color, opacity: dim.opacity }}
            />
          )}
          {overlays.hasDragHandle && (
            <span
              data-part="drag-handle"
              className="absolute inset-x-0 top-[3px] flex justify-center gap-0.5 opacity-30"
              style={{ color: panel.foreground }}
            >
              {[0, 1, 2].map((dot) => <span key={dot} className="size-0.5 rounded-full bg-current" />)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
