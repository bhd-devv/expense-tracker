import { useEffect, useId, type ReactNode, type RefObject } from "react";
import { CalendarDays, ListPlus, PencilLine, Trash2, X } from "lucide-react";

const dialogIcon = {
  create: ListPlus,
  manage: PencilLine,
  delete: Trash2,
  date: CalendarDays,
};

export function TaskDialog({
  title,
  closeLabel,
  kind,
  busy,
  dialogRef: dialog,
  onClose,
  children,
}: {
  title: string;
  closeLabel: string;
  kind: keyof typeof dialogIcon;
  busy: boolean;
  /** The parent plays the exit animation through this ref before unmounting. */
  dialogRef: RefObject<HTMLDialogElement | null>;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const Icon = dialogIcon[kind];
  useEffect(() => {
    const element = dialog.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element?.showModal();
    element?.querySelector<HTMLElement>("[data-dialog-focus]")?.focus();
    return () => {
      element?.close();
      document.body.style.overflow = previousOverflow;
    };
  }, [dialog]);
  return (
    <dialog
      ref={dialog}
      className="tasks-dialog"
      data-dialog-kind={kind}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget || busy) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < bounds.left ||
          event.clientX > bounds.right ||
          event.clientY < bounds.top ||
          event.clientY > bounds.bottom
        )
          onClose();
      }}
    >
      <div className="tasks-dialog-heading">
        <span className="tasks-dialog-icon" key={kind}>
          <Icon size={21} aria-hidden="true" />
        </span>
        <h2 id={titleId} key={title}>
          {title}
        </h2>
        <button
          type="button"
          className="icon-button"
          aria-label={closeLabel}
          disabled={busy}
          onClick={onClose}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
