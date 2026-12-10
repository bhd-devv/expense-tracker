import { useId, useState } from "react";
import { ChartPie, Rows3, type LucideProps } from "lucide-react";
import Money from "@/components/money";
import { share } from "@/lib/decimal";
import { categoryName, type Copy, type Language } from "@/lib/i18n";
import type { Item } from "@/lib/api";
import { reportCopy } from "./copy";
import { reportViews, type ReportView } from "./report-view";

type Row = { categoryId: string; amount: string };

/** Two streams that meet and part again: the cash flow (Sankey) view. */
function FlowIcon({ size = 24, strokeWidth = 2, ...props }: LucideProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      {...props}
    >
      <path d="M3 5c5 0 5 7 9 7s4-7 9-7" />
      <path d="M3 19c5 0 5-7 9-7s4 7 9 7" />
    </svg>
  );
}

const viewIcons = { list: Rows3, ring: ChartPie, flow: FlowIcon };

function percentText(value: number, lang: Language) {
  return new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(
    value,
  );
}

/** Compact icon radio group: list, ring or cash flow. Arrow keys move the choice. */
export function ReportViewSwitch({
  view,
  lang,
  onChange,
}: {
  view: ReportView;
  lang: Language;
  onChange: (view: ReportView) => void;
}) {
  const copy = reportCopy[lang];
  const name = useId();
  return (
    <div className="report-view" role="radiogroup" aria-label={copy.view}>
      {reportViews.map((option) => {
        const Icon = viewIcons[option];
        return (
          <label key={option} title={copy[option]}>
            <input
              type="radio"
              name={name}
              value={option}
              aria-label={copy[option]}
              checked={view === option}
              onChange={() => onChange(option)}
            />
            <span>
              <Icon size={16} strokeWidth={2} aria-hidden="true" />
            </span>
          </label>
        );
      })}
    </div>
  );
}

/**
 * Donut with one arc per category. Tapping an arc (or focusing it and pressing
 * Enter) shows its name, amount and share in the centre; the largest is shown first.
 */
export function RingChart({
  rows,
  slots,
  total,
  categories,
  lang,
  t,
}: {
  rows: Row[];
  slots: Map<string, string>;
  total: { amount: string; currency: string };
  categories: Item[];
  lang: Language;
  t: Copy;
}) {
  const [picked, setPicked] = useState<string>();
  const segments = rows.map((row) => {
    const category = categories.find((item) => item.id === row.categoryId);
    return {
      key: row.categoryId,
      slot: slots.get(row.categoryId) ?? "rest",
      name: category ? categoryName(category, t) : t.category,
      amount: row.amount,
      percent: share(row.amount, total.amount),
    };
  });
  const active =
    segments.find((segment) => segment.key === picked) ?? segments[0];
  const gap = segments.length > 1 ? 1.2 : 0;
  // Each arc starts where the previous ended; the last closes the circle.
  const starts = segments.map((_, index) =>
    segments.slice(0, index).reduce((sum, item) => sum + item.percent, 0),
  );
  return (
    <figure className="ring-chart" data-picked={picked ? "" : undefined}>
      <svg viewBox="0 0 120 120">
        <circle
          className="ring-track"
          cx="60"
          cy="60"
          r="48"
          pathLength={100}
          aria-hidden="true"
        />
        {segments.map((segment, index) => {
          const start = starts[index];
          const end =
            index === segments.length - 1 ? 100 : start + segment.percent;
          const length = Math.max(end - start - gap, 0.6);
          const pick = () => setPicked(segment.key);
          return (
            <circle
              key={segment.key}
              className="ring-arc"
              data-slot={segment.slot}
              data-active={segment.key === active?.key ? "" : undefined}
              cx="60"
              cy="60"
              r="48"
              pathLength={100}
              strokeDasharray={`${length} ${100 - length}`}
              strokeDashoffset={-start}
              style={{ animationDelay: `${Math.min(index, 12) * 50}ms` }}
              role="button"
              tabIndex={0}
              aria-pressed={segment.key === active?.key}
              aria-label={`${segment.name}, ${percentText(segment.percent, lang)}%`}
              onClick={pick}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                pick();
              }}
            />
          );
        })}
      </svg>
      {active && (
        <figcaption aria-live="polite">
          <strong>{percentText(active.percent, lang)}%</strong>
          <span className="ring-name">{active.name}</span>
          <span className="ring-amount">
            <Money
              amount={active.amount}
              currency={total.currency}
              lang={lang}
            />
          </span>
        </figcaption>
      )}
    </figure>
  );
}
