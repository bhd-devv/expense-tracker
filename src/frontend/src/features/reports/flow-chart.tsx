"use client";

import { useEffect, useState, type CSSProperties } from "react";
import {
  sankey,
  sankeyLinkHorizontal,
  type SankeyLink,
  type SankeyNode,
} from "d3-sankey";
import { palette } from "@/components/ribbon";
import { expenseViewSchema } from "@/features/expense-sharing/api";
import { catalogSchema, reportSchema, request, type Item } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { scaled, share, unscaled } from "@/lib/decimal";
import { categoryName, money, type Copy, type Language } from "@/lib/i18n";
import { reportCopy } from "./copy";
import type { ReportKind } from "./report-view";

type Report = components["schemas"]["ReportDto"];
type Side = { report: Report; categories: Item[] };
/** Whose records and which dates the shown report covers; the other side loads the same. */
export type FlowQuery = { scope: string; from: string; to: string };

type Tone = "income" | "saved" | "deficit" | "pool";
type FlowNode = {
  id: string;
  name: string;
  amount: bigint;
  slot?: string;
  tone?: Tone;
};
type Node = SankeyNode<FlowNode, object>;
type Link = SankeyLink<FlowNode, object>;

const width = 720;
const margin = { top: 34, right: 168, bottom: 12, left: 140 };
const nodeWidth = 12;
const rowHeight = 30;

function percentText(value: number, lang: Language) {
  return new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(
    value,
  );
}

function clip(text: string, length: number) {
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}

function sumTotals(reports: Report[]): Report {
  const totals = new Map<string, { amount: bigint; count: number }>();
  for (const report of reports)
    for (const total of report.totals) {
      const current = totals.get(total.currency) ?? { amount: 0n, count: 0 };
      totals.set(total.currency, {
        amount: current.amount + scaled(total.amount),
        count: current.count + total.count,
      });
    }
  return {
    totals: [...totals].map(([currency, value]) => ({
      currency,
      amount: unscaled(value.amount),
      count: value.count,
    })),
    categories: reports.flatMap((report) => report.categories),
  };
}

/** Loads the other side of the cash flow: income for an expense report, expenses for an income report. */
function useOtherSide(kind: ReportKind, query: FlowQuery) {
  const key = `${kind}|${query.scope}|${query.from}|${query.to}`;
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ key: string; side: Side | null }>();
  useEffect(() => {
    let active = true;
    const [side, scope, from, to] = key.split("|");
    const dates = new URLSearchParams();
    if (from) dates.set("from", from);
    if (to) dates.set("to", to);
    const load: Promise<Side> =
      side === "expenses"
        ? Promise.all([
            request("/income-categories", catalogSchema),
            // Income reports take one owner at a time; "both" is their sum.
            Promise.all(
              (scope === "both" ? ["mine", "partner"] : [scope]).map(
                (owner) => {
                  const search = new URLSearchParams(dates);
                  search.set("scope", owner);
                  return request(`/income-reports?${search}`, reportSchema);
                },
              ),
            ),
          ]).then(([catalog, reports]) => ({
            report: sumTotals(reports),
            categories: catalog.categories,
          }))
        : request(
            `/expense-view?${new URLSearchParams({ ...Object.fromEntries(dates), scope })}`,
            expenseViewSchema,
          ).then((view) => ({
            report: view.report,
            categories: view.catalog.categories,
          }));
    load
      .then((value) => active && setState({ key, side: value }))
      .catch(() => active && setState({ key, side: null }));
    return () => {
      active = false;
    };
  }, [key, revision]);
  const current = state?.key === key ? state : undefined;
  return {
    loading: !current,
    side: current?.side,
    retry: () => setRevision((value) => value + 1),
  };
}

function rows(side: Side, currency: string, t: Copy, every: boolean) {
  const { ranked, slots } = palette(side.report.categories, currency, every);
  return ranked.map((row) => {
    const category = side.categories.find((item) => item.id === row.categoryId);
    return {
      id: row.categoryId,
      name: category ? categoryName(category, t) : t.category,
      amount: scaled(row.amount),
      slot: slots.get(row.categoryId),
    };
  });
}

/**
 * Cash flow as a Sankey diagram: income categories flow into the period's
 * budget, which splits into expense categories and what was left (or a
 * shortfall feeds it). On a narrow portrait screen the drawing turns 90°, so
 * turning the phone shows it full size; in landscape it lies flat.
 */
