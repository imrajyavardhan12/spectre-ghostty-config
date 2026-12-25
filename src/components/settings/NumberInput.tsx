"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { SettingWrapper } from "./SettingWrapper";
import { ValidationMessages } from "./ValidationMessages";
import { useConfigStore, useIsModified } from "@/lib/store/config-store";
import { NumberOption } from "@/lib/schema/types";
import { hasValidationErrors, hasValidationWarnings, validateConfigValue } from "@/lib/utils/config-validation";
import { cn } from "@/lib/utils";

/** Digits after the decimal point, including numbers JavaScript prints as 1e-7. */
function decimalPlaces(n: number): number {
  const [mantissa, exponent = "0"] = String(n).split("e");
  const fraction = (mantissa.split(".")[1] ?? "").length;
  return Math.min(20, Math.max(0, fraction - Number(exponent)));
}

const UNSET = { valid: true, errors: [], warnings: [] };

interface NumberInputProps {
  option: NumberOption;
  showSlider?: boolean;
}

export function NumberInput({ option, showSlider = true }: NumberInputProps) {
  const { getValue, setValue, resetValue } = useConfigStore();
  // null when Ghostty leaves the option unset and no value has been given.
  const current = (getValue(option.id) ?? option.default) as number | null;
  const modified = useIsModified(option.id);

  const hasRange = option.min !== undefined && option.max !== undefined;
  const useSlider = showSlider && hasRange;
  const validation = current === null ? UNSET : validateConfigValue(option, current);
  const hasErrors = hasValidationErrors(validation);
  const hasWarnings = hasValidationWarnings(validation);
  const sliderValue = hasRange
    ? Math.min(option.max!, Math.max(option.min!, current ?? 0))
    : current ?? 0;
  const step = option.step || 1;

  // An emptied field is a step on the way to another number, not a zero, so it stays here. Like a text
  // draft it belongs to the config it was typed over: any change to the config makes it stale.
  const config = useConfigStore((state) => state.config);
  const [emptiedOver, setEmptiedOver] = useState<typeof config | null>(null);
  const shown = emptiedOver === config ? "" : current ?? "";

  function change(text: string) {
    const next = parseFloat(text);
    if (!Number.isNaN(next)) {
      // Cleared here too: a number equal to the stored one leaves the config object as it is.
      setEmptiedOver(null);
      setValue(option.id, next);
    } else if (option.default === null) resetValue(option.id);
    else setEmptiedOver(config);
  }

  function stepBy(direction: 1 | -1) {
    // Round to the finer of the step's and the current value's precision so 0.1 + 0.2 style
    // drift never reaches the config and a typed 1.234 isn't truncated by the first click.
    const from = current ?? 0;
    const decimals = Math.max(decimalPlaces(step), decimalPlaces(from));
    const next = Number((from + direction * step).toFixed(decimals));
    // Below the minimum there is nothing to step an unset option to, and the minimum itself is a real value.
    if (current === null && option.min !== undefined && next < option.min) return;
    setValue(option.id, Math.min(option.max ?? Infinity, Math.max(option.min ?? -Infinity, next)));
  }

  const inputClassName = cn(
    hasErrors && "border-destructive focus-visible:ring-destructive/40",
    !hasErrors && hasWarnings && "border-warning focus-visible:ring-warning/40"
  );

  return (
    <SettingWrapper
      id={option.id}
      name={option.name}
      description={option.description}
      isModified={modified}
      onReset={() => resetValue(option.id)}
      note={option.note}
      deprecated={option.deprecated}
      sinceVersion={option.sinceVersion}
      platform={option.platform}
    >
      <div className={cn("flex items-center gap-3", !useSlider && "justify-end")}>
        {useSlider ? (
          <>
            <Slider
              aria-label={`${option.name} slider`}
              value={[sliderValue]}
              onValueChange={([v]) => setValue(option.id, v)}
              min={option.min}
              max={option.max}
              step={option.step || 1}
              className="min-w-0 flex-1"
            />
            <Input
              id={option.id}
              type="number"
              value={shown}
              onChange={(e) => change(e.target.value)}
              onBlur={() => setEmptiedOver(null)}
              placeholder="Not set"
              min={option.min}
              max={option.max}
              step={option.step || 1}
              aria-invalid={hasErrors}
              className={cn("w-24", inputClassName)}
            />
          </>
        ) : (
          <div
            className={cn(
              "flex h-[34px] items-center rounded-md border border-input bg-field transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-accent",
              inputClassName
            )}
          >
            <button
              type="button"
              aria-label={`Decrease ${option.name}`}
              onClick={() => stepBy(-1)}
              className="grid h-full w-8 place-items-center rounded-l-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Minus className="size-3.5" aria-hidden="true" />
            </button>
            <input
              id={option.id}
              type="number"
              value={shown}
              onChange={(e) => change(e.target.value)}
              onBlur={() => setEmptiedOver(null)}
              placeholder="Not set"
              min={option.min}
              max={option.max}
              step={step}
              aria-invalid={hasErrors}
              className="h-full w-24 [appearance:textfield] bg-transparent px-0 text-center font-mono text-[13px] font-medium outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            <button
              type="button"
              aria-label={`Increase ${option.name}`}
              onClick={() => stepBy(1)}
              className="grid h-full w-8 place-items-center rounded-r-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      <ValidationMessages result={validation} />
    </SettingWrapper>
  );
}
