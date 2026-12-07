const pieces: Record<string, string> = {
  k: "♚",
  q: "♛",
  r: "♜",
  b: "♝",
  n: "♞",
  p: "♟",
};
const files = "abcdefgh";
const ranks = "87654321";
export const initialFen =
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/** "mine" lime, "opponent" orange, "last" lime when the user's side is unknown. */
export type MoveMark = {
  from: string;
  to: string;
  tone: "mine" | "opponent" | "last";
};

function center(square: string, flipped: boolean) {
  const file = files.indexOf(square[0]);
  const rank = ranks.indexOf(square[1]);
  return {
    x: (flipped ? 7 - file : file) + 0.5,
    y: (flipped ? 7 - rank : rank) + 0.5,
  };
}

function BestArrow({
  best,
  flipped,
}: {
  best: { from: string; to: string };
  flipped: boolean;
}) {
  const start = center(best.from, flipped);
  const end = center(best.to, flipped);
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  // Stop short of the target centre so the head sits on the square.
  const trim = Math.min(0.32, length / 2);
  const ratio = (length - trim) / length;
  const tip = {
    x: start.x + (end.x - start.x) * ratio,
    y: start.y + (end.y - start.y) * ratio,
  };
  return (
    <svg
      className="chess-best-arrow"
      viewBox="0 0 8 8"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <marker
          id="chess-best-head"
          viewBox="0 0 10 10"
          refX="4"
          refY="5"
          markerWidth="2.6"
          markerHeight="2.6"
          orient="auto"
        >
          <path d="M0 0 10 5 0 10z" />
        </marker>
      </defs>
      <line
        x1={start.x}
        y1={start.y}
        x2={tip.x}
        y2={tip.y}
        markerEnd="url(#chess-best-head)"
      />
    </svg>
  );
}

export default function Board({
  fen,
  flipped,
  label,
  players,
  whiteChances,
  marks = [],
  best,
}: {
  fen: string;
  flipped: boolean;
  label: string;
  players?: { top: string; bottom: string };
  /** White's winning chances (0–100) for the side evaluation bar. */
  whiteChances?: number;
  /** Moves to highlight; a later mark wins on a shared square. */
  marks?: MoveMark[];
  /** Engine's best move, drawn as an arrow with highlighted squares. */
  best?: { from: string; to: string };
}) {
  const squares = fen
    .split(" ")[0]
    .replace(/[1-8]/g, (count) => ".".repeat(Number(count)))
    .replaceAll("/", "");
  const grid = (
    <div className="chess-board" role="img" aria-label={label}>
      {Array.from({ length: 64 }, (_, visualIndex) => {
        const index = flipped ? 63 - visualIndex : visualIndex;
        const row = Math.floor(index / 8);
        const file = index % 8;
        const square = files[file] + ranks[row];
        const piece = squares[index] ?? ".";
        const content = (
          <>
            {visualIndex % 8 === 0 && <small>{ranks[row]}</small>}
            {visualIndex >= 56 && <small>{files[file]}</small>}
            {piece !== "." && (
              <span
                className="chess-piece"
                data-white={piece === piece.toUpperCase()}
              >
                {pieces[piece.toLowerCase()]}
              </span>
            )}
          </>
        );
        const attributes = {
          className: "chess-square",
          "data-dark": (row + file) % 2 !== 0,
          "data-move": marks.findLast(
            (mark) => mark.from === square || mark.to === square,
          )?.tone,
          "data-best":
            square === best?.from
              ? "from"
              : square === best?.to
                ? "to"
                : undefined,
        };
        return (
          <span key={square} {...attributes} aria-hidden="true">
            {content}
          </span>
        );
      })}
      {best && <BestArrow best={best} flipped={flipped} />}
    </div>
  );
  const sides = flipped
    ? (["white", "black"] as const)
    : (["black", "white"] as const);
  return (
    <div className="chess-board-frame" data-eval={whiteChances !== undefined}>
      {players && (
        <p className="chess-player" data-side={sides[0]}>
          {players.top}
        </p>
      )}
      <div className="chess-board-row">
        {whiteChances !== undefined && (
          <span
            className="chess-eval-bar"
            data-flipped={flipped}
            aria-hidden="true"
          >
            <span style={{ blockSize: `${whiteChances}%` }} />
          </span>
        )}
        {grid}
      </div>
      {players && (
        <p className="chess-player" data-side={sides[1]}>
          {players.bottom}
        </p>
      )}
    </div>
  );
}
