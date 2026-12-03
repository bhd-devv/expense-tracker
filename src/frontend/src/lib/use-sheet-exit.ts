import { useCallback, useRef, type RefObject } from "react";

/**
 * Plays the sheet's exit animation (`data-closing`) before calling `onDone`,
 * which unmounts the dialog. Runs `onDone` at once when motion is reduced.
 */
export function useSheetExit(
  ref: RefObject<HTMLDialogElement | null>,
  onDone: () => unknown,
) {
  const closing = useRef(false);
  return useCallback(() => {
    if (closing.current) return;
    const dialog = ref.current;
    if (
      !dialog ||
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !dialog.getAnimations
    ) {
      void onDone();
      return;
    }
    closing.current = true;
    dialog.dataset.closing = "";
    const finish = () => {
      if (!closing.current) return;
      closing.current = false;
      // If the parent keeps the sheet open (e.g. a failed request), show it again.
      void Promise.resolve(onDone()).finally(() =>
        setTimeout(() => {
          if (dialog.isConnected) delete dialog.dataset.closing;
        }, 50),
      );
    };
    dialog.addEventListener("animationend", finish, { once: true });
    setTimeout(finish, 260);
  }, [ref, onDone]);
}
