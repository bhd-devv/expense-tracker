"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ChevronRight,
  Download,
  LoaderCircle,
  Plus,
  Settings,
  Trash2,
} from "lucide-react";
import BackButton from "@/components/back-button";
import {
  ApiError,
  authenticate,
  nothing,
  request,
  type Profile,
} from "@/lib/api";
import { dictionaries, language, type Language } from "@/lib/i18n";
import { applyTheme } from "@/lib/theme";
import { telegram } from "@/lib/telegram";
import InstallWebApp from "@/features/web-app/install";
import WebAppSignIn from "@/features/web-app/sign-in";
import Board, { initialFen } from "./board";
import GameReview, {
  gameName,
  outcome,
  playerSide,
  resultLabel,
} from "./game-review";
import { chessCopy } from "./copy";
import {
  chessExplanationSchema,
  chessGameSchema,
  chessPageSchema,
  type ChessGame,
  type ChessSummary,
} from "./api";
import type { components } from "@/lib/api-schema";
import ChessSettings from "./settings";
import OutcomeIcon from "./outcome-icon";

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

const gamesPath = "/chess/games";

export default function ChessApp() {
  const [profile, setProfile] = useState<Profile>();
  const [authError, setAuthError] = useState<
    "signIn" | "telegram" | "connection"
  >();
  const [attempt, setAttempt] = useState(0);
  const lang = language(profile?.language ?? "uk");
  const t = chessCopy[lang];
  const common = dictionaries[lang];

  useEffect(() => {
    let active = true;
    void authenticate()
      .then((user) => {
        if (active) setProfile(user);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setAuthError(
          error instanceof ApiError && error.code === "telegram_required"
            ? "signIn"
            : error instanceof ApiError && [401, 403].includes(error.status)
              ? "telegram"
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
    const update = () => applyTheme(profile.theme);
    update();
    const media = matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", update);
    const app = telegram();
    app?.onEvent("themeChanged", update);
    return () => {
      media.removeEventListener("change", update);
      app?.offEvent("themeChanged", update);
    };
  }, [profile, lang]);

  return (
    <div className="chess-shell">
      <a className="chess-skip" href="#chess-main">
        {t.skip}
      </a>
      {profile ? (
        <ChessWorkspace
          key={profile.id}
          lang={lang}
          profile={profile}
          onProfileChange={setProfile}
          onExpired={() => {
            setProfile(undefined);
            setAuthError(telegram()?.initData ? "telegram" : "signIn");
          }}
        />
      ) : (
        <>
          <ChessHeader lang={lang} />
          <main className="chess-auth" id="chess-main">
            {authError === "signIn" ? (
              <WebAppSignIn lang={lang} appPath="/chess" />
            ) : (
              <>
                <p role={authError ? "alert" : "status"}>
                  {authError === "connection"
                    ? common.connection
                    : authError
                      ? common.telegramLaunch
                      : common.loading}
                </p>
                {authError && (
                  <button
                    className="button secondary"
                    onClick={() => {
                      setAuthError(undefined);
                      setAttempt((value) => value + 1);
                    }}
                  >
                    {common.retry}
                  </button>
                )}
              </>
            )}
          </main>
        </>
      )}
    </div>
  );
}

function installed() {
  return (
    matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && navigator.standalone === true)
  );
}

function ChessHeader({
  lang,
  start,
  children,
}: {
  lang: Language;
  start?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const [installOpen, setInstallOpen] = useState(false);
  const [prompt, setPrompt] = useState<InstallPrompt>();
  const [standalone, setStandalone] = useState(true);
  useEffect(() => {
    const media = matchMedia("(display-mode: standalone)");
    const sync = () => setStandalone(installed());
    function capture(event: Event) {
      if ("prompt" in event && typeof event.prompt === "function") {
        event.preventDefault();
        setPrompt(event as InstallPrompt);
      }
    }
    function clear() {
      setPrompt(undefined);
      setStandalone(true);
    }
    sync();
    media.addEventListener("change", sync);
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", clear);
    return () => {
      media.removeEventListener("change", sync);
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", clear);
    };
  }, []);
  return (
    <header className="chess-header">
      <h1 className="sr-only">{chessCopy[lang].title}</h1>
      <div className="chess-header-start">{start}</div>
      <div className="chess-header-actions">
        {standalone ? null : prompt && !telegram()?.initData ? (
          <button
            type="button"
            className="icon-button"
            aria-label={chessCopy[lang].install}
            title={chessCopy[lang].install}
            onClick={() => {
              void prompt.prompt().catch(() => setInstallOpen(true));
              setPrompt(undefined);
            }}
          >
            <Download size={21} aria-hidden="true" />
          </button>
        ) : (
          <InstallWebApp
            lang={lang}
            initialApp="/chess"
            open={installOpen}
            onOpenChange={setInstallOpen}
          />
        )}
        {children}
      </div>
    </header>
  );
}

function ChessWorkspace({
  lang,
  profile,
  onProfileChange,
  onExpired,
}: {
  lang: Language;
  profile: Profile;
  onProfileChange: (profile: Profile) => void;
  onExpired: () => void;
}) {
  const t = chessCopy[lang];
  const common = dictionaries[lang];
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{
    page: number;
    value: Awaited<ReturnType<typeof readPage>>;
  }>();
  const [selectedId, setSelectedId] = useState<string>();
  const [game, setGame] = useState<ChessGame>();
  const [importing, setImporting] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const [pgn, setPgn] = useState("");
  const [pending, setPending] =
    useState<components["schemas"]["CreateChessGameRequest"]>();
  const [busy, setBusy] = useState(false);
  const [listError, setListError] = useState("");
  const [gameError, setGameError] = useState("");
  const [formError, setFormError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const importField = useRef<HTMLTextAreaElement>(null);
  const items = data?.page === page ? data.value.items : undefined;
  const activeGame = game?.game.id === selectedId ? game : undefined;
  const showImport = importing || (!selectedId && items?.length === 0);
  const hasGames = !!items?.length || page > 0;
  // On phones the list and the selected game are separate screens.
  const detail = showImport || opened;
  const canGoBack = detail && hasGames;
  const waiting =
    activeGame?.game.status === "queued" ||
    activeGame?.game.status === "processing";
  const listWaiting =
    items?.some(
      (item) => item.status === "queued" || item.status === "processing",
    ) ?? false;

  const expired = useRef(onExpired);
  useEffect(() => {
    expired.current = onExpired;
  }, [onExpired]);
  const errorText = useCallback(
    (error: unknown) => {
      if (!(error instanceof ApiError)) return common.connection;
      if (error.status === 401) expired.current();
      if (error.code === "invalid_pgn") return t.invalidPgn;
      if (error.code === "pgn_too_long") return t.longPgn;
      if (error.code === "chess_queue_full") return t.queueFull;
      if (error.code === "chess_ai_config") return t.aiConfig;
      if (
        error.code === "chess_ai_unavailable" ||
        error.code === "chess_ai_invalid_response"
      )
        return t.aiUnavailable;
      if (error.code === "ai_consent_required") return t.aiDisabled;
      if (error.code === "chess_side_unknown") return t.aiSideUnknown;
      if (error.code === "unknown") return t.unknown;
      if (error.status === 429) return common.rateLimit;
      return common.connection;
    },
    [t, common],
  );

  useEffect(() => {
    const controller = new AbortController();
    const load = () => {
      void readPage(page, controller.signal)
        .then((value) => {
          if (controller.signal.aborted) return;
          setListError("");
          setData({ page, value });
          if (value.items.length) {
            setSelectedId((id) => id ?? value.items[0].id);
          }
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) setListError(errorText(error));
        });
    };
    load();
    const poll = listWaiting ? window.setInterval(load, 9_000) : undefined;
    return () => {
      controller.abort();
      window.clearInterval(poll);
    };
  }, [page, refresh, listWaiting, errorText]);

  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    const id = selectedId;
    const load = () => {
      void request(
        `${gamesPath}/${id}`,
        chessGameSchema,
        "GET",
        undefined,
        controller.signal,
      )
        .then((value) => {
          if (controller.signal.aborted) return;
          setGameError("");
          setGame((current) =>
            current?.game.id === id && current.version > value.version
              ? current
              : value,
          );
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) setGameError(errorText(error));
        });
    };
    load();
    const poll = waiting ? window.setInterval(load, 6_000) : undefined;
    return () => {
      controller.abort();
      window.clearInterval(poll);
    };
  }, [selectedId, refresh, waiting, errorText]);

  function openImport() {
    setImporting(true);
    setOpened(true);
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => importField.current?.focus());
  }

  const goBack = useCallback(() => {
    setImporting(false);
    setOpened(false);
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    const app = telegram();
    const back =
      app?.initData && app.isVersionAtLeast("6.1") ? app.BackButton : undefined;
    if (!back || !canGoBack || settingsOpen) return;
    back.onClick(goBack);
    back.show();
    return () => {
      back.offClick(goBack);
      back.hide();
    };
  }, [canGoBack, settingsOpen, goBack]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !pgn.trim()) return;
    setBusy(true);
    setFormError("");
    const input =
      pending?.pgn === pgn ? pending : { requestId: crypto.randomUUID(), pgn };
    setPending(input);
    try {
      const value = await request(gamesPath, chessGameSchema, "POST", input);
      setGame(value);
      setSelectedId(value.game.id);
      setGameError("");
      setPgn("");
      setPending(undefined);
      setImporting(false);
      setOpened(true);
      setPage(0);
      setRefresh((current) => current + 1);
    } catch (error) {
      setFormError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function retry(target: ChessGame) {
    if (busy) return;
    setBusy(true);
    setGameError("");
    try {
      const input: components["schemas"]["RetryChessAnalysisRequest"] = {
        version: target.version,
      };
      const value = await request(
        `${gamesPath}/${target.game.id}/analysis`,
        chessGameSchema,
        "POST",
        input,
      );
      setGame(value);
    } catch (error) {
      setGameError(
        error instanceof ApiError && error.code === "unknown"
          ? lang === "uk"
            ? "Перевірте статус аналізу, перш ніж повторювати."
            : "Check the analysis status before retrying."
          : errorText(error),
      );
    } finally {
      setBusy(false);
    }
  }

  async function explain(
    target: ChessGame,
    ply: number,
  ): Promise<string | undefined> {
    try {
      const input: components["schemas"]["ExplainChessMoveRequest"] = {
        ply,
      };
      const value = await request(
        `${gamesPath}/${target.game.id}/explanations`,
        chessExplanationSchema,
        "POST",
        input,
      );
      setGame((current) =>
        current?.game.id === target.game.id
          ? {
              ...current,
              explanations: [
                ...current.explanations.filter((item) => item.ply !== ply),
                value,
              ],
            }
          : current,
      );
      return undefined;
    } catch (error) {
      return errorText(error);
    }
  }

  async function remove(target: ChessGame): Promise<string | undefined> {
    try {
      await request(`${gamesPath}/${target.game.id}`, nothing, "DELETE");
    } catch (error) {
      // Already gone (another device): the result is the same.
      if (!(error instanceof ApiError && error.status === 404))
        return errorText(error);
    }
    setData(
      (current) =>
        current && {
          ...current,
          value: {
            ...current.value,
            items: current.value.items.filter(
              (item) => item.id !== target.game.id,
            ),
          },
        },
    );
    setGame(undefined);
    setSelectedId(undefined);
    setOpened(false);
    setRefresh((value) => value + 1);
    window.scrollTo({ top: 0 });
    return undefined;
  }

  const reload = () => {
    setRefresh((value) => value + 1);
  };
  return (
    <>
      <ChessHeader
        lang={lang}
        start={
          canGoBack ? (
            <>
              <span className="chess-back">
                <BackButton onClick={goBack}>{t.history}</BackButton>
              </span>
              <h2 className="chess-title chess-title-wide">{t.history}</h2>
            </>
          ) : (
            <h2 className="chess-title">{t.history}</h2>
          )
        }
      >
        <button
          type="button"
          className="icon-button"
          aria-label={t.settings}
          title={t.settings}
          aria-haspopup="dialog"
          onClick={() => setSettingsOpen(true)}
        >
          <Settings size={21} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="button primary add-button"
          aria-label={t.add}
          title={t.add}
          onClick={openImport}
        >
          <Plus size={22} aria-hidden="true" />
        </button>
      </ChessHeader>
      {settingsOpen && (
        <ChessSettings
          profile={profile}
          lang={lang}
          onProfileChange={onProfileChange}
          onClose={() => setSettingsOpen(false)}
          onExpired={onExpired}
        />
      )}
      <main
        className="chess-workspace"
        id="chess-main"
        data-view={detail ? "detail" : "list"}
      >
        <aside
          className="chess-history"
          aria-labelledby="chess-history-heading"
        >
          <h2 id="chess-history-heading" className="sr-only">
            {t.history}
          </h2>
          {items?.length ? (
            <ul>
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-current={
                      item.id === selectedId && !showImport ? "true" : undefined
                    }
                    onClick={() => {
                      setGameError("");
                      setSelectedId(item.id);
                      setImporting(false);
                      setOpened(true);
                      window.scrollTo({ top: 0 });
                    }}
                  >
                    <GameRow
                      username={profile.chessUsername}
                      item={
                        item.id === activeGame?.game.id ? activeGame.game : item
                      }
                      lang={lang}
                    />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            !listError && (
              <p role={items ? undefined : "status"}>
                {items ? t.empty : common.loading}
              </p>
            )
          )}
          {listError && (
            <div className="chess-feedback">
              <p role="alert">{listError}</p>
              <button className="button secondary" onClick={reload}>
                {common.retry}
              </button>
            </div>
          )}
          {(page > 0 || data?.value.hasMore) && (
            <div className="chess-pagination">
              <button
                className="button secondary"
                disabled={page === 0}
                onClick={() => setPage((value) => value - 1)}
              >
                {common.previous}
              </button>
              <button
                className="button secondary"
                disabled={!items || !data?.value.hasMore}
                onClick={() => setPage((value) => value + 1)}
              >
                {common.next}
              </button>
            </div>
          )}
        </aside>

        <div className="chess-main-pane">
          {showImport ? (
            <div className="chess-import-workspace">
              <div className="chess-board-preview">
                <Board
                  fen={initialFen}
                  flipped={false}
                  label={`${t.board} · ${t.start}`}
                />
              </div>
              <form
                className="chess-panel chess-import"
                onSubmit={(event) => void submit(event)}
              >
                <h2>{t.importTitle}</h2>
                <p className="chess-muted">{t.importHint}</p>
                <label htmlFor="chess-pgn">{t.pgn}</label>
                <textarea
                  id="chess-pgn"
                  ref={importField}
                  value={pgn}
                  disabled={busy}
                  onChange={(event) => setPgn(event.currentTarget.value)}
                  maxLength={20_000}
                  placeholder={
                    '[Event "Live Chess"]\n[White "…"]\n[Black "…"]\n\n1. e4 e5 …'
                  }
                  aria-describedby={
                    formError ? "chess-import-error" : undefined
                  }
                  spellCheck={false}
                  required
                  rows={8}
                />
                {formError && (
                  <p
                    id="chess-import-error"
                    role="alert"
                    className="chess-error"
                  >
                    {formError}
                  </p>
                )}
                <p className="chess-privacy">{t.privacy}</p>
                <div className="chess-import-actions">
                  {selectedId && (
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() => {
                        setImporting(false);
                        setFormError("");
                      }}
                    >
                      {common.cancel}
                    </button>
                  )}
                  <button
                    className="button primary"
                    disabled={busy || !pgn.trim()}
                  >
                    {busy ? common.loading : t.importAction}
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <div className="chess-current">
              {gameError && (
                <div className="chess-feedback" role="alert">
                  <p>{gameError}</p>
                  <button className="button secondary" onClick={reload}>
                    {common.refresh}
                  </button>
                </div>
              )}
              {activeGame ? (
                <>
                  <GameReview
                    key={activeGame.game.id}
                    game={activeGame}
                    lang={lang}
                    username={profile.chessUsername}
                    aiConsent={profile.aiConsent}
                    busy={busy}
                    onRetry={() => void retry(activeGame)}
                    onExplain={(ply) => explain(activeGame, ply)}
                    onOpenSettings={() => setSettingsOpen(true)}
                  />
                  <DeleteGame
                    key={`delete-${activeGame.game.id}`}
                    lang={lang}
                    onDelete={() => remove(activeGame)}
                  />
                </>
              ) : selectedId && !gameError ? (
                <p role="status">{common.loading}</p>
              ) : null}
            </div>
          )}
        </div>
      </main>
    </>
  );
}

