import type { SVGProps } from "react";

// Two-tone icons for the tasks navigation bar, drawn like the expense app's:
// an ink outline plus `.tint` parts that fill with the accent when active.
function Base({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      className="nav-icon"
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

/** Today: a calendar page with the day ticked off. */
export function TodayIcon() {
  return (
    <Base>
      <rect
        className="tint"
        x="3.75"
        y="5"
        width="16.5"
        height="15.25"
        rx="3.75"
      />
      <path d="M3.75 9.75h16.5M8.25 3v3.5M15.75 3v3.5" />
      <path className="on-tint" d="m9.1 14.9 2 2 3.9-4.1" />
    </Base>
  );
}

/** Tasks: a tile with the habit checklist. */
export function TasksIcon() {
  return (
    <Base>
      <rect className="tint" x="3.5" y="3.5" width="17" height="17" rx="4.25" />
      <path
        className="on-tint"
        d="m7.25 9.25 1.4 1.4 2.35-2.6M7.25 15.25l1.4 1.4 2.35-2.6M13.5 9.5h3.5M13.5 15.5h3.5"
      />
    </Base>
  );
}

/** Statistics: a progress line climbing, with the area beneath it lit. */
export function StatisticsIcon() {
  return (
    <Base>
      <path
        className="tint"
        d="M7 16.25 10.25 12.5 13 14.5 17 8.75V17.25H7Z"
        stroke="none"
      />
      <rect x="3.5" y="3.5" width="17" height="17" rx="4.25" />
      <path className="on-tint" d="m7 16.25 3.25-3.75 2.75 2 4-5.75" />
    </Base>
  );
}
