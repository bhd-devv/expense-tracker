"use client";

import { useEffect, useState } from "react";
import Money from "@/components/money";
import { palette } from "@/components/ribbon";
import { CategoryIcon } from "@/features/categories/category-icon";
import type { ExpenseScope } from "@/features/expense-sharing/copy";
import { catalogSchema, reportSchema, request, type Item } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { scaled, share, unscaled } from "@/lib/decimal";
import { categoryName, type Copy, type Language } from "@/lib/i18n";
import { reportCopy } from "./copy";
import "./reports.css";

type Report = components["schemas"]["ReportDto"];

function percentText(value: number, lang: Language) {
  return new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(
    value,
  );
}

function Signed({
  value,
  currency,
  lang,
  sign,
}: {
  value: bigint;
  currency: string;
  lang: Language;
  sign?: "+" | "−";
}) {
  const negative = value < 0n;
  const mark = sign ?? (negative ? "−" : value > 0n ? "+" : "");
  return (
    <>
      {mark && <span className="cash-sign">{mark}</span>}
      <Money
        amount={unscaled(negative ? -value : value)}
        currency={currency}
        lang={lang}
      />
    </>
  );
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

function Group({
  title,
  tone,
  report,
  currency,
  categories,
  lang,
  t,
}: {
  title: string;
  tone: "income" | "expense";
  report: Report;
  currency: string;
  categories: Item[];
  lang: Language;
  t: Copy;
}) {
  const total = report.totals.find((item) => item.currency === currency);
  const { ranked, slots } = palette(report.categories, currency);
  const headingId = `cash-${tone}-${currency}`;
  return (
    <section className="cash-group" aria-labelledby={headingId}>
      <div className="cash-group-head">
        <h3 id={headingId}>{title}</h3>
        <strong data-tone={tone}>
          <Signed
            value={scaled(total?.amount ?? "0")}
            currency={currency}
            lang={lang}
            sign={tone === "income" ? "+" : "−"}
          />
        </strong>
      </div>
      {ranked.length ? (
        <ul className="report-rows">
          {ranked.map((row) => {
            const category = categories.find(
              (item) => item.id === row.categoryId,
            );
            const percent = share(row.amount, total?.amount ?? "0");
            const slot =
              tone === "income"
                ? undefined
                : (slots.get(row.categoryId) ?? "rest");
            return (
              <li className="report-row" key={row.categoryId}>
                <span
                  className="tile"
                  data-slot={slot}
                  data-tone={tone === "income" ? "income" : undefined}
                  aria-hidden="true"
                >
                  <CategoryIcon icon={category?.icon} code={category?.code} />
                </span>
                <span className="report-row-body">
                  <span className="report-row-line">
                    <span className="report-row-name">
                      {category ? categoryName(category, t) : "—"}
                    </span>
                    <strong>
                      <Money
                        amount={row.amount}
                        currency={row.currency}
                        lang={lang}
                      />
                    </strong>
                  </span>
                  <span className="report-row-line">
                    <span className="meter" aria-hidden="true">
                      <span
                        data-slot={slot}
                        data-tone={tone}
                        style={{ width: `${Math.max(percent, 1)}%` }}
                      />
                    </span>
                    <span className="report-row-share">
                      {percentText(percent, lang)}%
                    </span>
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="cash-group-empty">{t.noReport}</p>
      )}
    </section>
  );
}

/**
 * Income and expenses for one period side by side. Both totals come from the
 * backend reports; this view only lays them out and subtracts them for display.
 */
export default function CashFlow({
  expenses,
  expenseCategories,
  scope,
  connected,
  from,
  to,
  lang,
  t,
}: {
  expenses: Report;
  expenseCategories: Item[];
  scope: ExpenseScope;
  connected: boolean;
  from: string;
  to: string;
  lang: Language;
  t: Copy;
}) {
  const copy = reportCopy[lang];
  const scopes = !connected
    ? ["mine"]
    : scope === "both"
      ? ["mine", "partner"]
      : [scope];
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const query = `${scopes.join(",")}|${params}`;
  const [revision, setRevision] = useState(0);
  const [income, setIncome] = useState<{
    query: string;
    report: Report | null;
    categories: Item[];
  }>();
  useEffect(() => {
    let active = true;
    const [scopeList, dates] = query.split("|");
    Promise.all([
      request("/income-categories", catalogSchema),
      Promise.all(
        scopeList.split(",").map((owner) => {
          const search = new URLSearchParams(dates);
          search.set("scope", owner);
          return request(`/income-reports?${search}`, reportSchema);
        }),
      ),
    ])
      .then(([catalog, reports]) => {
        if (active)
          setIncome({
            query,
            report: sumTotals(reports),
            categories: catalog.categories,
          });
      })
      .catch(() => {
        if (active) setIncome({ query, report: null, categories: [] });
      });
    return () => {
      active = false;
    };
  }, [query, revision]);

  const current = income?.query === query ? income : undefined;
  if (!current)
    return (
      <p className="loading" role="status">
        {t.loading}
      </p>
    );
  if (!current.report)
    return (
      <div className="notice-panel">
        <p role="alert">{copy.error}</p>
        <button
          type="button"
          className="button secondary"
          onClick={() => setRevision((value) => value + 1)}
        >
          {t.retry}
        </button>
      </div>
    );
  const incomeReport = current.report;
  const currencies = [
    ...new Set([
      ...incomeReport.totals.map((total) => total.currency),
      ...expenses.totals.map((total) => total.currency),
    ]),
  ];
  if (!currencies.length)
    return (
      <div className="empty">
        <h3>{t.noReport}</h3>
        <p>{copy.empty}</p>
      </div>
    );
  return (
    <div className="report cash-flow">
      {currencies.map((code) => {
        const earned = scaled(
          incomeReport.totals.find((total) => total.currency === code)
            ?.amount ?? "0",
        );
        const spent = scaled(
          expenses.totals.find((total) => total.currency === code)?.amount ??
            "0",
        );
        const net = earned - spent;
        const max = earned > spent ? earned : spent;
        const width = (value: bigint) =>
          max > 0n ? Number((value * 1000n) / max) / 10 : 0;
        const note =
          earned === 0n
            ? copy.noIncome
            : net >= 0n
              ? copy.kept(percentText(share(net, earned), lang))
              : copy.overspent(percentText(share(-net, earned), lang));
        return (
          <article className="cash-card" key={code}>
            <section className="hero cash-hero">
              <div className="hero-head">
                <h2>{net < 0n ? copy.deficit : copy.net}</h2>
              </div>
              <p
                className="hero-total"
                data-tone={net < 0n ? "deficit" : undefined}
              >
                <Signed value={net} currency={code} lang={lang} />
              </p>
              <p className="cash-note">{note}</p>
              <dl className="cash-split">
                {(
                  [
                    ["income", copy.earned, earned, "+"],
                    ["expense", copy.spent, spent, "−"],
                  ] as const
                ).map(([tone, label, value, sign]) => (
                  <div key={tone} data-tone={tone}>
                    <dt>{label}</dt>
                    <dd>
                      <Signed
                        value={value}
                        currency={code}
                        lang={lang}
                        sign={sign}
                      />
                    </dd>
                    <span className="cash-bar" aria-hidden="true">
                      <span
                        style={{ width: `${Math.max(width(value), 1)}%` }}
                      />
                    </span>
                  </div>
                ))}
              </dl>
            </section>
            <div className="cash-groups">
              <Group
                title={copy.incomes}
                tone="income"
                report={incomeReport}
                currency={code}
                categories={current.categories}
                lang={lang}
                t={t}
              />
              <Group
                title={copy.expenses}
                tone="expense"
                report={expenses}
                currency={code}
                categories={expenseCategories}
                lang={lang}
                t={t}
              />
            </div>
          </article>
        );
      })}
    </div>
  );
}
