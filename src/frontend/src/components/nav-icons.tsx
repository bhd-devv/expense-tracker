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
export function SettingsIcon() {
  return (
    <Base>
      <path
        className="tint"
        d="M10.3 3.4a1.75 1.75 0 0 1 3.4 0l.2.9a1.75 1.75 0 0 0 2.5 1.05l.8-.45a1.75 1.75 0 0 1 2.4 2.4l-.45.8a1.75 1.75 0 0 0 1.05 2.5l.9.2a1.75 1.75 0 0 1 0 3.4l-.9.2a1.75 1.75 0 0 0-1.05 2.5l.45.8a1.75 1.75 0 0 1-2.4 2.4l-.8-.45a1.75 1.75 0 0 0-2.5 1.05l-.2.9a1.75 1.75 0 0 1-3.4 0l-.2-.9a1.75 1.75 0 0 0-2.5-1.05l-.8.45a1.75 1.75 0 0 1-2.4-2.4l.45-.8a1.75 1.75 0 0 0-1.05-2.5l-.9-.2a1.75 1.75 0 0 1 0-3.4l.9-.2a1.75 1.75 0 0 0 1.05-2.5l-.45-.8a1.75 1.75 0 0 1 2.4-2.4l.8.45a1.75 1.75 0 0 0 2.5-1.05Z"
      />
      <circle cx="12" cy="12" r="3" />
    </Base>
  );
}
