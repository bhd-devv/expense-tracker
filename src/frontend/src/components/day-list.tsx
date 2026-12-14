import { useId, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import Money from "@/components/money";
import { scaled, unscaled } from "@/lib/decimal";
import type { Copy, Language } from "@/lib/i18n";

export type DayRow = {
  id: string;
  date: string;
  title: string;
  meta?: ReactNode;
  amount: string;
  currency: string;
  sign?: "+" | "−";
  tile: ReactNode;
  slot?: string;
  tone?: "income" | "withdrawal";
  openLabel?: string;
  onOpen?: () => void;
};

export function dayLabel(
  date: string,
  today: string | undefined,
  lang: Language,
  t: Copy,
) {
  if (today && date === today) return t.today;
  if (today) {
    const previous = new Date(`${today}T12:00:00Z`);
    previous.setUTCDate(previous.getUTCDate() - 1);
    if (previous.toISOString().slice(0, 10) === date) return t.yesterday;
  }
  return formatDay(
    date,
    lang,
    !!today && today.slice(0, 4) !== date.slice(0, 4),
  );
}

export function formatDay(date: string, lang: Language, includeYear: boolean) {
  const value = new Date(`${date}T12:00:00Z`);
  return new Intl.DateTimeFormat(lang, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: includeYear ? "numeric" : undefined,
    timeZone: "UTC",
  }).format(value);
}

export default function DayList({
  rows,
  today,
  lang,
  t,
  busy,
  totals = true,
  onOpenDay,
}: {
  rows: DayRow[];
  today?: string;
  lang: Language;
  t: Copy;
  busy?: boolean;
  totals?: boolean;
  onOpenDay?: (date: string) => void;
}) {
  const id = useId();
  const days: { date: string; rows: DayRow[] }[] = [];
  for (const row of rows) {
    const last = days.at(-1);
    if (last?.date === row.date) last.rows.push(row);
    else days.push({ date: row.date, rows: [row] });
  }
  return (
    <div className="day-list">
      {days.map((day) => {
        const currency = day.rows[0].currency;
        const summable =
          totals &&
          day.rows.length > 1 &&
          day.rows.every((r) => r.currency === currency && !r.tone);
        const total = summable
          ? day.rows.reduce((v, r) => v + scaled(r.amount), 0n)
          : 0n;
        const headingId = `${id}-${day.date}`;
        const date = (
          <time dateTime={day.date}>{dayLabel(day.date, today, lang, t)}</time>
        );
        const amount = summable && (
          <Money amount={unscaled(total)} currency={currency} lang={lang} />
        );
        return (
          <section key={day.date} className="day" aria-labelledby={headingId}>
            {onOpenDay ? (
              <h3 className="day-heading" id={headingId}>
                <button
                  type="button"
                  className="day-head day-trigger"
                  aria-haspopup="dialog"
                  disabled={busy}
                  onClick={(event) => {
                    event.currentTarget.focus({ preventScroll: true });
                    onOpenDay(day.date);
                  }}
                >
                  {date}
                  <span className="day-trigger-end">
                    {amount}
                    <ChevronRight size={16} aria-hidden="true" />
                  </span>
                </button>
              </h3>
            ) : (
              <header className="day-head">
                <h3 id={headingId}>{date}</h3>
                {amount}
              </header>
            )}
            <DayRows rows={day.rows} lang={lang} busy={busy} />
          </section>
        );
      })}
    </div>
  );
}

export function DayRows({
  rows,
  lang,
  busy,
}: {
  rows: DayRow[];
  lang: Language;
  busy?: boolean;
}) {
  return (
    <ul className="day-rows" role="list">
      {rows.map((row) => {
        const content = (
          <>
            <span
              className="tile"
              data-slot={row.slot ?? "rest"}
              data-tone={row.tone}
              aria-hidden="true"
            >
              {row.tile}
            </span>
            <span className="row-text">
              <span className="row-title" title={row.title}>
                {row.title}
              </span>
              {row.meta && <span className="row-meta">{row.meta}</span>}
            </span>
            <span className="row-amount" data-tone={row.tone}>
              {row.sign}
              <Money amount={row.amount} currency={row.currency} lang={lang} />
            </span>
          </>
        );
        return (
          <li key={row.id}>
            {row.onOpen ? (
              <button
                type="button"
                className="row"
                disabled={busy}
                aria-label={row.openLabel}
                onClick={row.onOpen}
              >
                {content}
              </button>
            ) : (
              <div className="row">{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
