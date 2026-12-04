import type { SVGProps } from "react";

// Two-tone navigation icons: an ink outline plus `.tint` parts that fill with
// the accent colour when the section is active.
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

/** Overview: a spending donut with the largest share highlighted. */
export function OverviewIcon() {
  return (
    <Base>
      <path className="tint" d="M12 3.25a8.75 8.75 0 0 1 8.3 11.5L12 12Z" />
      <circle cx="12" cy="12" r="8.75" />
      <path d="M12 3.25V12l8.3 2.75" />
    </Base>
  );
}

/** Expenses: a torn receipt with line items. */
export function ExpensesIcon() {
  return (
    <Base>
      <path
        className="tint"
        d="M5.75 3.25h12.5v17.5l-2.5-1.5-2.5 1.5-1.25-.75-1.25.75-2.5-1.5-2.5 1.5Z"
      />
      <path d="M9 8h6M9 11.5h6M9 15h3.5" />
    </Base>
  );
}

/** Income: a wallet with a card pocket. */
export function IncomeIcon() {
  return (
    <Base>
      <path d="M5.5 8 15.2 4.3a1.5 1.5 0 0 1 2.05 1.4V8" />
      <rect
        className="tint"
        x="3.25"
        y="8"
        width="17.5"
        height="12.75"
        rx="3.5"
      />
      <path d="M20.75 12.5h-3.5a1.9 1.9 0 0 0 0 3.75h3.5" />
    </Base>
  );
}

/** Savings: a deposit box with a coin slot. */
export function SavingsIcon() {
  return (
    <Base>
      <rect className="tint" x="4" y="7.5" width="16" height="13" rx="3.5" />
      <path d="M7.5 7.5V6a1.5 1.5 0 0 1 1.5-1.5h6A1.5 1.5 0 0 1 16.5 6v1.5M9 11.5h6" />
      <circle cx="12" cy="16" r="1.75" />
    </Base>
  );
}

/** Categories: four different shapes, one per group. */
export function CategoriesIcon() {
  return (
    <Base>
      <circle className="tint" cx="7.25" cy="7.25" r="3.5" />
      <rect x="13.25" y="3.75" width="7" height="7" rx="2" />
      <path d="M7.25 13.5 11 20H3.5Z" />
      <rect
        className="tint"
        x="13.25"
        y="13.25"
        width="7"
        height="7"
        rx="3.5"
      />
    </Base>
  );
}

/** Settings: a rounded gear. */
export function SettingsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Base {...props}>
      <path
        className="tint"
        d="M10.3 3.4a1.75 1.75 0 0 1 3.4 0l.2.9a1.75 1.75 0 0 0 2.5 1.05l.8-.45a1.75 1.75 0 0 1 2.4 2.4l-.45.8a1.75 1.75 0 0 0 1.05 2.5l.9.2a1.75 1.75 0 0 1 0 3.4l-.9.2a1.75 1.75 0 0 0-1.05 2.5l.45.8a1.75 1.75 0 0 1-2.4 2.4l-.8-.45a1.75 1.75 0 0 0-2.5 1.05l-.2.9a1.75 1.75 0 0 1-3.4 0l-.2-.9a1.75 1.75 0 0 0-2.5-1.05l-.8.45a1.75 1.75 0 0 1-2.4-2.4l.45-.8a1.75 1.75 0 0 0-1.05-2.5l-.9-.2a1.75 1.75 0 0 1 0-3.4l.9-.2a1.75 1.75 0 0 0 1.05-2.5l-.45-.8a1.75 1.75 0 0 1 2.4-2.4l.8.45a1.75 1.75 0 0 0 2.5-1.05Z"
      />
      <circle cx="12" cy="12" r="3" />
    </Base>
  );
}

export function PlannerTodayIcon() {
  return (
    <Base>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3.5" />
      <path d="M7.5 3.5v3M16.5 3.5v3M3.5 9.5h17" />
      <rect className="tint" x="9.5" y="12.5" width="5" height="4.5" rx="1.5" />
    </Base>
  );
}

export function PlannerListIcon() {
  return (
    <Base>
      <rect x="4" y="3.5" width="16" height="17" rx="3.5" />
      <path className="tint" d="M8.25 8.5h2v2h-2zM8.25 13.75h2v2h-2z" />
      <path d="M13.5 9.5H16M13.5 14.75H16" />
    </Base>
  );
}
