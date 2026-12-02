import Money from "@/components/money";
import Ribbon, { palette, ribbonSegments } from "@/components/ribbon";
import { CategoryIcon } from "@/features/categories/category-icon";
import type { Item } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { share } from "@/lib/decimal";
import { categoryName, records, type Copy, type Language } from "@/lib/i18n";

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
  if (!report.totals.length)
    return (
      <div className="empty">
        <h3>{t.noReport}</h3>
        <p>{emptyBody}</p>
      </div>
    );
  return (
    <div className="report">
      {report.totals.map((total) => {
        const { ranked, slots } = palette(report.categories, total.currency);
        const segments = ribbonSegments(
          report.categories,
          total,
          categories,
          t,
        );
        return (
          <article className="report-card" key={total.currency}>
            <section className="hero">
              <div className="hero-head">
                <h2>{totalLabel}</h2>
                <span className="hero-count">{records(total.count, lang)}</span>
              </div>
              <p className="hero-total">
                <Money
                  amount={total.amount}
                  currency={total.currency}
                  lang={lang}
                />
              </p>
              <Ribbon segments={segments} legend={false} />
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
                            {ownerLabels && category && (
                              <span
                                className="owner"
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
    </div>
  );
}
