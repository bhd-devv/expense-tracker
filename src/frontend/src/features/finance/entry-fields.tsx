import { CalendarDays, Check, ChevronDown } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { CategoryIcon } from "@/features/categories/category-icon";
import { sharingCopy } from "@/features/expense-sharing/copy";
import type { Item } from "@/lib/api";
import { monthInputBounds } from "@/lib/date";
import { categoryName, type Copy, type Language } from "@/lib/i18n";
import "./entry-fields.css";

type Option = { id: string; label: string; icon?: ReactNode };

function EntrySelect({
  label,
  placeholder,
  empty,
  value,
  options,
  icon,
  disabled,
  onChange,
}: {
  label: string;
  placeholder: string;
  empty?: string;
  value: string;
  options: Option[];
  icon?: ReactNode;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const selected = options.find((option) => option.id === value);
  const available = !disabled && options.length > 0;
  const expanded = available && open;
  const active =
    options.find((option) => option.id === activeId) ?? selected ?? options[0];

  useEffect(() => {
    if (expanded)
      list.current
        ?.querySelector('[data-active="true"]')
        ?.scrollIntoView({ block: "nearest" });
  }, [expanded, active?.id]);

  function show() {
    setActiveId(selected?.id ?? options[0]?.id ?? "");
    setOpen(true);
  }

  function choose(option: Option) {
    onChange(option.id);
    setOpen(false);
  }

  function handleKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (!available) return;
    if (event.key === "Escape" && expanded) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (expanded && active) choose(active);
      else show();
      return;
    }
    const index = active ? options.indexOf(active) : 0;
    const last = options.length - 1;
    let next: number;
    switch (event.key) {
      case "ArrowDown":
        next = expanded ? Math.min(last, index + 1) : index;
        break;
      case "ArrowUp":
        next = expanded ? Math.max(0, index - 1) : index;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = last;
        break;
      default: {
        if (
          event.key.length !== 1 ||
          event.metaKey ||
          event.ctrlKey ||
          event.altKey
        )
          return;
        const now = Date.now();
        const key = event.key.toLocaleLowerCase();
        const text =
          now - typed.current.at < 650 ? typed.current.text + key : key;
        typed.current = { at: now, text };
        next = options.findIndex((option) =>
          option.label.toLocaleLowerCase().startsWith(text),
        );
        if (next < 0) return;
      }
    }
    event.preventDefault();
    setActiveId(options[next].id);
    setOpen(true);
  }

  return (
    <div className="entry-select">
      <span className="entry-select-label" id={`${id}-label`}>
        {label}
      </span>
      <button
        type="button"
        className="entry-select-trigger"
        role="combobox"
        aria-labelledby={`${id}-label ${id}-value`}
        aria-haspopup="listbox"
        aria-expanded={expanded}
        aria-controls={`${id}-list`}
        aria-activedescendant={
          expanded && active ? `${id}-${active.id}` : undefined
        }
        aria-required="true"
        disabled={!available}
        onClick={() => (expanded ? setOpen(false) : show())}
        onBlur={() => setOpen(false)}
        onKeyDown={handleKey}
      >
        {selected?.icon ?? icon}
        <span className="entry-select-text" id={`${id}-value`}>
          {selected?.label ??
            (options.length ? placeholder : (empty ?? placeholder))}
        </span>
        <ChevronDown
          className="entry-select-chevron"
          size={18}
          aria-hidden="true"
        />
      </button>
      <ul
        className="entry-select-options"
        ref={list}
        role="listbox"
        aria-labelledby={`${id}-label`}
        id={`${id}-list`}
        hidden={!expanded}
      >
        {expanded &&
          options.map((option) => (
            <li
              key={option.id}
              id={`${id}-${option.id}`}
              role="option"
              aria-selected={value === option.id}
              data-active={active?.id === option.id}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(option)}
            >
              {option.icon}
              <span className="entry-select-text">{option.label}</span>
              {value === option.id && <Check size={17} aria-hidden="true" />}
            </li>
          ))}
      </ul>
    </div>
  );
}

export function EntryCategory({
  categories,
  connected = false,
  value,
  disabled,
  lang,
  t,
  onChange,
}: {
  categories: Item[];
  connected?: boolean;
  value: string;
  disabled: boolean;
  lang: Language;
  t: Copy;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const [scope, setScope] = useState<"mine" | "shared">();
  const current = categories.find((item) => item.id === value);
  const visibleScope = connected
    ? (scope ?? (current?.scope === "shared" ? "shared" : "mine"))
    : "mine";
  const labels = sharingCopy[lang];
  const options = categories
    .filter(
      (item) =>
        item.scope === visibleScope ||
        (visibleScope === "mine" &&
          item.scope === "history" &&
          item.id === value),
    )
    .map((item) => ({
      id: item.id,
      label: categoryName(item, t),
      icon: (
        <span className="entry-category-icon">
          <CategoryIcon icon={item.icon} code={item.code} />
        </span>
      ),
    }));

  return (
    <div className="entry-category">
      {connected && (
        <div
          className="segmented entry-category-scope"
          role="radiogroup"
          aria-label={labels.categoryScope}
        >
          {(["mine", "shared"] as const).map((next) => (
            <label key={next}>
              <input
                type="radio"
                name={id}
                value={next}
                checked={visibleScope === next}
                disabled={disabled}
                onChange={() => {
                  setScope(next);
                  onChange("");
                }}
              />
              <span>{labels[next]}</span>
            </label>
          ))}
        </div>
      )}
      <EntrySelect
        key={visibleScope}
        label={t.category}
        placeholder={t.choose}
        empty={t.emptyCategories}
        value={value}
        options={options}
        disabled={disabled}
        onChange={onChange}
      />
    </div>
  );
}

export function EntryDate({
  today,
  value,
  original,
  disabled,
  lang,
  t,
  onChange,
}: {
  today: string;
  value: string;
  original?: string;
  disabled: boolean;
  lang: Language;
  t: Copy;
  onChange: (value: string) => void;
}) {
  const { min, max } = monthInputBounds(today);
  const formatter = new Intl.DateTimeFormat(lang === "uk" ? "uk-UA" : "en-GB", {
    weekday: "short",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const option = (id: string) => ({
    id,
    label: formatter.format(new Date(`${id}T12:00:00Z`)),
  });
  const options = Array.from({ length: Number(max.slice(-2)) }, (_, index) =>
    option(`${min.slice(0, 8)}${String(index + 1).padStart(2, "0")}`),
  );
  const inherited =
    value && value === original && (value < min || value > max)
      ? option(value)
      : undefined;
  return (
    <EntrySelect
      label={t.date}
      placeholder={inherited?.label ?? t.choose}
      value={value}
      options={options}
      icon={<CalendarDays size={18} aria-hidden="true" />}
      disabled={disabled}
      onChange={onChange}
    />
  );
}
