import type { ConfigValues } from "@/lib/store/config-store";
import { checkText, parseGhosttyBoolean } from "@/lib/utils/text-formats";
import { ghosttyColorToHex, trimGhosttyColorText as trimSpaces } from "@/lib/utils/ghostty-color";
import { readThemeValue } from "@/lib/utils/theme-value";
import { parseZigDecimalInteger } from "@/lib/utils/zig-numbers";
import { getShownBackground, type PreviewColors } from "./preview-colors";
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

/** What is at the top of the window. In the `tabs` styles, that is the tab bar. */
export type TitleBarKind = "macos" | "macos-tabs" | "gtk" | "gtk-tabs" | "desktop";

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
  hasButtons: boolean;
  /** The icon of the folder the terminal is in. */
  hasFolderIcon: boolean;
}

export interface PreviewWindow {
  /** From the top down. A window can have none. */
  bars: TitleBar[];
  /** How round its corners are, in CSS pixels. */
  radius: number;
}

export const DEFAULT_TITLE = "Ghostty Preview";
const SAMPLE_FOLDER = "/home/user";

/** Whether Ghostty takes a background for a light one (`perceivedLuminance`). */
function isLight(color: string): boolean {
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

function hasDecoration(value: unknown): boolean {
  const text = String(value ?? "");
  return text !== "none" && parseGhosttyBoolean(text) !== false;
}

// AppKit's `labelColor`, and the title bar of a window on macOS 27.
const MACOS_COLORS = {
  light: { background: "#ffffff", foreground: "rgb(0 0 0 / 85%)", line: "rgb(0 0 0 / 10%)" },
  dark: { background: "#282828", foreground: "rgb(255 255 255 / 85%)", line: "rgb(255 255 255 / 12%)" },
};

// libadwaita's `headerbar` and `window` colors.
const GTK_COLORS = {
  light: { background: "#ffffff", window: "#fafafb", foreground: "rgb(0 0 6 / 80%)", shade: 0.12, darkShade: 0.12 },
  dark: { background: "#2e2e32", window: "#222226", foreground: "#ffffff", shade: 0.36, darkShade: 0.9 },
};

function resolveMacWindow(config: ConfigValues, colors: PreviewColors, title: string, prefersDark: boolean): PreviewWindow {
  // Without decorations a window has no frame at all. With a hidden title bar it keeps the rest.
  if (!hasDecoration(config["window-decoration"])) return { bars: [], radius: 0 };
  const style = isOneOf(["native", "tabs", "hidden"], config["macos-titlebar-style"]) ?? "transparent";
  if (style === "hidden") return { bars: [], radius: 16 };

  const isNative = style === "native";
  // A bar in the color of the terminal goes by that color, whatever `window-theme` says.
  const light = isNative
    ? hasLightTheme(config, "macos", colors.background, prefersDark)
    : isLight(colors.background);
  const look = MACOS_COLORS[light ? "light" : "dark"];
  return {
    radius: style === "tabs" ? 20 : 16,
    bars: [{
      kind: style === "tabs" ? "macos-tabs" : "macos",
      background: isNative ? look.background : getShownBackground(colors),
      foreground: look.foreground,
      shadow: isNative ? `0 1px ${look.line}` : null,
      title,
      subtitle: null,
      font: readTitleFont(config, "macos"),
      hasButtons: config["macos-window-buttons"] !== "hidden",
      hasFolderIcon: isNative && config["macos-titlebar-proxy-icon"] !== "hidden",
    }],
  };
}

function resolveLinuxWindow(config: ConfigValues, colors: PreviewColors, title: string, prefersDark: boolean): PreviewWindow {
  const look = GTK_COLORS[hasLightTheme(config, "linux", colors.background, prefersDark) ? "light" : "dark"];
  const shared = { title, subtitle: null, font: null, hasButtons: true, hasFolderIcon: false };

  const readColor = (value: unknown) => (typeof value === "string" ? ghosttyColorToHex(value) : undefined);
  const toolbar = isOneOf(["flat", "raised-border"], config["gtk-toolbar-style"]) ?? "raised";
  const own =
    config["window-theme"] === "ghostty"
      ? {
          background: readColor(config["window-titlebar-background"]) ?? colors.background,
          foreground: readColor(config["window-titlebar-foreground"]) ?? colors.foreground,
        }
      // A flat bar is as dark as the window behind it.
      : { background: toolbar === "flat" ? look.window : look.background, foreground: look.foreground };
  const shade = `rgb(0 0 6 / ${look.shade / 2})`;
  const shadow = {
    flat: null,
    raised: `0 1px ${shade}, 0 2px 4px ${shade}`,
    "raised-border": `0 1px rgb(0 0 6 / ${look.darkShade})`,
  }[toolbar];

  // The tabs stay, whoever draws the frame around them, and they keep the button that closes the window.
  const isTabs = config["gtk-titlebar-style"] === "tabs";
  const tabs: TitleBar[] = isTabs ? [{ ...shared, ...own, shadow, kind: "gtk-tabs" }] : [];

  if (!hasDecoration(config["window-decoration"])) return { bars: tabs, radius: 0 };
  if (config["window-decoration"] === "server") {
    // The desktop draws this one, in its own style.
    const { background, foreground } = look;
    return { bars: [{ ...shared, kind: "desktop", background, foreground, shadow: null }, ...tabs], radius: 0 };
  }
  const radius = 15;
  if (isTabs || String(config["gtk-titlebar"]) === "false") return { bars: tabs, radius };

  const subtitle = config["window-subtitle"] === "working-directory" ? SAMPLE_FOLDER : null;
  return { radius, bars: [{ ...shared, ...own, shadow, kind: "gtk", subtitle, font: readTitleFont(config, "linux") }] };
}

function readTitleFont(config: ConfigValues, platform: PreviewPlatform): string | null {
  const family = config["window-title-font-family"];
  return typeof family === "string" && family.trim() !== "" ? formatCssFontFamily(family, platform) : null;
}

export function resolvePreviewWindow(
  config: ConfigValues,
  platform: PreviewPlatform,
  colors: PreviewColors,
  prefersDark: boolean
): PreviewWindow {
  const set = config["title"];
  const title = typeof set === "string" && set !== "" ? set : DEFAULT_TITLE;
  const resolve = platform === "linux" ? resolveLinuxWindow : resolveMacWindow;
  return resolve(config, colors, title, prefersDark);
}
