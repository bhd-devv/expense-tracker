import { useEffect, useId, useState } from "react";
import { request } from "@/lib/api";
import type { Language } from "@/lib/i18n";
import { taskIconLibrarySchema, type TaskIconLibrary } from "./api";
import { TaskIcon } from "./task-icon";

// The catalogue is static for a deployment, so one request serves every dialog.
let cached: Promise<TaskIconLibrary> | undefined;
function loadLibrary() {
  cached ??= request("/task-icons", taskIconLibrarySchema).catch((error) => {
    cached = undefined;
    throw error;
  });
  return cached;
}

/** Icon choice for a task: group chips over a radio grid of that group's icons. */
export function TaskIconPicker({
  lang,
  value,
  interval,
  allowNone,
  disabled,
  labels,
  onChange,
}: {
  lang: Language;
  value: string | null;
  interval: number;
  /** Whether "no icon" (the cadence calendar) can be chosen. */
  allowNone: boolean;
  disabled: boolean;
  labels: { icon: string; none: string; failed: string; retry: string };
  onChange: (icon: string | null) => void;
}) {
  const id = useId();
  const [library, setLibrary] = useState<TaskIconLibrary>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [group, setGroup] = useState<string>();
  useEffect(() => {
    let active = true;
    loadLibrary()
      .then((result) => active && setLibrary(result))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [attempt]);

  const owner = library?.groups.find((item) =>
    item.icons.some((icon) => icon.id === value),
  );
  const shown =
    library?.groups.find((item) => item.id === group) ??
    owner ??
    library?.groups[0];
  const chosen = owner?.icons.find((icon) => icon.id === value);

  return (
    <fieldset className="tasks-icon-field" disabled={disabled}>
      <legend>
        {labels.icon}
        <span className="tasks-icon-chosen">
          {chosen ? chosen[lang] : labels.none}
        </span>
      </legend>
      {failed ? (
        <p className="tasks-icon-failed" role="alert">
          {labels.failed}{" "}
          <button
            type="button"
            className="quiet"
            onClick={() => {
              setFailed(false);
              setAttempt((value) => value + 1);
            }}
          >
            {labels.retry}
          </button>
        </p>
      ) : !library || !shown ? (
        <div className="tasks-icon-grid" aria-hidden="true" data-loading />
      ) : (
        <>
          <div className="tasks-icon-groups">
            {library.groups.map((item) => (
              <button
                type="button"
                key={item.id}
                aria-pressed={item.id === shown.id}
                data-has-choice={item.id === owner?.id || undefined}
                onClick={() => setGroup(item.id)}
              >
                {item[lang]}
              </button>
            ))}
          </div>
          <div className="tasks-icon-grid" key={shown.id}>
            {allowNone && (
              <label title={labels.none}>
                <input
                  type="radio"
                  name={`${id}-icon`}
                  checked={value === null}
                  onChange={() => onChange(null)}
                />
                <span>
                  <TaskIcon interval={interval} />
                </span>
                <span className="sr-only">{labels.none}</span>
              </label>
            )}
            {shown.icons.map((icon) => (
              <label key={icon.id} title={icon[lang]}>
                <input
                  type="radio"
                  name={`${id}-icon`}
                  value={icon.id}
                  checked={value === icon.id}
                  onChange={() => onChange(icon.id)}
                />
                <span>
                  <TaskIcon icon={icon.id} interval={interval} />
                </span>
                <span className="sr-only">{icon[lang]}</span>
              </label>
            ))}
          </div>
        </>
      )}
    </fieldset>
  );
}
