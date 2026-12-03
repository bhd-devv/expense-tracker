// A small calendar with a week of seven days (4 + 3). Solid marks are the
// days a task repeats on, so "daily", "every 2/3 days" and "weekly" differ at a glance.
const days = [
  [6.5, 13],
  [10.17, 13],
  [13.83, 13],
  [17.5, 13],
  [6.5, 17],
  [10.17, 17],
  [13.83, 17],
];

export function CadenceIcon({
  interval,
  size = 22,
}: {
  interval: number;
  size?: number;
}) {
  const step = Math.max(1, interval);
  return (
    <svg
      className="tasks-cadence-icon"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="3" y="4.5" width="18" height="16.5" rx="3.5" />
      <path d="M3 9h18M8 2.75v3.5M16 2.75v3.5" />
      {days.map(([cx, cy], day) =>
        day % step === 0 ? (
          <rect
            key={day}
            x={cx - 1.4}
            y={cy - 1.4}
            width="2.8"
            height="2.8"
            rx="0.8"
            fill="currentColor"
            stroke="none"
          />
        ) : (
          <circle
            key={day}
            cx={cx}
            cy={cy}
            r="0.75"
            fill="currentColor"
            stroke="none"
            opacity="0.45"
          />
        ),
      )}
    </svg>
  );
}
