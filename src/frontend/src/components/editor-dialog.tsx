import { useId, useRef, type FormEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { useSheetExit } from "@/lib/use-sheet-exit";
import { useModalDialog } from "@/lib/use-modal-dialog";

export default function EditorDialog({
  title,
  closeLabel,
  busy,
  onClose,
  onSubmit,
  actions,
  back,
  headerActions,
  wide = false,
  children,
}: {
  title: ReactNode;
  closeLabel: string;
  busy: boolean;
  onClose: () => void;
  onSubmit?: () => void;
  actions?: ReactNode;
  back?: ReactNode;
  headerActions?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const close = useSheetExit(ref, onClose);
  useModalDialog(ref);

  const Content = onSubmit ? "form" : "div";
  return (
    <dialog
      ref={ref}
      className={
        wide
          ? "modal-dialog editor-dialog editor-dialog-wide"
          : "modal-dialog editor-dialog"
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
        {back && <div className="dialog-back">{back}</div>}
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
        <div className="editor-fields" data-modal-scroll>
          {children}
        </div>
        {actions && <div className="dialog-actions">{actions}</div>}
      </Content>
    </dialog>
  );
}
