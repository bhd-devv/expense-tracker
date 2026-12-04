import { useId } from "react";
import { ChartColumn, ChartPie, Rows3 } from "lucide-react";
import { CategoryIcon } from "@/features/categories/category-icon";
import { ribbonSegments } from "@/components/ribbon";
import { scaled } from "@/lib/decimal";
import { categoryName, type Copy, type Language } from "@/lib/i18n";
import type { Item } from "@/lib/api";
import { reportCopy } from "./copy";
import { reportViews, type ReportView } from "./report-view";

type Segments = ReturnType<typeof ribbonSegments>;
type Row = { categoryId: string; amount: string };

const viewIcons = { list: Rows3, ring: ChartPie, bars: ChartColumn };

function percentText(value: number, lang: Language) {
  return new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(
    value,
  );
}

/** Compact icon radio group: list, ring or histogram. Arrow keys move the choice. */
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

/** Donut of the same top-four-plus-rest segments the ribbon uses. */
export function RingChart({
  segments,
  lang,
}: {
  segments: Segments;
  lang: Language;
}) {
  const top = segments[0];
  const gap = segments.length > 1 ? 1.2 : 0;
  // Each arc starts where the previous ended; the last closes the circle.
  const starts = segments.map((_, index) =>
    segments.slice(0, index).reduce((sum, item) => sum + item.percent, 0),
  );
  return (
    <figure
      className="ring-chart"
      role="img"
      aria-label={segments
        .map(
          (segment) => `${segment.name} ${percentText(segment.percent, lang)}%`,
        )
        .join(", ")}
    >
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle
          className="ring-track"
          cx="60"
          cy="60"
          r="48"
          pathLength={100}
        />
        {segments.map((segment, index) => {
          const start = starts[index];
          const end =
            index === segments.length - 1 ? 100 : start + segment.percent;
          const length = Math.max(end - start - gap, 0.6);
          return (
            <circle
              key={segment.key}
              data-slot={segment.slot}
              cx="60"
              cy="60"
              r="48"
              pathLength={100}
              strokeDasharray={`${length} ${100 - length}`}
              strokeDashoffset={-start}
              style={{ animationDelay: `${index * 60}ms` }}
            />
          );
        })}
      </svg>
      {top && (
        <figcaption aria-hidden="true">
          <strong>{percentText(top.percent, lang)}%</strong>
          <span>{top.name}</span>
        </figcaption>
      )}
    </figure>
  );
}

const barLimit = 7;

/** Column per category, tallest first; categories past the limit share one column. */
export function BarChart({
  rows,
  slots,
  total,
  categories,
  lang,
  t,
}: {
  rows: Row[];
  slots: Map<string, string>;
  total: string;
  categories: Item[];
  lang: Language;
  t: Copy;
}) {
  const shown = rows.length > barLimit ? rows.slice(0, barLimit - 1) : rows;
  const rest = rows
    .slice(shown.length)
    .reduce((sum, row) => sum + scaled(row.amount), 0n);
  const sum = scaled(total);
  const columns = [
    ...shown.map((row) => {
      const category = categories.find((item) => item.id === row.categoryId);
      return {
        key: row.categoryId,
        slot: slots.get(row.categoryId) ?? "rest",
        value: scaled(row.amount),
        name: category ? categoryName(category, t) : t.category,
        category,
      };
    }),
    ...(rest > 0n
      ? [
          {
            key: "rest",
            slot: "rest",
            value: rest,
            name: t.other,
            category: undefined,
          },
        ]
      : []),
  ];
  const max = columns.reduce(
    (value, column) => (column.value > value ? column.value : value),
    0n,
  );
  const share = (value: bigint) =>
    sum > 0n ? Number((value * 1000n) / sum) / 10 : 0;
  return (
    <figure
      className="bar-chart"
      role="img"
      aria-label={columns
        .map(
          (column) =>
            `${column.name} ${percentText(share(column.value), lang)}%`,
        )
        .join(", ")}
    >
      <div className="bar-chart-plot" aria-hidden="true">
        {columns.map((column, index) => {
          const height =
            max > 0n ? Number((column.value * 1000n) / max) / 10 : 0;
          return (
            <div className="bar-column" key={column.key}>
              <span className="bar-value">
                {Math.round(share(column.value))}%
              </span>
              <span className="bar-track">
                <span
                  className="bar"
                  data-slot={column.slot}
                  style={{
                    height: `${Math.max(height, 2)}%`,
                    animationDelay: `${index * 45}ms`,
                  }}
                />
              </span>
              <span
                className="bar-label tile"
                data-slot={column.slot}
                title={column.name}
              >
                {column.category ? (
                  <CategoryIcon
                    icon={column.category.icon}
                    code={column.category.code}
                  />
                ) : (
                  <span className="bar-rest">…</span>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}
