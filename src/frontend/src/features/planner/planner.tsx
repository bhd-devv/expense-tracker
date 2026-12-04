"use client";

import { Bell, CalendarDays, CheckCircle2, Mic, Search } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  PlannerListIcon,
  PlannerTodayIcon,
  SettingsIcon,
} from "@/components/nav-icons";
import InstallWebApp from "@/features/web-app/install";
import AddButton from "@/components/add-button";
import WebAppSignIn from "@/features/web-app/sign-in";
import Preferences from "@/features/workspace/preferences";
import {
  ApiError,
  authenticate,
  nothing,
  profileSchema,
  request,
  type Profile,
} from "@/lib/api";
import { dictionaries, language, type Language } from "@/lib/i18n";
import { telegram } from "@/lib/telegram";
import { applyTheme } from "@/lib/theme";
import {
  plannerApi,
  statuses,
  type Board,
  type PlannerDraft,
  type PlannerInput,
  type PlannerItem,
} from "./api";
import { plannerCopy, plannerError } from "./copy";
import ItemEditor from "./item-editor";
import { dateLabel, EmptyTasks, TaskGroup } from "./task-list";
import VoiceDraft from "./voice-draft";

type Tab = "today" | "all" | "settings";
type Filter = "everything" | "active" | "overdue" | "done";
type Editor =
  | { kind: "voice" }
  | {
      kind: "edit";
      id: string;
      item?: PlannerItem;
      draft?: PlannerDraft;
      fromText?: boolean;
    };
type Mutation = () => Promise<void>;
const filters: Filter[] = ["everything", "active", "overdue", "done"];
const tabs = [
  { id: "today", Icon: PlannerTodayIcon },
  { id: "all", Icon: PlannerListIcon },
  { id: "settings", Icon: SettingsIcon },
] as const;

