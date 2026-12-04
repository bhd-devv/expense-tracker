import { useState } from "react";
import { PiggyBank } from "lucide-react";
import EditorDialog from "@/components/editor-dialog";
import { CategoryIcon } from "@/features/categories/category-icon";
import IconPicker from "@/features/categories/icon-picker";
import type { components } from "@/lib/api-schema";
import type { Copy, Language } from "@/lib/i18n";

export function SavingsIcon({ icon }: { icon: string | null }) {
  return icon ? <CategoryIcon icon={icon} /> : <PiggyBank aria-hidden="true" />;
}

export default function AccountEditor({
  account,
  busy,
  fault,
  onRetry,
  stale,
  lang,
  t,
  onClose,
  onSave,
}: {
  account: components["schemas"]["SavingsAccountDto"];
  busy: boolean;
  fault: string;
  onRetry?: () => void;
  stale: boolean;
  lang: Language;
  t: Copy;
  onClose: () => void;
  onSave: (
    name: string,
    icon: string | null,
    balanceLimit: string | null,
  ) => void;
}) {
  const [name, setName] = useState(account.name);
  const [icon, setIcon] = useState(account.icon ?? null);
  const [limit, setLimit] = useState(account.balanceLimit ?? "");
  const [picking, setPicking] = useState(false);
  const pending = !!onRetry;
  const locked = busy || pending || stale;
  const error = fault || (stale && !pending ? t.conflict : "");
  return (
    <>
      <EditorDialog
        title={t.editSavings}
        closeLabel={t.close}
        busy={busy}
        onClose={onClose}
        onSubmit={() => {
          if (!locked && name.trim())
            onSave(name, icon, limit.trim().replace(",", ".") || null);
        }}
        actions={
          <>
            <button
              type="button"
              className="button secondary"
              onClick={onClose}
              disabled={busy}
            >
              {t.cancel}
            </button>
            {onRetry ? (
              <button
                type="button"
                className="button primary"
                disabled={busy}
                onClick={onRetry}
              >
                {busy ? t.loading : t.retry}
              </button>
            ) : (
              <button
                className="button primary"
                disabled={locked || !name.trim()}
              >
                {busy ? t.loading : t.save}
              </button>
            )}
          </>
        }
      >
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {pending && !error && <p role="status">{t.savingsPending}</p>}
        <label>
          {t.name}
          <input
            data-modal-focus
            maxLength={60}
            required
            disabled={locked}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div className="savings-actions">
          <button
            type="button"
            className="button secondary"
            aria-haspopup="dialog"
            disabled={locked}
            onClick={() => setPicking(true)}
          >
            <SavingsIcon icon={icon} />
            {t.chooseIcon}
          </button>
          {icon && (
            <button
              type="button"
              className="quiet"
              disabled={locked}
              onClick={() => setIcon(null)}
            >
              {t.savingsDefaultIcon}
            </button>
          )}
        </div>
        <label>
          {t.savingsBalanceLimit} · {account.currency}
          <input
            inputMode="decimal"
            maxLength={22}
            placeholder={t.savingsNoLimit}
            disabled={locked}
            value={limit}
            onChange={(event) => setLimit(event.target.value)}
          />
          <span className="hint">{t.savingsLimitHint}</span>
        </label>
      </EditorDialog>
      {picking && (
        <IconPicker
          value={icon ?? ""}
          title={name.trim() || account.name}
          lang={lang}
          t={t}
          onClose={() => setPicking(false)}
          onSelect={(value) => {
            setIcon(value);
            setPicking(false);
          }}
        />
      )}
    </>
  );
}
