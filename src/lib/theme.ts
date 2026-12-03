import type { ThemeChoice } from "./types";

const ORDER: ThemeChoice[] = ["system", "light", "dark"];

export function nextTheme(theme: ThemeChoice): ThemeChoice {
  const index = ORDER.indexOf(theme);
  return ORDER[(index + 1) % ORDER.length] ?? "system";
}

export function themeLabel(theme: ThemeChoice): string {
  if (theme === "light") return "Light";
  if (theme === "dark") return "Dark";
  return "System";
}

export function applyTheme(theme: ThemeChoice): void {
  document.documentElement.dataset.theme = theme;
}
