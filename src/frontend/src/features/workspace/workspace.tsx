"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChartPie,
  TrendingUp,
  House,
  PencilLine,
  ReceiptText,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Leaf,
  LoaderCircle,
  LogOut,
  Mic,
  Plus,
  PiggyBank,
  RefreshCw,
  Settings2,
  Square,
  Tags,
  Trash2,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { z } from "zod";
import {
  ApiError,
  authenticate,
  draftSchema,
  expenseSchema,
  itemSchema,
  nothing,
  profileSchema,
  request,
  type Catalog,
  type Draft,
  type Expense,
  type ExpenseInput,
  type Item,
  type Profile,
} from "@/lib/api";
import {
  categoryName,
  dictionaries,
  language,
  records,
  type Copy,
  type Language,
} from "@/lib/i18n";
import Money from "@/components/money";
import { telegram } from "@/lib/telegram";
import { applyTheme } from "@/lib/theme";
import {
  CategoryIcon,
  categoryIconId,
} from "@/features/categories/category-icon";
import IconPicker from "@/features/categories/icon-picker";
import CategoryLimit from "@/features/categories/category-limit";
import Savings from "@/features/savings/savings";
import Incomes from "@/features/incomes/incomes";
import CategoryReport from "@/features/reports/category-report";
import { expenseViewSchema } from "@/features/expense-sharing/api";
import {
  sharingCopy,
  type ExpenseScope,
} from "@/features/expense-sharing/copy";
import SharingSettings from "@/features/expense-sharing/sharing-settings";
import InstallWebApp from "@/features/web-app/install";
import WebAppSignIn from "@/features/web-app/sign-in";

type Tab =
  | "overview"
  | "expenses"
  | "reports"
  | "incomes"
  | "incomeCategories"
  | "categories"
  | "settings"
  | "savings";
type Editor =
  | { kind: "draft"; value: Draft }
  | { kind: "expense"; value: Expense };
