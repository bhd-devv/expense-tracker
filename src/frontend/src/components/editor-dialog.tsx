import {
  useEffect,
  useId,
  useRef,
  type FormEvent,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
import { useSheetExit } from "@/lib/use-sheet-exit";

export default function EditorDialog({
  title,
  closeLabel,
  busy,
  onClose,
  onSubmit,
  actions,
  headerActions,
  bottomSheet = false,
  children,
}: {
  title: ReactNode;
  closeLabel: string;
  busy: boolean;
  onClose: () => void;
  onSubmit?: () => void;
  actions?: ReactNode;
  headerActions?: ReactNode;
  bottomSheet?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const close = useSheetExit(ref, onClose);

  useEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement;
    dialog?.showModal();
    const field = dialog?.querySelector<HTMLInputElement>(
      "[data-editor-focus]",
    );
    field?.focus();
    field?.select();
    return () => {
      dialog?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) {
        trigger.focus();
        if (document.activeElement === document.body) {
          requestAnimationFrame(() => {
            if (document.activeElement === document.body && trigger.isConnected)
              trigger.focus();
          });
        }
      }
    };
  }, []);

  const Content = onSubmit ? "form" : "div";
  return (
    <dialog
      ref={ref}
      className={
        bottomSheet ? "editor-dialog editor-dialog-bottom" : "editor-dialog"
      }
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <Content
        className="editor-dialog-content"
        onSubmit={
          onSubmit &&
          ((event: FormEvent) => {
            event.preventDefault();
            onSubmit();
          })
        }
      >
        <header className="dialog-top">
          <h2 id={titleId}>{title}</h2>
          <div className="dialog-top-actions">
            {headerActions}
            <button
              type="button"
              className="icon-button"
              aria-label={closeLabel}
              disabled={busy}
              onClick={close}
            >
              <X size={21} aria-hidden="true" />
            </button>
          </div>
        </header>
        <div className="editor-fields">{children}</div>
        {actions && <div className="dialog-actions">{actions}</div>}
      </Content>
    </dialog>
  );
}
