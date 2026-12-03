import { useEffect, useState, type CSSProperties } from "react";
import { Flame, Minus, RefreshCw, Trophy } from "lucide-react";
import { z } from "zod";
import { ApiError, request } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { taskCopy } from "./copy";
import { TaskPicker } from "./task-picker";

const count = z.number().int().nonnegative();
const counts = { scheduled: count, completed: count };
const statisticsSchema: z.ZodType<components["schemas"]["TaskStatisticsDto"]> =
  z.object({
    from: z.iso.date(),
    to: z.iso.date(),
    ...counts,
    currentStreak: count,
    bestStreak: count,
    tasks: z.array(z.object({ id: z.string().uuid(), name: z.string() })),
    history: z.array(
      z.object({ from: z.iso.date(), to: z.iso.date(), ...counts }),
    ),
    weekdays: z.array(z.object({ day: count.max(6), ...counts })),
  });
type Report = z.infer<typeof statisticsSchema>;
type LoadResult =
  | { query: string; report: Report }
  | { query: string; error: string };
const periods = [7, 30, 90, 0] as const;

const en = {
  title: "Statistics",
  open: "Go to statistics",
  back: "Tasks",
  task: "Task",
  allTasks: "All tasks",
  period: "Period",
  periods: { 7: "7 days", 30: "30 days", 90: "90 days", 0: "All time" },
  completed: "Completed",
  scheduled: "Scheduled",
  rate: "Completion rate",
  current: "Current streak",
  best: "Best streak",
  streakInfo:
    "Streaks count consecutive scheduled checkmarks within the selected period. For all tasks, each streak shows the highest value among them.",
  history: "Completion history",
  heatLabel: "Share completed",
  noSchedule: "No scheduled repetitions",
  weekdays: "By weekday",
  values: "View chart data",
  loading: "Loading statistics…",
  error: "Could not load statistics",
  missing:
    "This task is no longer available. Select another task or all tasks.",
  empty: "No scheduled tasks in this period",
  noTasks: "Add a task to start tracking your progress.",
  emptyPeriod: "Choose another period or task.",
  retry: "Try again",
};

export const statisticsCopy = {
  en,
  uk: {
    title: "Статистика",
    open: "До статистики",
    back: "Завдання",
    task: "Завдання",
    allTasks: "Усі завдання",
    period: "Період",
    periods: { 7: "7 днів", 30: "30 днів", 90: "90 днів", 0: "Увесь час" },
    completed: "Виконано",
    scheduled: "Заплановано",
    rate: "Частка виконання",
    current: "Поточна серія",
    best: "Найкраща серія",
    streakInfo:
      "Серії рахують послідовні виконані повторення за вибраний період. Для всіх завдань кожна серія показує найбільше значення серед них.",
    history: "Карта виконання",
    heatLabel: "Частка виконання",
    noSchedule: "Немає запланованих повторень",
    weekdays: "За днями тижня",
    values: "Дані графіка",
    loading: "Завантаження статистики…",
    error: "Не вдалося завантажити статистику",
    missing:
      "Це завдання вже недоступне. Виберіть інше завдання або всі завдання.",
    empty: "У цьому періоді немає запланованих завдань",
    noTasks: "Додайте завдання, щоб відстежувати прогрес.",
    emptyPeriod: "Виберіть інший період або завдання.",
    retry: "Спробувати ще раз",
  },
};

