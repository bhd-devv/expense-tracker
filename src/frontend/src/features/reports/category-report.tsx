import { ChartPie } from "lucide-react";
import { CategoryIcon } from "@/features/categories/category-icon";
import type { Item } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import {
  categoryName,
  currencySymbol,
  money,
  records,
  type Copy,
  type Language,
} from "@/lib/i18n";

function scaled(value: string) {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(`${whole}${fraction.padEnd(4, "0")}`);
}

export default function CategoryReport({
  report,
  categories,
  lang,
  t,
  totalLabel,
  emptyBody,
}: {
  report: components["schemas"]["ReportDto"];
  categories: Item[];
  lang: Language;
  t: Copy;
  totalLabel: string;
  emptyBody: string;
}) {
  return (
    <section className="report-grid">
      {!report.totals.length && (
        <div className="empty">
          <span className="empty-icon">
            <ChartPie size={32} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <h2>{t.noReport}</h2>
          <p>{emptyBody}</p>
        </div>
      )}
      {report.totals.map((total) => {
        const formatted = money(total.amount, total.currency, lang);
        const symbol = currencySymbol(total.currency);
        return (
          <article className="panel report-card" key={total.currency}>
            <h2 className="report-label">{totalLabel}</h2>
            <div className="report-total">
              <span className="money">
                <span>{formatted.slice(0, -(symbol.length + 1))}</span>{" "}
                <span className="money-currency" title={total.currency}>
                  {symbol}
                </span>
              </span>
            </div>
            <p>{records(total.count, lang)}</p>
            {report.categories
              .filter((row) => row.currency === total.currency)
              .map((row) => {
                const category = categories.find(
                  (item) => item.id === row.categoryId,
                );
                const percent =
                  Number(
                    (scaled(row.amount) * 10000n) /
                      (scaled(total.amount) || 1n),
                  ) / 100;
                return (
                  <div className="report-row" key={row.categoryId}>
                    <div>
                      <span className="report-category">
                        <CategoryIcon
                          icon={category?.icon}
                          code={category?.code}
                        />
                        {category ? categoryName(category, t) : "—"}
                      </span>
                      <strong>{money(row.amount, row.currency, lang)}</strong>
                    </div>
                    <div className="bar-track" aria-hidden="true">
                      <div
                        className="bar-fill"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>
                );
              })}
          </article>
        );
      })}
    </section>
  );
}
