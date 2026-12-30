import type { ConfigValues } from "@/lib/schema/types";

/**
 * The server sends the page with its fields ready to use, and on a slow connection they are used before the page's
 * scripts arrive. React doesn't notice: a field shows what was typed until the next change of the page wipes it.
 * So a small script notes it, and `takeEarlyInput` hands it to React.
 */
interface EarlyInput {
  typed: string;
  /** What the field held before. */
  over: string;
}

declare global {
  interface Window {
    /** Stops noting, and gives what was typed in each field so far, the one used last at the end. */
    takeEarlyFields?: () => Map<EventTarget, EarlyInput>;
  }
}

/** Goes into the page itself, ahead of its fields. A browser that puts back old text on a reload sends no `input`. */
export const NOTE_EARLY_INPUT = `(() => {
  const fields = new Map();
  const note = ({ target }) => {
    const over = fields.get(target)?.over ?? target.defaultValue;
    fields.delete(target);
    fields.set(target, { typed: target.value, over });
  };
  addEventListener("input", note, true);
  window.takeEarlyFields = () => {
    removeEventListener("input", note, true);
    return fields;
  };
})()`;

/**
 * Call it before the saved config is read. Then call what it returns once the fields show that config, before the
 * browser handles another key. A setting's field has the setting's name as its id.
 */
export function takeEarlyInput(): (saved: ConfigValues) => void {
  const fields = window.takeEarlyFields?.() ?? [];
  delete window.takeEarlyFields;
  const active = document.activeElement;
  // Null in a field without a caret to move, such as one for a number.
  const [start, end] = active instanceof HTMLInputElement ? [active.selectionStart, active.selectionEnd] : [null, null];
  const { set: setValue } = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!;

  return (saved) => {
    for (const [field, { typed, over }] of fields) {
      if (!(field instanceof HTMLInputElement) || !field.isConnected) continue;
      // React skips an event that leaves a field as React last saw it, and it sees what is set on the field itself.
      if (field.type === "radio") {
        field.checked = false;
        field.click();
        continue;
      }
      if (typed === over) continue;
      // A saved value that has taken its place wins: whoever typed couldn't see it. The default can change too, on Linux.
      if (field.id in saved && field.value !== typed && field.value !== over) continue;
      field.value = over;
      setValue!.call(field, typed);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      if (field !== active) field.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      else if (start !== null) field.setSelectionRange(start, end);
    }
  };
}
