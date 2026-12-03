import { useState } from "react";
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
            data-editor-focus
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
