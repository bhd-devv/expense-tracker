import { useCallback, useRef, type RefObject } from "react";

/**
 * Plays the dialog's exit transition (`data-closing`) before calling `onDone`,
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
    const finish = async () => {
      // If a failed request keeps the dialog open, show it again.
      try {
        if (dialog.isConnected) await onDone();
      } finally {
        setTimeout(() => {
          closing.current = false;
          if (dialog.isConnected) delete dialog.dataset.closing;
        }, 50);
      }
    };
    const fade = dialog
      .getAnimations()
      .find(
        (animation) =>
          "transitionProperty" in animation &&
          animation.transitionProperty === "opacity",
      );
    if (fade) void fade.finished.then(finish, finish);
    else void finish();
  }, [ref, onDone]);
}
