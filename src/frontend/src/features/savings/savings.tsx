"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  HandCoins,
  Pencil,
  RotateCcw,
  Trash2,
  Undo2,
} from "lucide-react";
import { z } from "zod";
import {
  ApiError,
  request,
  nothing,
  savingsAccountSchema,
  savingsAccountsSchema,
  savingsEntryKindSchema,
  savingsEntrySchema,
  savingsPageSchema,
  type Profile,
} from "@/lib/api";
import { money, type Copy, type Language } from "@/lib/i18n";
import Money from "@/components/money";
import BackButton from "@/components/back-button";
import AddButton from "@/components/add-button";
import DayList, { formatDay } from "@/components/day-list";
import EditorDialog from "@/components/editor-dialog";
import { EntryDate } from "@/features/finance/entry-fields";
import { scaled, share } from "@/lib/decimal";
import type { components } from "@/lib/api-schema";
import AccountEditor, { SavingsIcon } from "./account-editor";

const pendingSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("edit-account"),
    accountId: z.string().uuid(),
    body: z.object({
      name: z.string(),
      icon: z.string().nullable(),
      balanceLimit: z.string().nullable(),
      version: z.number().int(),
    }) satisfies z.ZodType<components["schemas"]["UpdateSavingsRequest"]>,
  }),
  z.object({
    kind: z.literal("delete-account"),
    accountId: z.string().uuid(),
    version: z.number().int(),
  }),
  z.object({
    kind: z.literal("delete-entry"),
    accountId: z.string().uuid(),
    entryId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("account"),
    body: z.object({
      requestId: z.string().uuid(),
      name: z.string(),
      currency: z.string(),
      connectionId: z.string().uuid().nullable().default(null),
    }),
  }),
  z.object({
    kind: z.literal("entry"),
    accountId: z.string().uuid(),
    body: z.object({
      requestId: z.string().uuid(),
      kind: savingsEntryKindSchema,
      amount: z.string(),
      date: z.string(),
      description: z.string(),
    }),
  }),
]);
type Pending = z.infer<typeof pendingSchema>;
type EntryKind = z.infer<typeof savingsEntryKindSchema>;
type SavingsEntry = z.infer<typeof savingsEntrySchema>;
type EntryAction = Exclude<EntryKind, "return">;

