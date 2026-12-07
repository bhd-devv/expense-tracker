import { useCallback, useSyncExternalStore } from "react";

const key = "lime-chess-only-my-moves";
const listeners = new Set<() => void>();
// Fallback when storage is unavailable, so the switch still works this session.
let memory: string | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function read() {
  try {
    return (localStorage.getItem(key) ?? memory) !== "0";
  } catch {
    return memory !== "0";
  }
}

/** Step through only the user's own half-moves; on by default, per device. */
export function useOnlyMyMoves() {
  const value = useSyncExternalStore(subscribe, read, () => true);
  const setValue = useCallback((next: boolean) => {
    memory = next ? "1" : "0";
    try {
      localStorage.setItem(key, memory);
    } catch {}
    listeners.forEach((listener) => listener());
  }, []);
  return [value, setValue] as const;
}
