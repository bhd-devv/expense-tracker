"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import {
  ArrowUp,
  ChartPie,
  ChevronRight,
  LoaderCircle,
  Mic,
  PiggyBank,
  Plus,
  Square,
} from "lucide-react";
import Money from "@/components/money";
import DayList, { type DayRow } from "@/components/day-list";
import Ribbon, { palette, ribbonSegments } from "@/components/ribbon";
import { CategoryIcon } from "@/features/categories/category-icon";
import type { Expense, Item } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { categoryName, records, type Copy, type Language } from "@/lib/i18n";

type Report = components["schemas"]["ReportDto"];

export function expenseRows({
  items,
  categories,
  slots,
  connected,
  owners,
  t,
  onEdit,
}: {
  items: Expense[];
  categories: Item[];
  slots: Map<string, string>;
  connected: boolean;
  owners: { mine: string; partner: string };
  t: Copy;
  onEdit: (expense: Expense) => void;
}): DayRow[] {
  return items.map((expense) => {
    const category = categories.find((c) => c.id === expense.categoryId);
    return {
      id: expense.id,
      date: expense.date,
      title: expense.description,
      meta: (
        <>
          {category ? categoryName(category, t) : t.category}
          {connected && (
            <span
              className="owner"
              data-partner={expense.isPartner || undefined}
            >
              {expense.isPartner ? owners.partner : owners.mine}
            </span>
          )}
        </>
      ),
      amount: expense.amount,
      currency: expense.currency,
      tile: <CategoryIcon icon={category?.icon} code={category?.code} />,
      slot: slots.get(expense.categoryId),
      openLabel: `${t.edit}: ${expense.description}`,
      onOpen: expense.isPartner ? undefined : () => onEdit(expense),
    };
  });
}

