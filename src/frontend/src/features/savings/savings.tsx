"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  PiggyBank,
  Plus,
  Trash2,
} from "lucide-react";
import { z } from "zod";
import {
  ApiError,
  request,
  nothing,
  savingsAccountSchema,
  savingsAccountsSchema,
  savingsEntrySchema,
  savingsPageSchema,
  type Profile,
} from "@/lib/api";
import { money, type Copy, type Language } from "@/lib/i18n";
import Money from "@/components/money";
import DayList from "@/components/day-list";
import { EntryDate } from "@/features/finance/entry-fields";

const pendingSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("delete-account"),
    accountId: z.string().uuid(),
    version: z.number().int(),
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
      kind: z.enum(["deposit", "withdrawal"]),
      amount: z.string(),
      date: z.string(),
      description: z.string(),
    }),
  }),
]);
type Pending = z.infer<typeof pendingSchema>;

export default function Savings({
  profile,
  lang,
  t,
  onHome,
}: {
  profile: Profile;
  lang: Language;
  t: Copy;
  onHome: () => void;
}) {
  const storageKey = `lime-savings-${profile.id}`;
  const [accounts, setAccounts] =
    useState<z.infer<typeof savingsAccountsSchema>>();
  const [selected, setSelected] = useState("");
  const [page, setPage] = useState(0);
  const [history, setHistory] = useState<z.infer<typeof savingsPageSchema>>();
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [fault, setFault] = useState("");
  const [notice, setNotice] = useState("");
  const [creating, setCreating] = useState<{ connectionId: string | null }>();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"deposit" | "withdrawal">("deposit");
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
      if (foreground) setLoading(true);
      void load()
        .then(({ list, entries }) => {
          if (!active || saving.current) return;
          setAccounts(list);
          setHistory(entries);
          setCreating((current) =>
            current?.connectionId === list.connectionId ? current : undefined,
          );
          if (selected && !list.items.some((item) => item.id === selected)) {
            setSelected("");
            setPage(0);
          }
        })
        .catch((error: unknown) => {
          if (active && foreground)
            setFault(
              error instanceof ApiError && error.status === 429
                ? t.rateLimit
                : t.connection,
            );
        })
        .finally(() => {
          inFlight = false;
          if (active) setLoading(false);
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
  }, [load, t, revision, selected]);
  async function save(operation: Pending) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setFault("");
    setNotice("");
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
      } else {
        await request(
          `/savings/${operation.accountId}/entries`,
          savingsEntrySchema,
          "POST",
          operation.body,
        );
        setSelected(operation.accountId);
        setPage(0);
        setAmount("");
        setDescription("");
      }
      sessionStorage.removeItem(storageKey);
      setPending(undefined);
      setNotice(
        operation.kind === "delete-account"
          ? t.savingsDeleted
          : operation.kind === "account"
            ? t.updated
            : t.savingsSaved,
      );
      // A refresh failure must never resubmit the operation.
      setHistory(undefined);
      setRevision((value) => value + 1);
    } catch (error) {
      const knownRejection =
        error instanceof ApiError && error.status >= 400 && error.status < 500;
      if (knownRejection) {
        sessionStorage.removeItem(storageKey);
        setPending(undefined);
        setRevision((value) => value + 1);
      }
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
  return (
    <section className="savings-page" aria-label={t.savings}>
      <div className="page-heading">
        <button
          type="button"
          className="back-link"
          disabled={busy}
          onClick={() => {
            if (!selected) return onHome();
            setSelected("");
            setPage(0);
            setHistory(undefined);
            setNotice("");
          }}
        >
          <ChevronLeft aria-hidden="true" />
          {selected ? t.savingsBack : t.overview}
        </button>
        <div className="page-title">
          <h1>{selected && account ? account.name : t.savings}</h1>
        </div>
      </div>
      {fault && (
        <p className="feedback error" role="alert">
          {fault}
        </p>
      )}
      {notice && (
        <p className="feedback success" role="status">
          {notice}
        </p>
      )}
      {pending && (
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
                    setNotice("");
                  }}
                >
                  <span className="tile" data-tone="income" aria-hidden="true">
                    <PiggyBank />
                  </span>
                  <span>
                    <strong>{item.name}</strong>
                    <small>{t.savingsBalance}</small>
                  </span>
                  <strong className="money">
                    {money(item.balance, item.currency, lang)}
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
          {creating ? (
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
          ) : (
            <button
              className="button primary"
              disabled={locked}
              onClick={() =>
                setCreating({ connectionId: accounts.connectionId })
              }
            >
              <Plus size={20} aria-hidden="true" />
              {t.newSavings}
            </button>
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
                <Money
                  amount={account.balance}
                  currency={account.currency}
                  lang={lang}
                />
              </p>
              <dl className="stats">
                <div>
                  <dt>{t.savingsAdded}</dt>
                  <dd>
                    +
                    <Money
                      amount={account.added}
                      currency={account.currency}
                      lang={lang}
                    />
                  </dd>
                </div>
                <div>
                  <dt>{t.savingsSpent}</dt>
                  <dd>
                    −
                    <Money
                      amount={account.spent}
                      currency={account.currency}
                      lang={lang}
                    />
                  </dd>
                </div>
              </dl>
            </section>
            <form
              className="panel savings-form"
              onSubmit={(event) => {
                event.preventDefault();
                void save({
                  kind: "entry",
                  accountId: selected,
                  body: {
                    requestId: crypto.randomUUID(),
                    kind,
                    amount: amount.replace(",", "."),
                    date,
                    description,
                  },
                });
              }}
            >
              <fieldset disabled={locked}>
                <legend className="sr-only">{t.savingsHistory}</legend>
                <div className="savings-kind">
                  <label>
                    <input
                      type="radio"
                      name="savings-kind"
                      checked={kind === "deposit"}
                      onChange={() => setKind("deposit")}
                    />
                    {t.deposit}
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="savings-kind"
                      checked={kind === "withdrawal"}
                      onChange={() => setKind("withdrawal")}
                    />
                    {t.withdrawal}
                  </label>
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
                  {t.savingsNote}
                  <input
                    maxLength={500}
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                  />
                </label>
              </fieldset>
              <button className="button primary" disabled={locked}>
                {busy ? t.loading : t.save}
              </button>
            </form>
            <section className="savings-history">
              <h2>{t.savingsHistory}</h2>
              {history?.account.id === selected && history.page === page && (
                <>
                  {history.items.length ? (
                    <DayList
                      rows={history.items.map((entry) => ({
                        id: entry.id,
                        date: entry.date,
                        title:
                          entry.description ||
                          (entry.kind === "deposit"
                            ? t.depositRecord
                            : t.withdrawalRecord),
                        meta: entry.description
                          ? entry.kind === "deposit"
                            ? t.depositRecord
                            : t.withdrawalRecord
                          : undefined,
                        amount: entry.amount,
                        currency: account.currency,
                        sign: entry.kind === "deposit" ? "+" : "−",
                        tone:
                          entry.kind === "deposit" ? "income" : "withdrawal",
                        tile:
                          entry.kind === "deposit" ? (
                            <ArrowDownLeft />
                          ) : (
                            <ArrowUpRight />
                          ),
                      }))}
                      today={profile.today}
                      lang={lang}
                      t={t}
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
    </section>
  );
}
