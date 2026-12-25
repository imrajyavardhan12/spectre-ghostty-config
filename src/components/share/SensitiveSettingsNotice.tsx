import { ShieldAlert } from "lucide-react";
import { showTextDirection } from "@/lib/security/config-value-safety";
import { SENSITIVE_REASON_LABELS, type SensitiveSetting } from "@/lib/security/sensitive-options";

const VALUE_PREVIEW_LENGTH = 160;

function previewValue(value: string): string {
  const hidden = value.length - VALUE_PREVIEW_LENGTH;
  if (hidden <= 0) return value;
  return `${value.slice(0, VALUE_PREVIEW_LENGTH)}… (${hidden} more ${hidden === 1 ? "character" : "characters"})`;
}

interface SensitiveSettingsNoticeProps {
  /** From findSensitiveSettings; the caller leaves the notice out when there are none. */
  settings: SensitiveSetting[];
  headingId: string;
  headingLevel: "h2" | "h3";
  advice: string;
}

/** The settings to look at before using a config from someone else, for the import review and the share page. */
export function SensitiveSettingsNotice({
  settings,
  headingId,
  headingLevel: Heading,
  advice,
}: SensitiveSettingsNoticeProps) {
  const onlyProtections = settings.every((setting) => setting.reason === "weakens-protection");

  return (
    <section
      aria-labelledby={headingId}
      className="flex gap-2.5 rounded-[9px] border border-destructive-border bg-destructive-soft px-3.5 py-3 text-[13px] leading-normal text-destructive-foreground"
    >
      <ShieldAlert className="mt-px size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <Heading id={headingId} className="font-semibold">
          {onlyProtections
            ? "This config changes security settings"
            : "This config can run programs or change security settings"}
        </Heading>
        <p className="mt-[3px]">{advice}</p>
        <ul className="mt-2 space-y-1.5 text-xs">
          {settings.flatMap((setting) =>
            setting.values.map((value, index) => (
              <li key={`${setting.key}-${index}`}>
                {/* Spaces are kept, so a long run of them can't pass for one. */}
                <span className="font-mono break-all whitespace-pre-wrap">
                  <span className="opacity-80">{setting.key} = </span>
                  <bdi dir="ltr">{previewValue(showTextDirection(value))}</bdi>
                </span>{" "}
                <span className="whitespace-nowrap opacity-80">({SENSITIVE_REASON_LABELS[setting.reason].toLowerCase()})</span>
              </li>
            ))
          )}
        </ul>
      </div>
    </section>
  );
}
