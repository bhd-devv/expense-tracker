import { useCallback, useSyncExternalStore } from "react";

export const reportViews = ["list", "ring", "flow"] as const;
export type ReportView = (typeof reportViews)[number];
export type ReportKind = "expenses" | "incomes";

const listeners = new Set<() => void>();
// Fallback when storage is unavailable, so the switch still works this session.
const memory = new Map<string, string>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
function known(saved: string | null | undefined): ReportView {
  // The histogram view was replaced by the cash flow diagram.
  if (saved === "bars") return "flow";
  return reportViews.find((view) => view === saved) ?? "list";
}
function read(key: string): ReportView {
  try {
    return known(localStorage.getItem(key) ?? memory.get(key));
  } catch {
    return known(memory.get(key));
  }
}

/** The chosen report view, remembered on this device for each report kind. */
export function useReportView(kind: ReportKind) {
  const key = `lime-report-view-${kind}`;
  const view = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => "list" as const,
  );
  const setView = useCallback(
    (next: ReportView) => {
      memory.set(key, next);
      try {
        localStorage.setItem(key, next);
      } catch {}
      listeners.forEach((listener) => listener());
    },
    [key],
  );
  return [view, setView] as const;
}
