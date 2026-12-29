"use client";

import { useSyncExternalStore } from "react";
import type { PreviewPlatform } from "@/lib/ghostty/preview-window";
import { detectClientOS } from "@/lib/platform";

export const PREVIEW_PLATFORMS: { value: PreviewPlatform; label: string }[] = [
  { value: "macos", label: "macOS" },
  { value: "linux", label: "Linux" },
];

const STORAGE_KEY = "spectre-preview-platform";

const readName = (name: string | null) => PREVIEW_PLATFORMS.find(({ value }) => value === name)?.value;

function readPlatform(): PreviewPlatform {
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage may be unavailable.
  }
  return readName(stored) ?? (detectClientOS() === "linux" ? "linux" : "macos");
}

// The preview and the settings beside it have to agree, so they share one choice for as long as the page is open.
let current: PreviewPlatform | null = null;
const listeners = new Set<() => void>();

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

/** Reads the choice again, as a newly opened page does. For tests. */
export function forgetPreviewPlatform(): void {
  current = null;
}

function choosePlatform(name: string): void {
  const chosen = readName(name);
  if (!chosen) return;
  current = chosen;
  try {
    window.localStorage.setItem(STORAGE_KEY, chosen);
  } catch {
    // Remembering the choice is optional.
  }
  listeners.forEach((onChange) => onChange());
}

/**
 * The system the preview looks like, and whose defaults the settings show: the one chosen last in this browser, or
 * the visitor's own. Ghostty has no other, so anyone else starts with macOS, and so does the server.
 */
export function usePreviewPlatform(): [platform: PreviewPlatform, choose: (name: string) => void] {
  const platform = useSyncExternalStore(subscribe, () => (current ??= readPlatform()), () => "macos" as const);
  return [platform, choosePlatform];
}
