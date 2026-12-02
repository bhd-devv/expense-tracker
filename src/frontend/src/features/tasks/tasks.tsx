"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import Link from "next/link";
import {
  Check,
  CalendarDays,
  CalendarCheck,
  CalendarRange,
  AlertCircle,
  ChartNoAxesColumnIncreasing,
  ListTodo,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Leaf,
  MoreHorizontal,
  Repeat2,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import {
  ApiError,
  authenticate,
  nothing,
  request,
  type Profile,
} from "@/lib/api";
import { language } from "@/lib/i18n";
import { applyTheme } from "@/lib/theme";
import { telegram } from "@/lib/telegram";
import {
  taskListSchema,
  pendingTaskSchema,
  type PendingTask,
  taskSchema,
  type CreateTask,
  type RecurringTask,
  type RenameTask,
  type TaskCompletion,
} from "./api";
import { frequency, taskCopy } from "./copy";
import { shiftDate, weekDates } from "./calendar";
import { TaskDialog } from "./task-dialog";
import TaskStatistics, { statisticsCopy } from "./statistics";
import WebAppSignIn from "@/features/web-app/sign-in";

type Editor =
  | { kind: "create" }
  | { kind: "manage"; task: RecurringTask }
  | { kind: "delete"; task: RecurringTask }
  | { kind: "date" };

export default function Tasks({
  statistics = false,
}: {
  statistics?: boolean;
}) {
  const [profile, setProfile] = useState<Profile>();
  const [failed, setFailed] = useState<"signIn" | "connection">();
  const [webAppSignIn, setWebAppSignIn] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void authenticate()
      .then((value) => {
        if (active) setProfile(value);
      })
      .catch((error: unknown) => {
        if (active) {
          setWebAppSignIn(
            error instanceof ApiError && error.code === "telegram_required",
          );
          setFailed(
            error instanceof ApiError &&
              (error.status === 401 || error.status === 403)
              ? "signIn"
              : "connection",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  const lang = language(profile?.language ?? "uk");
  const t = taskCopy[lang];
  useEffect(() => {
    if (!profile) return;
    document.documentElement.lang = lang;
    const update = () => applyTheme(profile.theme);
    update();
    const media = matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", update);
    telegram()?.onEvent("themeChanged", update);
    return () => {
      media.removeEventListener("change", update);
      telegram()?.offEvent("themeChanged", update);
    };
  }, [profile, lang]);
  return (
    <div className="tasks-shell" data-type="software">
      {profile && (
        <a
          className="tasks-skip"
          href={statistics ? "#task-statistics" : "#task-agenda"}
        >
          {statistics ? statisticsCopy[lang].open : t.openTasks}
        </a>
      )}
      {profile ? (
        statistics ? (
          <TaskStatistics lang={lang} />
        ) : (
          <TaskBoard key={profile.id} profile={profile} />
        )
      ) : failed ? (
        <main className="tasks-auth">
          <span className="tasks-state-icon">
            <CalendarCheck size={28} aria-hidden="true" />
          </span>
          <h1>{t.title}</h1>
          {webAppSignIn ? (
            <WebAppSignIn lang={lang} />
          ) : (
            <p role="alert">{t[failed]}</p>
          )}
          <button
            className="button primary"
            onClick={() => {
              setFailed(undefined);
              setAttempt((value) => value + 1);
            }}
          >
            <RefreshCw size={20} aria-hidden="true" />
            {t.refresh}
          </button>
        </main>
      ) : (
        <main className="tasks-auth" aria-busy="true">
          <h1 className="tasks-brand">
            <span className="tasks-mark">
              <Leaf size={20} strokeWidth={2} aria-hidden="true" />
            </span>
            Lime
          </h1>
          <p role="status">{t.loading}</p>
        </main>
      )}
    </div>
  );
}

function TaskBoard({ profile }: { profile: Profile }) {
  const lang = language(profile.language);
  const t = taskCopy[lang];
  const [data, setData] = useState<Awaited<ReturnType<typeof readTasks>>>();
  const [date, setDate] = useState("");
  const [view, setView] = useState<"day" | "all">("day");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [fault, setFault] = useState("");
  const [notice, setNotice] = useState("");
  const [editor, setEditor] = useState<Editor>();
  const [name, setName] = useState("");
  const [intervalDays, setIntervalDays] = useState(1);
  const [startDate, setStartDate] = useState(profile.today);
  const [calendarDate, setCalendarDate] = useState(profile.today);
  const nameInput = useRef<HTMLInputElement>(null);
  const dateInput = useRef<HTMLInputElement>(null);
  const deleteCancel = useRef<HTMLButtonElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const editorTrigger = useRef<HTMLButtonElement | null>(null);
  const completionTrigger = useRef<HTMLButtonElement | null>(null);
  const restoreFocus = useRef(false);
  const busyRef = useRef(false);
  const loadSequence = useRef({ value: 0 });
  const storageKey = `lime-tasks-pending-${profile.id}`;
  const [pending, setPending] = useState<PendingTask | undefined>(() => {
    try {
      const stored = sessionStorage.getItem(storageKey);
      const parsed = pendingTaskSchema.safeParse(
        stored ? JSON.parse(stored) : null,
      );
      return parsed.success ? parsed.data : undefined;
    } catch {
      return undefined;
    }
  });

  function errorText(error: unknown) {
    if (!(error instanceof ApiError)) return t.connection;
    if (error.status === 401) return t.signIn;
    if (error.status === 429) return t.rateLimit;
    if (error.status === 409) return t.conflict;
    if (error.code === "task_limit") return t.limit;
    if (error.code === "task_not_due") return t.notDue;
    return error.status >= 500 || error.status === 0 ? t.connection : t.invalid;
  }

  const load = useCallback(() => {
    if (busyRef.current) return Promise.resolve();
    const sequence = ++loadSequence.current.value;
    return readTasks(date)
      .then((next) => {
        if (sequence !== loadSequence.current.value) return;
        setData(next);
        setFault("");
      })
      .catch((error: unknown) => {
        if (sequence !== loadSequence.current.value) return;
        setFault(
          error instanceof ApiError && error.status === 401
            ? t.signIn
            : error instanceof ApiError && error.status === 429
              ? t.rateLimit
              : t.connection,
        );
      })
      .finally(() => {
        if (sequence === loadSequence.current.value) setLoading(false);
      });
  }, [date, t]);

  useEffect(() => {
    const sequence = loadSequence.current;
    void load();
    const refresh = () => {
      void load();
    };
    const visible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", visible);
    // Refresh local "today" even when the app stays open across midnight.
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      ++sequence.value;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [load]);

  useEffect(() => {
    if (editor?.kind === "create" || editor?.kind === "manage")
      nameInput.current?.focus();
    if (editor?.kind === "date") dateInput.current?.focus();
    if (editor?.kind === "delete") deleteCancel.current?.focus();
  }, [editor]);

  useEffect(() => {
    if (restoreFocus.current && !editor && !loading && !busy) {
      restoreFocus.current = false;
      const trigger = editorTrigger.current;
      const target =
        trigger?.isConnected && !trigger.disabled
          ? trigger
          : pending
            ? refreshButton.current
            : addButton.current;
      target?.focus();
    }
  }, [editor, loading, busy, pending]);

  useEffect(() => {
    if (loading || busy) return;
    const trigger = completionTrigger.current;
    completionTrigger.current = null;
    if (trigger?.isConnected && document.activeElement === document.body) {
      (trigger.disabled ? refreshButton.current : trigger)?.focus();
    }
  }, [loading, busy]);

  function closeEditor() {
    restoreFocus.current = true;
    setEditor(undefined);
  }

  async function mutate(operation: PendingTask, retry = false) {
    if (busyRef.current || loading || (pending && !retry)) return;
    // If storage is unavailable, do not send a request that could be lost on reload.
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(operation));
    } catch {
      setFault(t.storage);
      return;
    }
    busyRef.current = true;
    ++loadSequence.current.value;
    setBusy(true);
    setPending(operation);
    setFault("");
    setNotice("");
    try {
      await submitTask(operation);
      sessionStorage.removeItem(storageKey);
      setPending(undefined);
      setNotice(t.updated);
      if (operation.kind !== "complete") closeEditor();
    } catch (error) {
      const rejected =
        error instanceof ApiError && error.status >= 400 && error.status < 500;
      if (rejected) {
        sessionStorage.removeItem(storageKey);
        setPending(undefined);
      }
      setFault(rejected ? errorText(error) : "");
      return;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
    setLoading(true);
    await load();
  }

  const today = data?.today ?? profile.today;
  const selectedDate = date || today;
  const due = data?.items.filter((task) => task.isDue) ?? [];
  const completed = due.filter((task) => task.completed);
  const remaining = due.filter((task) => !task.completed);
  const items = view === "day" ? due : (data?.items ?? []);
  const locked = busy || !!pending || loading;
  const current = data?.date === selectedDate;
  function selectDate(value: string) {
    const next = value === today ? "" : value;
    if (next !== date) {
      setLoading(true);
      setDate(next);
    }
    setNotice("");
  }
  function refresh() {
    if (busyRef.current) return;
    setLoading(true);
    void load();
  }
  const locale = lang === "uk" ? "uk-UA" : "en-GB";
  const formatDate = (value: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(
      new Date(`${value}T12:00:00Z`),
    );
  const week = weekDates(selectedDate);
  const progress: CSSProperties & { "--task-progress-angle": string } = {
    "--task-progress-angle": `${current && due.length ? completed.length / due.length : 0}turn`,
  };
  function renderRow(task: RecurringTask) {
    const CadenceIcon =
      task.intervalDays === 1
        ? CalendarCheck
        : task.intervalDays === 7
          ? CalendarRange
          : Repeat2;
    return (
      <li
        key={task.id}
        data-cadence={task.intervalDays}
        data-view={view}
        className={
          task.completed && view === "day"
            ? "tasks-row is-complete"
            : "tasks-row"
        }
      >
        <span className="tasks-repeat-icon">
          <CadenceIcon size={19} aria-hidden="true" />
        </span>
        <div className="tasks-task-copy">
          <span className="tasks-task-name">{task.name}</span>
          <p>
            {frequency(task.intervalDays, t)}
            {view === "all" && (
              <>
                {" "}
                · {t.starting}{" "}
                <time dateTime={task.startDate}>
                  {formatDate(task.startDate, {
                    day: "numeric",
                    month: "short",
                  })}
                </time>
              </>
            )}
          </p>
        </div>
        {view === "day" ? (
          <button
            className="tasks-check"
            role="checkbox"
            aria-checked={task.completed}
            aria-label={`${task.completed ? t.unmark : t.mark}: ${task.name}`}
            disabled={locked || !task.canComplete}
            onClick={(event) => {
              if (event.detail === 0)
                completionTrigger.current = event.currentTarget;
              const input: TaskCompletion = {
                date: selectedDate,
                completed: !task.completed,
                version: task.version,
              };
              void mutate({ kind: "complete", id: task.id, input });
            }}
          >
            <span>
              {task.completed && (
                <Check size={17} strokeWidth={2.5} aria-hidden="true" />
              )}
            </span>
          </button>
        ) : null}
        <button
          className="icon-button tasks-more"
          aria-label={`${t.details}: ${task.name}`}
          disabled={locked}
          onClick={(event) => {
            editorTrigger.current = event.currentTarget;
            setName(task.name);
            setEditor({ kind: "manage", task });
          }}
        >
          <MoreHorizontal size={22} aria-hidden="true" />
        </button>
      </li>
    );
  }

  const feedback = (
    <>
      {fault && (
        <p className="tasks-feedback" role="alert">
          <AlertCircle size={18} aria-hidden="true" />
          <span>{fault}</span>
        </p>
      )}
      {pending && !busy && (
        <div className="tasks-feedback tasks-recovery" role="alert">
          <p>{t.unknown}</p>
          <div>
            <button
              className="quiet"
              disabled={busy || loading}
              onClick={refresh}
            >
              <RefreshCw size={18} aria-hidden="true" />
              {t.refresh}
            </button>
            <button
              className="button secondary"
              disabled={busy || loading}
              onClick={() => void mutate(pending, true)}
            >
              {t.retry}
            </button>
          </div>
        </div>
      )}
    </>
  );
  return (
    <main className="tasks-board">
      <div className="tasks-planner">
        <section className="tasks-overview" aria-label={t.dayPlan} data-enter>
          <div className="tasks-day-heading">
            <time dateTime={selectedDate}>
              {formatDate(selectedDate, {
                day: "numeric",
                month: "long",
              })}
            </time>
            <h1>
              {selectedDate === today
                ? t.today
                : formatDate(selectedDate, { weekday: "long" })}
            </h1>
            <p className="tasks-day-note">
              {current
                ? due.length === 0
                  ? t.restTitle
                  : remaining.length === 0
                    ? t.allDone
                    : `${t.remaining} ${remaining.length}`
                : loading
                  ? t.loading
                  : null}
            </p>
          </div>
          <div
            className="tasks-progress"
            style={progress}
            role="progressbar"
            aria-label={t.progress}
            aria-valuenow={current ? completed.length : undefined}
            aria-valuemin={0}
            aria-valuemax={current ? due.length || 1 : undefined}
            aria-valuetext={
              current
                ? `${completed.length} / ${due.length} ${t.progress}`
                : undefined
            }
          >
            <span className="tasks-progress-ring" aria-hidden="true" />
            <span className="tasks-progress-value" aria-hidden="true">
              <strong>{current ? completed.length : "–"}</strong>
              {current && <small>/{due.length}</small>}
            </span>
          </div>
        </section>

        <section className="tasks-calendar" aria-label={t.calendar}>
          <div className="tasks-calendar-heading">
            <button
              className="quiet tasks-calendar-trigger"
              disabled={busy || loading}
              aria-label={t.chooseDate}
              onClick={(event) => {
                editorTrigger.current = event.currentTarget;
                setCalendarDate(selectedDate);
                setEditor({ kind: "date" });
              }}
            >
              <CalendarDays size={18} aria-hidden="true" />
              <span className="tasks-calendar-month">
                {formatDate(selectedDate, { month: "long", year: "numeric" })}
              </span>
            </button>
            <div className="tasks-calendar-actions">
              {selectedDate !== today && (
                <button
                  className="icon-button tasks-today"
                  aria-label={t.today}
                  title={t.today}
                  disabled={busy || loading}
                  onClick={() => selectDate("")}
                >
                  <CalendarCheck size={19} aria-hidden="true" />
                </button>
              )}
              <button
                className="icon-button"
                aria-label={t.previousWeek}
                disabled={busy || loading}
                onClick={() => {
                  selectDate(shiftDate(selectedDate, -7));
                }}
              >
                <ChevronLeft size={20} aria-hidden="true" />
              </button>
              <button
                className="icon-button"
                aria-label={t.nextWeek}
                disabled={busy || loading || week[6] >= today}
                onClick={() => {
                  selectDate(
                    shiftDate(selectedDate, 7) > today
                      ? ""
                      : shiftDate(selectedDate, 7),
                  );
                }}
              >
                <ChevronRight size={20} aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="tasks-week">
            {week.map((day) => (
              <button
                key={day}
                className="tasks-day"
                aria-pressed={day === selectedDate}
                aria-current={day === today ? "date" : undefined}
                aria-label={formatDate(day, { dateStyle: "full" })}
                disabled={busy || loading || day > today}
                onClick={() => {
                  selectDate(day);
                }}
              >
                <span>{formatDate(day, { weekday: "short" })}</span>
                <strong>{Number(day.slice(-2))}</strong>
              </button>
            ))}
          </div>
        </section>
      </div>

      <section className="tasks-agenda" aria-labelledby="tasks-agenda-title">
        <div className="tasks-agenda-heading">
          <h2 id="tasks-agenda-title">{t.agenda}</h2>
          <button
            ref={refreshButton}
            className="icon-button tasks-refresh"
            aria-label={t.refresh}
            title={t.refresh}
            disabled={busy || loading}
            onClick={refresh}
          >
            <RefreshCw size={18} aria-hidden="true" />
          </button>
          <button
            ref={addButton}
            className="button primary tasks-add"
            aria-label={t.add}
            disabled={locked}
            onClick={(event) => {
              editorTrigger.current = event.currentTarget;
              setName("");
              setIntervalDays(1);
              setStartDate(today);
              setEditor({ kind: "create" });
            }}
          >
            <Plus size={18} aria-hidden="true" />
            <span>{t.addShort}</span>
          </button>
        </div>
        <div className="tasks-toolbar">
          <div className="tasks-views" role="group" aria-label={t.agenda}>
            <button
              aria-pressed={view === "day"}
              onClick={() => setView("day")}
            >
              {t.scheduled}
            </button>
            <button
              aria-pressed={view === "all"}
              onClick={() => setView("all")}
            >
              {t.all}
            </button>
          </div>
          <Link
            className="quiet tasks-statistics-link"
            href="/tasks/statistics"
          >
            <ChartNoAxesColumnIncreasing size={18} aria-hidden="true" />
            {statisticsCopy[lang].title}
          </Link>
        </div>

        <div
          className="tasks-scroll-region"
          id="task-agenda"
          tabIndex={0}
          role="region"
          aria-label={view === "day" ? t.scheduled : t.all}
          aria-busy={loading}
        >
          {!editor && feedback}
          {loading && (!data || !current) ? (
            <div className="tasks-skeleton" role="status">
              <span className="sr-only">{t.loading}</span>
              {[1, 2, 3, 4].map((row) => (
                <div key={row} aria-hidden="true">
                  <i />
                  <span />
                </div>
              ))}
            </div>
          ) : data && current ? (
            items.length ? (
              <ul className="tasks-list">
                {view === "day"
                  ? [
                      ...(remaining.length
                        ? [{ label: t.dueGroup, tasks: remaining }]
                        : []),
                      ...(completed.length
                        ? [{ label: t.done, tasks: completed }]
                        : []),
                    ].flatMap(({ label, tasks }) => [
                      <li className="tasks-group-label" key={label}>
                        <span>{label}</span>
                        <small>{tasks.length}</small>
                      </li>,
                      ...tasks.map(renderRow),
                    ])
                  : items.map(renderRow)}
              </ul>
            ) : (
              <div className="tasks-empty">
                <span className="tasks-state-icon">
                  {data.items.length ? (
                    <CircleCheck size={28} aria-hidden="true" />
                  ) : (
                    <ListTodo size={28} aria-hidden="true" />
                  )}
                </span>
                <h3>{data.items.length ? t.restTitle : t.emptyTitle}</h3>
                <p>{data.items.length ? t.restBody : t.emptyBody}</p>
              </div>
            )
          ) : null}
        </div>
        <div
          role="status"
          className={`tasks-save-status${notice || busy ? " is-visible" : ""}`}
        >
          {busy ? t.saving : notice}
        </div>
      </section>

      {editor && (
        <TaskDialog
          title={
            editor.kind === "create"
              ? t.newTask
              : editor.kind === "delete"
                ? t.deleteTitle
                : editor.kind === "date"
                  ? t.chooseDate
                  : t.details
          }
          closeLabel={t.close}
          kind={editor.kind}
          busy={busy}
          onClose={closeEditor}
        >
          {editor.kind === "date" ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                selectDate(calendarDate);
                closeEditor();
              }}
            >
              <div className="tasks-dialog-body">
                <label>
                  {t.date}
                  <input
                    data-dialog-focus
                    ref={dateInput}
                    type="date"
                    value={calendarDate}
                    max={today}
                    required
                    onChange={(event) => setCalendarDate(event.target.value)}
                  />
                </label>
              </div>
              <div className="tasks-dialog-footer">
                <button
                  type="button"
                  className="quiet"
                  onClick={() => {
                    selectDate("");
                    closeEditor();
                  }}
                >
                  {t.today}
                </button>
                <button type="submit" className="button primary">
                  {t.goToDate}
                </button>
              </div>
            </form>
          ) : editor.kind === "delete" ? (
            <div className="tasks-dialog-content">
              <div className="tasks-dialog-body">
                <p className="tasks-delete-name">{editor.task.name}</p>
                <p>{t.deleteConfirm}</p>
                {feedback}
              </div>
              <div className="tasks-dialog-footer">
                <button
                  ref={deleteCancel}
                  data-dialog-focus
                  type="button"
                  className="quiet"
                  disabled={busy}
                  onClick={() =>
                    setEditor({ kind: "manage", task: editor.task })
                  }
                >
                  {t.back}
                </button>
                <button
                  className="button tasks-delete-button"
                  disabled={locked}
                  onClick={() =>
                    void mutate({
                      kind: "delete",
                      id: editor.task.id,
                      version: editor.task.version,
                    })
                  }
                >
                  <Trash2 size={18} aria-hidden="true" />
                  {t.delete}
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (editor.kind === "create") {
                  const input: CreateTask = {
                    requestId: crypto.randomUUID(),
                    name: name.trim(),
                    intervalDays,
                    startDate,
                  };
                  void mutate({ kind: "create", input });
                } else {
                  const input: RenameTask = {
                    name: name.trim(),
                    version: editor.task.version,
                  };
                  void mutate({ kind: "rename", id: editor.task.id, input });
                }
              }}
            >
              <div className="tasks-dialog-body tasks-form">
                <label>
                  {t.name}
                  <input
                    data-dialog-focus
                    ref={nameInput}
                    value={name}
                    required
                    maxLength={120}
                    disabled={locked}
                    placeholder={t.namePlaceholder}
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
                {editor.kind === "create" ? (
                  <>
                    <fieldset className="tasks-frequency" disabled={locked}>
                      <legend>{t.repeat}</legend>
                      {[1, 2, 3, 7].map((days) => (
                        <label key={days}>
                          <input
                            type="radio"
                            name="interval"
                            value={days}
                            checked={intervalDays === days}
                            onChange={() => setIntervalDays(days)}
                          />
                          <span>
                            <Repeat2 size={17} aria-hidden="true" />
                            {frequency(days, t)}
                          </span>
                        </label>
                      ))}
                    </fieldset>
                    <label>
                      {t.start}
                      <input
                        type="date"
                        value={startDate}
                        required
                        disabled={locked}
                        onChange={(event) => setStartDate(event.target.value)}
                      />
                    </label>
                    <p className="tasks-form-hint">{t.scheduleHint}</p>
                  </>
                ) : (
                  <>
                    <div className="tasks-schedule-detail">
                      <Repeat2 size={19} aria-hidden="true" />
                      <div>
                        <strong>
                          {frequency(editor.task.intervalDays, t)}
                        </strong>
                        <p>
                          {t.starting}{" "}
                          {formatDate(editor.task.startDate, {
                            dateStyle: "long",
                          })}
                        </p>
                      </div>
                    </div>
                    <p className="tasks-form-hint">{t.renameHint}</p>
                  </>
                )}
                {feedback}
              </div>
              <div className="tasks-dialog-footer">
                {editor.kind === "manage" ? (
                  <button
                    type="button"
                    className="quiet danger"
                    disabled={locked}
                    onClick={() =>
                      setEditor({ kind: "delete", task: editor.task })
                    }
                  >
                    <Trash2 size={18} aria-hidden="true" />
                    {t.delete}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="quiet"
                    disabled={busy}
                    onClick={closeEditor}
                  >
                    {t.cancel}
                  </button>
                )}
                <button
                  type="submit"
                  className="button primary"
                  disabled={locked || !name.trim()}
                >
                  <Check size={18} aria-hidden="true" />
                  {t.save}
                </button>
              </div>
            </form>
          )}
        </TaskDialog>
      )}
    </main>
  );
}

function readTasks(date: string) {
  return request(
    `/tasks${date ? `?date=${encodeURIComponent(date)}` : ""}`,
    taskListSchema,
  );
}

async function submitTask(operation: PendingTask) {
  switch (operation.kind) {
    case "create":
      return request("/tasks", taskSchema, "POST", operation.input);
    case "rename":
      return request(`/tasks/${operation.id}`, nothing, "PUT", operation.input);
    case "complete":
      return request(
        `/tasks/${operation.id}/completion`,
        nothing,
        "PUT",
        operation.input,
      );
    case "delete":
      return request(
        `/tasks/${operation.id}?version=${operation.version}`,
        nothing,
        "DELETE",
      );
  }
}
