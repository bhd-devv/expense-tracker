import Money from "@/components/money";
import { ChartPie } from "lucide-react";
import { CategoryIcon } from "@/features/categories/category-icon";
import type { Item } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { categoryName, records, type Copy, type Language } from "@/lib/i18n";

function scaled(value: string) {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(`${whole}${fraction.padEnd(4, "0")}`);
}

export default function CategoryReport({
  report,
  categories,
  ownerLabels,
  lang,
  t,
  totalLabel,
  emptyBody,
}: {
  report: components["schemas"]["ReportDto"];
  categories: Item[];
  ownerLabels?: { mine: string; partner: string };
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
        const rows = report.categories.filter(
          (row) => row.currency === total.currency,
        );
        const chartTotal = scaled(total.amount) || 1n;
        const largest = rows.reduce((amount, row) => {
          const value = scaled(row.amount);
          return value > amount ? value : amount;
        }, 0n);
        return (
          <article className="panel report-card" key={total.currency}>
            <div className="report-summary">
              <h2 className="report-label">{totalLabel}</h2>
              <div className="report-total">
                <Money
                  amount={total.amount}
                  currency={total.currency}
                  lang={lang}
                />
              </div>
              <p>{records(total.count, lang)}</p>
            </div>
            {rows.length > 0 && (
              <ul className="report-breakdown">
                {rows.map((row) => {
                  const category = categories.find(
                    (item) => item.id === row.categoryId,
                  );
                  const percent =
                    Number((scaled(row.amount) * 10000n) / chartTotal) / 100;
                  return (
                    <li
                      className="report-row"
                      key={row.categoryId}
                      data-leading={scaled(row.amount) === largest || undefined}
                    >
                      <div>
                        <span className="report-category">
                          <CategoryIcon
                            icon={category?.icon}
                            code={category?.code}
                          />
                          {category ? categoryName(category, t) : "—"}
                          {ownerLabels && category && (
                            <span
                              className="expense-owner"
                              data-partner={category.isPartner || undefined}
                            >
                              {category.isPartner
                                ? ownerLabels.partner
                                : ownerLabels.mine}
                            </span>
                          )}
                        </span>
                        <strong>
                          <Money
                            amount={row.amount}
                            currency={row.currency}
                            lang={lang}
                          />
                        </strong>
                      </div>
                      <div className="bar-track" aria-hidden="true">
                        <div
                          className="bar-fill"
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </article>
        );
      })}
    </section>
  );
}
