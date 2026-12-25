export const themes = ["system", "light", "dark"] as const;
export type Theme = (typeof themes)[number];

// index.html reads the same key before the first paint.
const KEY = "theme";
const BAR_COLORS = { light: "#f5f8f6", dark: "#0c1513" };

/** The choice belongs to this device, not to the account. */
export function storedTheme(): Theme {
  try {
    return themes.find((t) => t === localStorage.getItem(KEY)) ?? "system";
  } catch {
    return "system";
  }
}

export function applyTheme(theme: Theme) {
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  // The browser bar has one meta tag per system scheme; a fixed theme overrides both.
  for (const scheme of ["light", "dark"] as const) {
    document
      .querySelector(`meta[name="theme-color"][media*="${scheme}"]`)
      ?.setAttribute("content", BAR_COLORS[theme === "system" ? scheme : theme]);
  }
}

export function saveTheme(theme: Theme) {
  applyTheme(theme);
  try {
    if (theme === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // Storage is blocked: the theme still holds until the page is reloaded.
  }
}
