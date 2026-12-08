import { useEffect, useRef, useState } from "react";
import {
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  ScanSearch,
  Sparkles,
} from "lucide-react";
import { dictionaries, type Language } from "@/lib/i18n";
import type { ChessGame, ChessSummary } from "./api";
import Board, { initialFen, type MoveMark } from "./board";
import { chessCopy } from "./copy";
import { useOnlyMyMoves } from "./preferences";
import {
  EngineReview,
  MoveReview,
  moveLabel,
  QualityIcon,
} from "./engine-review";

export function gameName(game: ChessSummary, lang: Language) {
  return `${game.white ?? chessCopy[lang].white} · ${game.black ?? chessCopy[lang].black}`;
}

/** The user's side when the saved username matches exactly one player. */
export function playerSide(
  game: Pick<ChessSummary, "white" | "black">,
  username?: string | null,
) {
  const name = username?.trim().toLowerCase();
  const white = !!name && name === game.white?.trim().toLowerCase();
  const black = !!name && name === game.black?.trim().toLowerCase();
  return white === black ? undefined : white ? "white" : "black";
}

/** Win, loss or draw from the user's side; a draw needs no side. */
export function outcome(
  result: ChessSummary["result"],
  side?: "white" | "black",
) {
  if (result === "1/2-1/2") return "draw";
  if (result === "*" || !side) return undefined;
  return (result === "1-0") === (side === "white") ? "win" : "loss";
}

export function resultLabel(result: ChessSummary["result"]) {
  return result === "1/2-1/2"
    ? "½–½"
    : result === "*"
      ? "—"
      : result.replace("-", "–");
}

type Move = ChessGame["moves"][number];
type Quality = NonNullable<ChessGame["analysis"]>["moves"][number]["quality"];

