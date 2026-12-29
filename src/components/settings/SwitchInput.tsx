"use client";

import { Switch } from "@/components/ui/switch";
import { SettingWrapper } from "./SettingWrapper";
import { useConfigStore, useIsModified } from "@/lib/store/config-store";
import { usePreviewPlatform } from "@/lib/hooks/use-preview-platform";
import { BooleanOption } from "@/lib/schema/types";
import { getDefaultOn } from "@/lib/utils/config-options";

interface SwitchInputProps {
  option: BooleanOption;
}

export function SwitchInput({ option }: SwitchInputProps) {
  const { config, setValue, resetValue } = useConfigStore();
  const [platform] = usePreviewPlatform();
  const modified = useIsModified(option.id);
  const checked = (config[option.id] as boolean | undefined) ?? getDefaultOn(option, platform);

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
      <div className="flex items-center justify-end gap-2.5 text-[13px] text-muted-foreground">
        <span aria-hidden="true">{checked ? "On" : "Off"}</span>
        <Switch
          id={option.id}
          checked={checked}
          onCheckedChange={(next) => setValue(option.id, next)}
        />
      </div>
    </SettingWrapper>
  );
}
