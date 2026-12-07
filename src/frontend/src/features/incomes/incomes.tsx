"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  SlidersHorizontal,
  ChevronRight,
  PencilLine,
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
import { records, type Copy, type Language } from "@/lib/i18n";
import { useSheetExit } from "@/lib/use-sheet-exit";
import { useModalDialog } from "@/lib/use-modal-dialog";
import Money from "@/components/money";
import BackButton from "@/components/back-button";
import AddButton from "@/components/add-button";
import { RibbonButton, ribbonSegments } from "@/components/ribbon";
import { CategoryIcon } from "@/features/categories/category-icon";
import CategoryEditor from "@/features/categories/category-editor";
import { EntryCategory, EntryDate } from "@/features/finance/entry-fields";
import { formatEntryDescription } from "@/features/finance/entry-description";
import {
  incomeScopes,
  sharingCopy,
  type IncomeScope,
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
  connected,
  createCategory = false,
  onCreateCategoryDone,
  onOpenCategory,
  onManageCategories,
  onCashFlow,
  onBackToCategories,
}: {
  profile: Profile;
  lang: Language;
  t: Copy;
  /** Shows the income category list (Categories → Income) instead of records. */
  categoriesView: boolean;
  selectedCategory?: Item;
  categoryScope?: IncomeScope;
  connected: boolean;
  /** Set by the Categories header "+" button in income mode. */
  createCategory?: boolean;
  onCreateCategoryDone?: () => void;
  onOpenCategory?: (category: Item) => void;
  onManageCategories?: () => void;
  onBackToCategories?: () => void;
  /** Opens cash flow for the list's dates and owner. */
  onCashFlow?: (
    dates: { from: string; to: string },
    owner: IncomeScope,
  ) => void;
}) {
  const [catalog, setCatalog] = useState<Catalog>();
  const [page, setPage] = useState<z.infer<typeof incomePageSchema>>();
  const [incomeScope, setIncomeScope] = useState<IncomeScope>("mine");
  const [reportsView, setReportsView] = useState(false);
  const [report, setReport] = useState<{
    query: string;
    value: z.infer<typeof reportSchema> | null;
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
  const reportSummary = useRef<HTMLButtonElement>(null);
  const reportBack = useRef<HTMLButtonElement>(null);
  const moveReportFocus = useRef(false);
  const categoryId = openedCategory?.id ?? "";
  const sharing = sharingCopy[lang];
  const requestedScope = openedCategory
    ? openedCategory.scope === "partner"
      ? "partner"
      : "mine"
    : incomeScope;
  const scope = connected ? requestedScope : "mine";
  const reportParams = new URLSearchParams({ scope });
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
      categoriesView
        ? undefined
        : request(`/income-reports?${reportQuery}`, reportSchema).catch(
            () => null,
          ),
    ]);
    if (version === sequence.current) {
      setCatalog(nextCatalog);
      setPage(nextPage);
      setReport(
        nextReport === undefined
          ? undefined
          : { query: reportQuery, value: nextReport },
      );
    }
  }, [categoriesView, query, reportQuery]);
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
          : operation.method === "DELETE"
            ? t.categoryDeleted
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
  function removeCategory(item: Item) {
    void mutate({
      resource: "income-categories",
      method: "DELETE",
      id: item.id,
      version: item.version,
    });
  }
  const blocked = busy || !!pending;
  const items = catalog?.categories ?? [];
  const visibleCategories = items.filter(
    (item) => item.scope === categoryScope,
  );
  const selectedCategory = items.find((item) => item.id === categoryId);
  const writableCategories = items.filter(
    (item) => item.scope === "mine" && !item.archived,
  );
  const filterCount = [filters.from, filters.to].filter(Boolean).length;
  const currentReport =
    report?.query === reportQuery ? report.value : undefined;
  useEffect(() => {
    if (!moveReportFocus.current) return;
    const target = reportsView ? reportBack.current : reportSummary.current;
    if (!target) return;
    target.focus({ preventScroll: true });
    if (reportsView) window.scrollTo({ top: 0, behavior: "instant" });
    moveReportFocus.current = false;
  }, [reportsView, loading, currentReport]);
  const totals = currentReport?.totals ?? page?.totals;
  const summaryTotals = totals?.length
    ? totals
    : [
        {
          amount: totals ? "0" : (page?.total ?? "0"),
          currency: page?.currency ?? profile.currency,
          count: totals ? 0 : undefined,
        },
      ];
  function showReport(next: boolean) {
    moveReportFocus.current = true;
    setNotice("");
    setReportsView(next);
  }
  function changeFilters(next: typeof filters) {
    sequence.current += 1;
    setReport(undefined);
    setLoading(true);
    setFault("");
    setFilters(next);
  }

  return (
    <div className="income-workspace">
      {!categoriesView && (
        <header className="page-heading">
          {reportsView ? (
            <BackButton ref={reportBack} onClick={() => showReport(false)}>
              {t.incomes}
            </BackButton>
          ) : onBackToCategories ? (
            <BackButton onClick={onBackToCategories}>{t.categories}</BackButton>
          ) : null}
          <h1>{reportsView ? t.incomeReports : t.incomes}</h1>
        </header>
      )}
      {connected && !categoriesView && !openedCategory && (
        <div
          className="expense-scope"
          role="group"
          aria-label={sharing.incomeScope}
        >
          {incomeScopes.map((owner) => (
            <button
              key={owner}
              type="button"
              aria-pressed={scope === owner}
              onClick={() => {
                if (scope === owner) return;
                setPage(undefined);
                setNotice("");
                setIncomeScope(owner);
                changeFilters({ ...filters, page: 0 });
              }}
            >
              {sharing[owner]}
            </button>
          ))}
        </div>
      )}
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
      {loading && (!catalog || !categoriesView) && (
        <div className="list-skeleton" role="status">
          <span className="sr-only">{t.loading}</span>
          <span className="skeleton" />
          <span className="skeleton" />
        </div>
      )}
      {!catalog || (!categoriesView && !page) ? (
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
                        title={t.removeCategoryWithRecords}
                        onClick={() => removeCategory(item)}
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
            {!reportsView &&
              !loading &&
              summaryTotals.map((total, index) => (
                <section className="hero" key={total.currency}>
                  <div className="hero-head">
                    <h2>{selectedCategory?.name ?? t.incomeTotal}</h2>
                    {total.count !== undefined && (
                      <span className="hero-count">
                        {records(total.count, lang)}
                      </span>
                    )}
                  </div>
                  <div className="income-summary">
                    {currentReport ? (
                      <RibbonButton
                        ref={index === 0 ? reportSummary : undefined}
                        segments={ribbonSegments(
                          currentReport.categories,
                          total,
                          items,
                          t,
                        )}
                        label={t.incomeReports}
                        onOpen={() => showReport(true)}
                      >
                        <span className="hero-total" data-tone="income">
                          <Money
                            amount={total.amount}
                            currency={total.currency}
                            lang={lang}
                          />
                        </span>
                      </RibbonButton>
                    ) : (
                      <p className="hero-total" data-tone="income">
                        <Money
                          amount={total.amount}
                          currency={total.currency}
                          lang={lang}
                        />
                      </p>
                    )}
                    {index === 0 &&
                      scope === "mine" &&
                      (!categoryId || selectedCategory?.scope === "mine") && (
                        <AddButton
                          className="button primary income-add"
                          label={t.addIncome}
                          aria-haspopup="dialog"
                          disabled={blocked || !writableCategories.length}
                          onClick={() => setEditor("new")}
                        />
                      )}
                  </div>
                </section>
              ))}
            {!reportsView &&
              scope === "mine" &&
              !categoryId &&
              !writableCategories.length && (
                <div className="notice-panel">
                  <p>{t.incomeCategoryHint}</p>
                  {onManageCategories && (
                    <AddButton
                      label={t.createCategory}
                      onClick={onManageCategories}
                    />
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
                {(["from", "to"] as const).map((field) => (
                  <EntryDate
                    key={field}
                    today={profile.today}
                    lang={lang}
                    label={t[field]}
                    placeholder={t.all}
                    value={filters[field]}
                    optional
                    onChange={(date) =>
                      changeFilters({ ...filters, [field]: date, page: 0 })
                    }
                  />
                ))}
              </div>
            </details>
            {!loading && currentReport === null && (
              <div className="notice-panel">
                <p role="alert">{t.incomeReportError}</p>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => void refresh()}
                >
                  {t.retry}
                </button>
              </div>
            )}
            {reportsView && !loading && currentReport && (
              <CategoryReport
                kind="incomes"
                report={currentReport}
                categories={items}
                lang={lang}
                t={t}
                totalLabel={t.incomeTotal}
                emptyBody={
                  scope === "partner" ? t.reportEmptyBody : t.incomeReportHint
                }
                onCashFlow={
                  onCashFlow && !categoryId
                    ? () =>
                        onCashFlow(
                          { from: filters.from, to: filters.to },
                          scope,
                        )
                    : undefined
                }
              />
            )}
            {!reportsView && (
              <>
                {!page.items.length ? (
                  <div className="empty">
                    <h3>
                      {categoryId ? t.emptyCategoryIncomes : t.emptyIncomes}
                    </h3>
                    {scope === "mine" && <p>{t.incomeHint}</p>}
                  </div>
                ) : (
                  <DayList
                    rows={page.items.map((income) => {
                      const category = items.find(
                        (item) => item.id === income.categoryId,
                      );
                      const description = formatEntryDescription(
                        income.description,
                      );
                      return {
                        id: income.id,
                        date: income.date,
                        title: description,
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
                        openLabel: `${t.edit}: ${description}`,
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
          onDelete={
            categoryEditor === "new"
              ? undefined
              : () => removeCategory(categoryEditor)
          }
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
          lang={lang}
          initialCategoryId={selectedCategory?.id}
          t={t}
          busy={blocked}
          error={pending ? t.incomeUnknown : fault}
          onClose={() => setEditor(undefined)}
          onDelete={
            editor === "new"
              ? undefined
              : () =>
                  void mutate({
                    resource: "incomes",
                    id: editor.id,
                    method: "DELETE",
                    version: editor.version,
                  })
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
  lang,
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
  lang: Language;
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
  const categoryValid = categories.some((item) => item.id === categoryId);
  const dateValid =
    !!date &&
    (date === income?.date || date.slice(0, 7) === profile.today.slice(0, 7));
  const close = useSheetExit(ref, onClose);
  useModalDialog(ref);
  return (
    <dialog
      ref={ref}
      className="modal-dialog editor-dialog"
      aria-labelledby="income-editor-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && categoryValid && dateValid)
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
        <div className="editor-fields" data-modal-scroll>
          <label>
            {t.amount} · {profile.currency}
            <input
              data-modal-focus
              inputMode="decimal"
              required
              value={amount}
              disabled={busy}
              onChange={(event) =>
                setAmount(event.target.value.replace(",", "."))
              }
            />
          </label>
          <EntryCategory
            categories={categories}
            value={categoryId}
            disabled={busy}
            lang={lang}
            t={t}
            onChange={setCategoryId}
          />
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
          <EntryDate
            today={profile.today}
            original={income?.date}
            value={date}
            disabled={busy}
            lang={lang}
            label={t.date}
            placeholder={t.choose}
            onChange={setDate}
          />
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
            <button
              className="button primary"
              disabled={busy || !categoryValid || !dateValid}
            >
              {t.save}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