export default function GameReview({
  game,
  lang,
  username,
  aiConsent,
  busy,
  onRetry,
  onExplain,
  onOpenSettings,
}: {
  game: ChessGame;
  lang: Language;
  username?: string | null;
  aiConsent: boolean;
  busy: boolean;
  onRetry: () => void;
  onExplain: (ply: number) => Promise<string | undefined>;
  onOpenSettings: () => void;
}) {
  const t = chessCopy[lang];
  const common = dictionaries[lang];
  const [ply, setPly] = useState(0);
  const [manuallyFlipped, setManuallyFlipped] = useState(false);
  const [overview, setOverview] = useState(false);
  // Each move has two positions: before it and after it. Choosing a move
  // opens "before", a second tap toggles; the arrows walk through both.
  const [showBefore, setShowBefore] = useState(false);
  const [onlyMyMoves] = useOnlyMyMoves();
  const boardPosition = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLOListElement>(null);
  const details = useRef<HTMLDivElement>(null);
  // The overview toggle sits in the move bar; bring its content into view.
  useEffect(() => {
    if (overview) details.current?.scrollIntoView({ block: "nearest" });
  }, [overview]);

  const mySide = playerSide(game.game, username);
  const identified = !!mySide;
  const flipped = identified ? mySide === "black" : manuallyFlipped;
  const names = {
    white: game.game.white ?? t.white,
    black: game.game.black ?? t.black,
  };
  // With a known side the strip and buttons can step through own half-moves only.
  const mineOnly = onlyMyMoves && !!mySide;
  const stripMoves = mineOnly
    ? game.moves.filter((item) => item.side === mySide)
    : game.moves;
  const steps = [0, ...stripMoves.map((item) => item.ply)];
  const previousStep = steps.findLast((step) => step < ply);
  const nextStep = steps.find((step) => step > ply);
  const tone = (side: "white" | "black"): MoveMark["tone"] =>
    !mySide ? "last" : side === mySide ? "mine" : "opponent";
  const players = flipped
    ? { top: names.white, bottom: names.black }
    : { top: names.black, bottom: names.white };

  const analysis = game.analysis;
  const move = game.moves[ply - 1];
  const review = analysis?.moves[ply - 1];
  const recommendation = review?.recommendation;
  const reanalysis = game.errorCode === "chess_engine_reanalysis_required";
  const before = showBefore && !!move;
  const fen = move
    ? before
      ? move.beforeFen
      : move.afterFen
    : (game.moves[0]?.beforeFen ?? initialFen);
  // The opponent's reply context: show the previous half-move next to this one.
  // Before the move only the half-move that led to that position is marked.
  const previousMove = mySide || before ? game.moves[ply - 2] : undefined;
  const marks: MoveMark[] = [];
  if (previousMove)
    marks.push({ ...previousMove, tone: tone(previousMove.side) });
  if (move && !before) marks.push({ ...move, tone: tone(move.side) });
  const evaluation = !analysis
    ? undefined
    : before
      ? review?.before
      : (review?.after ?? analysis.moves[0]?.before);
  const bestShown = !before && recommendation && review.quality !== "best";

  // Keep the selected move visible inside the strip without scrolling the page.
  useEffect(() => {
    const list = strip.current;
    const selected = list?.querySelector<HTMLElement>("[aria-current='step']");
    if (!list) return;
    if (!selected) {
      list.scrollTo({ left: 0, top: 0 });
      return;
    }
    const box = list.getBoundingClientRect();
    const item = selected.getBoundingClientRect();
    list.scrollBy({
      left: item.left - box.left - (box.width - item.width) / 2,
      top:
        item.top < box.top || item.bottom > box.bottom
          ? item.top - box.top - (box.height - item.height) / 2
          : 0,
    });
  }, [ply]);

  // Choosing a move opens the position before it; a second tap shows after.
  function go(next: number) {
    setShowBefore(true);
    setPly(Math.max(0, Math.min(next, game.moves.length)));
  }

  // Forward: before → after → the next move's before; back mirrors it.
  const canStepBack = !!move;
  const canStepForward = before || nextStep !== undefined;

  function stepForward() {
    if (before) setShowBefore(false);
    else if (nextStep !== undefined) {
      setPly(nextStep);
      setShowBefore(true);
    }
  }

  function stepBack() {
    if (!move) return;
    if (!before) setShowBefore(true);
    else {
      setPly(previousStep ?? 0);
      setShowBefore(false);
    }
  }

  function jump(next: number) {
    go(next);
    setOverview(false);
    requestAnimationFrame(() =>
      boardPosition.current?.scrollIntoView({ block: "nearest" }),
    );
  }

  return (
    <article className="chess-review">
      <h2 className="sr-only">
        {game.game.title ? `${game.game.title} · ` : ""}
        {gameName(game.game, lang)} · {resultLabel(game.game.result)}
      </h2>

      <div className="chess-review-grid">
        <div className="chess-stage">
          <div
            className="chess-replay-position"
            ref={boardPosition}
            tabIndex={0}
            aria-label={t.board}
            onKeyDown={(event) => {
              if (event.target !== event.currentTarget) return;
              if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                event.preventDefault();
                if (event.key === "ArrowLeft") stepBack();
                else stepForward();
              }
            }}
          >
            <Board
              fen={fen}
              flipped={flipped}
              players={players}
              whiteChances={evaluation?.whiteChances}
              label={
                move
                  ? `${t.board} · ${before ? `${t.beforeMove} ` : ""}${moveLabel(move)}${bestShown ? ` · ${t.bestMove}: ${recommendation.moves[0]}` : ""}`
                  : `${t.board} · ${t.start}`
              }
              marks={marks}
              best={
                bestShown
                  ? { from: recommendation.from, to: recommendation.to }
                  : undefined
              }
            />
          </div>

          <div className="chess-moves-bar">
            <button
              type="button"
              className="icon-button"
              disabled={!canStepBack}
              onClick={stepBack}
              aria-label={common.previous}
            >
              <ChevronLeft aria-hidden="true" size={22} />
            </button>
            <MoveStrip
              ref={strip}
              moves={stripMoves}
              mySide={mySide}
              analysis={analysis}
              ply={ply}
              label={t.moves}
              qualities={t.qualities}
              before={before}
              onSelect={(next) =>
                next === ply ? setShowBefore((value) => !value) : go(next)
              }
            />
            <button
              type="button"
              className="icon-button"
              disabled={!canStepForward}
              onClick={stepForward}
              aria-label={common.next}
            >
              <ChevronRight aria-hidden="true" size={22} />
            </button>
            {!identified && (
              <button
                type="button"
                className="icon-button"
                onClick={() => setManuallyFlipped((value) => !value)}
                aria-label={t.flip}
                aria-pressed={manuallyFlipped}
                title={t.flip}
              >
                <ArrowDownUp aria-hidden="true" size={20} />
              </button>
            )}
            {analysis && (
              <button
                type="button"
                className="icon-button chess-overview-toggle"
                onClick={() => setOverview((value) => !value)}
                aria-label={t.tabOverview}
                aria-pressed={overview}
                title={t.tabOverview}
              >
                <ScanSearch aria-hidden="true" size={20} />
              </button>
            )}
            <output className="sr-only" aria-live="polite">
              {move
                ? `${before ? `${t.beforeMove} ` : ""}${moveLabel(move)}`
                : t.start}
            </output>
          </div>
        </div>

        <div className="chess-details" ref={details}>
          {!analysis && (
            <section className="chess-status" aria-live="polite">
              <h3>{reanalysis ? t.overview : t[game.game.status]}</h3>
              <p>
                {reanalysis
                  ? t.reanalysis
                  : game.game.status !== "failed"
                    ? t.waiting
                    : game.errorCode === "chess_engine_invalid_response"
                      ? t.invalidAnalysis
                      : t.unavailable}
              </p>
              {game.game.status === "failed" && (
                <button
                  type="button"
                  disabled={busy}
                  className="button primary"
                  onClick={onRetry}
                >
                  {reanalysis ? t.analyzeAgain : common.retry}
                </button>
              )}
            </section>
          )}

          {analysis && !overview && (
            <section className="chess-tab-panel" aria-label={t.analysis}>
              {move && review ? (
                <>
                  <h3>{moveLabel(move)}</h3>
                  <MoveReview
                    key={ply}
                    review={review}
                    lang={lang}
                    ai={{
                      state: !aiConsent
                        ? "disabled"
                        : !mySide
                          ? "sideUnknown"
                          : move.side === mySide
                            ? "mine"
                            : "opponent",
                      text: game.explanations.find((item) => item.ply === ply)
                        ?.text,
                      onExplain: () => onExplain(ply),
                      onOpenSettings,
                    }}
                  />
                </>
              ) : game.summary ? (
                <GameSummary text={game.summary} lang={lang} />
              ) : (
                <p className="chess-muted">{t.selectMove}</p>
              )}
            </section>
          )}

          {analysis && overview && (
            <section className="chess-tab-panel" aria-label={t.overview}>
              {game.summary && <GameSummary text={game.summary} lang={lang} />}
              <EngineReview
                analysis={analysis}
                moves={game.moves}
                names={names}
                mySide={mySide}
                ply={ply}
                lang={lang}
                onSelect={go}
                onJump={jump}
              />
            </section>
          )}
        </div>
      </div>
    </article>
  );
}

