import type { ConfigValues } from "@/lib/store/config-store";
import { checkText, parseGhosttyBoolean } from "@/lib/utils/text-formats";
import { ghosttyColorToHex, trimGhosttyColorText as trimSpaces } from "@/lib/utils/ghostty-color";
import { readThemeValue } from "@/lib/utils/theme-value";
import { parseZigDecimalInteger } from "@/lib/utils/zig-numbers";
import { hasGlass, resolveBackdropFilter } from "./preview-background";
import { getSeeThroughBackground, mixOver, type PreviewColors } from "./preview-colors";
import { formatCssFontFamily } from "./preview-faces";

/**
 * The window around the preview's terminal, following Ghostty's macOS app (`TerminalWindow.swift` and the styles
 * beside it) and its Linux one (`apprt/gtk/class/window.zig` and `application.zig`) at the commit in
 * compatibility.json.
 */

export type PreviewPlatform = "macos" | "linux";

// Dots per inch on a screen that isn't scaled. There are 72 points in an inch.
const DPI: Record<PreviewPlatform, number> = { macos: 72, linux: 96 };

export function pointsToCssPixels(points: number, platform: PreviewPlatform): number {
  return (points * DPI[platform]) / 72;
}

/** Room around the terminal's cells. */
export interface Padding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface WindowPadding {
  /** In CSS pixels. */
  sides: Padding;
  /** What to do with the room that is left over because only whole cells fit. */
  balance: "false" | "true" | "equal";
  /** Whether the colors at the edge of the terminal go on into the padding. */
  color: "background" | "extend" | "extend-always";
}

const isOneOf = <Value extends string>(values: readonly Value[], value: unknown): Value | undefined =>
  values.find((candidate) => candidate === value);

/** The two numbers of `window-padding-x` or `-y`. */
function readPadding(id: "window-padding-x" | "window-padding-y", value: unknown): [number, number] {
  const text = String(value ?? "");
  if (text === "" || checkText(id, text).errors.length > 0) return [2, 2];
  const [first, second = first] = text.split(",").map((part) => Number(parseZigDecimalInteger(trimSpaces(part))));
  return [first, second];
}

export function resolveWindowPadding(config: ConfigValues, platform: PreviewPlatform): WindowPadding {
  const read = (id: "window-padding-x" | "window-padding-y") =>
    readPadding(id, config[id]).map((points) => pointsToCssPixels(points, platform));
  const [left, right] = read("window-padding-x");
  const [top, bottom] = read("window-padding-y");
  return {
    sides: { top, right, bottom, left },
    balance: isOneOf(["true", "equal"], String(config["window-padding-balance"])) ?? "false",
    color: isOneOf(["extend", "extend-always"], config["window-padding-color"]) ?? "background",
  };
}

/**
 * How many cells fit in a window of this size, and the padding they get (`renderer/size.zig`). Every length is in
 * device pixels, and `explicit` is what the config asks for.
 */
export function fitCells(
  { width, height }: { width: number; height: number },
  cell: { width: number; height: number },
  explicit: Padding,
  balance: WindowPadding["balance"]
): { cols: number; rows: number; padding: Padding } {
  const cols = Math.max(1, Math.floor(Math.max(0, width - explicit.left - explicit.right) / cell.width));
  const rows = Math.max(1, Math.floor(Math.max(0, height - explicit.top - explicit.bottom) / cell.height));
  if (balance === "false") return { cols, rows, padding: explicit };

  const side = Math.max(0, Math.floor((width - cols * cell.width) / 2));
  const end = Math.max(0, Math.floor((height - rows * cell.height) / 2));
  // `true` keeps the first row near the top, and gives the rest to the bottom.
  const highest = Math.floor((explicit.left + explicit.right + cell.width) / 2);
  const moved = balance === "true" ? Math.max(0, end - highest) : 0;
  return { cols, rows, padding: { left: side, right: side, top: end - moved, bottom: end + moved } };
}

/**
 * What is at an edge of the window. A `tab-bar` has nothing but tabs. The `tabs` styles have them in the title bar.
 */
