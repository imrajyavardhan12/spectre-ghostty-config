"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ResizeLabel } from "@/lib/ghostty/preview-panes";

/**
 * Whether the label with the terminal's size shows right now. It does for a while after each call of `onResize`, but
 * not until `quietMs` after there is a terminal, while it still gets its size. Unlike in Ghostty it also does after an edit of
 * the settings for it, or nobody would see what they did.
 */
export function useResizeLabel(
  label: ResizeLabel | null,
  hasTerminal: boolean,
  quietMs: number
): [isShown: boolean, onResize: () => void] {
  // Counts on with each time it shows, so that the time starts over. 0 while it doesn't.
  const [shown, setShown] = useState(0);
  const settings = JSON.stringify(label);
  const [previousSettings, setPreviousSettings] = useState(settings);
  if (settings !== previousSettings) {
    setPreviousSettings(settings);
    setShown((count) => count + 1);
  }

  const startedAt = useRef(Infinity);
  useEffect(() => {
    startedAt.current = hasTerminal ? performance.now() : Infinity;
  }, [hasTerminal]);

  const durationMs = label?.durationMs ?? 0;
  useEffect(() => {
    if (shown === 0) return;
    const timer = setTimeout(() => setShown(0), durationMs);
    return () => clearTimeout(timer);
  }, [shown, durationMs]);

  const onResize = useCallback(() => {
    if (performance.now() - startedAt.current >= quietMs) setShown((count) => count + 1);
  }, [quietMs]);
  return [label !== null && shown > 0, onResize];
}
