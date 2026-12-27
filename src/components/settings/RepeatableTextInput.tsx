"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SettingWrapper } from "./SettingWrapper";
import { useConfigStore, useIsModified } from "@/lib/store/config-store";
import { StringOption } from "@/lib/schema/types";
import { cn } from "@/lib/utils";
import { hasValidationErrors, validateConfigValue } from "@/lib/utils/config-validation";
import { ValidationMessages } from "./ValidationMessages";

interface RepeatableTextInputProps {
  option: StringOption;
}

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string" && item.length > 0);
  }

  if (typeof value === "string" && value.length > 0) {
    return [value];
  }

  return [];
}

function toStoreValue(values: string[]): string | string[] {
  return values.length === 1 ? values[0] : values;
}

export function RepeatableTextInput({ option }: RepeatableTextInputProps) {
  const { getValue, setValue, resetValue } = useConfigStore();
  const values = toStringArray(getValue(option.id));
  const modified = useIsModified(option.id);
  const [draftValue, setDraftValue] = useState("");
  // Half-typed text isn't wrong yet: errors show once the user tries to add it.
  const [showErrors, setShowErrors] = useState(false);
  const draftValidation = validateConfigValue(option, draftValue.trim());
  const hasErrors = showErrors && hasValidationErrors(draftValidation);

  const commitValues = (nextValues: string[]) => {
    const cleanedValues = nextValues.map((value) => value.trim()).filter(Boolean);

    if (cleanedValues.length === 0) {
      resetValue(option.id);
      return;
    }

    setValue(option.id, toStoreValue(cleanedValues));
  };

  const addValue = () => {
    const nextValue = draftValue.trim();
    if (!nextValue) return;
    if (hasValidationErrors(draftValidation)) {
      setShowErrors(true);
      return;
    }

    commitValues([...values, nextValue]);
    setDraftValue("");
    setShowErrors(false);
  };

  const removeValue = (index: number) => {
    commitValues(values.filter((_, currentIndex) => currentIndex !== index));
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addValue();
    }
  };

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
      layout="stacked"
    >
      <div className="space-y-3">
        {values.length > 0 && (
          <div className="space-y-2">
            {values.map((value, index) => {
              const { errors, warnings } = validateConfigValue(option, value);
              return (
                <div key={`${value}-${index}`} className="rounded-md border border-border bg-muted/40 p-2">
                  <div className="flex items-center gap-2">
                    <code className="flex-1 truncate text-sm text-foreground">{value}</code>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                      onClick={() => removeValue(index)}
                      aria-label={`Remove ${option.name} value ${index + 1}`}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                  {errors.length > 0 && (
                    <p className="text-xs wrap-anywhere text-destructive-foreground">Ghostty rejects this line. {errors.join(" ")}</p>
                  )}
                  {warnings.length > 0 && (
                    <p className="text-xs wrap-anywhere text-warning-foreground">{warnings.join(" ")}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex max-w-lg items-center gap-2">
          <Input
            id={option.id}
            type="text"
            value={draftValue}
            onChange={(event) => {
              setDraftValue(event.target.value);
              if (event.target.value === "") setShowErrors(false);
            }}
            onKeyDown={handleKeyDown}
            placeholder={option.placeholder || `Add ${option.name.toLowerCase()}`}
            aria-invalid={hasErrors}
            className={cn("font-mono", hasErrors && "border-destructive focus-visible:ring-destructive/40")}
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={addValue}
            disabled={!draftValue.trim()}
            aria-label={`Add ${option.name} value`}
            className={cn(draftValue.trim() && "border-primary/40 text-primary")}
          >
            <Plus className="h-4 w-4" />
          </Button>
        </div>
        {hasErrors && <ValidationMessages result={draftValidation} />}

        {values.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Each value becomes its own <code>{option.id}</code> line; add more to set fallbacks.
          </p>
        )}
      </div>
    </SettingWrapper>
  );
}
