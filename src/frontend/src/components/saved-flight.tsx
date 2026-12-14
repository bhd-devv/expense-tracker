"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";

// A gentle wave across the top of the screen, from off-screen left to off-screen right.
const route = "M-30 46C30 14 80 14 130 38S230 70 285 36 370 12 430 30";
const duration = 3000;

const ease = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

/**
 * Quiet confirmation that a record was saved: a paper plane flies across the
 * top of the screen along a wavy dotted trail, then the whole thing fades.
 * Screen readers hear the label instead. Remount (change `key`) to fly again.
 */
function SavedFlight({ label, onDone }: { label: string; onDone: () => void }) {
  const mask = `flight-${useId().replace(/[^a-zA-Z0-9-]/g, "")}`;
  const path = useRef<SVGPathElement>(null);
  const reveal = useRef<SVGPathElement>(null);
  const plane = useRef<SVGGElement>(null);
  useLayoutEffect(() => {
    const line = path.current;
    if (!line) return;
    const total = line.getTotalLength();
    // Plane and trail move together from one clock, so they never drift apart.
    const place = (progress: number) => {
      const at = progress * total;
      const point = line.getPointAtLength(at);
      const ahead = line.getPointAtLength(Math.min(at + 1, total));
      const behind = line.getPointAtLength(Math.max(at - 1, 0));
      const angle =
        (Math.atan2(ahead.y - behind.y, ahead.x - behind.x) * 180) / Math.PI;
      plane.current?.setAttribute(
        "transform",
        `translate(${point.x} ${point.y}) rotate(${angle})`,
      );
      reveal.current?.setAttribute("stroke-dashoffset", String(1 - progress));
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      place(0.5);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      place(ease(progress));
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    place(0);
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div
      className="saved-flight"
      role="status"
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) onDone();
      }}
    >
      <span className="sr-only">{label}</span>
      <svg viewBox="0 0 400 80" aria-hidden="true">
        <mask id={mask} maskUnits="userSpaceOnUse">
          <path
            ref={reveal}
            className="saved-flight-reveal"
            d={route}
            pathLength={1}
            strokeDasharray="1 1"
            strokeDashoffset={1}
          />
        </mask>
        <path
          ref={path}
          className="saved-flight-trail"
          d={route}
          mask={`url(#${mask})`}
        />
        <g ref={plane} transform="translate(-40 -40)">
          {/* Paper plane pointing along +x, centred on the trail. */}
          <g
            className="saved-flight-plane"
            transform="rotate(45) translate(-12 -12)"
          >
            <path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" />
            <path
              className="saved-flight-fold"
              d="m21.854 2.147-10.94 10.939"
            />
          </g>
        </g>
      </svg>
    </div>
  );
}

export function useSavedFlight() {
  const [flight, setFlight] = useState<{ id: number; label: string }>();
  const showFlight = (label: string) =>
    setFlight((current) => ({ id: (current?.id ?? 0) + 1, label }));
  return {
    showFlight,
    flight: flight && (
      <SavedFlight
        key={flight.id}
        label={flight.label}
        onDone={() =>
          setFlight((current) => (current === flight ? undefined : current))
        }
      />
    ),
  };
}
