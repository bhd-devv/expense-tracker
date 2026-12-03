"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChartPie,
  ChevronDown,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  PencilLine,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  ApiError,
  catalogSchema,
  itemSchema,
  nothing,
  reportSchema,
  request,
  type Catalog,
  type Item,
  type Profile,
} from "@/lib/api";
import { monthInputBounds } from "@/lib/date";
import { type Copy, type Language } from "@/lib/i18n";
import { useSheetExit } from "@/lib/use-sheet-exit";
import Money from "@/components/money";
import { CategoryIcon } from "@/features/categories/category-icon";
import CategoryEditor from "@/features/categories/category-editor";
import {
  sharingCopy,
  type CategoryScope,
} from "@/features/expense-sharing/copy";
import CategoryReport from "@/features/reports/category-report";
import DayList from "@/components/day-list";
import {
  incomePageSchema,
  incomeSchema,
  pendingSchema,
  type Income,
  type Pending,
} from "./api";
import type { z } from "zod";

function failure(error: unknown, t: Copy) {
  if (!(error instanceof ApiError)) return t.connection;
  if (error.code === "income_category_in_use") return t.incomeCategoryInUse;
  if (error.status === 409) return t.conflict;
  if (error.status === 429) return t.rateLimit;
  if (error.status === 401) return t.signInBody;
  return error.status >= 500 || error.status === 0 ? t.connection : t.invalid;
}