/** Two-step delete: the first tap asks, the second removes the game for good. */
function DeleteGame({
  lang,
  onDelete,
}: {
  lang: Language;
  onDelete: () => Promise<string | undefined>;
}) {
  const t = chessCopy[lang];
  const common = dictionaries[lang];
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    setDeleting(true);
    setError("");
    const failure = await onDelete();
    if (failure) {
      setError(failure);
      setDeleting(false);
    }
  }

  return (
    <section className="chess-delete" aria-label={t.deleteGame}>
      {asking ? (
        <>
          <p>{t.deleteConfirm}</p>
          {error && (
            <p role="alert" className="chess-error">
              {error}
            </p>
          )}
          <div className="chess-delete-actions">
            <button
              type="button"
              className="button secondary"
              disabled={deleting}
              onClick={() => {
                setAsking(false);
                setError("");
              }}
            >
              {common.cancel}
            </button>
            <button
              type="button"
              className="button secondary danger"
              disabled={deleting}
              onClick={() => void confirm()}
            >
              {deleting ? common.loading : t.deleteAction}
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          className="quiet danger"
          onClick={() => setAsking(true)}
        >
          <Trash2 size={18} aria-hidden="true" />
          {t.deleteGame}
        </button>
      )}
    </section>
  );
}

function GameRow({
  item,
  lang,
  username,
}: {
  item: ChessSummary;
  lang: Language;
  username?: string | null;
}) {
  const t = chessCopy[lang];
  const result = outcome(item.result, playerSide(item, username));
  const date = new Intl.DateTimeFormat(lang === "uk" ? "uk-UA" : "en-GB", {
    day: "numeric",
    month: "short",
    ...(item.playedOn ? { timeZone: "UTC" } : {}),
  }).format(new Date(item.playedOn ?? item.createdAt));
  const pending = item.status === "queued" || item.status === "processing";
  return (
    <>
      <span className="chess-game-text">
        <strong>{item.title ?? gameName(item, lang)}</strong>
        <span>
          {item.title && <>{gameName(item, lang)} · </>}
          {date} · {t.moveCount(Math.ceil(item.moveCount / 2))}
          {item.status !== "ready" && (
            <span className="chess-game-status" data-status={item.status}>
              {pending && (
                <LoaderCircle className="spin" size={14} aria-hidden="true" />
              )}
              {t[item.status]}
            </span>
          )}
        </span>
      </span>
      {result ? (
        <span
          className="chess-result"
          data-outcome={result}
          role="img"
          aria-label={t.outcomes[result]}
          title={t.outcomes[result]}
        >
          <OutcomeIcon value={result} />
        </span>
      ) : (
        <span className="chess-result">{resultLabel(item.result)}</span>
      )}
      <ChevronRight
        className="chess-row-chevron"
        size={20}
        aria-hidden="true"
      />
    </>
  );
}

function readPage(page: number, signal: AbortSignal) {
  return request(
    `${gamesPath}?page=${page}`,
    chessPageSchema,
    "GET",
    undefined,
    signal,
  );
}