export function FlowChart({
  kind,
  report,
  categories,
  currency,
  query,
  lang,
  t,
}: {
  kind: ReportKind;
  report: Report;
  categories: Item[];
  currency: string;
  query: FlowQuery;
  lang: Language;
  t: Copy;
}) {
  const copy = reportCopy[lang];
  const other = useOtherSide(kind, query);
  const [picked, setPicked] = useState<string>();
  if (other.loading)
    return (
      <div className="flow-chart" data-state="loading">
        <p className="loading" role="status">
          {t.loading}
        </p>
      </div>
    );
  if (!other.side)
    return (
      <div className="flow-chart notice-panel" data-state="error">
        <p role="alert">{copy.error}</p>
        <button
          type="button"
          className="button secondary"
          onClick={other.retry}
        >
          {t.retry}
        </button>
      </div>
    );

  const shown: Side = { report, categories };
  const incomeSide = kind === "incomes" ? shown : other.side;
  const expenseSide = kind === "expenses" ? shown : other.side;
  const incomes = rows(incomeSide, currency, t, false);
  const expenses = rows(expenseSide, currency, t, true);
  const earned = incomes.reduce((sum, row) => sum + row.amount, 0n);
  const spent = expenses.reduce((sum, row) => sum + row.amount, 0n);
  const net = earned - spent;
  const pool = earned > spent ? earned : spent;

  if (pool === 0n)
    return (
      <div className="flow-chart" data-state="empty">
        <p className="flow-empty">{copy.empty}</p>
      </div>
    );

  const nodes: FlowNode[] = [
    ...incomes.map((row) => ({
      ...row,
      id: `in:${row.id}`,
      tone: "income" as const,
      slot: undefined,
    })),
    ...(net < 0n
      ? [
          {
            id: "deficit",
            name: copy.deficitShort,
            amount: -net,
            tone: "deficit" as const,
          },
        ]
      : []),
    { id: "pool", name: copy.budget, amount: pool, tone: "pool" },
    ...expenses.map((row) => ({ ...row, id: `out:${row.id}` })),
    ...(net > 0n
      ? [{ id: "saved", name: copy.left, amount: net, tone: "saved" as const }]
      : []),
  ];
  const flows = nodes
    .filter((node) => node.id !== "pool" && node.amount > 0n)
    .map((node) =>
      node.id.startsWith("in:") || node.id === "deficit"
        ? { source: node.id, target: "pool", value: Number(node.amount) }
        : { source: "pool", target: node.id, value: Number(node.amount) },
    );
  const rowsCount = Math.max(
    nodes.filter((node) => node.id.startsWith("in:") || node.id === "deficit")
      .length,
    nodes.filter((node) => node.id.startsWith("out:") || node.id === "saved")
      .length,
    1,
  );
  const height = Math.max(
    260,
    rowsCount * rowHeight + margin.top + margin.bottom,
  );
  // Amounts become plain numbers only to size the drawing; labels use the exact values.
  const layout = sankey<FlowNode, object>()
    .nodeId((node) => node.id)
    .nodeWidth(nodeWidth)
    .nodePadding(rowHeight - 8)
    .nodeSort(null)
    .linkSort(null)
    .extent([
      [margin.left, margin.top],
      [width - margin.right, height - margin.bottom],
    ]);
  const graph = layout({
    nodes: nodes
      .filter((node) => node.id === "pool" || node.amount > 0n)
      .map((node) => ({ ...node })),
    links: flows.map((flow) => ({ ...flow })),
  });
  const path = sankeyLinkHorizontal<FlowNode, object>();

  const describe = (node: FlowNode) =>
    `${node.name}, ${money(unscaled(node.amount), currency, lang)}, ${percentText(share(node.amount, pool), lang)}%`;
  const end = (link: Link) =>
    ((link.source as Node).id === "pool" ? link.target : link.source) as Node;
  const isActive = (node: Node) =>
    !picked || node.id === picked || node.id === "pool";

  return (
    <figure className="flow-chart" data-picked={picked ? "" : undefined}>
      <div
        className="flow-frame"
        style={
          {
            "--flow-ratio": `${width} / ${height}`,
            "--flow-turned": `${height} / ${width}`,
          } as CSSProperties
        }
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="group"
          aria-label={copy.cashFlow}
        >
          <g className="flow-links">
            {graph.links.map((link, index) => {
              const node = end(link);
              return (
                <path
                  key={node.id}
                  d={path(link) ?? undefined}
                  data-slot={node.slot}
                  data-tone={node.tone}
                  data-active={isActive(node) ? "" : undefined}
                  strokeWidth={Math.max(link.width ?? 1, 1)}
                  style={{ animationDelay: `${Math.min(index, 12) * 40}ms` }}
                  onClick={() =>
                    setPicked(node.id === picked ? undefined : node.id)
                  }
                />
              );
            })}
          </g>
          {graph.nodes.map((node) => {
            const x0 = node.x0 ?? 0;
            const x1 = node.x1 ?? 0;
            const y0 = node.y0 ?? 0;
            const y1 = node.y1 ?? 0;
            const left = node.id.startsWith("in:") || node.id === "deficit";
            const middle = node.id === "pool";
            const x = middle ? (x0 + x1) / 2 : left ? x0 - 8 : x1 + 8;
            const y = middle ? y0 - 16 : (y0 + y1) / 2;
            const pick = () =>
              setPicked(node.id === picked || middle ? undefined : node.id);
            return (
              <g
                key={node.id}
                className="flow-node"
                data-slot={node.slot}
                data-tone={node.tone}
                data-active={isActive(node) ? "" : undefined}
                role="button"
                tabIndex={0}
                aria-pressed={node.id === picked}
                aria-label={describe(node)}
                onClick={pick}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  pick();
                }}
              >
                <rect
                  x={x0}
                  y={y0}
                  width={x1 - x0}
                  height={Math.max(y1 - y0, 2)}
                  rx={3}
                />
                <text
                  x={x}
                  y={y}
                  dominantBaseline="central"
                  textAnchor={middle ? "middle" : left ? "end" : "start"}
                >
                  {clip(node.name, middle ? 24 : 20)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}
