"use client";

import { useCallback, useState } from "react";

/** What the preview's window can have besides one terminal. */
export const PREVIEW_EXTRAS = [
  { value: "tabs", label: "Tabs" },
  { value: "split", label: "Split" },
] as const;

export type PreviewExtra = (typeof PREVIEW_EXTRAS)[number]["value"];

const STORAGE_KEY = "spectre-preview-extras";

function readExtras(): PreviewExtra[] {
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage may be unavailable.
  }
  const names = stored?.split(",") ?? [];
  return PREVIEW_EXTRAS.map(({ value }) => value).filter((value) => names.includes(value));
}

/** The extras chosen last in this browser. There are none at first, which leaves the sample the most room. */
export function usePreviewExtras(): [extras: PreviewExtra[], toggle: (extra: PreviewExtra) => void] {
  const [extras, setExtras] = useState(readExtras);
  const toggle = useCallback(
    (extra: PreviewExtra) => {
      const next = extras.includes(extra) ? extras.filter((other) => other !== extra) : [...extras, extra];
      setExtras(next);
      try {
        window.localStorage.setItem(STORAGE_KEY, next.join(","));
      } catch {
        // Remembering the choice is optional.
      }
    },
    [extras]
  );
  return [extras, toggle];
}
