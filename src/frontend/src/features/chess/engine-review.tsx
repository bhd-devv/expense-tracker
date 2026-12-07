import { useId, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronsDown,
  LoaderCircle,
  Settings,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import { chessCopy } from "./copy";
import type { ChessGame } from "./api";
import type { Language } from "@/lib/i18n";

type Analysis = NonNullable<ChessGame["analysis"]>;
type EngineMove = Analysis["moves"][number];
type Move = ChessGame["moves"][number];
type Evaluation = EngineMove["before"];
type Quality = EngineMove["quality"];

const qualityIcons = {
  best: Star,
  good: Check,
  inaccuracy: ChevronDown,
  mistake: ChevronsDown,
  blunder: X,
} satisfies Record<Quality, unknown>;

export const errorQualities = ["inaccuracy", "mistake", "blunder"] as const;

export function isError(quality: Quality) {
  return (errorQualities as readonly Quality[]).includes(quality);
}

/** Round colour-coded badge; the meaning is always also given as text. */
export function QualityIcon({
  quality,
  size = 18,
}: {
  quality: Quality;
  size?: number;
}) {
  const Icon = qualityIcons[quality];
  return (
    <span
      className="chess-quality-icon"
      data-quality={quality}
      aria-hidden="true"
      style={{ inlineSize: size, blockSize: size }}
    >
      <Icon size={Math.round(size * 0.68)} strokeWidth={3} />
    </span>
  );
}

export function moveLabel(move: Move) {
  return `${move.moveNumber}${move.side === "white" ? "." : "…"} ${move.san}`;
}

export function evaluationText(value: Evaluation, lang: Language) {
  const t = chessCopy[lang];
  if (value.mateIn !== null && value.matingSide)
    return t.mate(t[value.matingSide], value.mateIn);
  if (value.centipawns === null) return "—";

  const format = new Intl.NumberFormat(lang, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    signDisplay: "exceptZero",
  });
  return format.format(value.centipawns / 100);
}

function percentage(value: number | null, lang: Language) {
  return value === null
    ? "—"
    : new Intl.NumberFormat(lang, {
        style: "percent",
        maximumFractionDigits: 1,
      }).format(value / 100);
}

export function QualityBadge({
  quality,
  lang,
}: {
  quality: Quality;
  lang: Language;
}) {
  return (
    <span className="chess-quality" data-quality={quality}>
      <QualityIcon quality={quality} />
      {chessCopy[lang].qualities[quality]}
    </span>
  );
}

/** AI explanations are offered only for the player's own moves. */
export interface MoveAi {
  state: "mine" | "opponent" | "sideUnknown" | "disabled";
  /** Cached comparison of the played move with the best move. */
  text?: string;
  onExplain: () => Promise<string | undefined>;
  onOpenSettings: () => void;
}

