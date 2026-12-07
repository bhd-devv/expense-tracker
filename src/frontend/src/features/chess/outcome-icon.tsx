/**
 * Sword-themed result marks, drawn as solid glyphs on a 24×24 grid and
 * cropped to its middle so the diagonal blades fill the small result chip:
 * win — crossed swords, draw — crossed swords behind a shield,
 * loss — a sword snapped in two.
 */

/** One sword, tip up, centred on x = 12. */
function Sword() {
  return (
    <>
      <path d="M12 1.6 13.55 3.7V13.6H10.45V3.7Z" />
      <rect x="7.4" y="13.6" width="9.2" height="2" rx="1" />
      <rect x="11.05" y="15.6" width="1.9" height="4.3" rx="0.5" />
      <circle cx="12" cy="21.2" r="1.45" />
    </>
  );
}

function CrossedSwords() {
  return (
    <>
      <g transform="rotate(-42 12 12)">
        <Sword />
      </g>
      <g transform="rotate(42 12 12)">
        <Sword />
      </g>
    </>
  );
}

function BrokenSword() {
  return (
    <g transform="rotate(42 12 12)">
      {/* Hilt half with a jagged break. */}
      <path d="M10.45 13.6V8.9L11.35 8.1 12.25 9 13.55 8.2V13.6Z" />
      <rect x="7.4" y="13.6" width="9.2" height="2" rx="1" />
      <rect x="11.05" y="15.6" width="1.9" height="4.3" rx="0.5" />
      <circle cx="12" cy="21.2" r="1.45" />
      {/* The tip, knocked aside. */}
      <path
        transform="translate(-1.5 0.6) rotate(-22 12 5)"
        d="M12 1.6 13.55 3.7V6.4L12.6 7.2 11.6 6.3 10.45 7V3.7Z"
      />
    </g>
  );
}

function ShieldedSwords() {
  return (
    <>
      <CrossedSwords />
      {/* The chip colour outlines the shield so it reads in front. */}
      <path
        d="M12 7.2 16.6 8.9V12.6C16.6 15.5 14.6 17.4 12 18.5 9.4 17.4 7.4 15.5 7.4 12.6V8.9Z"
        stroke="var(--result-bg)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </>
  );
}

export default function OutcomeIcon({
  value,
}: {
  value: "win" | "loss" | "draw";
}) {
  return (
    <svg
      width={18}
      height={18}
      viewBox="3 3 18 18"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {value === "win" ? (
        <CrossedSwords />
      ) : value === "loss" ? (
        <BrokenSword />
      ) : (
        <ShieldedSwords />
      )}
    </svg>
  );
}
