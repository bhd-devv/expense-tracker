"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import EditorDialog from "@/components/editor-dialog";
import { itemSchema, request, type Item } from "@/lib/api";
import { categoryName, money, type Copy, type Language } from "@/lib/i18n";

export default function CategoryLimit({
  item,
  defaultCurrency,
  lang,
  t,
  busy,
  perform,
  onSaved,
}: {
  item: Item;
  defaultCurrency: string;
  lang: Language;
  t: Copy;
  busy: boolean;
  perform: (
    action: () => Promise<void>,
    onError?: (message: string) => void,
  ) => Promise<void>;
  onSaved: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [version, setVersion] = useState(item.version);
  const [error, setError] = useState("");
  function close() {
    setOpen(false);
    setError("");
  }
  const limit = item.limit;
  const percent = limit
    ? new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(
        limit.usedPercent,
      )
    : "";
  async function save(nextAmount: string | null, nextCurrency: string | null) {
    setError("");
    await perform(async () => {
      await request(`/categories/${item.id}/limit`, itemSchema, "PUT", {
        amount: nextAmount,
        currency: nextCurrency,
        version,
      });
      await onSaved();
      close();
    }, setError);
  }
  return (
    <div className="category-limit">
      <div className="category-limit-heading" data-empty={!limit || undefined}>
        {limit && (
          <span>
            {t.monthlyLimit},{" "}
            {new Intl.DateTimeFormat(lang, { month: "long" }).format(
              new Date(limit.from + "T12:00:00"),
            )}
          </span>
        )}
        <button
          aria-haspopup="dialog"
          type="button"
          className="quiet"
          disabled={busy}
          aria-label={`${limit ? t.editLimit : t.setLimit}: ${categoryName(item, t)}`}
          onClick={() => {
            setAmount(limit?.amount ?? "");
            setVersion(item.version);
            setOpen(true);
          }}
        >
          {!limit && <Plus aria-hidden="true" />}
          {limit ? t.editLimit : t.setLimit}
        </button>
      </div>
      {limit && (
        <div
          className={`category-limit-progress ${limit.exceeded ? "over-limit" : ""}`}
        >
          <div className="category-limit-values">
            <span>
              {money(limit.spent, limit.currency, lang)} /{" "}
              {money(limit.amount, limit.currency, lang)}
            </span>
            <strong>{percent}%</strong>
          </div>
          <progress
            max={100}
            value={Math.min(100, limit.usedPercent)}
            aria-label={`${t.monthlyLimit}: ${categoryName(item, t)}`}
            aria-valuetext={`${t.limitUsed} ${percent}%. ${money(limit.spent, limit.currency, lang)} / ${money(limit.amount, limit.currency, lang)}`}
          />
          {limit.exceeded && <p className="danger">{t.limitExceeded}</p>}
        </div>
      )}
      {open && (
        <EditorDialog
          title={limit ? t.editLimit : t.setLimit}
          closeLabel={t.close}
          busy={busy}
          onClose={close}
          onSubmit={() => {
            if (!busy && amount.trim())
              void save(amount.replace(",", "."), defaultCurrency);
          }}
          actions={
            <>
              <button
                type="button"
                className="button secondary"
                disabled={busy}
                onClick={close}
              >
                {t.cancel}
              </button>
              <button
                className="button primary"
                disabled={busy || !amount.trim()}
              >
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
              data-editor-focus
              inputMode="decimal"
              required
              maxLength={24}
              value={amount}
              disabled={busy}
              onChange={(event) => setAmount(event.target.value)}
            />
          </label>
          {limit && (
            <button
              type="button"
              className="quiet danger limit-remove"
              disabled={busy}
              onClick={() => void save(null, null)}
            >
              {t.removeLimit}
            </button>
          )}
        </EditorDialog>
      )}
    </div>
  );
}