export default function TaskStatistics({
  lang,
}: {
  lang: keyof typeof statisticsCopy;
}) {
  const t = statisticsCopy[lang];
  const [days, setDays] = useState<(typeof periods)[number]>(30);
  const [taskId, setTaskId] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<LoadResult>();
  const [tasks, setTasks] = useState<Report["tasks"]>([]);
  const query = new URLSearchParams({
    days: String(days),
    ...(taskId ? { taskId } : {}),
  }).toString();
  const requestKey = `${query}:${attempt}`;
  const current = result?.query === requestKey ? result : undefined;
  // While a new period or task loads, keep the previous report on screen, dimmed.
  const shown = current ?? (result && "report" in result ? result : undefined);

  useEffect(() => {
    let active = true;
    void request(`/tasks/statistics?${query}`, statisticsSchema)
      .then((report) => {
        if (!active) return;
        setTasks(report.tasks);
        setResult({ query: requestKey, report });
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message =
          error instanceof ApiError
            ? error.status === 404 && taskId
              ? t.missing
              : error.status === 401
                ? taskCopy[lang].signIn
                : error.status === 429
                  ? taskCopy[lang].rateLimit
                  : t.error
            : t.error;
        setResult({ query: requestKey, error: message });
      });
    return () => {
      active = false;
    };
  }, [lang, query, requestKey, t, taskId]);

  return (
    <main className="tasks-statistics" id="task-content" tabIndex={-1}>
      <div className="task-report-heading">
        <h1>{t.title}</h1>
      </div>
      <div className="task-report-filters">
        <TaskPicker
          label={t.task}
          allLabel={t.allTasks}
          value={taskId}
          options={tasks}
          onChange={setTaskId}
        />
        <fieldset>
          <legend>{t.period}</legend>
          <div className="task-report-periods">
            {periods.map((period) => (
              <button
                key={period}
                type="button"
                aria-pressed={days === period}
                onClick={() => setDays(period)}
              >
                {t.periods[period]}
              </button>
            ))}
          </div>
        </fieldset>
      </div>
      {!shown ? (
        <div className="task-report-message" role="status">
          {t.loading}
        </div>
      ) : "error" in shown ? (
        <div className="task-report-message">
          <p role="alert">{shown.error}</p>
          <button
            className="button secondary"
            onClick={() => setAttempt((value) => value + 1)}
          >
            <RefreshCw size={17} aria-hidden="true" />
            {t.retry}
          </button>
        </div>
      ) : shown.report.scheduled === 0 ? (
        <div
          className="task-report-message"
          key={shown.query}
          data-stale={shown !== current || undefined}
        >
          <h2>{t.empty}</h2>
          <p>{tasks.length ? t.emptyPeriod : t.noTasks}</p>
        </div>
      ) : (
        <div
          className="task-report"
          key={shown.query}
          data-stale={shown !== current || undefined}
          aria-busy={shown !== current}
        >
          <StatisticsReport report={shown.report} lang={lang} />
        </div>
      )}
    </main>
  );
}

function dateAtNoon(day: string) {
  return new Date(`${day}T12:00:00Z`);
}