export type TitleBarKind =
  | "macos" | "macos-tabs" | "macos-tab-bar"
  | "gtk" | "gtk-tabs" | "gtk-tab-bar"
  | "desktop";

export interface TabRow {
  /** The first tab is the open one. */
  titles: string[];
  /** Whether they share all of the room there is. */
  isWide: boolean;
  /** Whether the button that closes a tab is at its start. */
  closesAtStart: boolean;
  /** What sets the open one apart: a background, or null for nothing. */
  openColor: string | null;
  /** How macOS draws the rest of the row. Null on Linux. */
  mac: MacTabLook | null;
}

/** Colors, but for the shadow of the open tab, which is a CSS box shadow. */
export interface MacTabLook {
  track: string;
  trackEdge: string;
  openShadow: string;
  otherText: string;
  addButton: string;
}

export interface TitleBar {
  kind: TitleBarKind;
  background: string;
  foreground: string;
  /** What separates it from the terminal: a CSS box shadow, or null for nothing. */
  shadow: string | null;
  title: string;
  /** Under the title, on Linux. */
  subtitle: string | null;
  /** A CSS font, or null for the system's. */
  font: string | null;
  /** CSS backgrounds for the three buttons at the left on macOS, or null without them. */
  buttons: readonly string[] | null;
  /** The icon of the folder the terminal is in. */
  hasFolderIcon: boolean;
  /** Null for a bar that has none. */
  tabs: TabRow | null;
}

export interface PreviewWindow {
  /** Above the terminal, from the top down. A window can have none. */
  bars: TitleBar[];
  /** Below the terminal. */
  bottomBars: TitleBar[];
  /** The line between two splits. */
  divider: string;
  /** What the system draws over the terminal in, such as the label with its size. */
  panel: { background: string; foreground: string };
  /** The color of text and symbols right on the window. */
  text: string;
  /** How round its corners are, in CSS pixels. */
  radius: number;
  /** What to do to the desktop behind a see-through window, or null when nothing shows through. */
  backdrop: { filter: string | null; tint: string | null } | null;
}

export const DEFAULT_TITLE = "Ghostty Preview";
const SAMPLE_FOLDER = "/home/user";
const OTHER_TAB_TITLE = "nvim";

/** Whether Ghostty takes a background for a light one (`perceivedLuminance`). */
export function isLight(color: string): boolean {
  const [red, green, blue] = [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16) / 255);
  return 0.299 * red + 0.587 * green + 0.114 * blue > 0.5;
}

/** Whether the window's own parts are light, from `window-theme`. A browser only tells whether the system is dark. */
function hasLightTheme(config: ConfigValues, platform: PreviewPlatform, background: string, prefersDark: boolean) {
  const pair = typeof config["theme"] === "string" ? readThemeValue(config["theme"]) : null;
  const followsSystem = pair !== null && pair.light !== pair.dark;
  // To libadwaita that is only what Ghostty prefers, and a dark system comes first.
  const suitsTerminal = isLight(background) && (platform === "macos" || !prefersDark);
  switch (config["window-theme"]) {
    case "light":
      return true;
    case "dark":
      return false;
    case "system":
      return !prefersDark;
    case "ghostty":
      // Only Linux knows this one.
      return platform === "linux" ? suitsTerminal : !prefersDark;
    default:
      // With a theme for light and one for dark, `auto` means `system`.
      return followsSystem ? !prefersDark : suitsTerminal;
  }
}

/** `split-divider-color`, or the color it has when that isn't set. */
function resolveDivider(config: ConfigValues, getDefault: () => string): string {
  const set = config["split-divider-color"];
  return (typeof set === "string" ? ghosttyColorToHex(set) : undefined) ?? getDefault();
}

function hasDecoration(value: unknown): boolean {
  const text = String(value ?? "");
  return text !== "none" && parseGhosttyBoolean(text) !== false;
}

const fade = (...colors: string[]) => `linear-gradient(${colors.join(", ")})`;

