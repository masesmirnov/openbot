import {
  type AppAppearance,
  type AppAppearancePreference,
  DEFAULT_APP_APPEARANCE,
  DEFAULT_TRANSPARENT_WINDOW,
  selectedThemePalette,
} from "@openbot/contracts/app-appearance";
import { type BrowserWindow, nativeTheme } from "electron";

const LIGHT_WINDOW_BACKGROUND = "#f5f5f6";

const GLASS_VIBRANCY = "under-window";

const NATIVE_FRAME_FOLLOWS_THEME = process.platform === "win32";

let current: AppAppearancePreference = {
  appearance: DEFAULT_APP_APPEARANCE,
  transparentWindow: DEFAULT_TRANSPARENT_WINDOW,
  palette: null,
  palettes: [],
  chatBackgroundLight: null,
  chatBackgroundDark: null,
  interfaceFont: null,
  codeFont: null,
};
const listeners = new Set<() => void>();

export function setWindowAppearance(preference: AppAppearancePreference): void {
  current = { ...preference };
  const appearance = selectedThemePalette(preference)?.scheme ?? preference.appearance;
  nativeTheme.themeSource = preference.transparentWindow || NATIVE_FRAME_FOLLOWS_THEME ? appearance : "system";
  for (const listener of listeners) listener();
}

export function windowBackgroundColor(darkColor: string): string {
  const palette = selectedThemePalette(current);
  if (palette !== null) return palette.colors.canvas.slice(0, 7);
  const dark = current.appearance === "system" ? nativeTheme.shouldUseDarkColors : current.appearance === "dark";
  return dark ? darkColor : LIGHT_WINDOW_BACKGROUND;
}

export function followAppearance(window: BrowserWindow, darkColor: string): void {
  const update = () => {
    if (!window.isDestroyed()) window.setBackgroundColor(windowBackgroundColor(darkColor));
  };
  follow(window, update);
}

export function setInitialNativeFrameTheme(appearance: AppAppearance): void {
  if (NATIVE_FRAME_FOLLOWS_THEME) nativeTheme.themeSource = appearance;
}

export function setInitialWindowGlass(transparentWindow: boolean): void {
  current = { ...current, transparentWindow };
}

export function glassWindowOptions(
  darkColor: string,
): { vibrancy: typeof GLASS_VIBRANCY } | { backgroundColor: string } {
  return current.transparentWindow
    ? { vibrancy: GLASS_VIBRANCY }
    : { backgroundColor: windowBackgroundColor(darkColor) };
}

export function followWindowGlass(window: BrowserWindow, darkColor: string): void {
  let glass = current.transparentWindow;
  const update = () => {
    if (window.isDestroyed()) return;
    if (current.transparentWindow !== glass) {
      glass = current.transparentWindow;
      window.setVibrancy(glass ? GLASS_VIBRANCY : null);
    }
    window.setBackgroundColor(glass ? "#00000000" : windowBackgroundColor(darkColor));
  };
  update();
  follow(window, update);
}

// The top row is 38 CSS pixels and its last pixel row is the top border of the content card,
// so the caption buttons stop one pixel above it.
const CAPTION_OVERLAY_HEIGHT = 37;

const CAPTION_OVERLAY_DARK = { color: "#0d0d0d", symbolColor: "#f5f5f6" };

const CAPTION_OVERLAY_LIGHT = { color: "#e8e8eb", symbolColor: "#1a1a1a" };

const captionOverlayZoom = new WeakMap<BrowserWindow, number>();

export function captionOverlayOptions(zoomFactor = 1): { color: string; symbolColor: string; height: number } {
  const colors = nativeTheme.shouldUseDarkColors ? CAPTION_OVERLAY_DARK : CAPTION_OVERLAY_LIGHT;
  return { ...colors, height: Math.max(1, Math.floor(CAPTION_OVERLAY_HEIGHT * zoomFactor)) };
}

export function followWindowCaptionOverlay(window: BrowserWindow): void {
  if (process.platform !== "win32") return;
  captionOverlayZoom.set(window, 1);
  follow(window, () => {
    if (!window.isDestroyed()) window.setTitleBarOverlay(captionOverlayOptions(captionOverlayZoom.get(window)));
  });
}

export function setWindowCaptionOverlayZoom(window: BrowserWindow, zoomFactor: number): void {
  const current = captionOverlayZoom.get(window);
  if (current === undefined || current === zoomFactor || window.isDestroyed()) return;
  captionOverlayZoom.set(window, zoomFactor);
  window.setTitleBarOverlay(captionOverlayOptions(zoomFactor));
}

function follow(window: BrowserWindow, update: () => void): void {
  nativeTheme.on("updated", update);
  listeners.add(update);
  window.once("closed", () => {
    nativeTheme.off("updated", update);
    listeners.delete(update);
  });
}
