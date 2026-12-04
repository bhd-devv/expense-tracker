"use client";

import { ArrowLeftRight, ChevronRight } from "lucide-react";
import Money from "@/components/money";
import Ribbon, { palette, ribbonSegments } from "@/components/ribbon";
import { CategoryIcon } from "@/features/categories/category-icon";
import type { Item } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { share } from "@/lib/decimal";
import { categoryName, records, type Copy, type Language } from "@/lib/i18n";
import { reportCopy } from "./copy";
import { BarChart, ReportViewSwitch, RingChart } from "./report-charts";
import { useReportView, type ReportKind } from "./report-view";
import "./reports.css";

export function CashFlowLink({
  lang,
  onOpen,
}: {
  lang: Language;
  onOpen: () => void;
}) {
  const copy = reportCopy[lang];
  return (
    <button type="button" className="cash-flow-link" onClick={onOpen}>
      <span className="tile" aria-hidden="true">
        <ArrowLeftRight size={20} strokeWidth={1.8} />
      </span>
      <span className="cash-flow-link-text">
        <strong>{copy.cashFlow}</strong>
        <span>{copy.cashFlowHint}</span>
      </span>
      <ChevronRight size={20} aria-hidden="true" />
    </button>
  );
}

export default function CategoryReport({
  kind,
  report,
  categories,
  lang,
  t,
  totalLabel,
  emptyBody,
  onCashFlow,
}: {
  kind: ReportKind;
  report: components["schemas"]["ReportDto"];
  categories: Item[];
  lang: Language;
  t: Copy;
  totalLabel: string;
  emptyBody: string;
  /** Shows a quiet entry to the cash flow view under the report. */
  onCashFlow?: () => void;
}) {
  const [view, setView] = useReportView(kind);
  const cashFlow = onCashFlow && (
    <CashFlowLink lang={lang} onOpen={onCashFlow} />
  );
  if (!report.totals.length)
    return (
      <div className="report">
        <div className="empty">
          <h3>{t.noReport}</h3>
          <p>{emptyBody}</p>
        </div>
        {cashFlow}
      </div>
    );
  return (
    <div className="report">
      {report.totals.map((total, index) => {
        const { ranked, slots } = palette(report.categories, total.currency);
        const segments = ribbonSegments(
          report.categories,
          total,
          categories,
          t,
        );
        return (
          <article
            className="report-card"
            data-view={view}
            key={total.currency}
          >
            <section className="hero">
              <div className="hero-head">
                <h2>{totalLabel}</h2>
                <span className="report-head-end">
                  <span className="hero-count">
                    {records(total.count, lang)}
                  </span>
                  {index === 0 && (
                    <ReportViewSwitch
                      view={view}
                      lang={lang}
                      onChange={setView}
                    />
                  )}
                </span>
              </div>
              <p className="hero-total">
                <Money
                  amount={total.amount}
                  currency={total.currency}
                  lang={lang}
                />
              </p>
              {view === "ring" ? (
                <RingChart segments={segments} lang={lang} />
              ) : view === "bars" ? (
                <BarChart
                  rows={ranked}
                  slots={slots}
                  total={total.amount}
                  categories={categories}
                  lang={lang}
                  t={t}
                />
              ) : (
                <Ribbon segments={segments} legend={false} />
              )}
            </section>
            {ranked.length > 0 && (
              <ul className="report-rows">
                {ranked.map((row) => {
                  const category = categories.find(
                    (item) => item.id === row.categoryId,
                  );
                  const percent = share(row.amount, total.amount);
                  const slot = slots.get(row.categoryId) ?? "rest";
                  return (
                    <li className="report-row" key={row.categoryId}>
                      <span
                        className="tile"
                        data-slot={slot}
                        aria-hidden="true"
                      >
                        <CategoryIcon
                          icon={category?.icon}
                          code={category?.code}
                        />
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
                              style={{ width: `${Math.max(percent, 1)}%` }}
                            />
                          </span>
                          <span className="report-row-share">
                            {new Intl.NumberFormat(lang, {
                              maximumFractionDigits: 1,
                            }).format(percent)}
                            %
                          </span>
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </article>
        );
      })}
      {cashFlow}
    </div>
  );
}