// AppKit's `labelColor`, and what a window of Ghostty has on macOS 27, measured in screenshots of one.
const MACOS_COLORS = {
  light: {
    background: "#ffffff",
    panel: "#ffffff",
    foreground: "rgb(0 0 0 / 85%)",
    title: "rgb(0 0 0 / 67%)",
    line: "rgb(0 0 0 / 10%)",
    buttons: [fade("#fa6c62", "#fb736b", "#f98c83"), fade("#fcbb32", "#fdc230", "#ffd34a"), fade("#62cf30", "#73d34a", "#9edf80")],
    tabText: "rgb(0 0 0 / 70%)",
    openTab: "rgb(255 255 255 / 92%)",
    track: "#e8e8e8",
    tabs: {
      trackEdge: "rgb(0 0 0 / 5%)",
      openShadow: "none",
      otherText: "rgb(0 0 0 / 22%)",
      addButton: "rgb(255 255 255 / 20%)",
    },
  },
  dark: {
    background: "#262626",
    panel: "#1e1e1e",
    foreground: "rgb(255 255 255 / 85%)",
    title: "rgb(255 255 255 / 57%)",
    line: "rgb(255 255 255 / 12%)",
    buttons: [fade("#f86359", "#f45145", "#f0685f"), fade("#fab600", "#fbb300", "#fecd31"), fade("#44c51b", "#00bd00", "#4ec339")],
    tabText: "rgb(255 255 255 / 90%)",
    openTab: "rgb(255 255 255 / 3%)",
    track: "#383838",
    tabs: {
      trackEdge: "rgb(255 255 255 / 8%)",
      // Light on the edge of the glass.
      openShadow: "inset 0 1px rgb(255 255 255 / 18%), inset 0 -1px rgb(255 255 255 / 18%), inset 0 0 6px rgb(255 255 255 / 8%)",
      otherText: "rgb(255 255 255 / 19%)",
      addButton: "rgb(255 255 255 / 13%)",
    },
  },
};

// libadwaita's `headerbar` and `window` colors.
const GTK_COLORS = {
  light: { background: "#ffffff", window: "#fafafb", foreground: "rgb(0 0 6 / 80%)", shade: 0.12, darkShade: 0.12 },
  dark: { background: "#2e2e32", window: "#222226", foreground: "#ffffff", shade: 0.36, darkShade: 0.9 },
};

type WindowResolver = (
  config: ConfigValues,
  colors: PreviewColors,
  titles: string[],
  prefersDark: boolean
) => Omit<PreviewWindow, "backdrop"> & { isLight: boolean };

