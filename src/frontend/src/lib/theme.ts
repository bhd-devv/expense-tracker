import { telegram } from "./telegram";

/** Applies a saved theme; `animate` cross-fades a change the user just made. */
export function applyTheme(theme: string, animate = false) {
  const app = telegram();
  const device = matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
  const host = app?.initData ? app.colorScheme : device;
  const next =
    theme === "lavender" || theme === "aurora"
      ? theme
      : theme === "dark" || (theme === "auto" && host === "dark")
        ? "dark"
        : "light";
  localStorage.setItem("lime-theme", theme);
  const root = document.documentElement;
  if (root.dataset.theme === next) return;
  const swap = () => {
    root.dataset.theme = next;
  };
  if (
    animate &&
    document.startViewTransition &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    document.startViewTransition(swap);
  else swap();
}
