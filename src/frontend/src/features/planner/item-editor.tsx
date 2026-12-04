import { useState } from "react";
import { ArrowRight, Bell, Trash2 } from "lucide-react";
import EditorDialog from "@/components/editor-dialog";
import { EntryDate } from "@/features/finance/entry-fields";
import { dictionaries, type Language } from "@/lib/i18n";
import {
  priorities,
  type PlannerDraft,
  type PlannerFields,
  type PlannerInput,
  type PlannerItem,
} from "./api";
import { plannerCopy } from "./copy";

const empty: PlannerFields = {
  title: "",
  notes: "",
  priority: "normal",
  dueDate: null,
  dueTime: null,
  notify: true,
};

export default function ItemEditor({
  lang,
  item,
  draft,
  today,
  tomorrow,
  busy,
  pending,
  fault,
  recovery,
  onClose,
  onSave,
  onDelete,
}: {
  lang: Language;
  item?: PlannerItem;
  draft?: PlannerDraft;
  today: string;
  tomorrow: string;
  busy: boolean;
  pending: boolean;
  fault: string;
  recovery: React.ReactNode;
  onClose: () => void;
  onSave: (value: PlannerInput) => void;
  onDelete: () => void;
}) {
  const t = plannerCopy[lang];
  const common = dictionaries[lang];
  const [values, setValues] = useState<PlannerFields>(() =>
    item
      ? { ...item, notify: item.dueDate === null || item.notify }
      : draft
        ? { ...draft, notify: true }
        : empty,
  );
  const [deleting, setDeleting] = useState(false);
  const locked = busy || pending;
  if (deleting && item) {
    return (
      <EditorDialog
        title={t.deleteQuestion}
        closeLabel={common.close}
        busy={locked}
        onClose={() => setDeleting(false)}
        actions={
          pending ? (
            recovery
          ) : (
            <>
              <button
                type="button"
                className="button secondary"
                onClick={() => setDeleting(false)}
                disabled={busy}
              >
                {common.cancel}
              </button>
              <button
                type="button"
                className="button danger"
                onClick={onDelete}
                disabled={busy}
              >
                {t.remove}
              </button>
            </>
          )
        }
      >
        <p>{item.title}</p>
        {fault && (
          <p className="fault" role="alert">
            {fault}
          </p>
        )}
      </EditorDialog>
    );
  }

  return (
    <EditorDialog
      title={item ? t.edit : draft ? t.reviewDraft : t.add}
      closeLabel={common.close}
      busy={locked}
      onClose={onClose}
      onSubmit={() => {
        if (!locked && values.title.trim())
          onSave({
            ...values,
            dueTime:
              values.dueTime?.length === 5
                ? `${values.dueTime}:00`
                : values.dueTime,
            notify: values.dueDate !== null && values.notify,
            version: item?.version ?? 0,
          });
      }}
      actions={
        pending ? (
          recovery
        ) : (
          <>
            {item && (
              <button
                type="button"
                className="button secondary danger"
                onClick={() => setDeleting(true)}
                disabled={busy}
                aria-label={t.deleteAction}
              >
                <Trash2 size={18} aria-hidden="true" />
              </button>
            )}
            <button
              className="button primary"
              disabled={busy || !values.title.trim()}
            >
              {common.save}
            </button>
          </>
        )
      }
    >
      {draft && (
        <details className="planner-transcript">
          <summary>{t.transcript}</summary>
          <p>{draft.transcript}</p>
        </details>
      )}
      {draft?.needsClarification && !values.dueDate && (
        <p className="hint">{t.clarify}</p>
      )}
      <fieldset className="planner-editor-fields" disabled={locked}>
        <label>
          {t.name}
          <input
            data-modal-focus
            value={values.title}
            onChange={(event) =>
              setValues({ ...values, title: event.target.value })
            }
            maxLength={120}
            required
          />
        </label>
        <label>
          {t.notes}
          <textarea
            value={values.notes}
            onChange={(event) =>
              setValues({ ...values, notes: event.target.value })
            }
            maxLength={1000}
            rows={2}
          />
        </label>
        <label>
          {t.priority}
          <select
            value={values.priority}
            onChange={(event) => {
              const priority = priorities.find(
                (value) => value === event.target.value,
              );
              if (priority) setValues({ ...values, priority });
            }}
          >
            {priorities.map((value) => (
              <option value={value} key={value}>
                {t.priorities[value]}
              </option>
            ))}
          </select>
        </label>
        <div className="planner-deadline">
          <EntryDate
            today={today}
            lang={lang}
            label={t.date}
            placeholder={t.noDate}
            min="1900-01-01"
            max="9998-12-31"
            value={values.dueDate ?? ""}
            disabled={locked}
            browseMonths
            optional
            onChange={(date) =>
              setValues({
                ...values,
                dueDate: date || null,
                dueTime: date ? (values.dueTime ?? "23:59") : null,
              })
            }
          />
          <label>
            {t.time}
            <input
              type="time"
              value={values.dueTime?.slice(0, 5) ?? ""}
              disabled={!values.dueDate}
              required={!!values.dueDate}
              onChange={(event) =>
                setValues({ ...values, dueTime: event.target.value || null })
              }
            />
          </label>
        </div>
        {item && item.status !== "done" && values.dueDate !== tomorrow && (
          <button
            type="button"
            className="quiet planner-postpone"
            onClick={() =>
              setValues({
                ...values,
                dueDate: tomorrow,
                dueTime: values.dueTime ?? "23:59",
              })
            }
          >
            <ArrowRight size={17} aria-hidden="true" /> {t.tomorrow}
          </button>
        )}
        <label className="planner-switch">
          <Bell size={18} aria-hidden="true" />
          <span>{t.missed}</span>
          <input
            type="checkbox"
            role="switch"
            checked={!!values.dueDate && values.notify}
            disabled={!values.dueDate}
            onChange={(event) =>
              setValues({ ...values, notify: event.target.checked })
            }
          />
        </label>
      </fieldset>
      {fault && (
        <p className="fault" role="alert">
          {fault}
        </p>
      )}
    </EditorDialog>
  );
}