/** One note: why the played move falls short and what the best move gains. */
function AiExplanation({
  lang,
  ai,
  playedBest,
}: {
  lang: Language;
  ai: MoveAi;
  playedBest: boolean;
}) {
  const t = chessCopy[lang];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const hintId = useId();
  if (ai.text)
    return (
      <div className="chess-ai-note">
        <p className="chess-ai-label">
          <Sparkles size={16} aria-hidden="true" />
          {t.aiNote}
        </p>
        <p>{ai.text}</p>
      </div>
    );
  return (
    <div className="chess-ai-action">
      <button
        type="button"
        className="button secondary"
        disabled={busy || playedBest}
        aria-busy={busy}
        aria-describedby={playedBest ? hintId : undefined}
        onClick={async () => {
          setBusy(true);
          setError("");
          const failure = await ai.onExplain();
          setBusy(false);
          if (failure) setError(failure);
        }}
      >
        {busy ? (
          <LoaderCircle className="spin" size={18} aria-hidden="true" />
        ) : (
          <Sparkles size={18} aria-hidden="true" />
        )}
        {busy ? t.explaining : t.explainMove}
      </button>
      {playedBest && (
        <p className="chess-muted" id={hintId}>
          {t.playedBest}
        </p>
      )}
      {error && (
        <p className="chess-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function MoveReview({
  review,
  lang,
  ai,
}: {
  review: EngineMove;
  lang: Language;
  ai: MoveAi;
}) {
  const t = chessCopy[lang];
  const playedBest = review.quality === "best";
  const mine = ai.state === "mine";
  return (
    <div className="chess-move-review">
      <div className="chess-move-summary">
        <QualityBadge quality={review.quality} lang={lang} />
        <span className="chess-eval-change">
          <span className="sr-only">{t.evaluation}: </span>
          {evaluationText(review.before, lang)} →{" "}
          {evaluationText(review.after, lang)}
        </span>
      </div>

      {mine ? (
        <AiExplanation lang={lang} ai={ai} playedBest={playedBest} />
      ) : (
        playedBest && <p className="chess-muted">{t.playedBest}</p>
      )}
      {ai.state === "sideUnknown" && (
        <div className="chess-ai-hint">
          <p>{t.aiSideUnknown}</p>
          <button type="button" className="quiet" onClick={ai.onOpenSettings}>
            <Settings aria-hidden="true" />
            {t.openSettings}
          </button>
        </div>
      )}
      {ai.state === "disabled" && (
        <p className="chess-privacy">{t.aiDisabled}</p>
      )}

      <dl className="chess-move-metrics">
        <div>
          <dt>{t.moveAccuracy}</dt>
          <dd>{percentage(review.accuracy, lang)}</dd>
        </div>
        <div>
          <dt>{t.loss}</dt>
          <dd>
            {new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(
              review.loss,
            )}{" "}
            {t.points}
          </dd>
        </div>
      </dl>
    </div>
  );
}

/** Winning chances shift (percentage points) that counts as a turn. */
const turnThreshold = 10;

/**
 * The player's own moves that swung the game: a move that threw away at
 * least `turnThreshold` points, or one that cashed in the opponent's error
 * (chances grew that much since before the opponent's previous move).
 * The biggest six, in game order.
 */
function myTurningPoints(
  analysis: Analysis,
  moves: Move[],
  side: "white" | "black",
) {
  const chances = (value: Evaluation) =>
    side === "white" ? value.whiteChances : 100 - value.whiteChances;
  return analysis.moves
    .flatMap((review) => {
      if (moves[review.ply - 1]?.side !== side) return [];
      const lost = chances(review.after) - chances(review.before);
      if (lost <= -turnThreshold)
        return [
          {
            ply: review.ply,
            start: review.before,
            end: review.after,
            swing: lost,
          },
        ];
      const start = analysis.moves[review.ply - 2]?.before ?? review.before;
      const gained = chances(review.after) - chances(start);
      return gained >= turnThreshold
        ? [{ ply: review.ply, start, end: review.after, swing: gained }]
        : [];
    })
    .sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing))
    .slice(0, 6)
    .sort((a, b) => a.ply - b.ply);
}

