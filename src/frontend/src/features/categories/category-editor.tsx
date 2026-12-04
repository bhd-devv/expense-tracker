import { Archive, ArchiveRestore, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import EditorDialog from "@/components/editor-dialog";
import type { Copy, Language } from "@/lib/i18n";
import { CategoryIcon } from "./category-icon";
import IconPicker from "./icon-picker";

export default function CategoryEditor({
  initialName,
  initialIcon,
  lang,
  t,
  busy,
  blocked,
  error,
  onClose,
  onSave,
  onRetry,
  onDelete,
  onRestore,
  deleteLabel,
  archiveInsteadOfDelete,
  limitAction,
}: {
  initialName?: string;
  initialIcon?: string;
  lang: Language;
  t: Copy;
  busy: boolean;
  blocked?: boolean;
  error: string;
  onClose: () => void;
  onSave: (name: string, icon: string) => void;
  onRetry?: () => void;
  onDelete?: () => void;
  onRestore?: () => void;
  deleteLabel?: string;
  archiveInsteadOfDelete?: boolean;
  limitAction?: ReactNode;
}) {
  const [name, setName] = useState(initialName ?? "");
  const [icon, setIcon] = useState(initialIcon ?? "tags");
  const [picker, setPicker] = useState(false);
  const editing = initialName !== undefined;
  const title = editing ? t.editCategory : t.createCategory;
  const disabled = busy || blocked;

  return (
    <>
      <EditorDialog
        title={title}
        closeLabel={t.close}
        busy={busy}
        onClose={onClose}
        onSubmit={() => {
          if (!disabled && name.trim()) onSave(name, icon);
        }}
        headerActions={
          (onDelete || onRestore) && (
            <button
              type="button"
              className={`icon-button ${onRestore || archiveInsteadOfDelete ? "" : "danger"}`}
              disabled={disabled}
              aria-label={
                onRestore
                  ? t.restoreCategory
                  : (deleteLabel ?? t.removeCategoryWithRecords)
              }
              title={
                onRestore
                  ? t.restoreCategory
                  : (deleteLabel ?? t.removeCategoryWithRecords)
              }
              onClick={onRestore ?? onDelete}
            >
              {onRestore ? (
                <ArchiveRestore size={20} aria-hidden="true" />
              ) : archiveInsteadOfDelete ? (
                <Archive size={20} aria-hidden="true" />
              ) : (
                <Trash2 size={20} aria-hidden="true" />
              )}
            </button>
          )
        }
        actions={
          <>
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={onClose}
            >
              {t.cancel}
            </button>
            {onRetry ? (
              <button
                type="button"
                className="button primary"
                disabled={busy}
                onClick={onRetry}
              >
                {t.retry}
              </button>
            ) : (
              <button
                className="button primary"
                disabled={disabled || !name.trim()}
              >
                {editing ? t.save : t.create}
              </button>
            )}
          </>
        }
      >
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <label>
          {t.name}
          <input
            data-modal-focus
            required
            maxLength={60}
            value={name}
            disabled={disabled}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <button
          type="button"
          className="button secondary category-icon-trigger"
          disabled={disabled}
          onClick={() => setPicker(true)}
        >
          <span className="category-icon">
            <CategoryIcon icon={icon} />
          </span>
          {t.chooseIcon}
        </button>
        {limitAction}
      </EditorDialog>
      {picker && (
        <IconPicker
          value={icon}
          title={name.trim() || title}
          lang={lang}
          t={t}
          onClose={() => setPicker(false)}
          onSelect={(selected) => {
            setIcon(selected);
            setPicker(false);
          }}
        />
      )}
    </>
  );
}
