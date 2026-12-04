"use client";

import { useState } from "react";
import EditorDialog from "@/components/editor-dialog";
import { itemSchema, request, type Item } from "@/lib/api";
import { categoryName, money, type Copy, type Language } from "@/lib/i18n";

export function CategoryLimitProgress({
  item,
  lang,
  t,
}: {
  item: Item;
  lang: Language;
  t: Copy;
}) {
  const limit = item.limit;
  if (!limit) return null;

  const percent = new Intl.NumberFormat(lang, {
    maximumFractionDigits: 1,
  }).format(limit.usedPercent);
  const spent = money(limit.spent, limit.currency, lang);
  const amount = money(limit.amount, limit.currency, lang);
  const month = new Intl.DateTimeFormat(lang, { month: "long" }).format(
    new Date(limit.from + "T12:00:00"),
  );
  return (
    <div className="category-limit">
      <span className="category-limit-heading">
        {t.monthlyLimit}, {month}
      </span>
      <div
        className={`category-limit-progress ${limit.exceeded ? "over-limit" : ""}`}
      >
        <div className="category-limit-values">
          <span>
            {spent} / {amount}
          </span>
          <strong>{percent}%</strong>
        </div>
        <progress
          max={100}
          value={Math.min(100, limit.usedPercent)}
          aria-label={`${t.monthlyLimit}: ${categoryName(item, t)}`}
          aria-valuetext={`${t.limitUsed} ${percent}%. ${spent} / ${amount}`}
        />
        {limit.exceeded && <p className="danger">{t.limitExceeded}</p>}
      </div>
    </div>
  );
}

export default function CategoryLimitEditor({
  item,
  defaultCurrency,
  t,
  busy,
  perform,
  onSaved,
  onClose,
}: {
  item: Item;
  defaultCurrency: string;
  t: Copy;
  busy: boolean;
  perform: (
    action: () => Promise<void>,
    onError?: (message: string) => void,
  ) => Promise<void>;
  onSaved: (item: Item) => Promise<void>;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState(item.limit?.amount ?? "");
  const [error, setError] = useState("");

  async function save(nextAmount: string | null) {
    if (busy) return;
    setError("");
    await perform(async () => {
      const updated = await request(
        `/categories/${item.id}/limit`,
        itemSchema,
        "PUT",
        {
          amount: nextAmount,
          currency: nextAmount === null ? null : defaultCurrency,
          version: item.version,
        },
      );
      await onSaved(updated);
      onClose();
    }, setError);
  }

  return (
    <EditorDialog
      title={item.limit ? t.editLimit : t.setLimit}
      closeLabel={t.close}
      busy={busy}
      onClose={onClose}
      onSubmit={() => {
        if (amount.trim()) void save(amount.trim().replace(",", "."));
      }}
      actions={
        <>
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={onClose}
          >
            {t.cancel}
          </button>
          <button className="button primary" disabled={busy || !amount.trim()}>
            {t.save}
          </button>
        </>
      }
    >
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <label>
        {t.amount} · {defaultCurrency}
        <input
          data-modal-focus
          inputMode="decimal"
          required
          maxLength={24}
          value={amount}
          disabled={busy}
          onChange={(event) => setAmount(event.target.value)}
        />
      </label>
      {item.limit && (
        <button
          type="button"
          className="quiet danger limit-remove"
          disabled={busy}
          onClick={() => void save(null)}
        >
          {t.removeLimit}
        </button>
      )}
    </EditorDialog>
  );
}