export function EngineReview({
  analysis,
  moves,
  names,
  mySide,
  ply,
  lang,
  onSelect,
  onJump,
}: {
  analysis: Analysis;
  moves: Move[];
  names: { white: string; black: string };
  /** The player's side from the saved username; the chart is drawn from it. */
  mySide?: "white" | "black";
  ply: number;
  lang: Language;
  onSelect: (ply: number) => void;
  onJump: (ply: number) => void;
}) {
  const t = chessCopy[lang];
  const turningPoints = mySide
    ? myTurningPoints(analysis, moves, mySide)
    : analysis.keyPlies.flatMap((key) => {
        const review = analysis.moves[key - 1];
        return review
          ? [{ ply: key, start: review.before, end: review.after }]
          : [];
      });
  const initial = analysis.moves[0]?.before;
  const evaluations = initial
    ? [initial, ...analysis.moves.map((move) => move.after)]
    : [];
  const perspective = mySide ?? "white";
  // Upward bars always mean an advantage for the viewer (or White when unknown).
  const own = (value: Evaluation) =>
    perspective === "white"
      ? value
      : {
          ...value,
          centipawns: value.centipawns === null ? null : -value.centipawns,
        };
  const selected = evaluations[ply] && own(evaluations[ply]);
  const positionName = moves[ply - 1] ? moveLabel(moves[ply - 1]) : t.start;
  const positionValue = selected
    ? `${positionName} · ${evaluationText(selected, lang)}`
    : positionName;

  return (
    <div className="chess-overview">
      <div className="chess-side-scores">
        {(["white", "black"] as const).map((side) => (
          <section key={side} aria-label={`${t[side]}: ${names[side]}`}>
            <h4 className="chess-player" data-side={side}>
              {names[side]}
            </h4>
            <p className="chess-side-accuracy">
              <strong>{percentage(analysis[side].accuracy, lang)}</strong>
              <span>{t.accuracy}</span>
            </p>
            <ul className="chess-side-counts">
              {errorQualities.map((quality) => {
                const count =
                  analysis[side][
                    quality === "inaccuracy"
                      ? "inaccuracies"
                      : quality === "mistake"
                        ? "mistakes"
                        : "blunders"
                  ];
                return (
                  <li
                    key={quality}
                    data-quality={quality}
                    data-zero={count === 0}
                  >
                    <span className="sr-only">{t.qualities[quality]}: </span>
                    <QualityIcon quality={quality} size={20} />
                    <b>{count}</b>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      <ul className="chess-legend" aria-hidden="true">
        {errorQualities.map((quality) => (
          <li key={quality}>
            <QualityIcon quality={quality} size={16} />
            {t.qualities[quality]}
          </li>
        ))}
      </ul>

      <div className="chess-evaluation">
        <div className="chess-evaluation-heading">
          <label htmlFor="chess-evaluation-position">{t.chart}</label>
          <output htmlFor="chess-evaluation-position">{positionValue}</output>
        </div>
        <div className="chess-evaluation-bars">
          {evaluations.map((position, index) => {
            const chances =
              perspective === "white"
                ? position.whiteChances
                : 100 - position.whiteChances;
            const advantage = chances - 50;
            return (
              <span
                aria-hidden="true"
                key={index}
                data-current={index === ply}
                data-side={advantage >= 0 ? "up" : "down"}
                style={{ blockSize: `${Math.abs(advantage)}%` }}
              />
            );
          })}
          <input
            id="chess-evaluation-position"
            type="range"
            min={0}
            max={moves.length}
            value={ply}
            aria-valuetext={positionValue}
            onChange={(event) => onSelect(event.currentTarget.valueAsNumber)}
          />
        </div>
        <div className="chess-chart-legend">
          <span data-side="up">
            {mySide ? t.myAdvantage : t.whiteAdvantage}
          </span>
          <span data-side="down">
            {mySide ? t.opponentAdvantage : t.blackAdvantage}
          </span>
        </div>
      </div>

      {turningPoints.length > 0 && (
        <section aria-labelledby="chess-turning-heading">
          <h4 id="chess-turning-heading">{t.turningPoints}</h4>
          <ul className="chess-turning-points">
            {turningPoints.map(({ ply: key, start, end }) => {
              const move = moves[key - 1];
              const review = analysis.moves[key - 1];
              return move && review ? (
                <li key={key}>
                  <button type="button" onClick={() => onJump(key)}>
                    <strong>
                      <QualityIcon quality={review.quality} />
                      {moveLabel(move)}
                      <span className="sr-only">
                        {" "}
                        · {t.qualities[review.quality]}
                      </span>
                    </strong>
                    <span>
                      {evaluationText(start, lang)} →{" "}
                      {evaluationText(end, lang)}
                    </span>
                  </button>
                </li>
              ) : null;
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
