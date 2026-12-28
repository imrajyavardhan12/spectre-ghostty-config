import { useState } from "react";
import { hasValidationErrors, type ConfigValidationResult } from "@/lib/utils/config-validation";

interface ColorDraftOptions {
  /** The stored color, or "" when none is set. */
  value: string;
  /** Checks typed text. Its `normalizedValue`, if any, is what gets stored. */
  validate: (text: string) => ConfigValidationResult;
  /** Called with a color Ghostty accepts, or "" to go back to the default. */
  onChange: (color: string) => void;
}

/**
 * The text of a color field. Typing reaches the config only once the text is a color Ghostty
 * accepts. The typed text stays on screen while the field is being edited, so "medium" doesn't
 * swallow the space in "medium spring green". A change from elsewhere, such as undo or reset,
 * replaces it.
 */
export function useColorDraft({ value, validate, onChange }: ColorDraftOptions) {
  // `base` is the stored value the text was typed over; if it moves, the text is stale.
  const [draft, setDraft] = useState<{ text: string; base: string } | null>(null);

  const draftResult = draft === null ? null : validate(draft.text);
  const draftIsCurrent =
    draft !== null &&
    draftResult !== null &&
    (hasValidationErrors(draftResult)
      ? draft.base === value
      : String(draftResult.normalizedValue ?? draft.text) === value);

  return {
    shown: draftIsCurrent ? draft.text : value,
    validation: draftIsCurrent && draftResult ? draftResult : validate(value),
    type(text: string) {
      const result = validate(text);
      setDraft({ text, base: value });
      if (!hasValidationErrors(result)) onChange(String(result.normalizedValue ?? text));
    },
    clearDraft() {
      setDraft(null);
    },
  };
}
