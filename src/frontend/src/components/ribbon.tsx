import type { ReactNode, Ref } from "react";
import { scaled, share, unscaled } from "@/lib/decimal";
import { categoryName, type Copy } from "@/lib/i18n";
import type { Item } from "@/lib/api";

export const ribbonSlots = 4;
/** Colours defined as --cat-1 … --cat-8. */
const colourSlots = 8;
type Row = { categoryId: string; amount: string; currency: string };

/**
 * Colour slot for the category at this rank when every category gets its own colour.
 * Past the eighth, slots 5–8 repeat, so neighbours and the first and last arcs differ.
 */
function everySlot(index: number) {
  return String(
    index < colourSlots ? index + 1 : 5 + ((index - colourSlots) % 4),
  );
}

// Ranks categories by amount; the top slots get their own colour, the rest share one.
// With `every`, each category gets a colour of its own (the ring shows them all).
export function palette(rows: Row[], currency: string, every = false) {
  const ranked = rows
    .filter((row) => row.currency === currency)
    .sort((a, b) => {
      const left = scaled(a.amount);
      const right = scaled(b.amount);
      return left === right ? 0 : right > left ? 1 : -1;
    });
  const slots = new Map<string, string>();
  ranked
    .slice(0, every ? ranked.length : ribbonSlots)
    .forEach((row, index) =>
      slots.set(row.categoryId, every ? everySlot(index) : String(index + 1)),
    );
  return { ranked, slots };
}

export function ribbonSegments(
  rows: Row[],
  total: { amount: string; currency: string },
  categories: Item[],
  t: Copy,
) {
  const { ranked } = palette(rows, total.currency);
  const rest = ranked
    .slice(ribbonSlots)
    .reduce((value, row) => value + scaled(row.amount), 0n);
  return [
    ...ranked.slice(0, ribbonSlots).map((row, index) => {
      const item = categories.find((c) => c.id === row.categoryId);
      return {
        key: row.categoryId,
        slot: String(index + 1),
        name: item ? categoryName(item, t) : t.category,
        amount: row.amount,
        percent: share(row.amount, total.amount),
      };
    }),
    ...(rest > 0n
      ? [
          {
            key: "rest",
            slot: "rest",
            name: t.other,
            amount: unscaled(rest),
            percent: share(rest, total.amount),
          },
        ]
      : []),
  ];
}

export default function Ribbon({
  segments,
  legend = true,
}: {
  segments: ReturnType<typeof ribbonSegments>;
  legend?: boolean;
}) {
  if (!segments.length)
    return (
      <span className="ribbon" data-empty aria-hidden="true">
        <span />
      </span>
    );
  return (
    <>
      <span className="ribbon" aria-hidden="true">
        {segments.map((segment) => (
          <span
            key={segment.key}
            data-slot={segment.slot}
            style={{ flexGrow: Math.max(segment.percent, 1.5) }}
          />
        ))}
      </span>
      {legend && (
        <span className="legend">
          {segments.map((segment) => (
            <span key={segment.key} className="legend-item">
              <i data-slot={segment.slot} aria-hidden="true" />
              <span className="legend-name">{segment.name}</span>
              <span className="legend-share">
                {Math.round(segment.percent)}%
              </span>
            </span>
          ))}
        </span>
      )}
    </>
  );
}

export function RibbonButton({
  segments,
  label,
  onOpen,
  children,
  ref,
}: {
  segments: ReturnType<typeof ribbonSegments>;
  label: string;
  onOpen: () => void;
  children: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <button type="button" className="hero-breakdown" onClick={onOpen} ref={ref}>
      <span className="sr-only">{label}</span>
      {children}
      <Ribbon segments={segments} />
    </button>
  );
}
