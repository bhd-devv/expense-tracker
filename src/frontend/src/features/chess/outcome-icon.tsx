import { Swords } from "lucide-react";

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.25,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/** Drawn in Lucide's 24×24 stroke style so it sits beside the other icons. */
function Svg({ children }: { children: React.ReactNode }) {
  return (
    <svg
      width={18}
      height={18}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      {...stroke}
    >
      {children}
    </svg>
  );
}

/** A sword snapped in two: the tip drifts away from the hilt. */
function BrokenSword() {
  return (
    <Svg>
      <polyline points="11 14 14.5 17.5 17.5 14.5 14 11" />
      <polyline points="11 14 13.1 12.9 14 11" />
      <polyline points="6 9 2.5 5.5 2.5 2.5 5.5 2.5 9 6" />
      <polyline points="6 9 7.1 7.1 9 6" />
      <line x1="13" x2="19" y1="19" y2="13" />
      <line x1="16" x2="20" y1="16" y2="20" />
      <line x1="19" x2="21" y1="21" y2="19" />
    </Svg>
  );
}

/** Two swords standing side by side: nobody struck the last blow. */
function SheathedSwords() {
  return (
    <Svg>
      {[8, 16].map((x) => (
        <g key={x}>
          <polyline
            points={`${x - 1.4} 14 ${x - 1.4} 4.6 ${x} 3 ${x + 1.4} 4.6 ${x + 1.4} 14`}
          />
          <line x1={x - 2.8} x2={x + 2.8} y1={14.5} y2={14.5} />
          <line x1={x} x2={x} y1={14.5} y2={19} />
          <line x1={x - 1} x2={x + 1} y1={21} y2={21} />
        </g>
      ))}
    </Svg>
  );
}

/** Sword-themed result mark: crossed (win), broken (loss), standing (draw). */
export default function OutcomeIcon({
  value,
}: {
  value: "win" | "loss" | "draw";
}) {
  if (value === "win")
    return <Swords size={18} strokeWidth={2.25} aria-hidden="true" />;
  return value === "loss" ? <BrokenSword /> : <SheathedSwords />;
}