type Data = z.infer<typeof expenseViewSchema> & { key: string };
const expenseScopes = ["both", "mine", "partner"] as const;
const currencies = ["UAH", "USD", "EUR", "GBP", "PLN", "JPY"];
const nav = [
  { key: "overview", Icon: House },
  { key: "expenses", Icon: ReceiptText },
  { key: "incomes", Icon: TrendingUp },
  { key: "categories", Icon: Tags },
  { key: "settings", Icon: Settings2 },
] as const;
function errorText(error: unknown, t: Copy) {
  if (!(error instanceof ApiError)) return t.connection;
  if (error.code === "unknown") return t.unknown;
  if (error.code === "telegram_required") return t.telegramLaunch;
  if (error.status === 401) return t.signInBody;
  if (error.status === 429) return t.rateLimit;
  if (error.code === "draft_expired") return t.expired;
  if (error.code === "category_in_use") return t.categoryInUse;
  if (error.status === 409) return t.conflict;
  if (error.code === "ai_consent_required") return t.consentNeeded;
  return error.status >= 500 ? t.connection : t.invalid;
}
export default function Workspace() {
  const [profile, setProfile] = useState<Profile>();
  const [data, setData] = useState<Data>();
  const [booting, setBooting] = useState(true);
  const [inTelegram, setInTelegram] = useState(false);
  const [botName, setBotName] = useState("");
  const [tab, setTab] = useState<Tab>("overview");
  const [expenseScope, setExpenseScope] = useState<ExpenseScope>("both");
  const [sharingRevision, setSharingRevision] = useState(0);
  const [incomeRefresh, setIncomeRefresh] = useState(0);
  const [notice, setNotice] = useState("");
  const [fault, setFault] = useState("");
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [editor, setEditor] = useState<Editor>();
  const [pending, setPending] = useState<{
    requestId: string;
    text: string;
    mode: "manual" | "ai";
  }>();
  const [recoverId, setRecoverId] = useState("");
  const [filters, setFilters] = useState({
    from: "",
    to: "",
    categoryId: "",
    page: 0,
  });
  const [recording, setRecording] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const voiceTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const lang = language(profile?.language ?? "uk");
  const t = dictionaries[lang];
  const sharing = sharingCopy[lang];
  const inputMode = pending?.mode ?? profile?.inputMode ?? "ai";
  const month = profile?.today?.slice(0, 7);
  const viewQuery = new URLSearchParams({
    scope: tab === "categories" ? "both" : expenseScope,
  });
  if (tab === "overview") {
    if (month) viewQuery.set("reportFrom", `${month}-01`);
  } else if (tab === "expenses" || tab === "reports") {
    if (filters.from) viewQuery.set("from", filters.from);
    if (filters.to) viewQuery.set("to", filters.to);
    if (filters.categoryId) viewQuery.set("categoryId", filters.categoryId);
    if (tab === "expenses" && filters.page)
      viewQuery.set("page", String(filters.page));
  }
  const expenseQuery = viewQuery.toString();
  const dataKey = `${sharingRevision}|${expenseQuery}`;
  const loadVersion = useRef(0);
  const lastConnection = useRef<string | null>(null);
  const connectionChanged = useCallback(() => {
    loadVersion.current += 1;
    setExpenseScope("both");
    setFilters((value) => ({ ...value, categoryId: "", page: 0 }));
    setSharingRevision((value) => value + 1);
  }, []);
  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    try {
      const next = await request(
        `/expense-view?${expenseQuery}`,
        expenseViewSchema,
      );
      if (version !== loadVersion.current) return;
      const previous = lastConnection.current;
      lastConnection.current = next.connectionId;
      if (previous && previous !== next.connectionId) connectionChanged();
      setData({ ...next, key: dataKey });
    } catch (error) {
      if (version !== loadVersion.current) return;
      if (!inTelegram && error instanceof ApiError && error.status === 401) {
        setProfile(undefined);
        setEditor(undefined);
        setData(undefined);
        return;
      }
      setData((value) =>
        value?.connectionId
          ? {
              key: "",
              connectionId: null,
              catalog: {
                categories: value.catalog.categories.filter(
                  (item) => !item.isPartner,
                ),
              },
              page: { ...value.page, items: [] },
              report: { totals: [], categories: [] },
            }
          : value,
      );
      throw error;
    }
  }, [connectionChanged, dataKey, expenseQuery, inTelegram]);
  useEffect(() => {
    authenticate()
      .then((value) => {
        setInTelegram(!!telegram()?.initData);
        setProfile(value);
        setRecoverId(sessionStorage.getItem("lime-draft") ?? "");
      })
      .catch((error) => {
        setInTelegram(!!telegram()?.initData);
        if (!(error instanceof ApiError && error.code === "telegram_required"))
          setFault(errorText(error, dictionaries.uk));
      })
      .finally(() => setBooting(false));
    request("/config", z.object({ botUsername: z.string() }))
      .then((v) => setBotName(v.botUsername))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!profile) return;
    applyTheme(profile.theme ?? "auto");
    document.documentElement.lang = lang;
    const update = () => applyTheme(profile.theme ?? "auto");
    const media = matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", update);
    telegram()?.onEvent("themeChanged", update);
    return () => {
      media.removeEventListener("change", update);
      telegram()?.offEvent("themeChanged", update);
    };
  }, [profile, lang, tab]);
  useEffect(() => {
    if (!profile) return;
    let active = true;
    const refresh = () =>
      load().catch((error) => {
        if (active) setFault(errorText(error, t));
      });
    const focus = () => {
      void refresh();
      request("/profile", profileSchema)
        .then((value) => {
          if (active) setProfile(value);
        })
        .catch((error) => {
          if (active) setFault(errorText(error, t));
        });
    };
    const refreshVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    void refresh();
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", refreshVisible);
    const shareTimer = window.setInterval(refreshVisible, 30_000);
    return () => {
      active = false;
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", refreshVisible);
      window.clearInterval(shareTimer);
    };
  }, [profile, load, t]);
  useEffect(
    () => () => {
      clearTimeout(voiceTimeout.current);
      if (recorder.current?.state === "recording") recorder.current.stop();
      recorder.current?.stream.getTracks().forEach((track) => track.stop());
    },
    [],
  );
  useEffect(() => {
    const app = telegram();
    const back =
      app?.initData && app.isVersionAtLeast("6.1") ? app.BackButton : undefined;
    if (!back) return;
    const goBack = () =>
      setTab(
        tab === "incomeCategories"
          ? "incomes"
          : tab === "expenses" && filters.categoryId
            ? "categories"
            : "overview",
      );
    if (tab !== "overview" && !editor) {
      back.show();
      back.onClick(goBack);
    } else back.hide();
    return () => {
      back.offClick(goBack);
      back.hide();
    };
  }, [tab, editor, filters.categoryId]);
  async function action(fn: () => Promise<void>) {
    setFault("");
    setNotice("");
    setBusy(true);
    try {
      await fn();
    } catch (error) {
      setFault(errorText(error, t));
    } finally {
      setBusy(false);
    }
  }
  function openCategoryExpenses(categoryId: string) {
    loadVersion.current += 1;
    setExpenseScope("both");
    setFault("");
    setNotice("");
    setFilters({ from: "", to: "", categoryId, page: 0 });
    setTab("expenses");
  }
  function showDraft(draft: Draft) {
    if (draft.status === "saved") {
      setNotice(t.saved);
      sessionStorage.removeItem("lime-draft");
      setRecoverId("");
      return;
    }
    if (draft.status === "cancelled") {
      sessionStorage.removeItem("lime-draft");
      setRecoverId("");
      return;
    }
    sessionStorage.setItem("lime-draft", draft.id);
    setRecoverId(draft.id);
    setEditor({ kind: "draft", value: draft });
  }
  async function createDraft() {
    const mode: "manual" | "ai" = inputMode === "manual" ? "manual" : "ai";
    const input = pending ?? {
      requestId: crypto.randomUUID(),
      text: inputMode === "manual" ? "" : text,
      mode,
    };
    setPending(input);
    await action(async () => {
      showDraft(await request("/drafts", draftSchema, "POST", input));
      setPending(undefined);
      setText("");
    });
  }
  async function record() {
    if (recording) {
      recorder.current?.stop();
      return;
    }
    if (!profile?.aiConsent) {
      setFault(t.consentNeeded);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const media = new MediaRecorder(stream);
      recorder.current = media;
      const chunks: BlobPart[] = [];
      media.ondataavailable = (event) => chunks.push(event.data);
      media.onstop = () => {
        clearTimeout(voiceTimeout.current);
        stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        const form = new FormData();
        form.set("requestId", crypto.randomUUID());
        form.set(
          "audio",
          new Blob(chunks, { type: media.mimeType }),
          "voice.webm",
        );
        void action(async () =>
          showDraft(await request("/drafts/audio", draftSchema, "POST", form)),
        );
      };
      media.start();
      setRecording(true);
      voiceTimeout.current = setTimeout(() => media.stop(), 120000);
    } catch {
      setFault(t.micError);
    }
  }
  async function saveEditor(input: ExpenseInput) {
    if (!editor) return;
    await action(async () => {
      await request(
        editor.kind === "draft"
          ? `/drafts/${editor.value.id}/confirm`
          : `/expenses/${editor.value.id}`,
        expenseSchema,
        editor.kind === "draft" ? "POST" : "PUT",
        input,
      );
      if (editor.kind === "draft") {
        sessionStorage.removeItem("lime-draft");
        setRecoverId("");
      }
      setEditor(undefined);
      setNotice(t.saved);
      await load();
    });
  }
  async function cancelEditor() {
    if (!editor) return;
    if (editor.kind === "expense") {
      setEditor(undefined);
      return;
    }
    await action(async () => {
      await request(`/drafts/${editor.value.id}/cancel`, draftSchema, "POST", {
        version: editor.value.version,
      });
      sessionStorage.removeItem("lime-draft");
      setRecoverId("");
      setEditor(undefined);
    });
  }
  async function deleteExpense(expense: Expense) {
    if (!window.confirm(`${t.confirmDelete}\n${expense.description}`)) return;
    await action(async () => {
      await request(
        `/expenses/${expense.id}?version=${expense.version}`,
        nothing,
        "DELETE",
      );
      setNotice(t.deleted);
      await load();
    });
  }
  if (!profile)
    return (
      <main className="auth-page">
        <div className="auth-orbit">
          <Leaf size={48} />
        </div>
        <h1>{booting ? t.loading : t.signInTitle}</h1>
        {inTelegram && <p>{t.signInBody}</p>}
        {!booting && (
          <>
            {!inTelegram && <WebAppSignIn lang={lang} />}
            <a
              className={`button ${inTelegram ? "primary" : "secondary"}`}
              href={
                botName
                  ? `https://t.me/${encodeURIComponent(botName)}?start=app`
                  : "https://t.me/"
              }
            >
              {t.openTelegram}
              <ArrowUpRight size={18} />
            </a>
            <button className="quiet" onClick={() => location.reload()}>
              {t.retry}
            </button>
          </>
        )}
        {fault && !booting && (
          <p role="alert" className="error">
            {fault}
          </p>
        )}
      </main>
    );
  const ownCategories = data?.catalog.categories.filter(
    (item) => !item.isPartner,
  );
  const recordsCurrent = data?.key === dataKey;
  const connected = !!data?.connectionId;
  const filterCategories = data?.catalog.categories.filter(
    (item) =>
      !connected ||
      expenseScope === "both" ||
      !!item.isPartner === (expenseScope === "partner"),
  );
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          className="brand"
          href="#"
          aria-label="Lime"
          onClick={() => setTab("overview")}
        >
          <span className="brand-mark">
            <Leaf aria-hidden="true" />
          </span>
          Lime
        </a>
        <nav aria-label={t.brand}>
          {nav.map(({ key, Icon }) => {
            const active =
              tab === key ||
              (key === "overview" &&
                (tab === "reports" || tab === "savings")) ||
              (key === "incomes" && tab === "incomeCategories");
            return (
              <button
                key={key}
                aria-current={active ? "page" : undefined}
                className={active ? "selected" : ""}
                data-desktop-only={key === "expenses"}
                onClick={() => {
                  setFault("");
                  setTab(key);
                }}
              >
                <Icon aria-hidden="true" />
                <span>{key === "settings" ? t.settingsNav : t[key]}</span>
              </button>
            );
          })}
        </nav>
      </aside>
      <main className="main-content">
        <header className="topbar">
          <span className="mobile-brand">
            <span className="brand-mark">
              <Leaf aria-hidden="true" />
            </span>
            Lime
          </span>
          <button
            className="icon-button"
            aria-label={t.refresh}
            disabled={busy}
            onClick={() =>
              void action(async () => {
                await load();
                setIncomeRefresh((value) => value + 1);
              })
            }
          >
            <RefreshCw className={busy ? "spin" : ""} aria-hidden="true" />
          </button>
        </header>
        {tab !== "overview" && (
          <section className="page-heading">
            <h1>{t[tab]}</h1>
            {(tab === "expenses" || tab === "categories") && (
              <button
                className="button primary"
                onClick={() => {
                  if (tab === "categories") {
                    document.getElementById(`${tab}-name`)?.focus();
                    return;
                  }
                  setTab("overview");
                  if (inputMode === "manual") {
                    void createDraft();
                    return;
                  }
                  requestAnimationFrame(() =>
                    document.getElementById("quick-add")?.focus(),
                  );
                }}
              >
                <Plus size={20} />
                {t.add}
              </button>
            )}
          </section>
        )}
        {(fault || notice) && (
          <div
            className={fault ? "feedback error" : "feedback success"}
            role={fault ? "alert" : "status"}
          >
            {fault || notice}
            <button
              className="icon-button"
              aria-label={t.close}
              onClick={() => {
                setFault("");
                setNotice("");
              }}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {!data && fault ? (
          <div className="empty">
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => void action(load)}
            >
              <RefreshCw size={20} aria-hidden="true" />
              {t.retry}
            </button>
          </div>
        ) : !data ? (
          <div className="workspace-skeleton" role="status">
            <span className="sr-only">{t.loading}</span>
            <div aria-hidden="true">
              <div className="skeleton skeleton-label" />
              <div className="skeleton skeleton-total" />
              <div className="skeleton skeleton-composer" />
              <div className="skeleton skeleton-label" />
              <div className="skeleton skeleton-row" />
              <div className="skeleton skeleton-row" />
            </div>
          </div>
        ) : (
          <div
            className="workspace-view"
            key={tab === "incomeCategories" ? "incomes" : tab}
          >
            {tab === "overview" && (
              <>
                <div className="overview-grid">
                  <section className="spending-card">
                    <div className="spending-heading">
                      <h1 className="card-kicker">{t.monthSpending}</h1>
                      {month && (
                        <time dateTime={month}>
                          {new Intl.DateTimeFormat(lang, {
                            month: "long",
                            year: "numeric",
                            timeZone: "UTC",
                          }).format(new Date(month + "-01T12:00:00Z"))}
                        </time>
                      )}
                    </div>
                    {recordsCurrent ? (
                      data.report.totals.length ? (
                        data.report.totals.map((total) => (
                          <div key={total.currency} className="spending-value">
                            <Money
                              amount={total.amount}
                              currency={total.currency}
                              lang={lang}
                            />
                          </div>
                        ))
                      ) : (
                        <div className="spending-value">
                          <Money
                            amount="0"
                            currency={profile.currency ?? "UAH"}
                            lang={lang}
                          />
                        </div>
                      )
                    ) : (
                      !fault && (
                        <p className="spending-count" role="status">
                          {t.loading}
                        </p>
                      )
                    )}
                    {recordsCurrent && (
                      <p className="spending-count">
                        {records(
                          data.report.totals.reduce(
                            (count, total) => count + total.count,
                            0,
                          ),
                          lang,
                        )}
                      </p>
                    )}
                  </section>
                  <div className="overview-actions">
                    <section className="quick-card">
                      {inputMode === "ai" && <h2>{t.quickAdd}</h2>}
                      {inputMode === "manual" ? (
                        <div className="manual-entry">
                          <button
                            id="quick-add"
                            className="button primary"
                            disabled={busy}
                            onClick={() => void createDraft()}
                          >
                            <Plus aria-hidden="true" />
                            {pending ? t.retry : t.quickAdd}
                          </button>
                        </div>
                      ) : (
                        <form
                          onSubmit={(event) => {
                            event.preventDefault();
                            void createDraft();
                          }}
                        >
                          <label className="sr-only" htmlFor="quick-add">
                            {t.description}
                          </label>
                          <textarea
                            id="quick-add"
                            maxLength={2000}
                            placeholder={t.placeholder}
                            value={text}
                            disabled={busy || !!pending}
                            onChange={(event) => setText(event.target.value)}
                          />
                          <div className="quick-actions">
                            <button
                              type="button"
                              className={`button secondary ${recording ? "recording" : ""}`}
                              disabled={busy}
                              aria-label={recording ? t.stop : t.voice}
                              onClick={() => void record()}
                            >
                              {recording ? (
                                <Square size={22} />
                              ) : (
                                <Mic size={22} strokeWidth={1.8} />
                              )}
                              <span>{recording ? t.stop : t.voiceShort}</span>
                            </button>
                            <button
                              className="button primary"
                              aria-label={pending ? t.retry : t.parse}
                              disabled={busy || (!text.trim() && !pending)}
                            >
                              <span>{pending ? t.retry : t.parse}</span>
                              {busy ? (
                                <LoaderCircle size={17} className="spin" />
                              ) : (
                                <ChevronRight size={20} />
                              )}
                            </button>
                          </div>
                        </form>
                      )}
                      {(recording || busy) && (
                        <p className="hint" role="status">
                          {recording
                            ? t.recording
                            : inputMode === "manual"
                              ? t.loading
                              : t.processing}
                        </p>
                      )}
                      {recoverId && (
                        <button
                          className="recover"
                          onClick={() =>
                            void action(async () =>
                              showDraft(
                                await request(
                                  `/drafts/${recoverId}`,
                                  draftSchema,
                                ),
                              ),
                            )
                          }
                        >
                          {t.draftStored} · {t.recover}
                        </button>
                      )}
                    </section>
                    <div className="overview-links">
                      <button
                        className="section-link"
                        onClick={() => setTab("reports")}
                      >
                        <ChartPie size={24} aria-hidden="true" />
                        <span>{t.reports}</span>
                        <ChevronRight size={20} aria-hidden="true" />
                      </button>
                      <button
                        className="section-link"
                        onClick={() => setTab("savings")}
                      >
                        <PiggyBank size={24} aria-hidden="true" />
                        <span>{t.savings}</span>
                        <ChevronRight size={20} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
                <div className="section-heading">
                  <div>
                    <h2>{t.recent}</h2>
                  </div>
                  <button className="quiet" onClick={() => setTab("expenses")}>
                    {t.seeAll}
                    <ChevronRight size={20} />
                  </button>
                </div>
              </>
            )}
            {(tab === "incomes" || tab === "incomeCategories") && (
              <Incomes
                profile={profile}
                lang={lang}
                t={t}
                refreshVersion={incomeRefresh}
                categoriesView={tab === "incomeCategories"}
                onCategories={() => setTab("incomeCategories")}
                onIncomes={() => setTab("incomes")}
              />
            )}
            {tab === "savings" && (
              <Savings
                profile={profile}
                lang={lang}
                t={t}
                onHome={() => setTab("overview")}
              />
            )}
            {connected &&
              (tab === "overview" ||
                tab === "expenses" ||
                tab === "reports") && (
                <div
                  className="expense-scope"
                  role="group"
                  aria-label={sharing.scope}
                >
                  {expenseScopes.map((scope) => (
                    <button
                      key={scope}
                      type="button"
                      aria-pressed={expenseScope === scope}
                      onClick={() => {
                        if (expenseScope === scope) return;
                        setExpenseScope(scope);
                        setFilters((value) => ({
                          ...value,
                          categoryId: "",
                          page: 0,
                        }));
                      }}
                    >
                      {sharing[scope]}
                    </button>
                  ))}
                </div>
              )}
            {tab === "expenses" && filters.categoryId && recordsCurrent && (
              <div className="category-history-heading">
                <button className="quiet" onClick={() => setTab("categories")}>
                  <ChevronLeft size={20} aria-hidden="true" />
                  {t.categories}
                </button>
                <h2>
                  {categoryName(
                    data.catalog.categories.find(
                      (item) => item.id === filters.categoryId,
                    ) ?? { name: t.category },
                    t,
                  )}
                </h2>
              </div>
            )}
            {(tab === "expenses" || tab === "reports") && (
              <details className="filter-panel">
                <summary>
                  <SlidersHorizontal size={20} strokeWidth={1.8} />
                  {t.filters}
                  {[filters.from, filters.to, filters.categoryId].filter(
                    Boolean,
                  ).length > 0 && (
                    <span className="filter-count">
                      {
                        [filters.from, filters.to, filters.categoryId].filter(
                          Boolean,
                        ).length
                      }
                    </span>
                  )}
                  <ChevronDown
                    className="filter-chevron"
                    size={20}
                    aria-hidden="true"
                  />
                </summary>
                <div className="filters" aria-label={t.filters}>
                  <label>
                    {t.from}
                    <input
                      type="date"
                      value={filters.from}
                      onChange={(e) =>
                        setFilters({
                          ...filters,
                          from: e.target.value,
                          page: 0,
                        })
                      }
                    />
                  </label>
                  <label>
                    {t.to}
                    <input
                      type="date"
                      value={filters.to}
                      onChange={(e) =>
                        setFilters({ ...filters, to: e.target.value, page: 0 })
                      }
                    />
                  </label>
                  <label>
                    {t.category}
                    <select
                      value={filters.categoryId}
                      onChange={(e) =>
                        setFilters({
                          ...filters,
                          categoryId: e.target.value,
                          page: 0,
                        })
                      }
                    >
                      <option value="">{t.all}</option>
                      {recordsCurrent &&
                        filterCategories?.map((item) => (
                          <option key={item.id} value={item.id}>
                            {categoryName(item, t)}
                            {connected &&
                              expenseScope === "both" &&
                              ` (${item.isPartner ? sharing.partner : sharing.mine})`}
                          </option>
                        ))}
                    </select>
                  </label>
                </div>
              </details>
            )}
            {(tab === "overview" || tab === "expenses") && (
              <section
                className="expense-list"
                aria-busy={!recordsCurrent && !fault}
              >
                {!recordsCurrent ? (
                  fault ? null : (
                    <p className="loading" role="status">
                      {t.loading}
                    </p>
                  )
                ) : data.page.items.length ? (
                  <>
                    <div className="list-head">
                      <span>{t.description}</span>
                      <span>{t.category}</span>
                      <span>{t.date}</span>
                      <span>{t.amount}</span>
                      <span />
                    </div>
                    {data.page.items
                      .slice(0, tab === "overview" ? 5 : 20)
                      .map((expense) => {
                        const cat = data.catalog.categories.find(
                          (c) => c.id === expense.categoryId,
                        );
                        return (
                          <div
                            className="expense-row"
                            key={expense.id}
                            data-partner={expense.isPartner || undefined}
                          >
                            <div className="expense-description">
                              <span className="category-icon">
                                <CategoryIcon
                                  icon={cat?.icon}
                                  code={cat?.code}
                                />
                              </span>
                              <div>
                                <strong>{expense.description}</strong>
                                {connected && (
                                  <span
                                    className="expense-owner"
                                    data-partner={
                                      expense.isPartner || undefined
                                    }
                                  >
                                    {expense.isPartner
                                      ? sharing.partner
                                      : sharing.mine}
                                  </span>
                                )}
                                <small className="expense-meta">
                                  {cat ? categoryName(cat, t) : "—"}
                                  {" · "}
                                  {new Intl.DateTimeFormat(lang, {
                                    day: "numeric",
                                    month: "short",
                                  }).format(
                                    new Date(expense.date + "T12:00:00"),
                                  )}
                                </small>
                              </div>
                            </div>
                            <span className="category-tag">
                              {cat ? categoryName(cat, t) : "—"}
                            </span>
                            <time dateTime={expense.date}>
                              {new Intl.DateTimeFormat(lang, {
                                day: "numeric",
                                month: "short",
                              }).format(new Date(expense.date + "T12:00:00"))}
                            </time>
                            <strong className="expense-amount">
                              <Money
                                amount={expense.amount}
                                currency={expense.currency}
                                lang={lang}
                              />
                            </strong>
                            {!expense.isPartner && (
                              <div className="record-actions">
                                <button
                                  className="icon-button"
                                  aria-label={`${t.edit}: ${expense.description}`}
                                  title={t.edit}
                                  disabled={busy}
                                  onClick={() =>
                                    setEditor({
                                      kind: "expense",
                                      value: expense,
                                    })
                                  }
                                >
                                  <PencilLine
                                    size={20}
                                    strokeWidth={1.8}
                                    aria-hidden="true"
                                  />
                                </button>
                                <button
                                  className="icon-button danger"
                                  aria-label={`${t.remove}: ${expense.description}`}
                                  title={t.remove}
                                  disabled={busy}
                                  onClick={() => void deleteExpense(expense)}
                                >
                                  <Trash2
                                    size={20}
                                    strokeWidth={1.8}
                                    aria-hidden="true"
                                  />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                  </>
                ) : (
                  <Empty
                    title={
                      tab === "expenses" && filters.categoryId
                        ? t.emptyCategoryExpenses
                        : t.empty
                    }
                    body={t.emptyBody}
                  />
                )}
              </section>
            )}
            {tab === "expenses" && (
              <div className="pagination">
                <button
                  className="button secondary"
                  disabled={!recordsCurrent || !filters.page}
                  onClick={() =>
                    setFilters({ ...filters, page: filters.page - 1 })
                  }
                >
                  <ChevronLeft size={17} />
                  {t.previous}
                </button>
                <span>
                  {t.page} {filters.page + 1}
                </span>
                <button
                  className="button secondary"
                  disabled={!recordsCurrent || !data.page.hasMore}
                  onClick={() =>
                    setFilters({ ...filters, page: filters.page + 1 })
                  }
                >
                  {t.next}
                  <ChevronRight size={17} />
                </button>
              </div>
            )}
            {tab === "reports" && (
              <>
                <button
                  className="quiet section-back"
                  onClick={() => setTab("overview")}
                >
                  <ChevronLeft aria-hidden="true" />
                  {t.overview}
                </button>
                {recordsCurrent ? (
                  <CategoryReport
                    report={data.report}
                    categories={data.catalog.categories}
                    ownerLabels={
                      connected
                        ? { mine: sharing.mine, partner: sharing.partner }
                        : undefined
                    }
                    lang={lang}
                    t={t}
                    totalLabel={t.total}
                    emptyBody={t.reportEmptyBody}
                  />
                ) : (
                  !fault && (
                    <p className="loading" role="status">
                      {t.loading}
                    </p>
                  )
                )}
              </>
            )}
            {tab === "categories" && (
              <>
                <button
                  className="section-link"
                  onClick={() => setTab("incomeCategories")}
                >
                  <TrendingUp size={24} aria-hidden="true" />
                  <span>{t.incomeCategories}</span>
                  <ChevronRight size={20} aria-hidden="true" />
                </button>
                <h2 className="catalog-heading">{t.expenseCategories}</h2>
                <CatalogEditor
                  key={tab}
                  items={ownCategories ?? []}
                  defaultCurrency={profile.currency}
                  lang={lang}
                  t={t}
                  busy={busy}
                  onOpen={openCategoryExpenses}
                  perform={action}
                  reload={async () => {
                    await load();
                    setProfile(await request("/profile", profileSchema));
                  }}
                />
                {recordsCurrent && connected && (
                  <section
                    className="panel"
                    aria-labelledby="partner-categories"
                  >
                    <h2 id="partner-categories" className="catalog-heading">
                      {sharing.partnerCategories}
                    </h2>
                    {data.catalog.categories.some((item) => item.isPartner) ? (
                      data.catalog.categories
                        .filter((item) => item.isPartner)
                        .map((item) => (
                          <div className="catalog-item" key={item.id}>
                            <div className="catalog-name">
                              <span className="category-icon">
                                <CategoryIcon
                                  icon={item.icon}
                                  code={item.code}
                                />
                              </span>
                              <div>
                                <button
                                  type="button"
                                  className="category-open"
                                  onClick={() => openCategoryExpenses(item.id)}
                                >
                                  <strong>{categoryName(item, t)}</strong>
                                  <ChevronRight size={20} aria-hidden="true" />
                                </button>
                                {item.archived && <small>{t.archived}</small>}
                              </div>
                            </div>
                          </div>
                        ))
                    ) : (
                      <p className="hint">{t.emptyCategories}</p>
                    )}
                  </section>
                )}
              </>
            )}
            {tab === "settings" && (
              <>
                {inTelegram && (
                  <div className="panel web-app-setting">
                    <InstallWebApp lang={lang} />
                  </div>
                )}
                <SharingSettings
                  lang={lang}
                  t={t}
                  onConnectionChanged={connectionChanged}
                />
                <Preferences
                  key={profile.version}
                  profile={profile}
                  t={t}
                  busy={busy}
                  onSave={(value) =>
                    action(async () => {
                      setProfile(
                        await request("/profile", profileSchema, "PUT", value),
                      );
                      setNotice(dictionaries[language(value.language)].updated);
                    })
                  }
                  logout={() =>
                    void action(async () => {
                      await request("/auth/logout", nothing, "POST");
                      sessionStorage.removeItem("lime-draft");
                      sessionStorage.removeItem(
                        `lime-income-pending-${profile.id}`,
                      );
                      setProfile(undefined);
                      setFault(t.signedOut);
                    })
                  }
                />
              </>
            )}
          </div>
        )}
      </main>
      {editor && ownCategories && (
        <ExpenseEditor
          editor={editor}
          catalog={{ categories: ownCategories }}
          t={t}
          busy={busy}
          error={fault}
          onSave={saveEditor}
          onCancel={cancelEditor}
        />
      )}
    </div>
  );
}
function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <ReceiptText size={32} strokeWidth={1.8} />
      </span>
      <h2>{title}</h2>
      <p>{body}</p>
    </div>
  );
}
function ExpenseEditor({
  editor,
  catalog,
  t,
  busy,
  error,
  onSave,
  onCancel,
}: {
  editor: Editor;
  catalog: Catalog;
  t: Copy;
  busy: boolean;
  error: string;
  onSave: (input: ExpenseInput) => Promise<void>;
  onCancel: () => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState({
    amount: editor.value.amount ?? "",
    description: editor.value.description,
    date:
      editor.kind === "draft" &&
      editor.value.errorCode === "date_needs_clarification"
        ? ""
        : editor.value.date,
    currency: editor.value.currency,
    categoryId: editor.value.categoryId ?? "",
    version: editor.value.version,
  });
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="editor-dialog"
      aria-labelledby="expense-editor-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) void onCancel();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void onSave(value);
        }}
      >
        <div className="dialog-top">
          <h2 id="expense-editor-title">
            {editor.kind === "draft" ? t.draft : t.edit}
          </h2>
          <button
            type="button"
            className="icon-button"
            aria-label={t.close}
            disabled={busy}
            onClick={() => void onCancel()}
          >
            <X size={21} />
          </button>
        </div>
        <div className="editor-fields">
          {editor.kind === "draft" && editor.value.errorCode && (
            <p className="hint">
              {editor.value.errorCode === "date_needs_clarification"
                ? t.clarifyDate
                : editor.value.errorCode === "ai_consent_required"
                  ? t.consentNeeded
                  : editor.value.status === "failed"
                    ? t.aiError
                    : t.clarify}
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <label>
            {t.amount} · {value.currency}
            <input
              autoFocus
              required
              inputMode="decimal"
              pattern="[0-9]+([.,][0-9]{1,4})?"
              value={value.amount}
              onChange={(e) =>
                setValue({ ...value, amount: e.target.value.replace(",", ".") })
              }
            />
          </label>
          <label>
            {t.description}
            <input
              required
              maxLength={500}
              value={value.description}
              onChange={(e) =>
                setValue({ ...value, description: e.target.value })
              }
            />
          </label>
          <label>
            {t.category}
            <select
              required
              value={value.categoryId}
              onChange={(e) =>
                setValue({ ...value, categoryId: e.target.value })
              }
            >
              <option value="">{t.choose}</option>
              {catalog.categories
                .filter(
                  (item) => !item.archived || item.id === value.categoryId,
                )
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {categoryName(item, t)}
                  </option>
                ))}
            </select>
          </label>
          <label>
            {t.date}
            <input
              required
              type="date"
              value={value.date}
              onChange={(e) => setValue({ ...value, date: e.target.value })}
            />
          </label>
          {editor.kind === "draft" && editor.value.transcript && (
            <details>
              <summary>{t.transcript}</summary>
              <p>{editor.value.transcript}</p>
            </details>
          )}
        </div>
        <div className="dialog-actions">
          <button
            type="button"
            disabled={busy}
            className="button secondary"
            onClick={() => void onCancel()}
          >
            {t.cancel}
          </button>
          <button disabled={busy} className="button primary">
            {busy ? (
              <LoaderCircle className="spin" size={17} />
            ) : (
              <Check size={17} />
            )}
            {editor.kind === "draft" ? t.save : t.update}
          </button>
        </div>
      </form>
    </dialog>
  );
}
function CatalogEditor({
  items,
  defaultCurrency,
  lang,
  t,
  busy,
  onOpen,
  perform,
  reload,
}: {
  items: Item[];
  defaultCurrency: string;
  lang: Language;
  t: Copy;
  busy: boolean;
  onOpen: (categoryId: string) => void;
  perform: (fn: () => Promise<void>) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const [editing, setEditing] = useState<Item>();
  const [editName, setEditName] = useState("");
  const editInput = useRef<HTMLInputElement>(null);
  const editTriggerId = useRef<string | undefined>(undefined);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("tags");
  const [picker, setPicker] = useState<
    { kind: "form" } | { kind: "category"; item: Item }
  >();
  const editingId = editing?.id;
  useEffect(() => {
    if (editingId) {
      editInput.current?.focus();
      editInput.current?.select();
    }
  }, [editingId]);
  useEffect(() => {
    if (!editingId && !busy && editTriggerId.current) {
      document.getElementById(editTriggerId.current)?.focus();
      editTriggerId.current = undefined;
    }
  }, [editingId, busy]);
  async function submit() {
    await perform(async () => {
      await request("/categories", itemSchema, "POST", {
        name,
        icon,
        archived: false,
        version: 0,
      });
      setName("");
      setIcon("tags");
      await reload();
    });
  }
  async function rename() {
    if (!editing) return;
    await perform(async () => {
      await request(`/categories/${editing.id}`, itemSchema, "PUT", {
        ...editing,
        name: editName === categoryName(editing, t) ? editing.name : editName,
      });
      setEditing(undefined);
      await reload();
    });
  }
  return (
    <div className="catalog-layout">
      <section className="panel">
        {!items.length && <p className="empty">{t.emptyCategories}</p>}
        {items.map((item) => (
          <div className="catalog-item" key={item.id}>
            <form
              className="catalog-row"
              onSubmit={(event) => {
                event.preventDefault();
                if (editing?.id === item.id) void rename();
              }}
              onKeyDown={(event) => {
                if (
                  event.key === "Escape" &&
                  editing?.id === item.id &&
                  !busy
                ) {
                  event.preventDefault();
                  setEditing(undefined);
                }
              }}
            >
              <div className="catalog-name">
                <button
                  type="button"
                  className="category-icon category-icon-edit"
                  aria-label={`${t.chooseIcon}: ${categoryName(item, t)}`}
                  title={t.chooseIcon}
                  disabled={busy}
                  onClick={() => setPicker({ kind: "category", item })}
                >
                  <CategoryIcon icon={item.icon} code={item.code} />
                </button>
                <div>
                  {editing?.id === item.id ? (
                    <input
                      ref={editInput}
                      className="category-name-input"
                      aria-label={`${t.name}: ${categoryName(item, t)}`}
                      required
                      maxLength={60}
                      value={editName}
                      disabled={busy}
                      onChange={(event) => setEditName(event.target.value)}
                    />
                  ) : (
                    <button
                      type="button"
                      className="category-open"
                      aria-label={`${t.viewExpenses}: ${categoryName(item, t)}`}
                      disabled={busy}
                      onClick={() => onOpen(item.id)}
                    >
                      <strong>{categoryName(item, t)}</strong>
                      <ChevronRight size={20} aria-hidden="true" />
                    </button>
                  )}
                  {item.archived && <small>{t.archived}</small>}
                </div>
              </div>
              <div className="record-actions">
                {editing?.id === item.id ? (
                  <>
                    <button
                      type="submit"
                      className="icon-button"
                      aria-label={`${t.update}: ${categoryName(item, t)}`}
                      title={t.update}
                      disabled={busy}
                    >
                      <Check size={20} strokeWidth={1.8} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={t.cancel}
                      title={t.cancel}
                      disabled={busy}
                      onClick={() => setEditing(undefined)}
                    >
                      <X size={20} strokeWidth={1.8} aria-hidden="true" />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      id={`category-edit-${item.id}`}
                      className="icon-button"
                      aria-label={`${t.rename}: ${categoryName(item, t)}`}
                      title={t.rename}
                      disabled={busy}
                      onClick={(event) => {
                        event.preventDefault();
                        editTriggerId.current = `category-edit-${item.id}`;
                        setEditing(item);
                        setEditName(categoryName(item, t));
                      }}
                    >
                      <PencilLine size={20} strokeWidth={1.8} />
                    </button>
                    <button
                      type="button"
                      className="icon-button danger"
                      aria-label={`${t.remove}: ${categoryName(item, t)}`}
                      title={t.remove}
                      disabled={busy}
                      onClick={() => {
                        if (
                          !window.confirm(
                            `${t.confirmDeleteCategory}\n${categoryName(item, t)}`,
                          )
                        )
                          return;
                        void perform(async () => {
                          await request(
                            `/categories/${item.id}?version=${item.version}`,
                            nothing,
                            "DELETE",
                          );
                          await reload();
                        });
                      }}
                    >
                      <Trash2 size={20} strokeWidth={1.8} aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
            </form>
            <CategoryLimit
              item={item}
              defaultCurrency={defaultCurrency}
              lang={lang}
              t={t}
              busy={busy}
              perform={perform}
              onSaved={async (updated) => {
                if (editing?.id === updated.id) setEditing(updated);
                await reload();
              }}
            />
          </div>
        ))}
      </section>
      <form
        className="panel catalog-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h2>{t.create}</h2>
        <button
          type="button"
          className="button secondary category-icon-trigger"
          disabled={busy}
          onClick={() => setPicker({ kind: "form" })}
        >
          <CategoryIcon icon={icon} />
          <span>{t.chooseIcon}</span>
        </button>
        <label>
          {t.name}
          <input
            id="categories-name"
            required
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="dialog-actions">
          <button disabled={busy} className="button primary">
            <Plus size={20} />
            {t.create}
          </button>
        </div>
      </form>
      {picker && (
        <IconPicker
          value={
            picker.kind === "category"
              ? categoryIconId(picker.item.icon, picker.item.code)
              : icon
          }
          title={
            picker.kind === "category"
              ? categoryName(picker.item, t)
              : name || t.categories
          }
          lang={lang}
          t={t}
          onClose={() => setPicker(undefined)}
          onSelect={(selected) => {
            setPicker(undefined);
            if (picker.kind === "form") {
              setIcon(selected);
              return;
            }
            const item = picker.item;
            void perform(async () => {
              const updated = await request(
                `/categories/${item.id}`,
                itemSchema,
                "PUT",
                { ...item, icon: selected },
              );
              if (editing?.id === updated.id) {
                setEditing(updated);
              }
              await reload();
            });
          }}
        />
      )}
    </div>
  );
}
function Preferences({
  profile,
  t,
  busy,
  onSave,
  logout,
}: {
  profile: Profile;
  t: Copy;
  busy: boolean;
  onSave: (value: Profile) => Promise<void>;
  logout: () => void;
}) {
  const [value, setValue] = useState(profile);
  return (
    <form
      className="panel preferences"
      onSubmit={(e) => {
        e.preventDefault();
        void onSave(value);
      }}
    >
      <div className="form-grid">
        <label>
          {t.language}
          <select
            value={value.language}
            onChange={(e) => setValue({ ...value, language: e.target.value })}
          >
            <option value="uk">Українська</option>
            <option value="en">English</option>
          </select>
        </label>
        <label>
          {t.theme}
          <select
            value={value.theme}
            onChange={(e) => {
              setValue({ ...value, theme: e.target.value });
              applyTheme(e.target.value);
            }}
          >
            {["auto", "light", "dark"].map((v) => (
              <option key={v} value={v}>
                {v === "auto" ? t.auto : v === "light" ? t.light : t.dark}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t.timezone}
          <input
            required
            maxLength={100}
            value={value.timeZone}
            list="timezones"
            onChange={(e) => setValue({ ...value, timeZone: e.target.value })}
          />
          <datalist id="timezones">
            {[
              "Europe/Kyiv",
              "Europe/London",
              "Europe/Warsaw",
              "America/New_York",
              "UTC",
            ].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </datalist>
        </label>
        <label>
          {t.currency}
          <select
            value={value.currency}
            onChange={(e) => setValue({ ...value, currency: e.target.value })}
          >
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="hint">{t.currencyHint}</p>
      <fieldset className="input-mode">
        <legend>{t.inputMode}</legend>
        <label>
          <input
            type="checkbox"
            role="switch"
            checked={value.inputMode === "ai"}
            onChange={(e) =>
              setValue({
                ...value,
                inputMode: e.target.checked ? "ai" : "manual",
              })
            }
          />
          {t.useAi}
        </label>
        <p>{value.inputMode === "ai" ? t.aiMode : t.manualMode}</p>
      </fieldset>
      <div className="consent">
        <label>
          <input
            type="checkbox"
            checked={value.aiConsent}
            onChange={(e) =>
              setValue({ ...value, aiConsent: e.target.checked })
            }
          />
          {t.consent}
        </label>
        <p>{t.consentBody}</p>
      </div>
      <div className="settings-actions">
        <button
          type="button"
          className="quiet danger"
          disabled={busy}
          onClick={logout}
        >
          <LogOut size={17} />
          {t.logout}
        </button>
        <button className="button primary" disabled={busy}>
          <Check size={17} />
          {t.update}
        </button>
      </div>
    </form>
  );
}