function Composer({
  mode,
  text,
  busy,
  pending,
  recording,
  t,
  onText,
  onSubmit,
  onRecord,
}: {
  mode: "manual" | "ai";
  text: string;
  busy: boolean;
  pending: boolean;
  recording: boolean;
  t: Copy;
  onText: (value: string) => void;
  onSubmit: () => void;
  onRecord: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const node = field.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight, 160)}px`;
  }, [text]);
  if (mode === "manual")
    return (
      <button
        id="quick-add"
        className="button primary ov-add"
        disabled={busy}
        onClick={onSubmit}
      >
        {busy ? (
          <LoaderCircle className="spin" aria-hidden="true" />
        ) : (
          <Plus aria-hidden="true" />
        )}
        {pending ? t.retry : t.quickAdd}
      </button>
    );
  const canSend = !!text.trim() || pending;
  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSend && !busy) onSubmit();
      }}
    >
      <label className="sr-only" htmlFor="quick-add">
        {t.quickAdd}
      </label>
      {recording ? (
        <p className="composer-recording" role="status">
          <span className="recording-dot" aria-hidden="true" />
          {t.recording}
        </p>
      ) : (
        <textarea
          id="quick-add"
          aria-describedby="ai-entry-notice"
          ref={field}
          rows={1}
          maxLength={2000}
          placeholder={t.placeholder}
          value={text}
          disabled={busy || pending}
          enterKeyHint="send"
          onChange={(event) => onText(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
      )}
      {canSend && !recording ? (
        <button
          className="round-button send"
          aria-label={pending ? t.retry : t.parse}
          title={pending ? t.retry : t.parse}
          disabled={busy}
        >
          {busy ? (
            <LoaderCircle className="spin" aria-hidden="true" />
          ) : (
            <ArrowUp aria-hidden="true" />
          )}
        </button>
      ) : (
        <button
          type="button"
          className="round-button mic"
          aria-label={recording ? t.stop : t.voice}
          title={recording ? t.stop : t.voice}
          aria-describedby="ai-entry-notice"
          aria-pressed={recording}
          disabled={busy && !recording}
          onClick={onRecord}
        >
          {busy ? (
            <LoaderCircle className="spin" aria-hidden="true" />
          ) : recording ? (
            <Square aria-hidden="true" />
          ) : (
            <Mic aria-hidden="true" />
          )}
        </button>
      )}
    </form>
  );
}

export default function Overview({
  report,
  categories,
  expenses,
  current,
  currency,
  month,
  today,
  connected,
  owners,
  scopeSwitch,
  mode,
  text,
  busy,
  pending,
  recording,
  recoverable,
  lang,
  t,
  onText,
  onSubmit,
  onRecord,
  onRecover,
  onReports,
  onSavings,
  onAll,
  onEdit,
}: {
  report: Report;
  categories: Item[];
  expenses: Expense[];
  current: boolean;
  currency: string;
  month?: string;
  today?: string;
  connected: boolean;
  owners: { mine: string; partner: string };
  scopeSwitch?: ReactNode;
  mode: "manual" | "ai";
  text: string;
  busy: boolean;
  pending: boolean;
  recording: boolean;
  recoverable: boolean;
  lang: Language;
  t: Copy;
  onText: (value: string) => void;
  onSubmit: () => void;
  onRecord: () => void;
  onRecover: () => void;
  onReports: () => void;
  onSavings: () => void;
  onAll: () => void;
  onEdit: (expense: Expense) => void;
}) {
  const total = report.totals.find((row) => row.currency === currency) ??
    report.totals[0] ?? { currency, amount: "0", count: 0 };
  const segments = ribbonSegments(report.categories, total, categories, t);
  const { slots } = palette(report.categories, total.currency);
  const monthName = month
    ? new Intl.DateTimeFormat(lang, { month: "long", timeZone: "UTC" }).format(
        new Date(`${month}-01T12:00:00Z`),
      )
    : "";
  return (
    <div className="ov">
      <div className="ov-side">
        {scopeSwitch}
        <section className="hero" aria-labelledby="ov-month-title">
          <div className="hero-head">
            <h1 id="ov-month-title">
              {t.spentIn.replace("{month}", monthName)}
            </h1>
            {current && (
              <span className="hero-count">{records(total.count, lang)}</span>
            )}
          </div>
          {current ? (
            <>
              <p className="hero-total">
                <Money
                  amount={total.amount}
                  currency={total.currency}
                  lang={lang}
                />
              </p>
              {segments.length ? (
                <button
                  type="button"
                  className="hero-breakdown"
                  onClick={onReports}
                  aria-label={`${t.reports}: ${segments
                    .map((s) => `${s.name} ${Math.round(s.percent)}%`)
                    .join(", ")}`}
                >
                  <Ribbon segments={segments} />
                </button>
              ) : (
                <Ribbon segments={segments} />
              )}
            </>
          ) : (
            <div className="skeleton hero-skeleton" role="status">
              <span className="sr-only">{t.loading}</span>
            </div>
          )}
        </section>
        <div className="ov-entry">
          <Composer
            mode={mode}
            text={text}
            busy={busy}
            pending={pending}
            recording={recording}
            t={t}
            onText={onText}
            onSubmit={onSubmit}
            onRecord={onRecord}
          />
          {mode === "ai" && (
            <p id="ai-entry-notice" className="hint">
              {t.aiEntryNotice}
            </p>
          )}
          {busy && !recording && mode === "ai" && (
            <p className="ov-status" role="status">
              {t.processing}
            </p>
          )}
          {recoverable && (
            <button type="button" className="ov-recover" onClick={onRecover}>
              <span>{t.draftStored}</span>
              <strong>{t.recover}</strong>
            </button>
          )}
        </div>
        <nav className="chips" aria-label={t.other}>
          <button type="button" className="chip" onClick={onReports}>
            <ChartPie aria-hidden="true" />
            {t.reports}
          </button>
          <button type="button" className="chip" onClick={onSavings}>
            <PiggyBank aria-hidden="true" />
            {t.savingsShort}
          </button>
        </nav>
      </div>
      <section className="ov-recent" aria-labelledby="ov-recent-title">
        <div className="section-heading">
          <h2 id="ov-recent-title">{t.recent}</h2>
          {current && expenses.length > 0 && (
            <button type="button" className="quiet" onClick={onAll}>
              {t.seeAll}
              <ChevronRight aria-hidden="true" />
            </button>
          )}
        </div>
        {!current ? (
          <div className="list-skeleton" role="status">
            <span className="sr-only">{t.loading}</span>
            <span className="skeleton" />
            <span className="skeleton" />
            <span className="skeleton" />
          </div>
        ) : expenses.length ? (
          <DayList
            rows={expenseRows({
              items: expenses.slice(0, 8),
              categories,
              slots,
              connected,
              owners,
              t,
              onEdit,
            })}
            today={today}
            lang={lang}
            t={t}
            busy={busy}
          />
        ) : (
          <div className="empty">
            <h3>{t.empty}</h3>
            <p>{t.emptyBody}</p>
          </div>
        )}
      </section>
    </div>
  );
}
