import { ChevronLeft } from "lucide-react";
import type { ReactNode, Ref } from "react";

export default function BackButton({
  children,
  disabled,
  onClick,
  ref,
}: {
  children: ReactNode;
  disabled?: boolean;
  onClick: () => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <button
      type="button"
      className="back-link"
      disabled={disabled}
      onClick={onClick}
      ref={ref}
    >
      <ChevronLeft size={20} aria-hidden="true" />
      {children}
    </button>
  );
}
