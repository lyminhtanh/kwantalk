import * as React from "react";

export type ThemePref = "light" | "dark" | "contrast" | "system";
export type ResolvedTheme = "light" | "dark" | "contrast";

/** Appearance mode (ADR 0185, Q1): how palettes map to Browse / Focus Player / utility panels. */
export type AppearanceMode = "system" | "contextual" | "light" | "dark" | "contrast";

export const THEME_KEY = "kwankii.theme";
export const APPEARANCE_KEY = "kwankii.appearance";

/** Browser chrome color per resolved theme. Keep in sync with the palettes in brand.ts. */
const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: "#F6F6F5",
  dark: "#111312",
  contrast: "#FFFFFF",
};

export function readThemePref(): ThemePref {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return value === "light" || value === "dark" || value === "contrast" ? value : "system";
  } catch {
    return "system";
  }
}

export function readAppearancePref(): AppearanceMode {
  try {
    const value = localStorage.getItem(APPEARANCE_KEY);
    return value === "system" || value === "contextual" || value === "light" || value === "dark" || value === "contrast" ? value : "system";
  } catch {
    return "system";
  }
}

export function resolveTheme(pref: ThemePref): ResolvedTheme {
  if (pref === "system") return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  return pref;
}

/** Surface affected by per-surface theming. */
export type Surface = "browse" | "player" | "panel";

/** Resolve the effective theme for one surface under an appearance mode.
 *  - system: follow the device everywhere
 *  - contextual: Browse/panels light, Focus Player dark (Quiet Editorial reference)
 *  - light / dark / contrast: same resolved theme on every surface
 */
export function resolveSurfaceTheme(appearance: AppearanceMode, surface: Surface, deviceTheme: "light" | "dark"): ResolvedTheme {
  if (appearance === "system") return deviceTheme;
  if (appearance === "contextual") {
    if (surface === "player") return "dark";
    return "light";
  }
  if (appearance === "contrast") return "contrast";
  return appearance;
}

export function applyTheme(pref: ThemePref) {
  const theme = resolveTheme(pref);
  document.documentElement.dataset.theme = theme;
  const color = THEME_COLORS[theme];
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute("content", color));
  try {
    if (pref === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, pref);
  } catch (error) {
    console.error("Could not save theme", error);
  }
}

export function applyAppearance(mode: AppearanceMode) {
  try {
    if (mode === "system") localStorage.removeItem(APPEARANCE_KEY);
    else localStorage.setItem(APPEARANCE_KEY, mode);
  } catch (error) {
    console.error("Could not save appearance", error);
  }
}

export function useDeviceTheme(): "light" | "dark" {
  const [theme, setTheme] = React.useState<"light" | "dark">("light");
  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setTheme(mq.matches ? "dark" : "light");
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return theme;
}

export function useSurfaceTheme(appearance: AppearanceMode, surface: Surface): ResolvedTheme {
  const device = useDeviceTheme();
  return resolveSurfaceTheme(appearance, surface, device);
}