const resolveMacWindow: WindowResolver = (config, colors, titles, prefersDark) => {
  const style = isOneOf(["native", "tabs", "hidden"], config["macos-titlebar-style"]) ?? "transparent";
  const isNative = style === "native";
  const isFramed = hasDecoration(config["window-decoration"]);
  const hasLightTerminal = isLight(colors.background);
  // A window with a bar in the color of the terminal goes by that color, whatever `window-theme` says. One without
  // decorations is a plain window, whatever its style.
  const light =
    isNative || style === "hidden" || !isFramed
      ? hasLightTheme(config, "macos", colors.background, prefersDark)
      : hasLightTerminal;
  const look = MACOS_COLORS[light ? "light" : "dark"];
  const frame = {
    isLight: light,
    bottomBars: [],
    // `darken` in the app: less of every channel.
    divider: resolveDivider(config, () => mixOver("#000000", colors.background, hasLightTerminal ? 0.08 : 0.4)),
    panel: { background: look.panel, foreground: look.foreground },
    text: look.foreground,
  };

  // Without decorations a window has no frame at all. With a hidden title bar it keeps the rest. Neither can have tabs.
  if (!isFramed) return { ...frame, bars: [], radius: 0 };
  if (style === "hidden") return { ...frame, bars: [], radius: 16 };

  const shadow = isNative ? `0 1px ${look.line}` : null;
  // Ghostty makes the track half as strong where the bar has the color of the terminal.
  const track = isNative ? look.track : `color-mix(in srgb, ${look.track} 50%, transparent)`;
  const tabs: TabRow | null =
    titles.length > 1
      ? { titles, isWide: true, closesAtStart: true, openColor: look.openTab, mac: { ...look.tabs, track } }
      : null;
  const bar: TitleBar = {
    kind: style === "tabs" ? "macos-tabs" : "macos",
    // The glass goes on behind it, with the color.
    background: isNative ? look.background : hasGlass(config, "macos") ? "transparent" : getSeeThroughBackground(colors),
    // The tabs style draws its title itself, and that one isn't dimmed.
    foreground: style === "tabs" ? look.tabText : look.title,
    shadow,
    title: titles[0],
    subtitle: null,
    font: readTitleFont(config, "macos"),
    buttons: config["macos-window-buttons"] !== "hidden" ? look.buttons : null,
    // Ghostty's documentation says only a native title bar has it, but the default one does too.
    hasFolderIcon: style !== "tabs" && config["macos-titlebar-proxy-icon"] !== "hidden",
    tabs: null,
  };
  if (style === "tabs") return { ...frame, radius: 20, bars: [{ ...bar, tabs }] };
  // The line under them is only below the last one.
  const bars: TitleBar[] = tabs ? [{ ...bar, shadow: null }, { ...bar, kind: "macos-tab-bar", foreground: look.tabText, tabs }] : [bar];
  return { ...frame, radius: 16, bars };
};

