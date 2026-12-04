import { useLayoutEffect, type RefObject } from "react";

export function useModalDialog(ref: RefObject<HTMLDialogElement | null>) {
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    const trigger = document.activeElement;
    const viewport = window.visualViewport;
    let frame = 0;

    function keepFocusVisible() {
      const field = document.activeElement;
      if (!(field instanceof HTMLElement) || !dialog?.contains(field)) return;
      const scroller = dialog.hasAttribute("data-short-viewport")
        ? dialog
        : field.closest<HTMLElement>("[data-modal-scroll]");
      if (!scroller) return;

      const bounds = scroller.getBoundingClientRect();
      const focused = field.getBoundingClientRect();
      if (focused.top < bounds.top + 8) {
        scroller.scrollTop += focused.top - bounds.top - 8;
      } else if (focused.bottom > bounds.bottom - 8) {
        scroller.scrollTop += focused.bottom - bounds.bottom + 8;
      }
    }

    function scheduleFocusCheck() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(keepFocusVisible);
    }

    function positionDialog() {
      if (!dialog) return;
      const height = viewport?.height ?? window.innerHeight;
      dialog.style.setProperty("--modal-viewport-height", `${height}px`);
      dialog.style.setProperty(
        "--modal-viewport-top",
        `${viewport?.offsetTop ?? 0}px`,
      );
      dialog.style.setProperty(
        "--modal-viewport-width",
        `${viewport?.width ?? window.innerWidth}px`,
      );
      dialog.style.setProperty(
        "--modal-viewport-left",
        `${viewport?.offsetLeft ?? 0}px`,
      );
      dialog.toggleAttribute("data-short-viewport", height < 260);
      scheduleFocusCheck();
    }

    positionDialog();
    dialog.showModal();
    if (matchMedia("(pointer: fine)").matches) {
      const field = dialog.querySelector<HTMLElement>("[data-modal-focus]");
      field?.focus({ preventScroll: true });
      if (field instanceof HTMLInputElement) field.select();
    }
    dialog.addEventListener("focusin", scheduleFocusCheck);
    viewport?.addEventListener("resize", positionDialog);
    viewport?.addEventListener("scroll", positionDialog);
    window.addEventListener("resize", positionDialog);

    return () => {
      cancelAnimationFrame(frame);
      dialog.removeEventListener("focusin", scheduleFocusCheck);
      viewport?.removeEventListener("resize", positionDialog);
      viewport?.removeEventListener("scroll", positionDialog);
      window.removeEventListener("resize", positionDialog);
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) {
        trigger.focus({ preventScroll: true });
        if (document.activeElement === document.body) {
          requestAnimationFrame(() => {
            if (document.activeElement === document.body && trigger.isConnected)
              trigger.focus({ preventScroll: true });
          });
        }
      }
    };
  }, [ref]);
}