export default function Planner({ initialTask }: { initialTask?: string }) {
  const [profile, setProfile] = useState<Profile>();
  const [failed, setFailed] = useState<"signIn" | "connection">();
  const [attempt, setAttempt] = useState(0);
  const lang = language(profile?.language ?? "uk");
  const t = plannerCopy[lang];
  const common = dictionaries[lang];

  useEffect(() => {
    let active = true;
    void authenticate()
      .then((result) => {
        if (active) setProfile(result);
      })
      .catch((error: unknown) => {
        if (active)
          setFailed(
            error instanceof ApiError && error.status === 401
              ? "signIn"
              : "connection",
          );
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  useEffect(() => {
    if (!profile) return;
    document.documentElement.lang = lang;
    const apply = () => applyTheme(profile.theme);
    apply();
    const media = matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", apply);
    const app = telegram();
    app?.onEvent("themeChanged", apply);
    return () => {
      media.removeEventListener("change", apply);
      app?.offEvent("themeChanged", apply);
    };
  }, [lang, profile]);

  if (profile)
    return (
      <PlannerBoard
        key={profile.id}
        profile={profile}
        initialTask={initialTask}
        lang={lang}
        onProfile={setProfile}
        onLogout={() => {
          setProfile(undefined);
          setFailed("signIn");
        }}
      />
    );

  return (
    <main className="auth-page planner-auth" aria-busy={!failed}>
      <span className="auth-orbit">
        <CalendarDays aria-hidden="true" />
      </span>
      <h1>{t.title}</h1>
      {failed === "signIn" && (
        <>
          <p>{common.telegramLaunch}</p>
          <WebAppSignIn lang={lang} appPath="/planner" />
        </>
      )}
      {failed === "connection" && <p role="alert">{common.connection}</p>}
      {failed ? (
        <button
          className="button primary"
          onClick={() => {
            setFailed(undefined);
            setAttempt((value) => value + 1);
          }}
        >
          {common.retry}
        </button>
      ) : (
        <p role="status">{common.loading}</p>
      )}
    </main>
  );
}

function PlannerBoard({
  profile,
  initialTask,
  lang,
  onProfile,
  onLogout,
}: {
  profile: Profile;
  initialTask?: string;
  lang: Language;
  onProfile: (value: Profile) => void;
  onLogout: () => void;
}) {
  const t = plannerCopy[lang];
  const common = dictionaries[lang];
  const [snapshot, setSnapshot] = useState<{ query: string; board: Board }>();
  const [tab, setTab] = useState<Tab>(initialTask ? "all" : "today");
  const [installOpen, setInstallOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("everything");
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState<Editor>();
  const [draftText, setDraftText] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [draftFault, setDraftFault] = useState("");
  const [loadErrorQuery, setLoadErrorQuery] = useState<string>();
  const [fault, setFault] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Mutation>();
  const [page, setPage] = useState(0);
  const scope = tab === "today" ? "today" : filter;
  const query = new URLSearchParams({
    scope,
    search: search.trim(),
    page: String(page),
  }).toString();
  const board = snapshot?.query === query ? snapshot.board : undefined;
  const loadError = loadErrorQuery === query;
  const reads = useRef(0);
  const writing = useRef(false);
  const taskLink = useRef(initialTask);
  const draftRequest = useRef<AbortController | null>(null);
  const draftButton = useRef<HTMLButtonElement>(null);
  const invalidateReads = useCallback(() => {
    reads.current++;
  }, []);
  const cancelTextDraft = useCallback(() => {
    if (!draftRequest.current) return;
    draftRequest.current.abort();
    draftRequest.current = null;
    setDrafting(false);
  }, []);

  useEffect(() => () => draftRequest.current?.abort(), []);

  const refresh = useCallback(
    async (background = false) => {
      const sequence = ++reads.current;
      try {
        const current = await plannerApi.list(query);
        if (sequence !== reads.current) return false;
        setSnapshot({ query, board: current });
        setLoadErrorQuery(undefined);
        if (page > 0 && current.items.length === 0) setPage(page - 1);
        const linkedId = taskLink.current;
        if (linkedId) {
          taskLink.current = undefined;
          try {
            const item = await plannerApi.get(linkedId);
            if (sequence === reads.current) {
              cancelTextDraft();
              setEditor({ kind: "edit", id: item.id, item });
            }
          } catch (error) {
            if (sequence === reads.current) setFault(plannerError(error, lang));
          }
        }
        return true;
      } catch {
        if (sequence === reads.current && !background) setLoadErrorQuery(query);
        return false;
      }
    },
    [cancelTextDraft, lang, page, query],
  );

  useEffect(() => {
    const initial = window.setTimeout(
      () => void refresh(),
      search.trim() ? 220 : 0,
    );
    const sync = () => {
      if (!document.hidden && !writing.current) void refresh(true);
    };
    const timer = window.setInterval(sync, 30_000);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      invalidateReads();
      clearTimeout(initial);
      clearInterval(timer);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [invalidateReads, refresh, profile.timeZone, search]);

  async function mutate(operation: Mutation, plannerWrite = true) {
    if (writing.current) return;
    cancelTextDraft();
    writing.current = true;
    setBusy(true);
    setFault("");
    setFeedback("");
    reads.current++;
    try {
      await operation();
      setPending(undefined);
      if (plannerWrite) {
        setEditor(undefined);
        await refresh();
      }
      setFeedback(t.updated);
    } catch (error) {
      setFault(plannerError(error, lang));
      const unknown =
        !(error instanceof ApiError) ||
        error.status === 0 ||
        error.status >= 500;
      if (unknown && plannerWrite) setPending(() => operation);
      else {
        setPending(undefined);
        if (error instanceof ApiError && error.status === 409) {
          const loaded = await refresh();
          if (loaded) setFault(common.conflict);
        }
      }
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  async function reread() {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    if (await refresh()) {
      setEditor(undefined);
      setPending(undefined);
      setFault("");
    }
    writing.current = false;
    setBusy(false);
  }

  function changeTab(next: Tab) {
    if (next === tab) return;
    cancelTextDraft();
    setTab(next);
    setSearch("");
    setFilter("everything");
    setPage(0);
    setFault("");
    setFeedback("");
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function add(draft?: PlannerDraft, fromText = false) {
    setFault("");
    setEditor({ kind: "edit", id: crypto.randomUUID(), draft, fromText });
  }

  async function parseTextDraft() {
    const text = draftText.trim();
    if (
      !text ||
      !profile.aiConsent ||
      draftRequest.current ||
      writing.current ||
      pending
    )
      return;

    const controller = new AbortController();
    draftRequest.current = controller;
    draftButton.current?.focus({ preventScroll: true });
    setDraftFault("");
    setDrafting(true);
    try {
      const draft = await plannerApi.draft(text, controller.signal);
      if (controller.signal.aborted) return;
      add(draft, true);
    } catch (error) {
      if (!controller.signal.aborted)
        setDraftFault(plannerError(error, lang, true));
    } finally {
      if (!controller.signal.aborted) {
        draftRequest.current = null;
        setDrafting(false);
      }
    }
  }

  const today = board?.today ?? profile.today;
  const tomorrowDate = new Date(`${today}T12:00:00Z`);
  tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1);
  const tomorrow = tomorrowDate.toISOString().slice(0, 10);
  const items = board?.items ?? [];
  const overview = [
    { id: "today", Icon: CalendarDays },
    { id: "overdue", Icon: Bell },
    { id: "done", Icon: CheckCircle2 },
  ] as const;
  const recovery = (
    <>
      <button
        type="button"
        className="button secondary"
        onClick={() => void reread()}
        disabled={busy}
      >
        {t.reread}
      </button>
      <button
        type="button"
        className="button primary"
        onClick={() => pending && void mutate(pending)}
        disabled={busy}
      >
        {common.retry}
      </button>
    </>
  );
  const edit = (item: PlannerItem) => {
    cancelTextDraft();
    setFault("");
    setEditor({ kind: "edit", id: item.id, item });
  };
  const editedId = editor?.kind === "edit" ? editor.item?.id : undefined;
  const newest = items.find((item) => item.id === editedId);
  const editorChanged =
    (editor?.kind === "edit" &&
      newest &&
      newest.version !== editor.item?.version) ||
    fault === common.conflict;

  return (
    <div className="app-shell planner-shell">
      <a className="planner-skip" href="#planner-content">
        {t.openContent}
      </a>
      <aside className="sidebar">
        <nav
          aria-label={t.title}
          style={
            {
              "--slot": tabs.findIndex((entry) => entry.id === tab),
            } as CSSProperties
          }
        >
          {tabs.map(({ id, Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={tab === id ? "page" : undefined}
              className={tab === id ? "selected" : ""}
              title={t[id]}
              disabled={busy || !!pending}
              onClick={() => changeTab(id)}
            >
              <Icon />
              <span className="nav-label">{t[id]}</span>
            </button>
          ))}
        </nav>
      </aside>

      <main
        className="main-content planner-main"
        id="planner-content"
        tabIndex={-1}
      >
        <header className="planner-header">
          <div>
            {tab === "today" && (
              <p className="planner-date">
                {dateLabel(today, lang, {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                })}
              </p>
            )}
            <h1 id="planner-title">{tab === "today" ? t.title : t[tab]}</h1>
          </div>
          {tab === "settings" && !!telegram()?.initData && (
            <InstallWebApp
              lang={lang}
              initialApp="/planner"
              open={installOpen}
              onOpenChange={setInstallOpen}
            />
          )}
          {tab !== "settings" && (
            <div className="planner-add-actions">
              {profile.aiConsent && (
                <button
                  className="button secondary planner-mic"
                  type="button"
                  disabled={busy || !!pending}
                  title={t.voice}
                  aria-label={t.voice}
                  onClick={() => {
                    cancelTextDraft();
                    setFault("");
                    setEditor({ kind: "voice" });
                  }}
                >
                  <Mic size={21} strokeWidth={1.85} aria-hidden="true" />
                </button>
              )}
              <AddButton
                label={t.add}
                aria-haspopup="dialog"
                disabled={busy || !!pending}
                onClick={() => {
                  cancelTextDraft();
                  add();
                }}
              />
            </div>
          )}
        </header>

        {tab !== "settings" && profile.aiConsent && (
          <form
            className="planner-text-draft"
            onSubmit={(event) => {
              event.preventDefault();
              void parseTextDraft();
            }}
          >
            <label htmlFor="planner-task-description">{t.describeTask}</label>
            <div className="composer">
              <textarea
                id="planner-task-description"
                aria-describedby="planner-text-draft-info"
                value={draftText}
                onChange={(event) => {
                  setDraftText(event.target.value);
                  setDraftFault("");
                }}
                maxLength={2000}
                placeholder={t.example}
                rows={2}
                readOnly={drafting}
                disabled={busy || !!pending}
              />
              <div className="planner-text-draft-footer">
                <p className="hint" id="planner-text-draft-info">
                  {t.textDraftInfo}
                </p>
                <button
                  ref={draftButton}
                  type="submit"
                  className="button primary"
                  aria-disabled={drafting || undefined}
                  disabled={busy || !!pending || !draftText.trim()}
                >
                  {t.parseTask}
                </button>
              </div>
            </div>
            {drafting && (
              <p className="hint" role="status">
                {t.processing}
              </p>
            )}
            {draftFault && (
              <p className="fault" role="alert">
                {draftFault}
              </p>
            )}
          </form>
        )}

        {tab !== "settings" && !board && !loadError && (
          <p className="hint" role="status">
            {common.loading}
          </p>
        )}
        {tab !== "settings" && loadError && (
          <div className="planner-feedback" role="alert">
            <p>{common.connection}</p>
            <button
              type="button"
              className="button secondary"
              disabled={busy || !!pending}
              onClick={() => void refresh()}
            >
              {common.retry}
            </button>
          </div>
        )}
        {fault && !editor && (
          <div className="planner-feedback" role="alert">
            <p>{fault}</p>
            {pending && recovery}
          </div>
        )}
        <p className="sr-only" role="status">
          {feedback}
        </p>

        {tab === "settings" && (
          <Preferences
            key={profile.version}
            showCurrency={false}
            profile={profile}
            t={common}
            busy={busy}
            onSave={(value) =>
              mutate(async () => {
                const updated = await request(
                  "/profile",
                  profileSchema,
                  "PUT",
                  value,
                );
                onProfile(updated);
              }, false)
            }
            logout={() =>
              void mutate(async () => {
                await request("/auth/logout", nothing, "POST");
                onLogout();
              }, false)
            }
          />
        )}

        {tab === "today" && (
          <dl className="planner-summary" aria-label={t.agenda}>
            {overview.map(({ id, Icon }) => (
              <div className="planner-metric" data-status={id} key={id}>
                <dt>{t.groups[id]}</dt>
                <dd>
                  <span className="planner-metric-icon" aria-hidden="true">
                    <Icon size={19} strokeWidth={1.8} />
                  </span>
                  <strong>{snapshot?.board.counts[id] ?? "—"}</strong>
                </dd>
              </div>
            ))}
          </dl>
        )}

        {tab === "all" && (
          <div className="planner-tools">
            <label className="planner-search">
              <Search size={19} aria-hidden="true" />
              <span className="sr-only">{t.search}</span>
              <input
                type="search"
                maxLength={120}
                disabled={busy || !!pending}
                value={search}
                placeholder={t.search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(0);
                }}
              />
            </label>
            <div className="planner-filters" role="group" aria-label={t.filter}>
              {filters.map((value) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={filter === value}
                  disabled={busy || !!pending}
                  onClick={() => {
                    setFilter(value);
                    setPage(0);
                  }}
                >
                  {value === "everything" || value === "active"
                    ? t[value]
                    : t.groups[value]}
                </button>
              ))}
            </div>
          </div>
        )}

        {tab !== "settings" && board && (
          <section
            className="planner-board"
            aria-labelledby={
              tab === "today" ? "planner-list-heading" : "planner-title"
            }
          >
            {tab === "today" && <h2 id="planner-list-heading">{t.agenda}</h2>}
            {items.length ? (
              statuses.map((status) => {
                const group = items.filter((item) => item.status === status);
                return (
                  group.length > 0 && (
                    <TaskGroup
                      key={status}
                      status={status}
                      items={group}
                      lang={lang}
                      disabled={busy || !!pending}
                      edit={edit}
                      complete={(item) =>
                        void mutate(async () => {
                          await plannerApi.complete(item);
                        })
                      }
                    />
                  )
                );
              })
            ) : (
              <EmptyTasks
                completed={tab === "today"}
                title={
                  tab === "today"
                    ? t.todayEmpty
                    : search || filter !== "everything"
                      ? t.noResults
                      : t.allEmpty
                }
                hint={
                  tab === "today"
                    ? t.todayEmptyHint
                    : search || filter !== "everything"
                      ? t.noResultsHint
                      : t.allEmptyHint
                }
              />
            )}
            {(page > 0 || board.hasMore) && (
              <div className="planner-pagination">
                {page > 0 && (
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy || !!pending}
                    onClick={() => setPage(page - 1)}
                  >
                    {t.previous}
                  </button>
                )}
                {board.hasMore && (
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy || !!pending}
                    onClick={() => setPage(page + 1)}
                  >
                    {t.next}
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        {editor?.kind === "voice" && (
          <VoiceDraft
            lang={lang}
            onDraft={add}
            manual={() => add()}
            onClose={() => setEditor(undefined)}
          />
        )}
        {editor?.kind === "edit" && (
          <ItemEditor
            key={editor.id}
            lang={lang}
            item={editor.item}
            draft={editor.draft}
            today={today}
            tomorrow={tomorrow}
            busy={busy}
            pending={!!pending || !!editorChanged}
            fault={fault || (editorChanged ? common.conflict : "")}
            recovery={
              pending ? (
                recovery
              ) : (
                <button
                  type="button"
                  className="button primary"
                  onClick={() => void reread()}
                >
                  {t.reread}
                </button>
              )
            }
            onClose={() => {
              setEditor(undefined);
              setFault("");
            }}
            onSave={(value: PlannerInput) =>
              void mutate(async () => {
                await plannerApi.save(editor.id, value);
                if (editor.fromText) setDraftText("");
              })
            }
            onDelete={() => {
              const item = editor.item;
              if (item)
                void mutate(async () => {
                  await plannerApi.remove(item);
                });
            }}
          />
        )}
      </main>
    </div>
  );
}
