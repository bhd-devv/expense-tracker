import type { ReactNode } from "react";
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
  const value = new Date(`${date}T12:00:00Z`);
  return new Intl.DateTimeFormat(lang, {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(today && today.slice(0, 4) !== date.slice(0, 4)
      ? { year: "numeric" }
      : {}),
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
}: {
  rows: DayRow[];
  today?: string;
  lang: Language;
  t: Copy;
  busy?: boolean;
  totals?: boolean;
}) {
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
        return (
          <section
            key={day.date}
            className="day"
            aria-labelledby={`day-${day.date}`}
          >
            <header className="day-head">
              <h3 id={`day-${day.date}`}>
                <time dateTime={day.date}>
                  {dayLabel(day.date, today, lang, t)}
                </time>
              </h3>
              {summable && (
                <Money
                  amount={unscaled(total)}
                  currency={currency}
                  lang={lang}
                />
              )}
            </header>
            <ul>
              {day.rows.map((row) => {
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
                      <span className="row-title">{row.title}</span>
                      {row.meta && <span className="row-meta">{row.meta}</span>}
                    </span>
                    <span className="row-amount" data-tone={row.tone}>
                      {row.sign}
                      <Money
                        amount={row.amount}
                        currency={row.currency}
                        lang={lang}
                      />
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
          </section>
        );
      })}
    </div>
  );
}