export default function Savings({
  profile,
  lang,
  t,
  onHome,
  onSuccess,
}: {
  profile: Profile;
  lang: Language;
  t: Copy;
  onHome: () => void;
  onSuccess: (message: string) => void;
}) {
  const storageKey = `lime-savings-${profile.id}`;
  const [accounts, setAccounts] =
    useState<z.infer<typeof savingsAccountsSchema>>();
  const [selected, setSelected] = useState("");
  const [page, setPage] = useState(0);
  const [history, setHistory] = useState<z.infer<typeof savingsPageSchema>>();
  const [staleAccountId, setStaleAccountId] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const readGeneration = useRef(0);
  const [fault, setFault] = useState("");
  const [creating, setCreating] = useState<{ connectionId: string | null }>();
  const [editing, setEditing] =
    useState<z.infer<typeof savingsAccountSchema>>();
  const [entryDetails, setEntryDetails] = useState<SavingsEntry>();
  const historyHeading = useRef<HTMLHeadingElement>(null);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<EntryAction>("deposit");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(profile.today);
  const [description, setDescription] = useState("");
  const [pending, setPending] = useState<Pending | undefined>(() => {
    // This component mounts only after browser authentication.
    try {
      const stored = sessionStorage.getItem(storageKey);
      const parsed = pendingSchema.safeParse(
        stored ? JSON.parse(stored) : null,
      );
      return parsed.success ? parsed.data : undefined;
    } catch {
      return undefined;
    }
  });
  function errorText(error: unknown) {
    if (!(error instanceof ApiError)) return t.connection;
    if (error.code === "insufficient_savings") return t.insufficientSavings;
    if (error.code === "savings_entry_used") return t.savingsEntryUsed;
    if (error.code === "savings_withdrawal_title_required")
      return t.savingsWithdrawalTitleRequired;
    if (error.code === "savings_borrow_title_required")
      return t.savingsBorrowTitleRequired;
    if (error.code === "savings_repayment_exceeds_debt")
      return t.savingsRepaymentExceedsDebt;
    if (error.code === "savings_borrow_repaid") return t.savingsBorrowRepaid;
    if (error.code === "savings_limit") return t.savingsLimit;
    if (error.code === "unknown") return t.savingsUnknown;
    if (error.status === 429) return t.rateLimit;
    if (error.status === 409) return t.conflict;
    return error.status >= 500 || error.status === 0 ? t.connection : t.invalid;
  }
  const load = useCallback(async () => {
    const list = await request("/savings", savingsAccountsSchema);
    if (!selected || !list.items.some((item) => item.id === selected))
      return { list, entries: undefined };
    try {
      const entries = await request(
        `/savings/${selected}/entries?page=${page}`,
        savingsPageSchema,
      );
      return { list, entries };
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) throw error;
      return {
        list: await request("/savings", savingsAccountsSchema),
        entries: undefined,
      };
    }
  }, [selected, page]);
  useEffect(() => {
    let active = true;
    let inFlight = false;
    const refresh = (foreground = false) => {
      if (inFlight || saving.current) return;
      inFlight = true;
      const generation = readGeneration.current;
      const current = () => active && generation === readGeneration.current;
      if (foreground) setLoading(true);
      void load()
        .then(({ list, entries }) => {
          if (!current()) return;
          setAccounts(list);
          setHistory(entries);
          setStaleAccountId("");
          setCreating((current) =>
            current?.connectionId === list.connectionId ? current : undefined,
          );
          if (selected && !list.items.some((item) => item.id === selected)) {
            setSelected("");
            setPage(0);
            setEditing(undefined);
            setEntryDetails(undefined);
          } else if (page > 0 && entries && !entries.items.length) {
            setPage(0);
          }
        })
        .catch((error: unknown) => {
          if (current() && foreground)
            setFault(
              error instanceof ApiError && error.status === 429
                ? t.rateLimit
                : t.connection,
            );
        })
        .finally(() => {
          inFlight = false;
          if (current()) setLoading(false);
        });
    };
    const refreshVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    refresh(true);
    const timer = window.setInterval(refreshVisible, 15_000);
    window.addEventListener("focus", refreshVisible);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshVisible);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [load, t, revision, selected, page]);
  async function save(operation: Pending) {
    if (saving.current) return;
    saving.current = true;
    ++readGeneration.current;
    setBusy(true);
    setFault("");
    try {
      // Persist the exact request before sending it, including across page reloads.
      sessionStorage.setItem(storageKey, JSON.stringify(operation));
      setPending(operation);
      if (operation.kind === "account") {
        const account = await request(
          "/savings",
          savingsAccountSchema,
          "POST",
          operation.body,
        );
        setSelected(account.id);
        setHistory(undefined);
        setPage(0);
        setCreating(undefined);
        setName("");
      } else if (operation.kind === "edit-account") {
        const updated = await request(
          `/savings/${operation.accountId}`,
          savingsAccountSchema,
          "PUT",
          operation.body,
        );
        setAccounts(
          (current) =>
            current && {
              ...current,
              items: current.items.map((item) =>
                item.id === updated.id ? updated : item,
              ),
            },
        );
        setEditing(undefined);
      } else if (operation.kind === "delete-account") {
        await request(
          `/savings/${operation.accountId}?version=${operation.version}`,
          nothing,
          "DELETE",
        );
        setAccounts((current) =>
          current
            ? {
                ...current,
                items: current.items.filter(
                  (item) => item.id !== operation.accountId,
                ),
              }
            : current,
        );
        setSelected("");
        setPage(0);
        setAmount("");
        setDescription("");
      } else if (operation.kind === "delete-entry") {
        await request(
          `/savings/${operation.accountId}/entries/${operation.entryId}`,
          nothing,
          "DELETE",
        );
        setStaleAccountId(operation.accountId);
        setEntryDetails(undefined);
        requestAnimationFrame(() =>
          historyHeading.current?.focus({ preventScroll: true }),
        );
      } else {
        await request(
          `/savings/${operation.accountId}/entries`,
          savingsEntrySchema,
          "POST",
          operation.body,
        );
        setStaleAccountId(operation.accountId);
        setSelected(operation.accountId);
        setPage(0);
        setAmount("");
        setDescription("");
      }
      sessionStorage.removeItem(storageKey);
      setPending(undefined);
      const successMessages = {
        "delete-account": t.savingsDeleted,
        "delete-entry": t.savingsEntryDeleted,
        entry: t.savingsSaved,
        account: t.updated,
        "edit-account": t.updated,
      };
      onSuccess(successMessages[operation.kind]);
      // A refresh failure must never resubmit the operation.
      setHistory(undefined);
      setRevision((value) => value + 1);
    } catch (error) {
      const knownRejection =
        error instanceof ApiError && error.status >= 400 && error.status < 500;
      if (knownRejection) {
        sessionStorage.removeItem(storageKey);
        setPending(undefined);
      }
      setRevision((value) => value + 1);
      setFault(knownRejection ? errorText(error) : t.savingsUnknown);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  function deleteAccount(value: z.infer<typeof savingsAccountSchema>) {
    const confirmation = accounts?.connectionId
      ? t.confirmDeleteSharedSavings
      : t.confirmDeleteSavings;
    if (busy || pending || !window.confirm(`${confirmation}\n${value.name}`))
      return;
    void save({
      kind: "delete-account",
      accountId: value.id,
      version: value.version,
    });
  }
  const account =
    history?.account.id === selected
      ? history.account
      : accounts?.items.find((item) => item.id === selected);
  const locked = busy || !!pending;
  const retryEntryDelete = pending?.kind === "delete-entry" && !!entryDetails;
  const summary = staleAccountId === account?.id ? undefined : account;
  const limit = summary?.balanceLimit;
  const limitExceeded =
    !!limit && !!summary && scaled(summary.balance) > scaled(limit);
  const needsTitle =
    !!accounts?.connectionId && (kind === "withdrawal" || kind === "borrow");
  const entryKinds = {
    deposit: {
      action: t.deposit,
      label: t.depositRecord,
      Icon: ArrowDownLeft,
      sign: "+",
    },
    withdrawal: {
      action: t.withdrawal,
      label: t.withdrawalRecord,
      Icon: ArrowUpRight,
      sign: "−",
    },
    return: {
      label: t.savingsReturnRecord,
      Icon: Undo2,
      sign: "+",
    },
    borrow: {
      action: t.savingsBorrow,
      label: t.savingsBorrowRecord,
      Icon: HandCoins,
      sign: "−",
    },
    repayment: {
      action: t.savingsReturn,
      label: t.savingsRepaymentRecord,
      Icon: RotateCcw,
      sign: "+",
    },
  } as const;
  const actionGroups = [
    { label: t.savingsCashActions, options: ["deposit", "withdrawal"] },
    { label: t.savingsDebtActions, options: ["borrow", "repayment"] },
  ] as const;
  return (
    <section className="savings-page" aria-label={t.savings}>
      <div className="page-heading">
        <BackButton
          disabled={busy}
          onClick={() => {
            if (!selected) return onHome();
            setSelected("");
            setPage(0);
            setHistory(undefined);
          }}
        >
          {selected ? t.savingsBack : t.overview}
        </BackButton>
        <div className="page-title">
          <h1 className="savings-title">
            {account && (
              <span className="tile" data-tone="income">
                <SavingsIcon icon={account.icon} />
              </span>
            )}
            {account?.name ?? t.savings}
          </h1>
          {account && (
            <button
              type="button"
              className="icon-button"
              aria-label={t.editSavings}
              title={t.editSavings}
              aria-haspopup="dialog"
              disabled={locked}
              onClick={() => {
                setFault("");
                setEditing(account);
              }}
            >
              <Pencil size={20} aria-hidden="true" />
            </button>
          )}
          {!selected && accounts && !creating && (
            <AddButton
              label={t.newSavings}
              disabled={locked}
              onClick={() =>
                setCreating({ connectionId: accounts.connectionId })
              }
            />
          )}
        </div>
      </div>
      {fault && !entryDetails && (
        <p className="feedback error" role="alert">
          {fault}
        </p>
      )}
      {pending && !retryEntryDelete && (
        <div className="savings-pending">
          <p>{t.savingsPending}</p>
          <button
            className="button secondary"
            disabled={busy}
            onClick={() => void save(pending)}
          >
            {t.retry}
          </button>
        </div>
      )}
      {loading && !accounts && (
        <div className="list-skeleton" role="status">
          <span className="sr-only">{t.loading}</span>
          <span className="skeleton" />
          <span className="skeleton" />
        </div>
      )}
      {!loading && fault && (
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => {
            setFault("");
            setRevision((value) => value + 1);
          }}
        >
          {t.refresh}
        </button>
      )}
      {!selected && accounts ? (
        <>
          <div className="savings-list">
            {accounts.items.map((item) => (
              <div className="savings-account-row" key={item.id}>
                <button
                  className="savings-account"
                  disabled={busy}
                  onClick={() => {
                    setSelected(item.id);
                    setPage(0);
                    setHistory(undefined);
                    setFault("");
                  }}
                >
                  <span className="tile" data-tone="income" aria-hidden="true">
                    <SavingsIcon icon={item.icon} />
                  </span>
                  <span>
                    <strong>{item.name}</strong>
                    <small>{t.savingsBalance}</small>
                  </span>
                  <strong className="money">
                    {item.id === staleAccountId
                      ? "…"
                      : money(item.balance, item.currency, lang)}
                  </strong>
                  <ChevronRight size={20} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-button danger"
                  aria-label={`${t.deleteSavings}: ${item.name}`}
                  title={t.deleteSavings}
                  disabled={locked}
                  onClick={() => deleteAccount(item)}
                >
                  <Trash2 size={20} aria-hidden="true" />
                </button>
              </div>
            ))}
            {!accounts.items.length && (
              <p className="empty">{t.emptySavings}</p>
            )}
          </div>
          {creating && (
            <form
              className="panel savings-form"
              onSubmit={(event) => {
                event.preventDefault();
                void save({
                  kind: "account",
                  body: {
                    requestId: crypto.randomUUID(),
                    name,
                    currency: profile.currency,
                    connectionId: creating.connectionId,
                  },
                });
              }}
            >
              <h2>{t.newSavings}</h2>
              <fieldset disabled={locked}>
                <label>
                  {t.name}
                  <input
                    autoFocus
                    maxLength={60}
                    required
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
              </fieldset>
              <div className="savings-actions">
                <button className="button primary" disabled={locked}>
                  {t.create}
                </button>
                <button
                  type="button"
                  className="button secondary"
                  disabled={locked}
                  onClick={() => setCreating(undefined)}
                >
                  {t.cancel}
                </button>
              </div>
            </form>
          )}
        </>
      ) : (
        account && (
          <>
            <section className="hero savings-summary">
              <div className="hero-head">
                <h2>{t.savingsBalance}</h2>
                <button
                  type="button"
                  className="quiet danger"
                  disabled={locked}
                  onClick={() => deleteAccount(account)}
                >
                  <Trash2 aria-hidden="true" />
                  {t.deleteSavings}
                </button>
              </div>
              <p className="hero-total">
                {summary ? (
                  <Money
                    amount={summary.balance}
                    currency={summary.currency}
                    lang={lang}
                  />
                ) : (
                  <span role="status" aria-label={t.loading}>
                    …
                  </span>
                )}
              </p>
              {summary && limit && (
                <div
                  className={`category-limit-progress${limitExceeded ? " over-limit" : ""}`}
                >
                  <div className="category-limit-values">
                    <span>{t.savingsBalanceLimit}</span>
                    <strong>{money(limit, summary.currency, lang)}</strong>
                  </div>
                  <progress
                    max={100}
                    value={Math.min(100, share(summary.balance, limit))}
                    aria-label={t.savingsBalanceLimit}
                  />
                  {limitExceeded && <p className="danger">{t.limitExceeded}</p>}
                </div>
              )}
              {summary && (
                <dl className="savings-debt">
                  <dt>{t.savingsDebt}</dt>
                  <dd>
                    <Money
                      amount={summary.debt}
                      currency={summary.currency}
                      lang={lang}
                    />
                  </dd>
                </dl>
              )}
            </section>
            <form
              className="panel savings-form"
              onSubmit={(event) => {
                event.preventDefault();
                const title = description.trim();
                if (needsTitle && !title) {
                  setFault(
                    kind === "borrow"
                      ? t.savingsBorrowTitleRequired
                      : t.savingsWithdrawalTitleRequired,
                  );
                  return;
                }
                void save({
                  kind: "entry",
                  accountId: selected,
                  body: {
                    requestId: crypto.randomUUID(),
                    kind,
                    amount: amount.replace(",", "."),
                    date,
                    description: title,
                  },
                });
              }}
            >
              <fieldset disabled={locked}>
                <div
                  className="savings-kind"
                  role="radiogroup"
                  aria-label={t.savingsEntryKind}
                >
                  {actionGroups.map((group) => (
                    <div
                      key={group.label}
                      className="savings-kind-group"
                      role="group"
                      aria-label={group.label}
                    >
                      {group.options.map((option) => {
                        const { action, Icon } = entryKinds[option];
                        return (
                          <label key={option} title={action}>
                            <input
                              type="radio"
                              name="savings-kind"
                              aria-label={action}
                              checked={kind === option}
                              onChange={() => setKind(option)}
                            />
                            <Icon size={22} aria-hidden="true" />
                          </label>
                        );
                      })}
                    </div>
                  ))}
                </div>
                <label>
                  {t.amount} · {account.currency}
                  <input
                    inputMode="decimal"
                    required
                    maxLength={22}
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                  />
                </label>
                <EntryDate
                  today={profile.today}
                  lang={lang}
                  label={t.date}
                  placeholder={t.choose}
                  value={date}
                  min="0001-01-02"
                  disabled={locked}
                  browseMonths
                  onChange={setDate}
                />
                <label>
                  {needsTitle
                    ? kind === "borrow"
                      ? t.savingsBorrowTitle
                      : t.savingsWithdrawalTitle
                    : t.savingsNote}
                  <input
                    maxLength={500}
                    required={needsTitle}
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                  />
                </label>
              </fieldset>
              <button className="button primary" disabled={locked}>
                {busy ? t.loading : entryKinds[kind].action}
              </button>
            </form>
            <section className="savings-history">
              <h2 ref={historyHeading} tabIndex={-1}>
                {t.savingsHistory}
              </h2>
              {history?.account.id === selected && history.page === page && (
                <>
                  {history.items.length ? (
                    <DayList
                      rows={history.items.map((entry) => {
                        const { label, Icon, sign } = entryKinds[entry.kind];
                        return {
                          id: entry.id,
                          date: entry.date,
                          title: entry.description || label,
                          meta: (entry.description ||
                            entry.isPartner != null) && (
                            <>
                              {entry.description && label}
                              {entry.isPartner != null && (
                                <span
                                  className="owner"
                                  data-partner={entry.isPartner || undefined}
                                >
                                  {entry.isPartner
                                    ? t.savingsAuthorPartner
                                    : t.savingsAuthorMe}
                                </span>
                              )}
                            </>
                          ),
                          amount: entry.amount,
                          currency: account.currency,
                          sign,
                          tone: sign === "−" ? "withdrawal" : "income",
                          tile: <Icon />,
                          onOpen: () => {
                            setFault("");
                            setEntryDetails(entry);
                          },
                        };
                      })}
                      today={profile.today}
                      lang={lang}
                      t={t}
                      busy={locked}
                      totals={false}
                    />
                  ) : (
                    <p className="empty">{t.emptySavingsHistory}</p>
                  )}
                  {(page > 0 || history.hasMore) && (
                    <div className="pagination">
                      <button
                        className="button secondary"
                        disabled={busy || loading || !page}
                        onClick={() => setPage(page - 1)}
                      >
                        {t.previous}
                      </button>
                      <span>
                        {t.page} {page + 1}
                      </span>
                      <button
                        className="button secondary"
                        disabled={busy || loading || !history.hasMore}
                        onClick={() => setPage(page + 1)}
                      >
                        {t.next}
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>
          </>
        )
      )}
      {account && entryDetails && (
        <EditorDialog
          title={t.savingsEntryDetails}
          closeLabel={t.close}
          busy={busy}
          onClose={() => {
            setEntryDetails(undefined);
            setFault("");
          }}
          actions={
            <>
              <button
                type="button"
                className="button secondary"
                data-modal-focus
                disabled={busy}
                onClick={() => {
                  setEntryDetails(undefined);
                  setFault("");
                }}
              >
                {t.cancel}
              </button>
              {retryEntryDelete ? (
                <button
                  type="button"
                  className="button primary"
                  disabled={busy}
                  onClick={() => void save(pending)}
                >
                  {t.retry}
                </button>
              ) : (
                <button
                  type="button"
                  className="button secondary danger"
                  disabled={locked}
                  onClick={() =>
                    void save({
                      kind: "delete-entry",
                      accountId: account.id,
                      entryId: entryDetails.id,
                    })
                  }
                >
                  <Trash2 size={18} aria-hidden="true" />
                  {t.deleteSavingsEntry}
                </button>
              )}
            </>
          }
        >
          {entryDetails.description && (
            <p className="savings-entry-description">
              {entryDetails.description}
            </p>
          )}
          <p>
            {entryKinds[entryDetails.kind].label} ·{" "}
            <time dateTime={entryDetails.date}>
              {formatDay(entryDetails.date, lang, true)}
            </time>
          </p>
          <p className="money">
            {entryKinds[entryDetails.kind].sign}
            <Money
              amount={entryDetails.amount}
              currency={account.currency}
              lang={lang}
            />
          </p>
          {fault && (
            <p className="error" role="alert">
              {fault}
            </p>
          )}
        </EditorDialog>
      )}
      {editing && (
        <AccountEditor
          account={editing}
          busy={busy}
          fault={fault}
          onRetry={
            pending?.kind === "edit-account"
              ? () => void save(pending)
              : undefined
          }
          stale={account?.version !== editing.version}
          lang={lang}
          t={t}
          onClose={() => setEditing(undefined)}
          onSave={(name, icon, balanceLimit) =>
            void save({
              kind: "edit-account",
              accountId: editing.id,
              body: { name, icon, balanceLimit, version: editing.version },
            })
          }
        />
      )}
    </section>
  );
}
