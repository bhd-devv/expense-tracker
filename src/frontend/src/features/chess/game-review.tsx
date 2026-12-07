import { useState } from "react";
import {
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import { dictionaries, type Language } from "@/lib/i18n";
import type { ChessGame, ChessSummary } from "./api";
import Board, { initialFen } from "./board";
import { chessCopy } from "./copy";

export function gameName(game: ChessSummary, lang: Language) {
  return `${game.white ?? chessCopy[lang].white} · ${game.black ?? chessCopy[lang].black}`;
}

export function resultLabel(result: ChessSummary["result"]) {
  return result === "1/2-1/2"
    ? "½–½"
    : result === "*"
      ? "—"
      : result.replace("-", "–");
}

export default function GameReview({
  game,
  lang,
  busy,
  onRetry,
}: {
  game: ChessGame;
  lang: Language;
  busy: boolean;
  onRetry: () => void;
}) {
  const t = chessCopy[lang];
  const common = dictionaries[lang];
  const [ply, setPly] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [before, setBefore] = useState(false);
  const move = game.moves[ply - 1];
  const annotation = game.analysis?.moves[ply - 1];
  const overview = game.analysis?.overview;
  const fen = move
    ? before
      ? move.beforeFen
      : move.afterFen
    : (game.moves[0]?.beforeFen ?? initialFen);
  const playedOn =
    game.game.playedOn &&
    new Intl.DateTimeFormat(lang === "uk" ? "uk-UA" : "en-GB", {
      dateStyle: "medium",
      timeZone: "UTC",
    }).format(new Date(game.game.playedOn));

  function go(next: number) {
    setPly(Math.max(0, Math.min(next, game.moves.length)));
    setBefore(false);
  }

  return (
    <article className="chess-review">
      <header className="chess-game-heading">
        <div>
          <h2>{gameName(game.game, lang)}</h2>
          {(playedOn || game.event || game.site) && (
            <p>
              {[playedOn, game.event, game.site].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>
        <span className="chess-result">{resultLabel(game.game.result)}</span>
      </header>
      <div className="chess-review-grid">
        <div className="chess-replay">
          <div
            className="chess-replay-position"
            tabIndex={0}
            aria-label={t.board}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                event.preventDefault();
                go(ply + (event.key === "ArrowLeft" ? -1 : 1));
              }
            }}
          >
            <Board
              fen={fen}
              flipped={flipped}
              label={
                move
                  ? `${t.board} · ${moveLabel(move)} · ${t[before ? "before" : "after"]}`
                  : `${t.board} · ${t.start}`
              }
              from={before ? undefined : move?.from}
              to={before ? undefined : move?.to}
            />
          </div>
          <div className="chess-controls">
            <button
              type="button"
              className="icon-button"
              disabled={ply === 0}
              onClick={() => go(0)}
              aria-label={t.start}
            >
              <ChevronsLeft aria-hidden="true" size={20} />
            </button>
            <button
              type="button"
              className="icon-button"
              disabled={ply === 0}
              onClick={() => go(ply - 1)}
              aria-label={common.previous}
            >
              <ChevronLeft aria-hidden="true" size={20} />
            </button>
            <output className="chess-ply" aria-live="polite">
              {ply} / {game.moves.length}
            </output>
            <button
              type="button"
              className="icon-button"
              disabled={ply === game.moves.length}
              onClick={() => go(ply + 1)}
              aria-label={common.next}
            >
              <ChevronRight aria-hidden="true" size={20} />
            </button>
            <button
              type="button"
              className="icon-button"
              disabled={ply === game.moves.length}
              onClick={() => go(game.moves.length)}
              aria-label={lang === "uk" ? "Останній хід" : "Last move"}
            >
              <ChevronsRight aria-hidden="true" size={20} />
            </button>
            <button
              type="button"
              className="icon-button chess-flip"
              onClick={() => setFlipped((value) => !value)}
              aria-label={t.flip}
            >
              <ArrowDownUp aria-hidden="true" size={18} />
            </button>
          </div>
        </div>
        <div className="chess-move-column">
          {move && (
            <section
              className="chess-panel chess-annotation"
              aria-label={t.analysis}
            >
              <div className="chess-panel-header">
                <h3>{moveLabel(move)}</h3>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setBefore((value) => !value)}
                >
                  {t[before ? "after" : "before"]}
                </button>
              </div>
              {annotation && (
                <>
                  <p
                    className="chess-quality"
                    data-quality={annotation.quality}
                  >
                    {t.qualities[annotation.quality]}
                  </p>
                  <p>{annotation.explanation}</p>
                  <div className="chess-recommendation">
                    <span>{t.best}</span>
                    <strong>{annotation.bestMove}</strong>
                  </div>
                </>
              )}
            </section>
          )}
          <div className="chess-panel chess-notation">
            <h3>{t.moves}</h3>
            <table>
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">{t.white}</th>
                  <th scope="col">{t.black}</th>
                </tr>
              </thead>
              <tbody>
                {moveRows(game.moves).map(({ number, white, black }) => (
                  <tr key={number}>
                    <th scope="row">{number}</th>
                    {[white, black].map((item, index) => (
                      <td key={index}>
                        {item ? (
                          <button
                            type="button"
                            data-quality={
                              game.analysis?.moves[item.ply - 1]?.quality
                            }
                            aria-current={item.ply === ply ? "step" : undefined}
                            aria-label={moveLabel(item)}
                            onClick={() => go(item.ply)}
                          >
                            {item.san}
                          </button>
                        ) : (
                          "—"
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      {overview ? (
        <section className="chess-panel chess-overview">
          <h3>{t.overview}</h3>
          <p>{overview.summary}</p>
          <h4>{t.turningPoint}</h4>
          <p>{overview.turningPoint}</p>
          <h4>{t.training}</h4>
          <ul>
            {overview.trainingPlan.map((text, index) => (
              <li key={index}>{text}</li>
            ))}
          </ul>
        </section>
      ) : (
        <section className="chess-panel chess-overview">
          <h3>{t[game.game.status]}</h3>
          <p role="status">
            {game.game.status !== "failed"
              ? t.waiting
              : game.errorCode === "chess_ai_invalid_response"
                ? t.invalidAnalysis
                : t.unavailable}
          </p>
          {game.game.status === "failed" && (
            <button
              type="button"
              disabled={busy}
              className="button secondary"
              onClick={onRetry}
            >
              {common.retry}
            </button>
          )}
        </section>
      )}
      <details className="chess-panel chess-source">
        <summary>{t.source}</summary>
        <pre>{game.pgn}</pre>
      </details>
    </article>
  );
}

type Move = ChessGame["moves"][number];

function moveLabel(move: Move) {
  return `${move.moveNumber}${move.side === "white" ? "." : "…"} ${move.san}`;
}

function moveRows(moves: Move[]) {
  const rows = new Map<
    number,
    { number: number; white?: Move; black?: Move }
  >();
  for (const move of moves) {
    const row = rows.get(move.moveNumber) ?? { number: move.moveNumber };
    row[move.side] = move;
    rows.set(move.moveNumber, row);
  }
  return Array.from(rows.values());
}