function StatisticsReport({
  report,
  lang,
}: {
  report: Report;
  lang: keyof typeof statisticsCopy;
}) {
  const t = statisticsCopy[lang];
  const locale = lang === "uk" ? "uk-UA" : "en-GB";
  const number = new Intl.NumberFormat(locale);
  const percent = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
  });
  const date = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const shortDate = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const weekday = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    timeZone: "UTC",
  });
  const history = report.history.map((point) => ({
    ...point,
    label: date.formatRange(dateAtNoon(point.from), dateAtNoon(point.to)),
  }));
  const weekdays = report.weekdays.map((point) => ({
    ...point,
    label: weekday.format(new Date(Date.UTC(2026, 0, 5 + point.day))),
  }));
  const dailyHistory =
    history.length > 0 && history.every((point) => point.from === point.to);
  const firstColumn = dailyHistory
    ? (dateAtNoon(report.from).getUTCDay() + 6) % 7
    : 0;
  const weekdayShort = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    timeZone: "UTC",
  });
  const weekdayMax = Math.max(1, ...weekdays.map((point) => point.scheduled));

  return (
    <>
      <section className="task-report-summary" aria-label={t.title}>
        <p className="task-report-range">
          {date.formatRange(dateAtNoon(report.from), dateAtNoon(report.to))}
        </p>
        <dl>
          <div className="task-report-rate">
            <dt>{t.rate}</dt>
            <dd>{percent.format(report.completed / report.scheduled)}</dd>
          </div>
          <div>
            <dt>{t.completed}</dt>
            <dd>
              {number.format(report.completed)}{" "}
              <small>/ {number.format(report.scheduled)}</small>
            </dd>
          </div>
          <div>
            <dt>{t.current}</dt>
            <dd>
              <Flame size={18} aria-hidden="true" />{" "}
              {number.format(report.currentStreak)}
            </dd>
          </div>
          <div>
            <dt>{t.best}</dt>
            <dd>
              <Trophy size={18} aria-hidden="true" />{" "}
              {number.format(report.bestStreak)}
            </dd>
          </div>
        </dl>
        <p className="task-report-streak-info">{t.streakInfo}</p>
      </section>
      <div className="task-report-charts">
        <section className="task-report-card">
          <h2>{t.history}</h2>
          <div className="task-report-heatmap" aria-hidden="true">
            {dailyHistory &&
              weekdays.map((point) => (
                <span className="task-report-heat-day" key={point.day}>
                  {weekdayShort.format(
                    new Date(Date.UTC(2026, 0, 5 + point.day)),
                  )}
                </span>
              ))}
            {history.map((point, index) => (
              <div
                key={point.from}
                className="task-report-heat-cell"
                style={
                  {
                    "--i": Math.min(index, 40),
                    ...(index === 0
                      ? { gridColumnStart: firstColumn + 1 }
                      : {}),
                  } as CSSProperties
                }
                data-level={
                  point.scheduled
                    ? Math.ceil((point.completed / point.scheduled) * 4)
                    : "none"
                }
                title={
                  point.scheduled
                    ? `${point.label} · ${number.format(point.completed)} / ${number.format(point.scheduled)}`
                    : `${point.label} · ${t.noSchedule}`
                }
              >
                {dailyHistory ? Number(point.from.slice(-2)) : null}
              </div>
            ))}
          </div>
          <div className="task-report-axis" aria-hidden="true">
            <span>{shortDate.format(dateAtNoon(report.from))}</span>
            <span>{shortDate.format(dateAtNoon(report.to))}</span>
          </div>
          <div className="task-report-legend" aria-hidden="true">
            <span>{t.heatLabel}</span>
            <span>0%</span>
            <div className="task-report-heat-key">
              {[0, 1, 2, 3, 4].map((level) => (
                <i key={level} data-level={level} />
              ))}
            </div>
            <span>100%</span>
          </div>
          <details className="task-report-table">
            <summary>{t.values}</summary>
            <table>
              <thead>
                <tr>
                  <th scope="col">{t.period}</th>
                  <th scope="col">{t.completed}</th>
                  <th scope="col">{t.scheduled}</th>
                </tr>
              </thead>
              <tbody>
                {history.map((point) => (
                  <tr key={point.from}>
                    <th scope="row">{point.label}</th>
                    <td>{number.format(point.completed)}</td>
                    <td>{number.format(point.scheduled)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>
        <section className="task-report-card">
          <h2>{t.weekdays}</h2>
          <ul className="task-report-weekdays">
            {weekdays.map((point) => (
              <li key={point.day} style={{ "--i": point.day } as CSSProperties}>
                <span>{point.label}</span>
                {point.scheduled ? (
                  <>
                    <div className="task-report-weekbar" aria-hidden="true">
                      <i
                        style={{
                          width: `${(point.scheduled / weekdayMax) * 100}%`,
                        }}
                      />
                      <b
                        style={{
                          width: `${(point.completed / weekdayMax) * 100}%`,
                        }}
                      />
                    </div>
                    <span className="task-report-count">
                      <span aria-hidden="true">
                        {number.format(point.completed)} /{" "}
                        {number.format(point.scheduled)}
                      </span>
                      <span className="sr-only">
                        {t.completed} {number.format(point.completed)},{" "}
                        {t.scheduled} {number.format(point.scheduled)}
                      </span>
                    </span>
                  </>
                ) : (
                  <span className="task-report-no-day">
                    <Minus size={15} aria-hidden="true" />
                    <span className="sr-only">{t.scheduled} 0</span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