const resolveLinuxWindow: WindowResolver = (config, colors, titles, prefersDark) => {
  const light = hasLightTheme(config, "linux", colors.background, prefersDark);
  const look = GTK_COLORS[light ? "light" : "dark"];

  const readColor = (value: unknown) => (typeof value === "string" ? ghosttyColorToHex(value) : undefined);
  const toolbar = isOneOf(["flat", "raised-border"], config["gtk-toolbar-style"]) ?? "raised";
  const own =
    config["window-theme"] === "ghostty"
      ? {
          background: readColor(config["window-titlebar-background"]) ?? colors.background,
          foreground: readColor(config["window-titlebar-foreground"]) ?? colors.foreground,
        }
      : null;
  const barColors = own ?? {
    // A flat bar is as dark as the window behind it.
    background: toolbar === "flat" ? look.window : look.background,
    foreground: look.foreground,
  };
  const panel = own ?? { background: look.window, foreground: look.foreground };
  // Ghostty then takes the `background` class off the window, which also has its text color. GTK's own is white, on
  // light windows too. A flat bar has neither of its own, but the Ghostty theme gives every bar both.
  const isSeeThrough = colors.backgroundOpacity < 1;
  const text = isSeeThrough ? "#ffffff" : panel.foreground;
  const flatColors =
    isSeeThrough && toolbar === "flat" && !own ? { background: "transparent", foreground: text } : {};
  const frame = {
    divider: resolveDivider(config, () => {
      // 15% of the text color, which is itself 80% black in a light window.
      if (isSeeThrough) return mixOver(text, panel.background, 0.15);
      if (own) return mixOver(own.foreground, own.background, 0.15);
      return light ? mixOver("#000006", look.window, 0.12) : mixOver("#ffffff", look.window, 0.15);
    }),
    isLight: light,
    panel,
    text,
  };

  const shade = `rgb(0 0 6 / ${look.shade / 2})`;
  /** Falls on the terminal: down from the bars above it, up from the ones below. */
  const getShadow = (direction: "" | "-") =>
    ({
      flat: null,
      raised: `0 ${direction}1px ${shade}, 0 ${direction}2px 4px ${shade}`,
      "raised-border": `0 ${direction}1px rgb(0 0 6 / ${look.darkShade})`,
    })[toolbar];

  const [title] = titles;
  const shared = { title, subtitle: null, font: null, buttons: null, hasFolderIcon: false, shadow: null, tabs: null };
  const isWide = parseGhosttyBoolean(String(config["gtk-wide-tabs"] ?? "true")) !== false;
  const tabs: TabRow = {
    titles,
    isWide,
    closesAtStart: parseGhosttyBoolean(String(config["gtk-tabs-inverted"] ?? "false")) === true,
    // One that fills the bar needs nothing to set it apart.
    openColor: isWide && titles.length === 1 ? null : "color-mix(in srgb, currentColor 10%, transparent)",
    mac: null,
  };

  const hasTabsInTitleBar = config["gtk-titlebar-style"] === "tabs";
  const location = config["gtk-tabs-location"];
  // Ghostty reads `gtk-tabs-location = hidden`, from before 1.2, as `window-show-tab-bar = never`.
  const showTabBar = location === "hidden" ? "never" : config["window-show-tab-bar"];
  const hasTabBar = showTabBar !== "never" && (showTabBar === "always" || titles.length > 1);
  // Tabs in the title bar stay, whoever draws the frame around them, and keep the button that closes the window.
  const tabBars: TitleBar[] = hasTabsInTitleBar
    ? [{ ...shared, ...barColors, ...flatColors, kind: "gtk-tabs", tabs }]
    : hasTabBar
      ? [{ ...shared, ...barColors, ...flatColors, kind: "gtk-tab-bar", tabs }]
      : [];

  const isFramed = hasDecoration(config["window-decoration"]);
  const isFramedByDesktop = config["window-decoration"] === "server";
  const hasHeaderBar = isFramed && !isFramedByDesktop && !hasTabsInTitleBar && String(config["gtk-titlebar"]) !== "false";
  const subtitle = config["window-subtitle"] === "working-directory" ? SAMPLE_FOLDER : null;
  const headerBars: TitleBar[] = hasHeaderBar
    ? [
        {
          ...shared, ...barColors, ...flatColors,
          kind: "gtk", subtitle, font: readTitleFont(config, "linux"),
        },
      ]
    : [];

  const hasTabsBelow = location === "bottom";
  const top = hasTabsBelow ? headerBars : [...headerBars, ...tabBars];
  const bars = top.map((bar, index) => (index === top.length - 1 ? { ...bar, shadow: getShadow("") } : bar));
  const bottomBars = hasTabsBelow ? tabBars.map((bar) => ({ ...bar, shadow: getShadow("-") })) : [];
  if (isFramed && isFramedByDesktop) {
    // The desktop draws this one, in its own style.
    const { background, foreground } = look;
    return { ...frame, bars: [{ ...shared, kind: "desktop", background, foreground }, ...bars], bottomBars, radius: 0 };
  }
  return { ...frame, bars, bottomBars, radius: isFramed ? 15 : 0 };
};

function readTitleFont(config: ConfigValues, platform: PreviewPlatform): string | null {
  const family = config["window-title-font-family"];
  return typeof family === "string" && family.trim() !== "" ? formatCssFontFamily(family, platform) : null;
}

export function resolvePreviewWindow(
  config: ConfigValues,
  platform: PreviewPlatform,
  colors: PreviewColors,
  prefersDark: boolean,
  hasTabs = false
): PreviewWindow {
  // A title that is set goes for every tab.
  const set = config["title"];
  const title = typeof set === "string" && set !== "" ? set : null;
  const titles = [title ?? DEFAULT_TITLE, ...(hasTabs ? [title ?? OTHER_TAB_TITLE] : [])];
  const resolve = platform === "linux" ? resolveLinuxWindow : resolveMacWindow;
  const { isLight: isLightWindow, ...rest } = resolve(config, colors, titles, prefersDark);
  return {
    ...rest,
    backdrop:
      colors.backgroundOpacity < 1
        ? {
            filter: resolveBackdropFilter(config, platform, isLightWindow),
            // Ghostty takes the opacity off twice here: from the color it hands over, and from the glass.
            tint: hasGlass(config, platform)
              ? getSeeThroughBackground({ ...colors, backgroundOpacity: colors.backgroundOpacity ** 2 })
              : null,
          }
        : null,
  };
}
