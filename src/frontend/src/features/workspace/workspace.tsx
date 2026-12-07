"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  Archive,
  ArchiveRestore,
  UsersRound,
  PencilLine,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Leaf,
  LoaderCircle,
  RefreshCw,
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
  type Copy,
  type Language,
} from "@/lib/i18n";
import { telegram } from "@/lib/telegram";
import { applyTheme } from "@/lib/theme";
import { useSheetExit } from "@/lib/use-sheet-exit";
import { useModalDialog } from "@/lib/use-modal-dialog";
import {
  CategoryIcon,
  categoryIconId,
} from "@/features/categories/category-icon";
import CategoryEditor from "@/features/categories/category-editor";
import { EntryCategory, EntryDate } from "@/features/finance/entry-fields";
import IconPicker from "@/features/categories/icon-picker";
import CategoryLimitEditor, {
  CategoryLimitProgress,
} from "@/features/categories/category-limit";
import Savings from "@/features/savings/savings";
import Incomes from "@/features/incomes/incomes";
import BackButton from "@/components/back-button";
import AddButton from "@/components/add-button";
import CategoryReport from "@/features/reports/category-report";
import CashFlow from "@/features/reports/cash-flow";
import { reportCopy } from "@/features/reports/copy";
import { expenseViewSchema } from "@/features/expense-sharing/api";
import {
  categoryScopes,
  incomeScopes,
  sharingCopy,
  type CategoryScope,
  type ExpenseScope,
} from "@/features/expense-sharing/copy";
import SharingSettings from "@/features/expense-sharing/sharing-settings";
import InstallWebApp from "@/features/web-app/install";
import Preferences from "./preferences";
import WebAppSignIn from "@/features/web-app/sign-in";
import Overview from "@/features/overview/overview";
import ExpenseDaySheet from "@/features/expenses/expense-day-sheet";
import { expenseRows } from "@/features/expenses/expense-rows";
import DayList from "@/components/day-list";
import { palette } from "@/components/ribbon";
import {
  CategoriesIcon,
  ExpensesIcon,
  IncomeIcon,
  OverviewIcon,
  SavingsIcon,
  SettingsIcon,
} from "@/components/nav-icons";

type Tab =
  | "overview"
  | "expenses"
  | "reports"
  | "cashflow"
  | "incomes"
  | "categories"
  | "settings"
  | "savings";
type Editor =
  | { kind: "draft"; value: Draft }
  | { kind: "expense"; value: Expense };
