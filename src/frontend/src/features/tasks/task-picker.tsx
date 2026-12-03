import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, ListChecks } from "lucide-react";

type Option = { id: string; name: string };

/**
 * A select-only combobox (WAI-ARIA pattern): a button that opens a listbox.
 * Arrow keys, Home/End and typing move the highlight; Enter/Space chooses.
 */
export function TaskPicker({
  label,
  allLabel,
  value,
  options,
  onChange,
}: {
  label: string;
  allLabel: string;
  value: string;
  options: Option[];
  onChange: (id: string) => void;
}) {
  const id = useId();
  const items: Option[] = [{ id: "", name: allLabel }, ...options];
  const selected = items.find((item) => item.id === value) ?? items[0];
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  useEffect(() => {
    if (open)
      list.current
        ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
        ?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function show() {
    setActive(Math.max(0, items.indexOf(selected)));
    setOpen(true);
  }
  function choose(index: number) {
    onChange(items[index].id);
    setOpen(false);
  }
  function onKeyDown(event: React.KeyboardEvent) {
    const last = items.length - 1;
    const move = (index: number) => {
      event.preventDefault();
      if (!open) show();
      setActive(Math.min(last, Math.max(0, index)));
    };
    switch (event.key) {
      case "ArrowDown":
        return open ? move(active + 1) : move(items.indexOf(selected));
      case "ArrowUp":
        return open ? move(active - 1) : move(items.indexOf(selected));
      case "Home":
        return move(0);
      case "End":
        return move(last);
      case "Enter":
      case " ":
        event.preventDefault();
        if (open) choose(active);
        else show();
        return;
      case "Escape":
        if (open) {
          event.preventDefault();
          setOpen(false);
        }
        return;
      case "Tab":
        if (open) choose(active);
        return;
    }
    if (event.key.length === 1 && !event.metaKey && !event.ctrlKey) {
      const now = Date.now();
      const text =
        (now - typed.current.at < 700 ? typed.current.text : "") +
        event.key.toLowerCase();
      typed.current = { text, at: now };
      const match = items.findIndex((item) =>
        item.name.toLowerCase().startsWith(text),
      );
      if (match >= 0) move(match);
    }
  }

  return (
    <div className="task-picker" ref={root} data-open={open || undefined}>
      <span className="task-picker-label" id={`${id}-label`}>
        {label}
      </span>
      <button
        type="button"
        role="combobox"
        className="task-picker-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-labelledby={`${id}-label ${id}-value`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
      >
        <span className="task-picker-icon" aria-hidden="true">
          <ListChecks size={18} />
        </span>
        <span className="task-picker-value" id={`${id}-value`}>
          {selected.name}
        </span>
        <ChevronDown className="task-picker-chevron" aria-hidden="true" />
      </button>
      <ul
        ref={list}
        id={`${id}-list`}
        role="listbox"
        aria-labelledby={`${id}-label`}
        className="task-picker-list"
        hidden={!open}
      >
        {items.map((item, index) => (
          <li
            key={item.id || "all"}
            id={`${id}-${index}`}
            data-index={index}
            role="option"
            aria-selected={item.id === selected.id}
            data-active={index === active || undefined}
            onPointerMove={() => setActive(index)}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => choose(index)}
          >
            <span className="task-picker-dot" aria-hidden="true" />
            <span className="task-picker-name">{item.name}</span>
            <Check className="task-picker-check" size={18} aria-hidden="true" />
          </li>
        ))}
      </ul>
    </div>
  );
}
