"use client";

import { useState } from "react";
import type { StringOption } from "@/lib/schema/types";
import { useConfigStore } from "@/lib/store/config-store";
import { type ConfigValidationResult, hasValidationErrors, validateConfigValue } from "@/lib/utils/config-validation";

interface TextDraft {
  /** What the field shows: the text being typed, or else the option's value. */
  shown: string;
  validation: ConfigValidationResult;
  change: (next: string) => void;
  reset: () => void;
}

/**
 * A text option's value, with text that fails the option's own format kept out of the config, so it is never
 * exported. That text belongs to the config it was typed over: any other change to the config (reset, undo, a
 * preset, an import) replaces the config object and makes it stale, even when this option's value didn't change.
 */
export function useTextDraft(option: StringOption): TextDraft {
  const { config, getValue, setValue, resetValue } = useConfigStore();
  const [draft, setDraft] = useState<{ text: string; over: typeof config } | null>(null);
  const shown = draft && draft.over === config ? draft.text : (getValue(option.id) as string) ?? "";

  return {
    shown,
    validation: validateConfigValue(option, shown),
    change(next) {
      if (hasValidationErrors(validateConfigValue(option, next))) {
        setDraft({ text: next, over: config });
        return;
      }
      setDraft(null);
      setValue(option.id, next);
    },
    reset() {
      setDraft(null);
      resetValue(option.id);
    },
  };
}