type Data = z.infer<typeof expenseViewSchema> & { key: string };
const expenseScopes = ["both", "mine", "partner"] as const;
const nav = [
  { key: "overview", Icon: OverviewIcon },
  { key: "expenses", Icon: ExpensesIcon },
  { key: "incomes", Icon: IncomeIcon },
  { key: "savings", Icon: SavingsIcon },
  { key: "categories", Icon: CategoriesIcon },
  { key: "settings", Icon: SettingsIcon },
] as const;
const mobileNav = nav.filter(({ key }) => key !== "expenses");
function errorText(error: unknown, t: Copy) {
  if (!(error instanceof ApiError)) return t.connection;
  if (error.code === "unknown") return t.unknown;
  if (error.code === "telegram_required") return t.telegramLaunch;
  if (error.status === 401) return t.signInBody;
  if (error.status === 429) return t.rateLimit;
  if (error.code === "draft_expired") return t.expired;
  if (error.status === 409) return t.conflict;
  if (error.code === "ai_consent_required") return t.consentNeeded;
  return error.status >= 500 ? t.connection : t.invalid;
}
export default function Workspace() {
  const [profile, setProfile] = useState<Profile>();
  const [data, setData] = useState<Data>();
  const [booting, setBooting] = useState(true);
  const [inTelegram, setInTelegram] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const [botName, setBotName] = useState("");
  const [tab, setTab] = useState<Tab>("overview");
  // Where the cash flow view returns to: the expense report or the income list.
  const [cashFlowBack, setCashFlowBack] = useState<"reports" | "incomes">(
    "reports",
  );
  const [categoryKind, setCategoryKind] = useState<"expense" | "income">(
    "expense",
  );
  const [selectedIncomeCategory, setSelectedIncomeCategory] = useState<Item>();
  const [categoryScope, setCategoryScope] = useState<CategoryScope>("mine");
  const [creatingIncomeCategory, setCreatingIncomeCategory] = useState(false);
  const createIncomeCategoryDone = useCallback(
    () => setCreatingIncomeCategory(false),
    [],
  );
  const [expenseScope, setExpenseScope] = useState<ExpenseScope>("both");
  const [sharingRevision, setSharingRevision] = useState(0);
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [sharingOpen, setSharingOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [fault, setFault] = useState("");
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [editor, setEditor] = useState<Editor>();
  const [expenseDay, setExpenseDay] = useState<string>();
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
  const aiEnabled = profile?.inputMode === "ai" && profile.aiConsent;
  const inputMode = pending?.mode ?? (aiEnabled ? "ai" : "manual");
  const month = profile?.today?.slice(0, 7);
  const [filterMonth, setFilterMonth] = useState(month);
  if (month !== filterMonth) {
    setFilterMonth(month);
    setFilters({ ...filters, from: "", to: "", page: 0 });
  }
  const viewQuery = new URLSearchParams({
    scope: tab === "categories" ? "mine" : expenseScope,
  });
  if (tab === "expenses" || tab === "reports" || tab === "cashflow") {
    if (filters.from) viewQuery.set("from", filters.from);
    if (filters.to) viewQuery.set("to", filters.to);
    if (filters.categoryId && tab !== "cashflow")
      viewQuery.set("categoryId", filters.categoryId);
    if (tab === "expenses" && filters.page)
      viewQuery.set("page", String(filters.page));
  }
  const expenseQuery = viewQuery.toString();
  const dataKey = `${month}|${sharingRevision}|${expenseQuery}`;
  const loadVersion = useRef(0);
  const lastConnection = useRef<string | null>(null);
  const connectionChanged = useCallback(() => {
    loadVersion.current += 1;
    setExpenseDay(undefined);
    setExpenseScope("both");
    setCategoryScope("mine");
    setSelectedIncomeCategory(undefined);
    setCreatingCategory(false);
    setCreatingIncomeCategory(false);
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
      if (previous && previous !== next.connectionId) {
        connectionChanged();
      }
      setData({ ...next, key: dataKey });
    } catch (error) {
      if (version !== loadVersion.current) return;
      if (!inTelegram && error instanceof ApiError && error.status === 401) {
        setProfile(undefined);
        setEditor(undefined);
        setExpenseDay(undefined);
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
                  (item) => item.scope === "mine" || item.scope === "history",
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
    const refreshVisible = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const updated = await request("/profile", profileSchema);
        if (!active) return;
        if (
          updated.today !== profile.today ||
          updated.version !== profile.version
        ) {
          setProfile(updated);
          return;
        }
      } catch (error) {
        if (active) setFault(errorText(error, t));
      }
      if (active) void refresh();
    };
    void refresh();
    window.addEventListener("focus", refreshVisible);
    document.addEventListener("visibilitychange", refreshVisible);
    const shareTimer = window.setInterval(refreshVisible, 30_000);
    return () => {
      active = false;
      window.removeEventListener("focus", refreshVisible);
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
        tab === "cashflow"
          ? cashFlowBack
          : (tab === "expenses" && filters.categoryId) ||
              (tab === "incomes" && selectedIncomeCategory)
            ? "categories"
            : "overview",
      );
    if (
      tab !== "overview" &&
      !editor &&
      !sharingOpen &&
      !creatingCategory &&
      !installOpen
    ) {
      back.show();
      back.onClick(goBack);
    } else back.hide();
    return () => {
      back.offClick(goBack);
      back.hide();
    };
  }, [
    tab,
    editor,
    filters.categoryId,
    selectedIncomeCategory,
    cashFlowBack,
    sharingOpen,
    creatingCategory,
    installOpen,
  ]);
  async function action(
    fn: () => Promise<void>,
    reportError: (message: string) => void = setFault,
  ) {
    setFault("");
    setNotice("");
    setBusy(true);
    try {
      await fn();
    } catch (error) {
      reportError(errorText(error, t));
    } finally {
      setBusy(false);
    }
  }
  function openCategoryExpenses(category: Item) {
    loadVersion.current += 1;
    setExpenseScope(
      category.scope === "shared"
        ? "both"
        : category.scope === "partner"
          ? "partner"
          : "mine",
    );
    setFault("");
    setNotice("");
    setFilters({ from: "", to: "", categoryId: category.id, page: 0 });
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
  async function createDraft(categoryId?: string) {
    const mode: "manual" | "ai" = inputMode === "manual" ? "manual" : "ai";
    const input = pending ?? {
      requestId: crypto.randomUUID(),
      text: inputMode === "manual" ? "" : text,
      mode,
    };
    setPending(input);
    await action(async () => {
      const draft = await request("/drafts", draftSchema, "POST", input);
      showDraft(
        categoryId && mode === "manual" ? { ...draft, categoryId } : draft,
      );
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
            {!inTelegram && <WebAppSignIn lang={lang} appPath="/" />}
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
            {(inTelegram || fault) && (
              <button className="quiet" onClick={() => location.reload()}>
                {t.retry}
              </button>
            )}
          </>
        )}
        {fault && !booting && (
          <p role="alert" className="error">
            {fault}
          </p>
        )}
      </main>
    );
  const categories = data?.catalog.categories ?? [];
  const writableCategories = categories.filter(
    (item) =>
      (!item.archived && (item.scope === "mine" || item.scope === "shared")) ||
      (item.scope !== "partner" &&
        editor?.kind === "expense" &&
        item.id === editor.value.categoryId),
  );
  const recordsCurrent = data?.key === dataKey;
  const connected = !!data?.connectionId;
  const incomeCategoryScope =
    connected && categoryScope === "partner" ? "partner" : "mine";
  const visibleCategoryScope =
    categoryKind === "income"
      ? incomeCategoryScope
      : connected
        ? categoryScope
        : "mine";
  const sharedConnection =
    visibleCategoryScope === "shared"
      ? (data?.connectionId ?? undefined)
      : undefined;
  const filteredCategory =
    tab === "expenses" && filters.categoryId
      ? data?.catalog.categories.find((item) => item.id === filters.categoryId)
      : undefined;
  const title =
    tab === "overview"
      ? t.overview
      : tab === "expenses" && filters.categoryId
        ? filteredCategory
          ? categoryName(filteredCategory, t)
          : t.category
        : tab === "cashflow"
          ? reportCopy[lang].cashFlow
          : t[tab];
  const back: { tab: Tab; label: string } | undefined =
    tab === "reports"
      ? { tab: "overview", label: t.overview }
      : tab === "cashflow"
        ? {
            tab: cashFlowBack,
            label: cashFlowBack === "incomes" ? t.incomes : t.reports,
          }
        : tab === "expenses" && filters.categoryId
          ? { tab: "categories", label: t.categories }
          : tab === "incomes" && selectedIncomeCategory
            ? { tab: "categories", label: t.categories }
            : undefined;
  const scopeSwitch = (
    <div className="expense-scope" role="group" aria-label={sharing.scope}>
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
              page: 0,
            }));
          }}
        >
          {sharing[scope]}
        </button>
      ))}
    </div>
  );
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <nav
          aria-label={t.brand}
          style={
            {
              "--slot": Math.max(
                0,
                mobileNav.findIndex(
                  ({ key }) =>
                    key ===
                    (tab === "cashflow" && cashFlowBack === "incomes"
                      ? "incomes"
                      : tab),
                ),
              ),
              "--nav-slots": mobileNav.length,
            } as CSSProperties
          }
        >
          {nav.map(({ key, Icon }) => {
            const active =
              tab === key ||
              (key === "overview" && tab === "reports") ||
              (tab === "cashflow" &&
                key === (cashFlowBack === "incomes" ? "incomes" : "overview"));
            const label =
              key === "settings"
                ? t.settingsNav
                : key === "savings"
                  ? t.savingsShort
                  : t[key];
            return (
              <button
                key={key}
                title={label}
                aria-current={active ? "page" : undefined}
                className={active ? "selected" : ""}
                data-desktop-only={key === "expenses"}
                data-mobile-current={
                  (key === "overview" && tab === "expenses") || undefined
                }
                onClick={() => {
                  setFault("");
                  if (key === "incomes") setSelectedIncomeCategory(undefined);
                  setTab(key);
                }}
              >
                <Icon />
                <span className="nav-label">{label}</span>
              </button>
            );
          })}
        </nav>
      </aside>
      <main className="main-content">
        {tab !== "overview" &&
          tab !== "savings" &&
          (tab !== "incomes" || !data) && (
            <section className="page-heading">
              {back && (
                <BackButton onClick={() => setTab(back.tab)}>
                  {back.label}
                </BackButton>
              )}
              <div className="page-title">
                <h1>{title}</h1>
                {tab === "settings" && inTelegram && (
                  <InstallWebApp
                    lang={lang}
                    initialApp="/"
                    open={installOpen}
                    onOpenChange={setInstallOpen}
                  />
                )}
                {((tab === "expenses" &&
                  filteredCategory?.scope !== "partner" &&
                  filteredCategory?.scope !== "history") ||
                  (tab === "categories" &&
                    visibleCategoryScope !== "partner")) && (
                  <AddButton
                    label={tab === "categories" ? t.createCategory : t.quickAdd}
                    disabled={busy || (tab === "categories" && !recordsCurrent)}
                    aria-haspopup={
                      tab === "categories" || inputMode === "manual"
                        ? "dialog"
                        : undefined
                    }
                    onClick={() => {
                      if (tab === "categories") {
                        if (categoryKind === "income")
                          setCreatingIncomeCategory(true);
                        else setCreatingCategory(true);
                        return;
                      }
                      if (inputMode === "manual") {
                        if (!filteredCategory || filteredCategory.archived) {
                          setTab("overview");
                          void createDraft();
                        } else {
                          void createDraft(filteredCategory.id);
                        }
                        return;
                      }
                      setTab("overview");
                      requestAnimationFrame(() =>
                        document.getElementById("quick-add")?.focus(),
                      );
                    }}
                  />
                )}
              </div>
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
          <div className="workspace-view" key={tab}>
            {tab === "overview" && (
              <Overview
                report={data.report}
                categories={data.catalog.categories}
                expenses={data.page.items}
                current={recordsCurrent}
                currency={profile.currency ?? "UAH"}
                month={month}
                today={profile.today}
                connected={connected}
                owners={{ mine: sharing.mine, partner: sharing.partner }}
                scopeSwitch={connected ? scopeSwitch : undefined}
                mode={inputMode}
                text={text}
                busy={busy}
                pending={!!pending}
                recording={recording}
                recoverable={!!recoverId}
                lang={lang}
                t={t}
                onText={setText}
                onSubmit={() => void createDraft()}
                onRecord={() => void record()}
                onRecover={() =>
                  void action(async () =>
                    showDraft(
                      await request(`/drafts/${recoverId}`, draftSchema),
                    ),
                  )
                }
                onReports={() => setTab("reports")}
                onAll={() => setTab("expenses")}
                onOpenDay={setExpenseDay}
                onEdit={(expense) =>
                  setEditor({ kind: "expense", value: expense })
                }
              />
            )}
            {tab === "incomes" && (
              <Incomes
                key={`${month}|${sharingRevision}|${selectedIncomeCategory?.id ?? ""}`}
                profile={profile}
                lang={lang}
                t={t}
                categoriesView={false}
                selectedCategory={selectedIncomeCategory}
                connected={connected}
                onBackToCategories={
                  selectedIncomeCategory
                    ? () => setTab("categories")
                    : undefined
                }
                onCashFlow={(dates, owner) => {
                  setFilters((value) => ({ ...value, ...dates, page: 0 }));
                  if (connected) setExpenseScope(owner);
                  setCashFlowBack("incomes");
                  setTab("cashflow");
                }}
                onManageCategories={() => {
                  setCategoryKind("income");
                  setCategoryScope("mine");
                  setCreatingIncomeCategory(true);
                  setTab("categories");
                }}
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
              (tab === "expenses" || tab === "reports" || tab === "cashflow") &&
              scopeSwitch}
            {(tab === "expenses" ||
              tab === "reports" ||
              tab === "cashflow") && (
              <details className="filter-panel">
                <summary>
                  <SlidersHorizontal size={20} strokeWidth={1.8} />
                  {t.filters}
                  {[
                    filters.from,
                    filters.to,
                    tab !== "cashflow" && filters.categoryId,
                  ].filter(Boolean).length > 0 && (
                    <span className="filter-count">
                      {
                        [
                          filters.from,
                          filters.to,
                          tab !== "cashflow" && filters.categoryId,
                        ].filter(Boolean).length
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
                        setFilters((current) => ({
                          ...current,
                          [field]: date,
                          page: 0,
                        }))
                      }
                    />
                  ))}
                  {tab !== "cashflow" && (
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
                          categories.map((item) => (
                            <option key={item.id} value={item.id}>
                              {categoryName(item, t)}
                              {item.scope === "partner"
                                ? ` · ${sharing.partner}`
                                : item.scope === "shared"
                                  ? ` · ${t.sharedCategory}`
                                  : ""}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                </div>
              </details>
            )}
            {tab === "expenses" && (
              <section
                className="category-expenses"
                aria-busy={!recordsCurrent && !fault}
              >
                {recordsCurrent && filteredCategory && (
                  <CategoryLimitProgress
                    item={filteredCategory}
                    lang={lang}
                    t={t}
                  />
                )}
                {!recordsCurrent ? (
                  fault ? null : (
                    <div className="list-skeleton" role="status">
                      <span className="sr-only">{t.loading}</span>
                      <span className="skeleton" />
                      <span className="skeleton" />
                      <span className="skeleton" />
                    </div>
                  )
                ) : data.page.items.length ? (
                  <DayList
                    rows={expenseRows({
                      items: data.page.items,
                      categories: data.catalog.categories,
                      slots: palette(
                        data.report.categories,
                        data.report.totals[0]?.currency ?? profile.currency,
                      ).slots,
                      connected,
                      owners: { mine: sharing.mine, partner: sharing.partner },
                      t,
                      onEdit: (expense) =>
                        setEditor({ kind: "expense", value: expense }),
                    })}
                    today={profile.today}
                    lang={lang}
                    t={t}
                    busy={busy}
                    onOpenDay={setExpenseDay}
                  />
                ) : (
                  <div className="empty">
                    <h3>
                      {filters.categoryId ? t.emptyCategoryExpenses : t.empty}
                    </h3>
                    <p>{t.emptyBody}</p>
                  </div>
                )}
              </section>
            )}
            {tab === "expenses" &&
              recordsCurrent &&
              (filters.page > 0 || data.page.hasMore) && (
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
                {recordsCurrent ? (
                  <CategoryReport
                    kind="expenses"
                    report={data.report}
                    categories={data.catalog.categories}
                    lang={lang}
                    t={t}
                    totalLabel={t.total}
                    emptyBody={t.reportEmptyBody}
                    onCashFlow={() => {
                      setCashFlowBack("reports");
                      setTab("cashflow");
                    }}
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
            {tab === "cashflow" &&
              (recordsCurrent ? (
                <CashFlow
                  expenses={data.report}
                  expenseCategories={data.catalog.categories}
                  scope={expenseScope}
                  connected={connected}
                  from={filters.from}
                  to={filters.to}
                  lang={lang}
                  t={t}
                />
              ) : (
                !fault && (
                  <p className="loading" role="status">
                    {t.loading}
                  </p>
                )
              ))}
            {tab === "categories" && (
              <>
                <div
                  className="segmented category-kind"
                  role="radiogroup"
                  aria-label={t.categories}
                >
                  {(["expense", "income"] as const).map((kind) => (
                    <label key={kind}>
                      <input
                        type="radio"
                        name="category-kind"
                        value={kind}
                        checked={categoryKind === kind}
                        onChange={() => {
                          setFault("");
                          setCreatingCategory(false);
                          setCreatingIncomeCategory(false);
                          setCategoryKind(kind);
                        }}
                      />
                      <span>{kind === "expense" ? t.expenses : t.incomes}</span>
                    </label>
                  ))}
                </div>
                {connected && (
                  <div
                    className="category-scope"
                    role="radiogroup"
                    aria-label={sharing.categoryScope}
                  >
                    {(categoryKind === "income"
                      ? incomeScopes
                      : categoryScopes
                    ).map((scope) => (
                      <label key={scope}>
                        <input
                          type="radio"
                          name="category-scope"
                          value={scope}
                          checked={visibleCategoryScope === scope}
                          onChange={() => {
                            setCreatingCategory(false);
                            setCreatingIncomeCategory(false);
                            setCategoryScope(scope);
                          }}
                        />
                        <span>{sharing[scope]}</span>
                      </label>
                    ))}
                  </div>
                )}
                {categoryKind === "income" ? (
                  <Incomes
                    key={`${sharingRevision}|${data.connectionId ?? ""}`}
                    profile={profile}
                    lang={lang}
                    t={t}
                    categoriesView
                    connected={connected}
                    categoryScope={incomeCategoryScope}
                    createCategory={creatingIncomeCategory}
                    onCreateCategoryDone={createIncomeCategoryDone}
                    onOpenCategory={(category) => {
                      setSelectedIncomeCategory(category);
                      setTab("incomes");
                    }}
                  />
                ) : (
                  <CatalogEditor
                    key={`${visibleCategoryScope}|${data.connectionId ?? ""}`}
                    creating={creatingCategory}
                    sharedConnection={sharedConnection}
                    onCreateClose={() => setCreatingCategory(false)}
                    items={categories.filter(
                      (item) => item.scope === visibleCategoryScope,
                    )}
                    defaultCurrency={profile.currency}
                    lang={lang}
                    t={t}
                    busy={busy}
                    onOpen={openCategoryExpenses}
                    onCategoryChanged={(event) =>
                      setNotice(
                        event === "archived"
                          ? t.categoryArchived
                          : event === "restored"
                            ? t.categoryRestored
                            : t.categoryDeleted,
                      )
                    }
                    perform={action}
                    reload={async () => {
                      try {
                        await load();
                        setProfile(await request("/profile", profileSchema));
                      } catch (error) {
                        setFault(errorText(error, t));
                      }
                    }}
                  />
                )}
              </>
            )}
            {tab === "settings" && (
              <>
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
                <button
                  type="button"
                  className="panel settings-link"
                  aria-haspopup="dialog"
                  onClick={() => setSharingOpen(true)}
                >
                  <span className="settings-link-icon">
                    <UsersRound size={20} aria-hidden="true" />
                  </span>
                  <span>{sharing.title}</span>
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
                <SharingSettings
                  open={sharingOpen}
                  lang={lang}
                  t={t}
                  onClose={() => setSharingOpen(false)}
                  onConnectionChanged={connectionChanged}
                />
              </>
            )}
          </div>
        )}
      </main>
      {expenseDay && (tab === "overview" || tab === "expenses") && (
        <ExpenseDaySheet
          key={`${dataKey}|${expenseDay}`}
          date={expenseDay}
          scope={expenseScope}
          categoryId={tab === "expenses" ? filters.categoryId : ""}
          lang={lang}
          t={t}
          onClose={() => setExpenseDay(undefined)}
          onEdit={(expense) => {
            setExpenseDay(undefined);
            setEditor({ kind: "expense", value: expense });
          }}
        />
      )}
      {editor && data && (
        <ExpenseEditor
          editor={editor}
          categories={writableCategories}
          connected={connected}
          lang={lang}
          today={profile.today}
          t={t}
          busy={busy}
          error={fault}
          onSave={saveEditor}
          onCancel={cancelEditor}
          onDelete={
            editor.kind === "expense"
              ? async () => {
                  const expense = editor.value;
                  await action(async () => {
                    await request(
                      `/expenses/${expense.id}?version=${expense.version}`,
                      nothing,
                      "DELETE",
                    );
                    setEditor(undefined);
                    setNotice(t.deleted);
                    await load();
                  });
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
function ExpenseEditor({
  editor,
  categories,
  connected,
  today,
  lang,
  t,
  busy,
  error,
  onSave,
  onCancel,
  onDelete,
}: {
  editor: Editor;
  categories: Item[];
  connected: boolean;
  today: string;
  lang: Language;
  t: Copy;
  busy: boolean;
  error: string;
  onSave: (input: ExpenseInput) => Promise<void>;
  onCancel: () => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const manual = editor.kind === "draft" && editor.value.inputKind === "manual";
  const originalDate = manual ? undefined : editor.value.date;
  const [value, setValue] = useState({
    amount: editor.value.amount ?? "",
    description: editor.value.description,
    date:
      editor.kind === "draft" &&
      editor.value.errorCode === "date_needs_clarification"
        ? ""
        : manual && editor.value.date.slice(0, 7) !== today.slice(0, 7)
          ? today
          : editor.value.date,
    currency: editor.value.currency,
    categoryId: editor.value.categoryId ?? "",
    version: editor.value.version,
  });
  const categoryValid = categories.some((item) => item.id === value.categoryId);
  const dateValid =
    !!value.date &&
    (value.date === originalDate ||
      value.date.slice(0, 7) === today.slice(0, 7));
  const cancel = useSheetExit(ref, onCancel);
  useModalDialog(ref);
  return (
    <dialog
      ref={ref}
      className="modal-dialog editor-dialog"
      aria-labelledby="expense-editor-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) cancel();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && categoryValid && dateValid) void onSave(value);
        }}
      >
        <div className="dialog-top">
          <h2 id="expense-editor-title">
            {editor.kind === "draft" ? t.draft : t.edit}
          </h2>
          <div className="dialog-top-actions">
            {onDelete && (
              <button
                type="button"
                className="icon-button danger"
                aria-label={t.remove}
                title={t.remove}
                disabled={busy}
                onClick={() => void onDelete()}
              >
                <Trash2 size={20} strokeWidth={1.8} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="icon-button"
              aria-label={t.close}
              disabled={busy}
              onClick={() => cancel()}
            >
              <X size={21} />
            </button>
          </div>
        </div>
        <div className="editor-fields" data-modal-scroll>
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
              data-modal-focus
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
          <EntryCategory
            categories={categories}
            connected={connected}
            value={value.categoryId}
            disabled={busy}
            lang={lang}
            t={t}
            onChange={(categoryId) => setValue({ ...value, categoryId })}
          />
          <EntryDate
            today={today}
            original={originalDate}
            value={value.date}
            disabled={busy}
            lang={lang}
            label={t.date}
            placeholder={t.choose}
            onChange={(date) => setValue({ ...value, date })}
          />
          {editor.kind === "draft" && !manual && editor.value.transcript && (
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
            onClick={() => cancel()}
          >
            {t.cancel}
          </button>
          <button
            disabled={busy || !categoryValid || !dateValid}
            className="button primary"
          >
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
  creating,
  sharedConnection,
  onCreateClose,
  items,
  defaultCurrency,
  lang,
  t,
  busy,
  onOpen,
  onCategoryChanged,
  perform,
  reload,
}: {
  creating: boolean;
  sharedConnection?: string;
  onCreateClose: () => void;
  items: Item[];
  defaultCurrency: string;
  lang: Language;
  t: Copy;
  busy: boolean;
  onOpen: (category: Item) => void;
  onCategoryChanged: (event: "archived" | "restored" | "deleted") => void;
  perform: (
    fn: () => Promise<void>,
    onError?: (message: string) => void,
  ) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const [editing, setEditing] = useState<Item>();
  const [editingLimit, setEditingLimit] = useState(false);
  const [error, setError] = useState("");
  const [picker, setPicker] = useState<Item>();
  const limitCategory =
    editing?.scope === "mine" || editing?.scope === "shared"
      ? editing
      : undefined;
  const closeEditor = () => {
    setError("");
    if (editing) setEditing(undefined);
    else onCreateClose();
  };

  function removeCategory(item: Item, fromEditor = false) {
    if (busy) return;
    if (fromEditor) setError("");
    void perform(
      async () => {
        await request(
          `/categories/${item.id}?version=${item.version}`,
          nothing,
          "DELETE",
        );
        if (fromEditor) closeEditor();
        await reload();
        onCategoryChanged(item.scope === "shared" ? "archived" : "deleted");
      },
      fromEditor ? setError : undefined,
    );
  }

  function restoreCategory(item: Item, fromEditor = false) {
    if (busy) return;
    if (fromEditor) setError("");
    void perform(
      async () => {
        await request(`/categories/${item.id}`, itemSchema, "PUT", {
          archived: false,
          version: item.version,
          name: item.name,
          icon: item.icon,
        });
        if (fromEditor) closeEditor();
        await reload();
        onCategoryChanged("restored");
      },
      fromEditor ? setError : undefined,
    );
  }

  return (
    <div className="catalog-layout">
      <section className="panel">
        {!items.length && <p className="empty">{t.emptyCategories}</p>}
        {items.map((item) => (
          <div className="catalog-item" key={item.id}>
            <div className="catalog-row">
              <div className="catalog-name">
                {item.scope === "partner" ? (
                  <span className="category-icon">
                    <CategoryIcon icon={item.icon} code={item.code} />
                  </span>
                ) : (
                  <button
                    type="button"
                    className="category-icon category-icon-edit"
                    aria-label={`${t.chooseIcon}: ${categoryName(item, t)}`}
                    title={t.chooseIcon}
                    aria-haspopup="dialog"
                    disabled={busy}
                    onClick={() => setPicker(item)}
                  >
                    <CategoryIcon icon={item.icon} code={item.code} />
                  </button>
                )}
                <div>
                  <button
                    type="button"
                    className="category-open"
                    aria-label={`${t.viewExpenses}: ${categoryName(item, t)}`}
                    disabled={busy}
                    onClick={() => onOpen(item)}
                  >
                    <strong>{categoryName(item, t)}</strong>
                    <ChevronRight size={20} aria-hidden="true" />
                  </button>
                  {item.archived && <small>{t.archived}</small>}
                </div>
              </div>
              {item.scope !== "partner" && (
                <div className="record-actions">
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`${t.edit}: ${categoryName(item, t)}`}
                    title={t.edit}
                    aria-haspopup="dialog"
                    disabled={busy}
                    onClick={() => setEditing(item)}
                  >
                    <PencilLine
                      size={20}
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  </button>
                  {item.scope === "shared" && item.archived ? (
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`${t.restoreCategory}: ${categoryName(item, t)}`}
                      title={t.restoreCategory}
                      disabled={busy}
                      onClick={() => restoreCategory(item)}
                    >
                      <ArchiveRestore
                        size={20}
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={
                        item.scope === "shared"
                          ? "icon-button"
                          : "icon-button danger"
                      }
                      aria-label={`${item.scope === "shared" ? t.archiveCategory : t.remove}: ${categoryName(item, t)}`}
                      title={
                        item.scope === "shared"
                          ? t.archiveCategory
                          : t.removeCategoryWithRecords
                      }
                      disabled={busy}
                      onClick={() => removeCategory(item)}
                    >
                      {item.scope === "shared" ? (
                        <Archive
                          size={20}
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                      ) : (
                        <Trash2
                          size={20}
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>
            <CategoryLimitProgress item={item} lang={lang} t={t} />
          </div>
        ))}
      </section>
      {(creating || editing) && (
        <CategoryEditor
          initialName={editing && categoryName(editing, t)}
          initialIcon={editing && categoryIconId(editing.icon, editing.code)}
          lang={lang}
          t={t}
          busy={busy}
          error={error}
          onClose={closeEditor}
          onDelete={
            editing && !(editing.scope === "shared" && editing.archived)
              ? () => removeCategory(editing, true)
              : undefined
          }
          onRestore={
            editing?.scope === "shared" && editing.archived
              ? () => restoreCategory(editing, true)
              : undefined
          }
          deleteLabel={
            editing?.scope === "shared" ? t.archiveCategory : undefined
          }
          archiveInsteadOfDelete={editing?.scope === "shared"}
          limitAction={
            limitCategory && (
              <button
                type="button"
                className="button secondary category-icon-trigger"
                aria-haspopup="dialog"
                disabled={busy}
                onClick={() => setEditingLimit(true)}
              >
                {limitCategory.limit ? t.editLimit : t.setLimit}
              </button>
            )
          }
          onSave={(name, icon) => {
            setError("");
            void perform(async () => {
              if (editing) {
                await request(`/categories/${editing.id}`, itemSchema, "PUT", {
                  archived: editing.archived,
                  version: editing.version,
                  name: name === categoryName(editing, t) ? editing.name : name,
                  icon:
                    icon === categoryIconId(editing.icon, editing.code)
                      ? editing.icon
                      : icon,
                });
              } else {
                await request("/categories", itemSchema, "POST", {
                  name,
                  icon,
                  archived: false,
                  version: 0,
                  connectionId: sharedConnection,
                });
              }
              await reload();
              closeEditor();
            }, setError);
          }}
        />
      )}
      {editingLimit && limitCategory && (
        <CategoryLimitEditor
          item={limitCategory}
          defaultCurrency={defaultCurrency}
          t={t}
          busy={busy}
          perform={perform}
          onClose={() => setEditingLimit(false)}
          onSaved={async (updated) => {
            setEditing(updated);
            await reload();
          }}
        />
      )}
      {picker && (
        <IconPicker
          value={categoryIconId(picker.icon, picker.code)}
          title={categoryName(picker, t)}
          lang={lang}
          t={t}
          onClose={() => setPicker(undefined)}
          onSelect={(icon) => {
            setPicker(undefined);
            if (icon === categoryIconId(picker.icon, picker.code)) return;
            void perform(async () => {
              await request(`/categories/${picker.id}`, itemSchema, "PUT", {
                ...picker,
                icon,
              });
              await reload();
            });
          }}
        />
      )}
    </div>
  );
}
