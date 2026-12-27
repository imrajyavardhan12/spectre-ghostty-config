"use client";

import { Input } from "@/components/ui/input";
import { SettingWrapper } from "./SettingWrapper";
import { useIsModified } from "@/lib/store/config-store";
import { StringOption } from "@/lib/schema/types";
import { hasValidationErrors } from "@/lib/utils/config-validation";
import { cn } from "@/lib/utils";
import { useTextDraft } from "./use-text-draft";
import { ValidationMessages } from "./ValidationMessages";

interface TextInputProps {
  option: StringOption;
}

export function TextInput({ option }: TextInputProps) {
  const { shown, validation, change, reset } = useTextDraft(option);
  const modified = useIsModified(option.id);
  const hasErrors = hasValidationErrors(validation);

  return (
    <SettingWrapper
      id={option.id}
      name={option.name}
      description={option.description}
      isModified={modified}
      onReset={reset}
      note={option.note}
      deprecated={option.deprecated}
      sinceVersion={option.sinceVersion}
      platform={option.platform}
    >
      <Input
        id={option.id}
        type="text"
        value={shown}
        onChange={(e) => change(e.target.value)}
        placeholder={option.placeholder || option.default || "Not set"}
        aria-invalid={hasErrors}
        className={cn("w-full font-mono", hasErrors && "border-destructive focus-visible:ring-destructive/40")}
      />
      <ValidationMessages result={validation} />
    </SettingWrapper>
  );
}
