"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { ChessKnight, Download, Plus } from "lucide-react";
import { ApiError, authenticate, request, type Profile } from "@/lib/api";
import { dictionaries, language, type Language } from "@/lib/i18n";
import { applyTheme } from "@/lib/theme";
import { telegram } from "@/lib/telegram";
import InstallWebApp from "@/features/web-app/install";
import WebAppSignIn from "@/features/web-app/sign-in";
import Board, { initialFen } from "./board";
import GameReview, { gameName, resultLabel } from "./game-review";
import { chessCopy } from "./copy";
import { chessGameSchema, chessPageSchema, type ChessGame } from "./api";
import type { components } from "@/lib/api-schema";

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

function ChessHeader({
  lang,
  children,
}: {
  lang: Language;
  children?: React.ReactNode;
}) {
  const [installOpen, setInstallOpen] = useState(false);
  const [prompt, setPrompt] = useState<InstallPrompt>();
  useEffect(() => {
    function capture(event: Event) {
      if ("prompt" in event && typeof event.prompt === "function") {
        event.preventDefault();
        setPrompt(event as InstallPrompt);
      }
    }
    function clear() {
      setPrompt(undefined);
    }
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", clear);
    return () => {
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", clear);
    };
  }, []);
  return (
    <header className="chess-header">
      <div className="chess-heading">
        <span className="chess-mark">
          <ChessKnight aria-hidden="true" size={23} />
        </span>
        <div>
          <p>Lime Chess</p>
          <h1>{chessCopy[lang].title}</h1>
        </div>
      </div>
      <div className="chess-header-actions">
        {prompt && !telegram()?.initData ? (
          <button
            type="button"
            className="icon-button"
            aria-label={lang === "uk" ? "Встановити застосунок" : "Install app"}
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
  onExpired,
}: {
  lang: Language;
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
    requestAnimationFrame(() => importField.current?.focus());
  }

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

  const reload = () => {
    setRefresh((value) => value + 1);
  };
  return (
    <>
      <ChessHeader lang={lang}>
        <button type="button" className="button primary" onClick={openImport}>
          <Plus size={19} aria-hidden="true" />
          {t.add}
        </button>
      </ChessHeader>
      <main className="chess-workspace" id="chess-main">
        <aside
          className="chess-history"
          aria-labelledby="chess-history-heading"
        >
          <h2 id="chess-history-heading">{t.history}</h2>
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
                    }}
                  >
                    <strong>{gameName(item, lang)}</strong>
                    <span>
                      {resultLabel(item.result)} ·{" "}
                      {
                        t[
                          item.id === activeGame?.game.id
                            ? activeGame.game.status
                            : item.status
                        ]
                      }
                    </span>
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
              <div className="chess-panel-header">
                <h2>{t.importTitle}</h2>
                {selectedId && (
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => setImporting(false)}
                  >
                    {common.cancel}
                  </button>
                )}
              </div>
              <p>{t.importHint}</p>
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
                aria-describedby={formError ? "chess-import-error" : undefined}
                spellCheck={false}
                required
                rows={8}
              />
              {formError && (
                <p id="chess-import-error" role="alert" className="chess-error">
                  {formError}
                </p>
              )}
              <button className="button primary" disabled={busy || !pgn.trim()}>
                {busy ? common.loading : t.importAction}
              </button>
              <p className="chess-privacy">{t.privacy}</p>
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
              <GameReview
                key={activeGame.game.id}
                game={activeGame}
                lang={lang}
                busy={busy}
                onRetry={() => void retry(activeGame)}
              />
            ) : selectedId && !gameError ? (
              <p role="status">{common.loading}</p>
            ) : null}
          </div>
        )}
      </main>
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
