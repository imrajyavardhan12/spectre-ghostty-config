"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { SettingWrapper } from "./SettingWrapper";
import { ValidationMessages } from "./ValidationMessages";
import { useColorDraft } from "./use-color-draft";
import { useConfigStore, useIsModified } from "@/lib/store/config-store";
import { PaletteOption } from "@/lib/schema/types";
import { DEFAULT_ANSI_COLORS } from "@/lib/ghostty/preview-colors";
import { hasValidationErrors, validateGhosttyColor, type ConfigValidationResult } from "@/lib/utils/config-validation";
import { getPaletteColor, normalizePaletteColor, normalizePaletteEntries, setPaletteColor } from "@/lib/utils/palette";
import { toCssColor, toPickerColor } from "@/lib/utils/ghostty-color";

interface PaletteInputProps {
  option: PaletteOption;
}

const COLOR_NAMES = [
  "Black", "Red", "Green", "Yellow",
  "Blue", "Magenta", "Cyan", "White",
  "Bright Black", "Bright Red", "Bright Green", "Bright Yellow",
  "Bright Blue", "Bright Magenta", "Bright Cyan", "Bright White",
];

export function PaletteInput({ option }: PaletteInputProps) {
  const { getValue, setValue, resetValue } = useConfigStore();
  const value = normalizePaletteEntries((getValue(option.id) as string[]) || []);
  const modified = useIsModified(option.id);

  const [editingIndex, setEditingIndex] = useState<number | null>(null);

  const setColor = (index: number, color: string) => {
    const newPalette = setPaletteColor(value, index, color);
    if (newPalette.length === 0) {
      resetValue(option.id);
    } else {
      setValue(option.id, newPalette);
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
      <div className="space-y-4">
        {/* Normal Colors */}
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-2">
            Normal Colors (0-7)
          </p>
          <div className="flex flex-wrap gap-2">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
              <PaletteColorButton
                key={index}
                index={index}
                color={getPaletteColor(value, index) ?? ""}
                name={COLOR_NAMES[index]}
                isEditing={editingIndex === index}
                onEdit={() => setEditingIndex(index)}
                onClose={() => setEditingIndex(null)}
                onChange={(color) => setColor(index, color)}
              />
            ))}
          </div>
        </div>

        {/* Bright Colors */}
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-2">
            Bright Colors (8-15)
          </p>
          <div className="flex flex-wrap gap-2">
            {[8, 9, 10, 11, 12, 13, 14, 15].map((index) => (
              <PaletteColorButton
                key={index}
                index={index}
                color={getPaletteColor(value, index) ?? ""}
                name={COLOR_NAMES[index]}
                isEditing={editingIndex === index}
                onEdit={() => setEditingIndex(index)}
                onClose={() => setEditingIndex(null)}
                onChange={(color) => setColor(index, color)}
              />
            ))}
          </div>
        </div>
      </div>
    </SettingWrapper>
  );
}

interface PaletteColorProps {
  index: number;
  name: string;
  /** The color that is set, or "" for Ghostty's own. */
  color: string;
  onChange: (color: string) => void;
}

interface PaletteColorButtonProps extends PaletteColorProps {
  isEditing: boolean;
  onEdit: () => void;
  onClose: () => void;
}

function PaletteColorButton({ isEditing, onEdit, onClose, ...props }: PaletteColorButtonProps) {
  const { index, name, color } = props;
  return (
    <Popover open={isEditing} onOpenChange={(open) => !open && onClose()}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          aria-label={`Choose ${name}, color ${index}`}
          className="h-10 w-10 p-0 relative group"
          style={{ backgroundColor: toCssColor(color || DEFAULT_ANSI_COLORS[index]) }}
          onClick={onEdit}
        >
          <span className="absolute -bottom-5 left-1/2 -translate-x-1/2 text-[10px] text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
            {index}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-3" align="start" aria-label={`${name}, color ${index}`}>
        <PaletteColorFields {...props} />
      </PopoverContent>
    </Popover>
  );
}

function validatePaletteColor(text: string): ConfigValidationResult {
  const result = validateGhosttyColor(text);
  return hasValidationErrors(result) ? result : { ...result, normalizedValue: normalizePaletteColor(text) };
}

function PaletteColorFields({ index, name, color, onChange }: PaletteColorProps) {
  const { shown, validation, type, clearDraft } = useColorDraft({ value: color, validate: validatePaletteColor, onChange });
  const defaultColor = DEFAULT_ANSI_COLORS[index];

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{name}</p>
      <p className="text-xs text-muted-foreground">Palette index: {index}</p>
      <input
        type="color"
        aria-label={`${name} picker`}
        value={toPickerColor(color || defaultColor)}
        onChange={(e) => {
          clearDraft();
          onChange(e.target.value);
        }}
        className="block h-24 w-full cursor-pointer rounded border-0"
      />
      <Input
        type="text"
        aria-label={`${name} value`}
        value={shown}
        onChange={(e) => type(e.target.value)}
        onBlur={clearDraft}
        placeholder={defaultColor}
        aria-invalid={hasValidationErrors(validation)}
        spellCheck={false}
        className="font-mono text-sm"
      />
      <ValidationMessages result={validation} />
    </div>
  );
}