/** AI teaser of the whole game, written once after the Stockfish analysis. */
function GameSummary({ text, lang }: { text: string; lang: Language }) {
  return (
    <div className="chess-ai-note">
      <p className="chess-ai-label">
        <Sparkles size={16} aria-hidden="true" />
        {chessCopy[lang].gameSummary}
      </p>
      <p>{text}</p>
    </div>
  );
}

function MoveStrip({
  ref,
  moves,
  mySide,
  analysis,
  ply,
  label,
  qualities,
  before,
  onSelect,
}: {
  ref: React.Ref<HTMLOListElement>;
  moves: Move[];
  mySide?: "white" | "black";
  analysis: ChessGame["analysis"];
  ply: number;
  label: string;
  qualities: Record<Quality, string>;
  /** The selected move is shown as the position before it. */
  before: boolean;
  onSelect: (ply: number) => void;
}) {
  return (
    <ol className="chess-strip" ref={ref} aria-label={label}>
      {moves.map((item) => {
        const quality = analysis?.moves[item.ply - 1]?.quality;

        return (
          <li
            key={item.ply}
            data-side={item.side}
            data-owner={mySide && (item.side === mySide ? "mine" : "opponent")}
          >
            <button
              type="button"
              data-quality={quality}
              aria-current={item.ply === ply ? "step" : undefined}
              data-before={(item.ply === ply && before) || undefined}
              aria-label={
                quality
                  ? `${moveLabel(item)} · ${qualities[quality]}`
                  : moveLabel(item)
              }
              onClick={() => onSelect(item.ply)}
            >
              <span className="chess-strip-number" aria-hidden="true">
                {item.moveNumber}
              </span>
              {quality && <QualityIcon quality={quality} size={15} />}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
