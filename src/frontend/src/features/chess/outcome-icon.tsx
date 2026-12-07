/**
 * Sword-themed result marks with slender, realistic proportions on a
 * 24×24 grid: win — crossed swords, draw — crossed swords behind a round
 * shield, loss — a sword snapped in two. Details and the gap where blades
 * cross use the chip colour (`--result-bg`).
 */

const bg = "var(--result-bg)";

/** One sword, tip up, centred on x = 12; `halo` draws its outline in the chip colour. */
function Sword({ halo = false }: { halo?: boolean }) {
  const paint = halo
    ? {
        fill: bg,
        stroke: bg,
        strokeWidth: 1.3,
        strokeLinejoin: "round" as const,
      }
    : {};
  return (
    <g {...paint}>
      <path d="M12 1.4 12.75 3.3V15.5H11.25V3.3Z" />
      {!halo && <path d="M12 4V14.6" stroke={bg} strokeWidth="0.35" />}
      <path
        d="M7.7 15.4Q12 17.1 16.3 15.4"
        fill="none"
        stroke={halo ? bg : "currentColor"}
        strokeWidth={halo ? 2.2 : 0.95}
        strokeLinecap="round"
      />
      <rect x="11.35" y="16.3" width="1.3" height="3.7" rx="0.55" />
      {!halo && (
        <path
          d="M11.4 17.3 12.6 17.9M11.4 18.5 12.6 19.1"
          stroke={bg}
          strokeWidth="0.3"
        />
      )}
      <circle cx="12" cy="21" r="0.95" />
    </g>
  );
}

function CrossedSwords() {
  return (
    <>
      <g transform="rotate(-40 12 12)">
        <Sword />
      </g>
      <g transform="rotate(40 12 12)">
        <Sword halo />
        <Sword />
      </g>
    </>
  );
}

function BrokenSword() {
  return (
    <g transform="rotate(40 12 12)">
      <path d="M11.25 15.5V9.2L11.75 8.6 12.15 9.1 12.75 8.4V15.5Z" />
      <path d="M12 9.6V14.6" stroke={bg} strokeWidth="0.35" />
      <path
        d="M7.7 15.4Q12 17.1 16.3 15.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="0.95"
        strokeLinecap="round"
      />
      <rect x="11.35" y="16.3" width="1.3" height="3.7" rx="0.55" />
      <path
        d="M11.4 17.3 12.6 17.9M11.4 18.5 12.6 19.1"
        stroke={bg}
        strokeWidth="0.3"
      />
      <circle cx="12" cy="21" r="0.95" />
      {/* The snapped-off tip, knocked slightly aside. */}
      <path
        transform="translate(-1 -0.7) rotate(-12 12 7)"
        d="M12 1.4 12.75 3.3V6.9L12.3 7.5 11.85 7 11.25 7.6V3.3Z"
      />
    </g>
  );
}

function ShieldedSwords() {
  return (
    <>
      <CrossedSwords />
      <circle cx="12" cy="12" r="5.6" fill={bg} stroke={bg} strokeWidth="1.4" />
      <circle
        cx="12"
        cy="12"
        r="5.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="0.9"
      />
      <circle
        cx="12"
        cy="12"
        r="4.3"
        fill="none"
        stroke="currentColor"
        strokeWidth="0.4"
      />
      <circle cx="12" cy="12" r="1.35" />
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
      width={22}
      height={22}
      viewBox="0 0 24 24"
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
