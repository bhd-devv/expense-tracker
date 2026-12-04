import { useCallback, useRef, type RefObject } from "react";

/**
 * Plays the dialog's exit animation (`data-closing`) before calling `onDone`,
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
      clearTimeout(timeout);
      dialog.removeEventListener("animationend", onAnimationEnd);
      if (!closing.current) return;
      closing.current = false;
      // If a failed request keeps the dialog open, show it again.
      void Promise.resolve(onDone()).finally(() =>
        setTimeout(() => {
          if (dialog.isConnected) delete dialog.dataset.closing;
        }, 50),
      );
    };
    function onAnimationEnd(event: AnimationEvent) {
      if (event.target === dialog && event.animationName === "modal-exit")
        finish();
    }

    dialog.addEventListener("animationend", onAnimationEnd);
    const timeout = setTimeout(finish, 360);
  }, [ref, onDone]);
}
