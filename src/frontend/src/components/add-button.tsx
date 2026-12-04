import { LoaderCircle, Plus } from "lucide-react";
import type { ComponentProps } from "react";

type Props = Pick<
  ComponentProps<"button">,
  "aria-haspopup" | "disabled" | "id" | "onClick" | "ref"
> & {
  label: string;
  className?: string;
  busy?: boolean;
};

export default function AddButton({
  label,
  className = "button primary",
  busy = false,
  disabled,
  ...props
}: Props) {
  return (
    <button
      {...props}
      type="button"
      className={`add-button ${className}`}
      aria-label={label}
      aria-busy={busy || undefined}
      title={label}
      disabled={disabled || busy}
    >
      {busy ? (
        <LoaderCircle className="spin" size={20} aria-hidden="true" />
      ) : (
        <Plus size={20} aria-hidden="true" />
      )}
    </button>
  );
}
