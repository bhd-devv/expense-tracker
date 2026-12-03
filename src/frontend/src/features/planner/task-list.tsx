import {
  Bell,
  CalendarDays,
  Check,
  ChevronRight,
  CircleCheckBig,
  Flag,
  ListTodo,
} from "lucide-react";
import type { Language } from "@/lib/i18n";
import type { PlannerItem, PlannerStatus } from "./api";
import { plannerCopy } from "./copy";

export function dateLabel(
  date: string,
  lang: Language,
  options: Intl.DateTimeFormatOptions,
) {
  return new Intl.DateTimeFormat(lang === "uk" ? "uk-UA" : "en-GB", {
    ...options,
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`));
}

export function TaskGroup({
  status,
  items,
  lang,
  disabled,
  edit,
  complete,
}: {
  status: PlannerStatus;
  items: PlannerItem[];
  lang: Language;
  disabled: boolean;
  edit: (item: PlannerItem) => void;
  complete: (item: PlannerItem) => void;
}) {
  const t = plannerCopy[lang];
  return (
    <section className="planner-group" data-status={status}>
      <h3>
        {t.groups[status]} <span>{items.length}</span>
      </h3>
      <ul className="planner-list">
        {items.map((item) => {
          const done = item.status === "done";
          const deadline =
            item.dueDate && item.dueTime
              ? `${dateLabel(item.dueDate, lang, { day: "numeric", month: "short" })} · ${item.dueTime.slice(0, 5)}`
              : t.noDeadline;
          return (
            <li key={item.id} className="planner-row" data-done={done}>
              <button
                type="button"
                className="planner-check"
                disabled={disabled}
                aria-label={`${done ? t.reopenAction : t.doneAction}: ${item.title}`}
                onClick={() => complete(item)}
              >
                <span>
                  {done && (
                    <Check size={14} strokeWidth={2.8} aria-hidden="true" />
                  )}
                </span>
              </button>
              <button
                type="button"
                className="planner-item"
                disabled={disabled}
                onClick={() => edit(item)}
              >
                <span className="planner-item-copy">
                  <strong>{item.title}</strong>
                  {item.notes && (
                    <span className="planner-note">{item.notes}</span>
                  )}
                  <span className="planner-item-meta">
                    <span>
                      <CalendarDays size={14} aria-hidden="true" />
                      {deadline}
                    </span>
                    {item.priority === "high" && (
                      <span className="planner-priority">
                        <Flag size={14} aria-hidden="true" />
                        {t.priorities.high}
                      </span>
                    )}
                    {item.notify && item.noticeState && (
                      <span>
                        <Bell size={14} aria-hidden="true" />
                        {t.notice[item.noticeState]}
                      </span>
                    )}
                  </span>
                </span>
                <ChevronRight
                  className="planner-chevron"
                  size={18}
                  aria-hidden="true"
                />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function EmptyTasks({
  title,
  hint,
  completed,
}: {
  title: string;
  hint: string;
  completed?: boolean;
}) {
  const Icon = completed ? CircleCheckBig : ListTodo;
  return (
    <div className="planner-empty">
      <span>
        <Icon size={28} strokeWidth={1.65} aria-hidden="true" />
      </span>
      <h3>{title}</h3>
      <p>{hint}</p>
    </div>
  );
}
