/** The theme choice per browser: light, dark, or the system setting (the default). */
export type ThemeChoice = "light" | "dark" | "system";
export const THEME_KEY = "parallax-theme";

/**
 * Runs in <head> before the first paint, so a dark page never flashes white:
 * sets <html data-theme> from the stored choice or the system setting. Storage
 * can throw (private mode, blocked site data); then the system setting decides.
 */
export const themeScript = `(function(){var c="system";try{c=localStorage.getItem("${THEME_KEY}")||"system"}catch(e){}var d=c==="dark"||(c!=="light"&&window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light"})();`;

export function applyTheme(choice: ThemeChoice): void {
  const dark = choice === "dark" || (choice === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}
