export type ThemePref = "light" | "dark" | "contrast" | "system";
export type ResolvedTheme = "light" | "dark" | "contrast";

export const THEME_KEY = "kwankii.theme";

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

export function resolveTheme(pref: ThemePref): ResolvedTheme {
  if (pref === "system") return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  return pref;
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
