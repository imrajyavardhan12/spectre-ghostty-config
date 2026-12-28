import type { ComponentType, CSSProperties, ReactNode } from "react";
import { ChevronDown, Folder, LayoutGrid, Menu, Minus, Plus, Square, X } from "lucide-react";
import type { TabRow, TitleBar } from "@/lib/ghostty/preview-window";
import { cn } from "@/lib/utils";

const TRAFFIC_LIGHTS = ["#ff5f57", "#febc2e", "#28c840"];

/** The tabs of macOS 27, in the track they slide in. */
function MacTabs({ tabs, hasOwnFont, className }: { tabs: TabRow; hasOwnFont: boolean; className?: string }) {
  return (
    <span className={cn("flex h-7 min-w-0 flex-1 rounded-full bg-current/6 p-0.5", className)}>
      {tabs.titles.map((title, index) => (
        <span
          key={index}
          data-part="tab"
          className={cn(
            "relative flex min-w-0 flex-1 items-center justify-center rounded-full px-7",
            // AppKit's own font for a tab is smaller than one that is set.
            hasOwnFont ? "text-[13px]" : "text-[11px] font-medium",
            index > 0 && "opacity-60"
          )}
          style={{ backgroundColor: index === 0 ? tabs.openColor ?? undefined : undefined }}
        >
          <span className="truncate">{title}</span>
          <span className="absolute right-2.5 font-[system-ui] text-[11px] font-normal">⌘{index + 1}</span>
        </span>
      ))}
    </span>
  );
}

function MacTabBar({ bar }: { bar: TitleBar }) {
  return (
    <div className="flex h-9 px-2 pb-2">
      {bar.tabs && <MacTabs tabs={bar.tabs} hasOwnFont={bar.font !== null} />}
    </div>
  );
}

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
      {bar.tabs ? (
        <MacTabs tabs={bar.tabs} hasOwnFont={bar.font !== null} className={cn("-mr-1", bar.hasButtons ? "ml-2" : "-ml-1")} />
      ) : (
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
      )}
    </div>
  );
}

function GtkIcon({ children }: { children: ReactNode }) {
  return <span className="grid size-[34px] shrink-0 place-items-center [&_svg]:size-4">{children}</span>;
}

function GtkTabs({ tabs }: { tabs: TabRow }) {
  return (
    <span className="flex h-[34px] min-w-0 flex-1 gap-[5px]">
      {tabs.titles.map((title, index) => (
        <span
          key={index}
          data-part="tab"
          className={cn(
            "relative flex min-w-0 items-center justify-center rounded-[9px] text-[14.67px]",
            index === 0 ? "px-7" : "px-2",
            tabs.isWide ? "flex-1" : "w-[215px]"
          )}
          style={{ backgroundColor: index === 0 ? tabs.openColor ?? undefined : undefined }}
        >
          <span className="truncate">{title}</span>
          {index === 0 && (
            <X data-part="close" className={cn("absolute size-4", tabs.closesAtStart ? "left-2" : "right-2")} />
          )}
        </span>
      ))}
    </span>
  );
}

function GtkTabBar({ bar }: { bar: TitleBar }) {
  return <div className="flex items-center px-1.5">{bar.tabs && <GtkTabs tabs={bar.tabs} />}</div>;
}

function GtkTitleBar({ bar }: { bar: TitleBar }) {
  return (
    <div className="flex items-center gap-1.5 px-[7px]">
      <span className={cn("flex shrink-0", !bar.tabs && "w-[108px]")}>
        <GtkIcon><Plus /></GtkIcon>
        <ChevronDown className="size-3.5 self-center" />
      </span>
      {bar.tabs ? (
        <GtkTabs tabs={bar.tabs} />
      ) : (
        <span className="flex min-w-0 flex-1 flex-col items-center">
          <span className="max-w-full truncate text-[14.67px] leading-5 font-bold">{bar.title}</span>
          {bar.subtitle && <span className="max-w-full truncate text-xs leading-4 opacity-55">{bar.subtitle}</span>}
        </span>
      )}
      <span className={cn("flex shrink-0 justify-end", !bar.tabs && "w-[108px]")}>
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

const BARS: Record<TitleBar["kind"], ComponentType<{ bar: TitleBar }>> = {
  macos: MacTitleBar,
  "macos-tabs": MacTitleBar,
  "macos-tab-bar": MacTabBar,
  gtk: GtkTitleBar,
  "gtk-tabs": GtkTitleBar,
  "gtk-tab-bar": GtkTabBar,
  desktop: DesktopTitleBar,
};

const isGtk = ({ kind }: TitleBar) => kind.startsWith("gtk");

/**
 * The bars at one edge of the preview's window. Nothing in them can be used: they are a picture of Ghostty's own, in
 * the colors they have there, also when those are hard to read. The accessibility tests leave them out for that reason.
 */
export function PreviewTitleBars({ bars }: { bars: TitleBar[] }) {
  // libadwaita puts bars closer together when there are more than one.
  const room = bars.filter(isGtk).length > 1 ? 3 : 6;
  return bars.map((bar, index) => {
    const Bar = BARS[bar.kind];
    const style: CSSProperties = {
      backgroundColor: bar.background,
      color: bar.foreground,
      boxShadow: bar.shadow ?? undefined,
      // The system's own font. The name of one that is missing falls back to it too.
      fontFamily: bar.font ? `${bar.font}, system-ui, sans-serif` : "system-ui, sans-serif",
      ...(isGtk(bar) && {
        paddingTop: index > 0 && isGtk(bars[index - 1]) ? room : 6,
        paddingBottom: index < bars.length - 1 ? room : 6,
      }),
    };
    return (
      // Above the terminal, for its shadow.
      <div
        key={bar.kind}
        aria-hidden="true"
        data-preview-title-bar={bar.kind}
        className="relative z-[1] shrink-0"
        style={style}
      >
        <Bar bar={bar} />
      </div>
    );
  });
}
