import type { CSSProperties, ReactNode } from "react";
import { ChevronDown, Folder, LayoutGrid, Menu, Minus, Plus, Square, X } from "lucide-react";
import type { TitleBar } from "@/lib/ghostty/preview-window";
import { cn } from "@/lib/utils";

const TRAFFIC_LIGHTS = ["#ff5f57", "#febc2e", "#28c840"];

// Sizes and places are the ones macOS 27 gives a window with a title, and with a compact toolbar.
function MacTitleBar({ bar }: { bar: TitleBar }) {
  const isTabs = bar.kind === "macos-tabs";
  return (
    <div className={cn("relative flex items-center text-[13px]", isTabs ? "h-10 px-3" : "h-8 px-[9px]")}>
      {bar.hasButtons && (
        <span data-part="buttons" className="flex shrink-0 gap-[9px]">
          {TRAFFIC_LIGHTS.map((color) => (
            <span key={color} className="size-3.5 rounded-full" style={{ backgroundColor: color }} />
          ))}
        </span>
      )}
      <span
        className={cn(
          "flex min-w-0 items-center gap-0.5",
          // Centered in the window, whatever is at its left.
          isTabs ? "absolute inset-x-[84px] justify-center" : bar.hasButtons ? "ml-[13px]" : "ml-[9px]"
        )}
      >
        {bar.hasFolderIcon && (
          <Folder data-part="folder" className="size-4 shrink-0 fill-[#5ac8fa] text-[#2f9fd8]" />
        )}
        {/* AppKit draws its own font bold. A set one, and a title among tabs, stay as they are. */}
        <span className={cn("truncate", !bar.font && !isTabs && "font-bold")}>{bar.title}</span>
      </span>
    </div>
  );
}

function GtkIcon({ children }: { children: ReactNode }) {
  return <span className="grid size-[34px] shrink-0 place-items-center [&_svg]:size-4">{children}</span>;
}

function GtkTitleBar({ bar }: { bar: TitleBar }) {
  const isTabs = bar.kind === "gtk-tabs";
  return (
    <div className="flex h-[46px] items-center gap-1.5 px-[7px]">
      <span className="flex w-[108px] shrink-0">
        <GtkIcon><Plus /></GtkIcon>
        <ChevronDown className="size-3.5 self-center" />
      </span>
      <span
        className={cn(
          "flex min-w-0 flex-1 flex-col items-center",
          // The only tab, which fills the bar.
          isTabs && "h-[34px] justify-center rounded-[9px] bg-current/10"
        )}
      >
        <span className={cn("max-w-full truncate text-[14.67px] leading-5", !isTabs && "font-bold")}>{bar.title}</span>
        {bar.subtitle && <span className="max-w-full truncate text-xs leading-4 opacity-55">{bar.subtitle}</span>}
      </span>
      <span className="flex w-[108px] shrink-0 justify-end">
        <GtkIcon><LayoutGrid /></GtkIcon>
        <GtkIcon><Menu /></GtkIcon>
        <GtkIcon>
          <span className="grid size-6 place-items-center rounded-full bg-current/10"><X /></span>
        </GtkIcon>
      </span>
    </div>
  );
}

function DesktopTitleBar({ bar }: { bar: TitleBar }) {
  return (
    <div className="flex h-8 items-center gap-2 px-2.5 text-[13px]">
      <span className="w-16 shrink-0" />
      <span className="min-w-0 flex-1 truncate text-center">{bar.title}</span>
      <span className="flex w-16 shrink-0 items-center justify-end gap-3">
        <Minus className="size-3.5" />
        <Square className="size-3" />
        <X className="size-4" />
      </span>
    </div>
  );
}

/**
 * A bar at the top of the preview's window. Nothing in it can be used: it is a picture of Ghostty's own, in the
 * colors it has there, also when those are hard to read. The accessibility tests leave it out for that reason.
 */
export function PreviewTitleBar({ bar }: { bar: TitleBar }) {
  const style: CSSProperties = {
    backgroundColor: bar.background,
    color: bar.foreground,
    boxShadow: bar.shadow ?? undefined,
    // The system's own font. The name of one that is missing falls back to it too.
    fontFamily: bar.font ? `${bar.font}, system-ui, sans-serif` : "system-ui, sans-serif",
  };
  const Bar = bar.kind === "desktop" ? DesktopTitleBar : bar.kind.startsWith("gtk") ? GtkTitleBar : MacTitleBar;
  return (
    // Above the terminal, for its shadow.
    <div aria-hidden="true" data-preview-title-bar={bar.kind} className="relative z-[1] shrink-0" style={style}>
      <Bar bar={bar} />
    </div>
  );
}