export default function Incomes({
  profile,
  lang,
  t,
  categoriesView,
  selectedCategory: openedCategory,
  categoryScope = "mine",
  sharedConnection,
  connected,
  createCategory = false,
  onCreateCategoryDone,
  onOpenCategory,
  onManageCategories,
}: {
  profile: Profile;
  lang: Language;
  t: Copy;
  /** Shows the income category list (Categories → Income) instead of records. */
  categoriesView: boolean;
  selectedCategory?: Item;
  categoryScope?: CategoryScope;
  sharedConnection?: string;
  connected: boolean;
  /** Set by the Categories header "+" button in income mode. */
  createCategory?: boolean;
  onCreateCategoryDone?: () => void;
  onOpenCategory?: (category: Item) => void;
  onManageCategories?: () => void;
}) {
  const [catalog, setCatalog] = useState<Catalog>();
  const [page, setPage] = useState<z.infer<typeof incomePageSchema>>();
  const [reportsView, setReportsView] = useState(false);
  const [report, setReport] = useState<{
    query: string;
    value: z.infer<typeof reportSchema>;
  }>();
  const [filters, setFilters] = useState({
    from: "",
    to: "",
    page: 0,
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending>();
  const [fault, setFault] = useState("");
  const [notice, setNotice] = useState("");
  const [editor, setEditor] = useState<Income | "new">();
  const [openCategoryEditor, setCategoryEditor] = useState<Item | "new">();
  // The Categories header "+" opens a new-category editor through `createCategory`.
  const categoryEditor =
    openCategoryEditor ?? (createCategory ? "new" : undefined);
  const closeCategoryEditor = () => {
    setCategoryEditor(undefined);
    onCreateCategoryDone?.();
  };
  const storageKey = `lime-income-pending-${profile.id}`;
  const sequence = useRef(0);
  const activeMutation = useRef(false);
  const categoryId = openedCategory?.id ?? "";
  const sharing = sharingCopy[lang];
  const reportParams = new URLSearchParams();
  if (openedCategory?.scope === "partner") reportParams.set("scope", "partner");
  if (openedCategory?.scope === "shared") reportParams.set("scope", "both");
  if (filters.from) reportParams.set("from", filters.from);
  if (filters.to) reportParams.set("to", filters.to);
  if (categoryId) reportParams.set("categoryId", categoryId);
  const reportQuery = reportParams.toString();
  const pageParams = new URLSearchParams(reportParams);
  pageParams.set("page", String(filters.page));
  const query = pageParams.toString();
  const load = useCallback(async () => {
    const version = ++sequence.current;
    const [nextCatalog, nextPage, nextReport] = await Promise.all([
      request("/income-categories", catalogSchema),
      categoriesView
        ? undefined
        : request(`/incomes?${query}`, incomePageSchema),
      reportsView
        ? request(`/income-reports?${reportQuery}`, reportSchema)
        : undefined,
    ]);
    if (version === sequence.current) {
      setCatalog(nextCatalog);
      setPage(nextPage);
      setReport(
        nextReport ? { query: reportQuery, value: nextReport } : undefined,
      );
    }
  }, [categoriesView, query, reportQuery, reportsView]);
  const refresh = useCallback(async () => {
    setLoading(true);
    setFault("");
    setReport(undefined);
    try {
      await load();
    } catch (error) {
      setCatalog(undefined);
      setPage(undefined);
      setFault(failure(error, t));
    } finally {
      setLoading(false);
    }
  }, [load, t]);
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      const saved = sessionStorage.getItem(storageKey);
      if (saved) {
        try {
          const result = pendingSchema.safeParse(JSON.parse(saved));
          if (result.success) setPending(result.data);
        } catch {
          sessionStorage.removeItem(storageKey);
        }
      }
    });
    return () => {
      active = false;
    };
  }, [storageKey]);
  useEffect(() => {
    let active = true;
    void Promise.resolve()
      .then(() => {
        if (!active) return;
        setLoading(true);
        setFault("");
        return load();
      })
      .catch((error) => {
        if (active) {
          setCatalog(undefined);
          setPage(undefined);
          setFault(failure(error, t));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    const focus = () => {
      void refresh();
    };
    window.addEventListener("focus", focus);
    return () => {
      active = false;
      sequence.current += 1;
      window.removeEventListener("focus", focus);
    };
  }, [categoriesView, load, refresh, t]);
  async function mutate(operation: Pending) {
    if (activeMutation.current) return;
    activeMutation.current = true;
    setBusy(true);
    setFault("");
    setNotice("");
    setPending(operation);
    sessionStorage.setItem(storageKey, JSON.stringify(operation));
    let committed = false;
    try {
      const path = `/${operation.resource}${operation.id ? `/${operation.id}` : ""}${operation.method === "DELETE" ? `?version=${operation.version}` : ""}`;
      if (operation.method === "DELETE")
        await request(path, nothing, operation.method);
      else if (operation.resource === "incomes")
        await request(path, incomeSchema, operation.method, operation.body);
      else await request(path, itemSchema, operation.method, operation.body);
      committed = true;
      sessionStorage.removeItem(storageKey);
      setPending(undefined);
      setEditor(undefined);
      setNotice(
        operation.resource === "incomes"
          ? operation.method === "DELETE"
            ? t.incomeDeleted
            : t.incomeSaved
          : t.updated,
      );
      await load();
    } catch (error) {
      const known =
        error instanceof ApiError && error.status >= 400 && error.status < 500;
      if (committed || known) {
        sessionStorage.removeItem(storageKey);
        setPending(undefined);
        setFault(failure(error, t));
      } else setFault(t.incomeUnknown);
    } finally {
      if (committed) closeCategoryEditor();
      activeMutation.current = false;
      setBusy(false);
    }
  }
  const blocked = busy || !!pending;
  const items = catalog?.categories ?? [];
  const visibleCategories = items.filter(
    (item) => item.scope === categoryScope,
  );
  const selectedCategory = items.find((item) => item.id === categoryId);
  const writableCategories = items.filter(
    (item) =>
      (!item.archived && (item.scope === "mine" || item.scope === "shared")) ||
      (item.scope === "history" &&
        editor &&
        editor !== "new" &&
        item.id === editor.categoryId),
  );
  const filterCount = [filters.from, filters.to].filter(Boolean).length;
  const dateBounds = monthInputBounds(profile.today);
  function changeFilters(next: typeof filters) {
    sequence.current += 1;
    setReport(undefined);
    setLoading(true);
    setFault("");
    setFilters(next);
  }

  return (
    <div className="income-workspace">
      {(fault || notice) && (
        <p
          className={fault ? "feedback error" : "feedback success"}
          role={fault ? "alert" : "status"}
        >
          {fault || notice}
        </p>
      )}
      {pending && (
        <div className="panel" role="alert">
          <p>{t.incomeUnknown}</p>
          <button
            className="button secondary"
            disabled={busy}
            onClick={() => void mutate(pending)}
          >
            {t.retry}
          </button>
        </div>
      )}
      {loading && (!catalog || (!categoriesView && (!page || reportsView))) && (
        <div className="list-skeleton" role="status">
          <span className="sr-only">{t.loading}</span>
          <span className="skeleton" />
          <span className="skeleton" />
        </div>
      )}
      {!catalog ? (
        !loading && (
          <button className="button secondary" onClick={() => void refresh()}>
            {t.retry}
          </button>
        )
      ) : categoriesView ? (
        <div className="catalog-layout">
          <section className="panel">
            {!visibleCategories.length && (
              <p className="empty">{t.emptyCategories}</p>
            )}
            {visibleCategories.map((item) => (
              <div className="catalog-item" key={item.id}>
                <div className="catalog-row">
                  <button
                    type="button"
                    className="catalog-name category-open"
                    aria-label={`${t.viewIncomes}: ${item.name}`}
                    disabled={blocked}
                    onClick={() => onOpenCategory?.(item)}
                  >
                    <span className="category-icon">
                      <CategoryIcon icon={item.icon} />
                    </span>
                    <strong>{item.name}</strong>
                    <ChevronRight size={20} aria-hidden="true" />
                  </button>
                  {item.scope !== "partner" && (
                    <div className="record-actions">
                      <button
                        className="icon-button"
                        aria-label={`${t.edit}: ${item.name}`}
                        disabled={blocked}
                        aria-haspopup="dialog"
                        onClick={() => {
                          setFault("");
                          setCategoryEditor(item);
                        }}
                      >
                        <PencilLine size={20} aria-hidden="true" />
                      </button>
                      <button
                        className="icon-button danger"
                        aria-label={`${t.remove}: ${item.name}`}
                        disabled={blocked}
                        onClick={() => {
                          if (
                            window.confirm(
                              `${t.confirmDeleteCategory}\n${item.name}`,
                            )
                          )
                            void mutate({
                              resource: "income-categories",
                              method: "DELETE",
                              id: item.id,
                              version: item.version,
                            });
                        }}
                      >
                        <Trash2 size={20} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </section>
        </div>
      ) : (
        page && (
          <>
            {!reportsView && (
              <section className="hero">
                <div className="hero-head">
                  <h2>
                    {selectedCategory ? selectedCategory.name : t.incomeTotal}
                  </h2>
                </div>
                {(page.totals?.length ? page.totals : [page]).map((total) => (
                  <p
                    key={total.currency}
                    className="hero-total"
                    data-tone="income"
                  >
                    <Money
                      amount={"amount" in total ? total.amount : total.total}
                      currency={total.currency}
                      lang={lang}
                    />
                  </p>
                ))}
              </section>
            )}
            <div className="toolbar">
              {!reportsView &&
                (!categoryId ||
                  selectedCategory?.scope === "mine" ||
                  selectedCategory?.scope === "shared") && (
                  <button
                    className="button primary"
                    disabled={blocked || !writableCategories.length}
                    onClick={() => setEditor("new")}
                  >
                    <Plus aria-hidden="true" />
                    {t.addIncome}
                  </button>
                )}
              <div className="chips">
                <button
                  type="button"
                  className="chip"
                  aria-pressed={reportsView}
                  onClick={() => {
                    sequence.current += 1;
                    setReport(undefined);
                    setLoading(true);
                    setFault("");
                    setNotice("");
                    setReportsView(!reportsView);
                  }}
                >
                  {reportsView ? (
                    <ChevronLeft aria-hidden="true" />
                  ) : (
                    <ChartPie aria-hidden="true" />
                  )}
                  {reportsView ? t.incomes : t.reports}
                </button>
              </div>
            </div>
            {!reportsView && !categoryId && !writableCategories.length && (
              <div className="notice-panel">
                <p>{t.incomeCategoryHint}</p>
                {onManageCategories && (
                  <button
                    className="button secondary"
                    onClick={onManageCategories}
                  >
                    <Plus aria-hidden="true" />
                    {t.createCategory}
                  </button>
                )}
              </div>
            )}
            <details className="filter-panel">
              <summary>
                <SlidersHorizontal aria-hidden="true" />
                {t.filters}
                {filterCount > 0 && (
                  <span className="filter-count">{filterCount}</span>
                )}
                <ChevronDown className="filter-chevron" aria-hidden="true" />
              </summary>
              <div className="filters">
                <label>
                  {t.from}
                  <input
                    type="date"
                    {...dateBounds}
                    value={filters.from}
                    onChange={(event) =>
                      changeFilters({
                        ...filters,
                        from: event.target.value,
                        page: 0,
                      })
                    }
                  />
                </label>
                <label>
                  {t.to}
                  <input
                    type="date"
                    {...dateBounds}
                    value={filters.to}
                    onChange={(event) =>
                      changeFilters({
                        ...filters,
                        to: event.target.value,
                        page: 0,
                      })
                    }
                  />
                </label>
              </div>
            </details>
            {reportsView ? (
              !loading && report?.query === reportQuery ? (
                <CategoryReport
                  report={report.value}
                  categories={items}
                  lang={lang}
                  t={t}
                  totalLabel={t.incomeTotal}
                  emptyBody={t.incomeReportHint}
                />
              ) : (
                !loading && (
                  <button
                    className="button secondary"
                    onClick={() => void refresh()}
                  >
                    {t.retry}
                  </button>
                )
              )
            ) : (
              <>
                {!page.items.length ? (
                  <div className="empty">
                    <h3>
                      {categoryId ? t.emptyCategoryIncomes : t.emptyIncomes}
                    </h3>
                    <p>{t.incomeHint}</p>
                  </div>
                ) : (
                  <DayList
                    rows={page.items.map((income) => {
                      const category = items.find(
                        (item) => item.id === income.categoryId,
                      );
                      return {
                        id: income.id,
                        date: income.date,
                        title: income.description,
                        meta: (
                          <>
                            {category?.name ?? t.category}
                            {(connected || income.isPartner) && (
                              <span
                                className="owner"
                                data-partner={income.isPartner || undefined}
                              >
                                {income.isPartner
                                  ? sharing.partner
                                  : sharing.mine}
                              </span>
                            )}
                          </>
                        ),
                        amount: income.amount,
                        currency: income.currency,
                        sign: "+",
                        tone: "income",
                        tile: <CategoryIcon icon={category?.icon} />,
                        openLabel: `${t.edit}: ${income.description}`,
                        onOpen: income.isPartner
                          ? undefined
                          : () => setEditor(income),
                      };
                    })}
                    today={profile.today}
                    lang={lang}
                    t={t}
                    busy={blocked}
                  />
                )}
                {(filters.page > 0 || page.hasMore) && (
                  <div className="pagination">
                    <button
                      className="button secondary"
                      disabled={loading || !filters.page}
                      onClick={() =>
                        changeFilters({ ...filters, page: filters.page - 1 })
                      }
                    >
                      {t.previous}
                    </button>
                    <span>
                      {t.page} {filters.page + 1}
                    </span>
                    <button
                      className="button secondary"
                      disabled={loading || !page.hasMore}
                      onClick={() =>
                        changeFilters({ ...filters, page: filters.page + 1 })
                      }
                    >
                      {t.next}
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )
      )}
      {categoriesView && categoryEditor && (
        <CategoryEditor
          initialName={
            categoryEditor === "new" ? undefined : categoryEditor.name
          }
          initialIcon={
            categoryEditor === "new"
              ? undefined
              : (categoryEditor.icon ?? undefined)
          }
          lang={lang}
          t={t}
          busy={busy}
          blocked={blocked}
          error={pending ? t.incomeUnknown : fault}
          onClose={closeCategoryEditor}
          onRetry={pending ? () => void mutate(pending) : undefined}
          onSave={(name, icon) =>
            void mutate({
              resource: "income-categories",
              method: categoryEditor === "new" ? "POST" : "PUT",
              id: categoryEditor === "new" ? undefined : categoryEditor.id,
              body: {
                requestId:
                  categoryEditor === "new"
                    ? crypto.randomUUID()
                    : categoryEditor.id,
                name,
                icon,
                ...(categoryEditor === "new" && sharedConnection
                  ? { connectionId: sharedConnection }
                  : {}),
                version: categoryEditor === "new" ? 0 : categoryEditor.version,
              },
            })
          }
        />
      )}
      {editor && (
        <IncomeEditor
          key={typeof editor === "string" ? editor : editor.id}
          income={editor === "new" ? undefined : editor}
          profile={profile}
          categories={writableCategories}
          initialCategoryId={selectedCategory?.id}
          t={t}
          busy={blocked}
          error={pending ? t.incomeUnknown : fault}
          onClose={() => setEditor(undefined)}
          onDelete={
            editor === "new"
              ? undefined
              : () => {
                  if (
                    window.confirm(
                      `${t.confirmDeleteIncome}\n${editor.description}`,
                    )
                  )
                    void mutate({
                      resource: "incomes",
                      id: editor.id,
                      method: "DELETE",
                      version: editor.version,
                    });
                }
          }
          onRetry={pending ? () => void mutate(pending) : undefined}
          onSave={(body) =>
            void mutate({
              resource: "incomes",
              method: editor === "new" ? "POST" : "PUT",
              id: editor === "new" ? undefined : editor.id,
              body,
            })
          }
        />
      )}
    </div>
  );
}

function IncomeEditor({
  income,
  profile,
  categories,
  initialCategoryId,
  t,
  busy,
  error,
  onClose,
  onSave,
  onRetry,
  onDelete,
}: {
  income?: Income;
  profile: Profile;
  categories: Item[];
  initialCategoryId?: string;
  t: Copy;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSave: (body: NonNullable<Pending["body"]>) => void;
  onRetry?: () => void;
  onDelete?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [amount, setAmount] = useState(income?.amount ?? "");
  const [description, setDescription] = useState(income?.description ?? "");
  const [categoryId, setCategoryId] = useState(
    income?.categoryId ?? initialCategoryId ?? "",
  );
  const [date, setDate] = useState(income?.date ?? profile.today);
  const close = useSheetExit(ref, onClose);
  useEffect(() => {
    const trigger = document.activeElement;
    ref.current?.showModal();
    ref.current?.querySelector("input")?.focus();
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="editor-dialog"
      aria-labelledby="income-editor-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy)
            onSave({
              requestId: income?.id ?? crypto.randomUUID(),
              amount,
              description,
              categoryId,
              date,
              version: income?.version ?? 0,
            });
        }}
      >
        <div className="dialog-top">
          <h2 id="income-editor-title">
            {income ? t.editIncome : t.addIncome}
          </h2>
          <div className="dialog-top-actions">
            {onDelete && (
              <button
                type="button"
                className="icon-button danger"
                aria-label={t.remove}
                title={t.remove}
                disabled={busy}
                onClick={onDelete}
              >
                <Trash2 aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="icon-button"
              disabled={busy}
              aria-label={t.close}
              onClick={close}
            >
              <X aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="editor-fields">
          <label>
            {t.amount} · {profile.currency}
            <input
              autoFocus
              inputMode="decimal"
              required
              value={amount}
              disabled={busy}
              onChange={(event) =>
                setAmount(event.target.value.replace(",", "."))
              }
            />
          </label>
          <label>
            {t.category}
            <select
              required
              value={categoryId}
              disabled={busy}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              <option value="">{t.choose}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                  {category.scope === "shared" ? ` · ${t.sharedCategory}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t.description}
            <input
              required
              maxLength={500}
              value={description}
              disabled={busy}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <label>
            {t.date}
            <input
              required
              type="date"
              value={date}
              disabled={busy}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </div>
        <div className="dialog-actions">
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={close}
          >
            {t.cancel}
          </button>
          {onRetry ? (
            <button type="button" className="button primary" onClick={onRetry}>
              {t.retry}
            </button>
          ) : (
            <button className="button primary" disabled={busy}>
              {t.save}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
