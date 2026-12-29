import type { ConfigValues } from "@/lib/store/config-store";
import { parseGhosttyBoolean } from "@/lib/utils/text-formats";
import { parseZigInteger } from "@/lib/utils/zig-numbers";
import { getSamplePicture } from "./preview-picture";
import type { PreviewPlatform } from "./preview-window";

/**
 * What is behind the text of the preview's terminal: the color, the background image, and the blurred desktop of a
 * see-through window. Follows Ghostty's `bg_image` shader and `renderer/generic.zig`, its macOS app
 * (`TerminalWindow.swift`, `TerminalViewContainer.swift`) and `BackgroundBlur` in `Config.zig`, at the commit in
 * compatibility.json.
 */

const FITS = ["contain", "cover", "stretch", "none"] as const;
const POSITIONS = [
  "top-left", "top-center", "top-right",
  "center-left", "center", "center-right",
  "bottom-left", "bottom-center", "bottom-right",
] as const;

/** How `background-image` is drawn. The preview has a picture of its own for it. */
export interface PictureStyle {
  opacity: number;
  position: (typeof POSITIONS)[number];
  fit: (typeof FITS)[number];
  repeats: boolean;
}

/** Null without a `background-image`. */
export function resolvePictureStyle(config: ConfigValues): PictureStyle | null {
  // A path can start with ? when the file may be missing, and be in quotes.
  const path = String(config["background-image"] ?? "").trim().replace(/^\?/, "").replace(/^"(.*)"$/, "$1");
  if (path === "") return null;
  const opacity = parseFloat(String(config["background-image-opacity"]));
  return {
    opacity: Number.isNaN(opacity) ? 1 : Math.max(opacity, 0),
    position: POSITIONS.find((name) => name === config["background-image-position"]) ?? "center",
    fit: FITS.find((name) => name === config["background-image-fit"]) ?? "contain",
    repeats: parseGhosttyBoolean(String(config["background-image-repeat"] ?? "false")) === true,
  };
}

interface Size {
  width: number;
  height: number;
}

/** Where a picture of this size goes on the screen, padding included. */
export function placePicture(picture: Size, screen: Size, { fit, position }: PictureStyle) {
  const [x, y] = [screen.width / picture.width, screen.height / picture.height];
  const [scaleX, scaleY] = {
    contain: [Math.min(x, y), Math.min(x, y)],
    cover: [Math.max(x, y), Math.max(x, y)],
    stretch: [x, y],
    none: [1, 1],
  }[fit];
  const spareX = screen.width - picture.width * scaleX;
  const spareY = screen.height - picture.height * scaleY;
  return {
    left: position.endsWith("left") ? 0 : position.endsWith("right") ? spareX : spareX / 2,
    top: position.startsWith("top") ? 0 : position.startsWith("bottom") ? spareY : spareY / 2,
    scaleX,
    scaleY,
  };
}

/** Fills an empty canvas with the background color at `alpha`, and the picture. */
export function drawBackground(
  context: CanvasRenderingContext2D,
  screen: Size,
  { color, alpha }: { color: string; alpha: number },
  style: PictureStyle | null
) {
  context.globalAlpha = alpha;
  context.fillStyle = color;
  context.fillRect(0, 0, screen.width, screen.height);
  // Its opacity counts from that of the color, so there is none without it.
  if (!style || alpha === 0) return;

  const picture = getSamplePicture();
  const pattern = picture && context.createPattern(picture, style.repeats ? "repeat" : "no-repeat");
  if (!pattern) return;
  const { left, top, scaleX, scaleY } = placePicture(picture, screen, style);
  pattern.setTransform(new DOMMatrix([scaleX, 0, 0, scaleY, left, top]));
  context.fillStyle = pattern;
  // First take away as much of the color as the picture covers, then add the picture. An opacity over 1 makes it
  // less see-through than the color, up to opaque.
  const opacity = Math.min(style.opacity, 1 / alpha);
  for (const [mode, strength] of [["destination-out", Math.min(opacity, 1)], ["lighter", opacity * alpha]] as const) {
    context.globalCompositeOperation = mode;
    context.globalAlpha = strength;
    context.fillRect(0, 0, screen.width, screen.height);
  }
  context.globalCompositeOperation = "source-over";
}

type Blur = { kind: "radius"; radius: number } | { kind: "regular" | "clear" } | null;

function readBlur(value: unknown): Blur {
  const text = String(value ?? "");
  const isOn = parseGhosttyBoolean(text);
  if (isOn !== null) return isOn ? { kind: "radius", radius: 20 } : null;
  if (text === "macos-glass-regular") return { kind: "regular" };
  if (text === "macos-glass-clear") return { kind: "clear" };
  const radius = Number(parseZigInteger(text) ?? 0);
  return radius > 0 && radius <= 255 ? { kind: "radius", radius } : null;
}

/** Whether macOS puts its glass behind the window. That has the color, and the terminal has none. */
export function hasGlass(config: ConfigValues, platform: PreviewPlatform): boolean {
  return platform === "macos" && ["macos-glass-regular", "macos-glass-clear"].includes(String(config["background-blur"]));
}

// How far CSS has to blur for what macOS does with a radius of 1, and the radius from which macOS blurs no further.
// These and the glass below are fitted to screenshots of Ghostty on macOS 27, over the preview's sample desktop.
const BLUR_PER_RADIUS = 0.375;
const MAX_MACOS_RADIUS = 60;

/**
 * The CSS filter for what is behind the window. On macOS the glass is light or dark with the window, and as strong as
 * the system has it by default. How it bends light at the edges is left out.
 */
export function resolveBackdropFilter(config: ConfigValues, platform: PreviewPlatform, isLight: boolean): string | null {
  const blur = readBlur(config["background-blur"]);
  if (!blur) return null;
  // Linux only knows on and off. How strong it is, is up to the desktop.
  if (platform === "linux") return "blur(20px)";
  if (blur.kind === "radius") return `blur(${Math.min(blur.radius, MAX_MACOS_RADIUS) * BLUR_PER_RADIUS}px)`;
  if (blur.kind === "clear") return "blur(1px) contrast(0.75) saturate(1.1) brightness(1.22)";
  return isLight
    ? "blur(16px) contrast(0.27) saturate(2) brightness(1.6)"
    : "blur(16px) contrast(0.21) saturate(4.9) brightness(0.88)";
}
