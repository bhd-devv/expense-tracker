import { useEffect, useState } from "react";
import { DayRows, formatDay } from "@/components/day-list";
import EditorDialog from "@/components/editor-dialog";
import Money from "@/components/money";
import { palette } from "@/components/ribbon";
import { expenseViewSchema } from "@/features/expense-sharing/api";
import {
  sharingCopy,
  type ExpenseScope,
} from "@/features/expense-sharing/copy";
import { ApiError, request, type Expense } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { records, type Copy, type Language } from "@/lib/i18n";
import { expenseRows } from "./expense-rows";

type ExpenseView = components["schemas"]["ExpenseView"];

export default function ExpenseDaySheet({
  date,
  scope,
  categoryId,
  lang,
  t,
  onClose,
  onEdit,
}: {
  date: string;
  scope: ExpenseScope;
  categoryId: string;
  lang: Language;
  t: Copy;
  onClose: () => void;
  onEdit: (expense: Expense) => void;
}) {
  const [query, setQuery] = useState({ page: 0 });
  const [view, setView] = useState<ExpenseView>();
  const [failure, setFailure] = useState<{
    query: typeof query;
    rateLimited: boolean;
  }>();
  const failed = failure?.query === query;
  const loading = !failed && view?.page.page !== query.page;

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({
      from: date,
      to: date,
      scope,
      page: String(query.page),
    });
    if (categoryId) params.set("categoryId", categoryId);
    request(`/expense-view?${params}`, expenseViewSchema)
      .then((next) => {
        if (!active) return;
        setView((previous) => {
          if (!previous || previous.connectionId !== next.connectionId)
            return next;
          const items = new Map(
            previous.page.items.map((expense) => [expense.id, expense]),
          );
          for (const expense of next.page.items) items.set(expense.id, expense);
          return {
            ...next,
            page: { ...next.page, items: [...items.values()] },
          };
        });
      })
      .catch((error: unknown) => {
        if (active) {
          setFailure({
            query,
            rateLimited: error instanceof ApiError && error.status === 429,
          });
        }
      });
    return () => {
      active = false;
    };
  }, [categoryId, date, query, scope]);

  const totals = view?.report.totals ?? [];
  const count = totals.reduce((sum, total) => sum + total.count, 0);
  const rows = view
    ? expenseRows({
        items: view.page.items,
        categories: view.catalog.categories,
        slots: palette(view.report.categories, totals[0]?.currency ?? "").slots,
        connected: !!view.connectionId,
        owners: sharingCopy[lang],
        t,
        onEdit,
      })
    : [];
  return (
    <EditorDialog
      title={<time dateTime={date}>{formatDay(date, lang, true)}</time>}
      closeLabel={t.close}
      busy={false}
      bottomSheet
      onClose={onClose}
    >
      {count > 0 && (
        <div className="expense-day-summary">
          <div className="expense-day-summary-meta">
            <span>{t.dayTotal}</span>
            <span>{records(count, lang)}</span>
          </div>
          <div className="expense-day-totals">
            {totals.map((total) => (
              <Money
                key={total.currency}
                amount={total.amount}
                currency={total.currency}
                lang={lang}
              />
            ))}
          </div>
        </div>
      )}
      {rows.length > 0 && <DayRows rows={rows} lang={lang} />}
      {view && rows.length === 0 && <p className="hint">{t.emptyExpenseDay}</p>}
      {loading && (
        <p className="expense-day-status hint" role="status">
          {t.loading}
        </p>
      )}
      {failed && (
        <p className="expense-day-status hint" role="alert">
          {failure.rateLimited ? t.rateLimit : t.connection}
        </p>
      )}
      {(failed || view?.page.hasMore) && (
        <button
          type="button"
          className="button secondary expense-day-more"
          aria-disabled={loading || undefined}
          onClick={() => {
            if (!loading) setQuery({ page: query.page + (failed ? 0 : 1) });
          }}
        >
          {failed ? t.retry : t.moreExpenses}
        </button>
      )}
    </EditorDialog>
  );
}
