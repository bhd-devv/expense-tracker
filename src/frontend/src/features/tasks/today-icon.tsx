import type { SVGProps } from "react";

/** "Today" in the tasks navigation: a soft calendar page with today's dot. */
export function TodayIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      {...props}
    >
      <rect x="3.5" y="4.5" width="17" height="16" rx="4" />
      <path d="M8 2.75v3.5M16 2.75v3.5M3.5 9.5h17" />
      <circle cx="12" cy="15" r="1.9" fill="currentColor" stroke="none" />
    </svg>
  );
}
