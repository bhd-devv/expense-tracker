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

export default function Board({
  fen,
  flipped,
  label,
  from,
  to,
}: {
  fen: string;
  flipped: boolean;
  label: string;
  from?: string;
  to?: string;
}) {
  const squares = fen
    .split(" ")[0]
    .replace(/[1-8]/g, (count) => ".".repeat(Number(count)))
    .replaceAll("/", "");
  return (
    <div className="chess-board" role="img" aria-label={label}>
      {Array.from({ length: 64 }, (_, visualIndex) => {
        const index = flipped ? 63 - visualIndex : visualIndex;
        const row = Math.floor(index / 8);
        const file = index % 8;
        const square = files[file] + ranks[row];
        const piece = squares[index] ?? ".";
        return (
          <span
            className="chess-square"
            key={square}
            data-dark={(row + file) % 2 !== 0}
            data-last={square === from || square === to}
            aria-hidden="true"
          >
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
          </span>
        );
      })}
    </div>
  );
}
