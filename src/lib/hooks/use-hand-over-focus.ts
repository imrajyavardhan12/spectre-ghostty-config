import { useLayoutEffect, useRef, type RefObject } from "react";
import { restoreFocus, type FocusFallback } from "@/lib/utils/restore-focus";

/**
 * For a part of the page that another one replaces, like the docked preview pane and its floating buttons.
 * If focus is inside it when it goes away, whatever replaced it (marked `data-focus-fallback`) takes the focus.
 */
export function useHandOverFocus<T extends HTMLElement>(fallback: FocusFallback): RefObject<T | null> {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    return () => {
      // Runs before the element leaves the page, so it can still hold the focus.
      if (!element?.contains(document.activeElement)) return;
      setTimeout(() => {
        if (document.activeElement === document.body) restoreFocus(null, fallback);
      }, 0);
    };
  }, [fallback]);
  return ref;
}
