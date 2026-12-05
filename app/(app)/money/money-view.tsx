"use client";

import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { AnimatePresence, LayoutGroup, animate, motion, useReducedMotion } from "motion/react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { buttonClass, iconButtonClass } from "@/components/kit/button";
import { cardClass } from "@/components/kit/card";
import { ListCard, ListRow } from "@/components/kit/list";
import { cx, META } from "@/components/kit/shared";
import { Confetti, Page, PageHeader, Quiet, Section } from "@/components/ui";
import { ACCOUNTS, INCOME, addMonths, daysToPayday, parseBreakdown, plain, ringgit, type Account, type Commitment } from "@/lib/money";
import type { MonthData } from "@/lib/money-server";
import { saveActual, saveCheck } from "./actions";

// Each bank in its own brand colour, with the text colour that brand needs.
const TONE: Record<Account["tone"], string> = {
  affin: "bg-acct-affin text-acct-affin-fg",
  muamalat: "bg-acct-muamalat text-acct-muamalat-fg",
  maybank: "bg-acct-maybank text-acct-maybank-fg",
  bankislam: "bg-acct-bankislam text-acct-bankislam-fg",
};
// Each card tucks 14px under the one before it, like cards in a wallet; every card has 14px of bottom padding to spare.
const TUCK = "-mt-3.5";
const num = (v: string) => Number(v.replace(/,/g, "")) || 0;
const paydayIn = (n: number) => (n === 0 ? "Payday today" : n === 1 ? "Payday tomorrow" : `Payday in ${n} days`);

/** The money left in CIMB, rolling down to its new value as transfers go out. */
function Countdown({ value }: { value: number }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const c = animate(from.current, value, {
      duration: reduce ? 0 : 0.9,
      ease: [0.2, 0.8, 0.2, 1],
      onUpdate: (v) => {
        from.current = v;
        setShown(v);
      },
    });
    return () => c.stop();
  }, [value, reduce]);
  return (
    <>
      <span aria-hidden>RM{ringgit(shown)}</span>
      <span className="sr-only">RM{ringgit(value)}</span>
    </>
  );
}

/** "RM [____]" amount input; hands its value over when you leave it. */
function AmountField({ label, value, placeholder, onLeave }: { label: string; value: string; placeholder: string; onLeave: (v: string) => void }) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-semibold">
        {label}
      </label>
      <div className="flex h-12 items-center rounded-control border-2 border-edge-control bg-surface px-3.5 text-fg transition-shadow focus-within:shadow-focus">
        <span aria-hidden className="text-sm font-semibold text-muted">RM</span>
        <input
          id={id}
          inputMode="decimal"
          enterKeyHint="done"
          value={draft}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => onLeave(draft.trim())}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="min-w-0 flex-1 bg-transparent pl-1.5 font-display text-lg font-bold placeholder:font-medium placeholder:text-subtle focus:outline-none"
        />
      </div>
    </div>
  );
}

/** What a bank's money pays for this month, from the Bank breakdown tab. Ticks are shared and saved per month. */
function Commitments({ items, ticked, onTick }: { items: Commitment[]; ticked: (key: string) => boolean; onTick: (key: string, on: boolean) => void }) {
  if (!items.length) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[13px] font-semibold">What it pays for</p>
      <div className="divide-y-[1.5px] divide-dashed divide-divider overflow-hidden rounded-control border-2 border-edge-on-fill bg-surface text-fg">
        {items.map((c) => (
          <ListRow
            key={c.key}
            title={c.name}
            meta={[`RM${c.amount}`, c.note].filter(Boolean).join(", ")}
            checkLabel={`Paid: ${c.name}`}
            checked={ticked(c.key)}
            onChange={(e) => onTick(c.key, e.currentTarget.checked)}
          />
        ))}
      </div>
    </div>
  );
}

/** One wallet card: a 60-tall peek you tap to open, with the form inside. */
function WalletCard({ id, fill, initial, title, meta, amount, sent, open, onToggle, children }: { id: string; fill: string; initial: string; title: string; meta: string; amount: string; sent: boolean; open: boolean; onToggle: () => void; children: ReactNode }) {
  const body = `${id}-body`;
  return (
    <motion.section
      layoutId={id}
      layout="position"
      transition={{ type: "spring", stiffness: 420, damping: 36 }}
      // Sent cards go flat, like a pressed button: done with, no longer asking to be tapped.
      className={cx("rounded-card border-2 border-edge-on-fill pb-3.5", fill, sent ? "shadow-none" : "shadow-hard")}
    >
      <button type="button" aria-expanded={open} aria-controls={body} onClick={onToggle} className="flex min-h-[60px] w-full items-center gap-3 px-3.5 pt-3 text-left">
        <span
          aria-hidden
          className={cx(
            "flex size-[34px] shrink-0 items-center justify-center rounded-icon border-[1.5px] border-edge-on-fill font-display text-[15px] font-bold [&_svg]:size-[18px]",
            sent ? "bg-done text-on-fill" : "border-dashed bg-surface text-fg",
          )}
        >
          {sent ? <Check strokeWidth={3} /> : initial}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-display text-[15px] font-bold">{title}</span>
          <span className="truncate text-xs font-semibold">{meta}</span>
        </span>
        <span className="font-display text-[17px] font-bold tabular-nums">{amount}</span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={body}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
            className="overflow-hidden"
          >
            <div className="flex flex-col gap-3 px-3.5 pb-1 pt-3">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}

export function MoneyView({ ym, month, today, data }: { ym: string; month: string; today: string; data: MonthData | { error: string } }) {
  // Amounts saved this visit, shown before the sheet re-reads. Handlers read the ref so a blur and a tap in one go see each other.
  const [saved, setSaved] = useState<Record<string, string>>({});
  const savedRef = useRef(saved);
  // Amounts typed into a card that isn't sent yet: used by "Mark as sent" (the field blurs before the button's click).
  const drafts = useRef<Record<string, string>>({});
  const [ticks, setTicks] = useState<Record<string, boolean>>({}); // ticked/unticked this visit, before the sheet re-reads
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [burst, setBurst] = useState(0);

  const header = (
    <>
      <PageHeader kicker={paydayIn(daysToPayday(today))} title="Money" />
      <nav aria-label="Month" className="-mt-2 flex items-center justify-between">
        <Link replace href={`/money?m=${addMonths(ym, -1)}`} aria-label="Previous month" className={iconButtonClass}>
          <ChevronLeft aria-hidden strokeWidth={2.4} />
        </Link>
        <h2 className="font-display text-lg font-bold">{month}</h2>
        <Link replace href={`/money?m=${addMonths(ym, 1)}`} aria-label="Next month" className={iconButtonClass}>
          <ChevronRight aria-hidden strokeWidth={2.4} />
        </Link>
      </nav>
    </>
  );

  if ("error" in data) {
    return (
      <Page>
        {header}
        <div className={cardClass("info")}>
          <Quiet>{data.error.startsWith("no row") ? `${month} isn't in the sheet.` : data.error}</Quiet>
        </div>
      </Page>
    );
  }

  const actual = (field: string) => saved[field] ?? plain(data.actual[field]);
  const latest = (field: string) => savedRef.current[field] ?? plain(data.actual[field]);
  const save = (field: string, raw: string) => {
    const value = raw.replace(/,/g, "");
    const before = latest(field);
    if (value === before) return;
    const set = (v: string) => {
      savedRef.current = { ...savedRef.current, [field]: v };
      setSaved(savedRef.current);
    };
    set(value);
    setError(null);
    if (value && ACCOUNTS.some((a) => a.actual === field) && ACCOUNTS.every((a) => latest(a.actual) !== "")) setBurst((b) => b + 1); // last transfer sent
    start(async () => {
      const err = await saveActual(month, field, value);
      if (err) {
        set(before);
        setError(err);
      }
    });
  };
  const toggle = (id: string) => setOpen((o) => (o === id ? null : id));

  const breakdown = parseBreakdown(data.breakdown ?? []);
  const sheetTicks = new Set(data.checks ?? []);
  const ticked = (key: string) => ticks[key] ?? sheetTicks.has(key);
  const tick = (key: string, on: boolean) => {
    setTicks((t) => ({ ...t, [key]: on }));
    setError(null);
    start(async () => {
      const err = await saveCheck(month, key, on);
      if (err) {
        setTicks((t) => ({ ...t, [key]: !on }));
        setError(err);
      }
    });
  };
  /** "Credit card, 3 of 11 paid": the peek says whether anything is still unticked. */
  const progress = (section: string, lead: string) => {
    const items = breakdown[section] ?? [];
    return items.length ? `${lead}, ${items.filter((c) => ticked(c.key)).length} of ${items.length} paid` : lead;
  };

  const income = actual(INCOME.actual);
  const incomePlan = plain(data.transfers[INCOME.plan]);
  const toSend = ACCOUNTS.filter((a) => actual(a.actual) === "");
  const sent = ACCOUNTS.filter((a) => actual(a.actual) !== "");
  const inCimb = num(income || incomePlan) - sent.reduce((t, a) => t + num(actual(a.actual)), 0);

  const card = (a: Account) => {
    const value = actual(a.actual);
    const planned = plain(data.transfers[a.plan]);
    const isSent = value !== "";
    return (
      <WalletCard
        id={a.actual}
        fill={TONE[a.tone]}
        initial={a.bank.charAt(0)}
        title={a.bank}
        meta={progress(a.section, isSent ? "Sent" : a.purpose)}
        amount={`RM${ringgit(num(value || planned))}`}
        sent={isSent}
        open={open === a.actual}
        onToggle={() => toggle(a.actual)}
      >
        <Commitments items={breakdown[a.section] ?? []} ticked={ticked} onTick={tick} />
        <AmountField
          key={value}
          label={isSent ? "Amount sent" : `Amount to send (plan RM${ringgit(num(planned))})`}
          value={value || planned}
          placeholder="0.00"
          onLeave={(v) => (isSent ? save(a.actual, v) : (drafts.current[a.actual] = v))}
        />
        {a.balance && (
          <AmountField
            key={`b:${actual(a.balance.actual)}`}
            label={`Statement balance (plan RM${ringgit(num(plain(data.actual[a.balance.plan])))})`}
            value={actual(a.balance.actual)}
            placeholder="From the statement"
            onLeave={(v) => save(a.balance!.actual, v)}
          />
        )}
        {isSent ? (
          <button type="button" onClick={() => save(a.actual, "")} className={cx(buttonClass({ variant: "secondary" }), "w-full")}>
            Not sent yet
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              save(a.actual, drafts.current[a.actual] || planned || "0");
              setOpen(null);
            }}
            className={cx(buttonClass(), "w-full")}
          >
            Mark as sent
          </button>
        )}
      </WalletCard>
    );
  };

  const summary = data.summary.replace(/^RESULT:\s*/, "").split(" · ").filter(Boolean);
  const status = data.actual["Status"];
  const vsPlan = data.actual["Card debt vs plan (actual − plan)"];
  const stays = plain(data.transfers[INCOME.stays]);

  return (
    <Page>
      {header}

      <LayoutGroup>
        <div className="flex flex-col">
          {/* CIMB holds the pay: its number drops as each transfer goes out. */}
          <section className="relative rounded-card border-2 border-edge-on-fill bg-acct-cimb pb-3.5 text-acct-cimb-fg shadow-hard">
            <button type="button" aria-expanded={open === "cimb"} aria-controls="cimb-body" onClick={() => toggle("cimb")} className="flex w-full flex-col gap-1 px-4 pb-2 pt-3.5 text-left">
              <span className="flex w-full items-center justify-between gap-3">
                <span className="font-display text-[15px] font-bold">CIMB</span>
                <span className="text-xs font-semibold">{income ? `RM${ringgit(num(income))} came in` : "Pay not in yet, tap to add"}</span>
              </span>
              <span className="font-display text-[34px] font-bold leading-none tracking-[-1px] tabular-nums" aria-live="polite">
                <Countdown value={inCimb} />
              </span>
              <span className="text-xs font-semibold">
                {toSend.length === 0 ? progress(INCOME.section, "Everything is sent. The rest stays for daily spending") : `${toSend.length} of ${ACCOUNTS.length} transfers to send. The plan leaves RM${ringgit(num(stays))}.`}
              </span>
            </button>
            {open === "cimb" && (
              <div id="cimb-body" className="flex flex-col gap-3 px-4 pt-1">
                <Commitments items={breakdown[INCOME.section] ?? []} ticked={ticked} onTick={tick} />
                <AmountField key={income} label={`Pay received (plan RM${ringgit(num(incomePlan))})`} value={income} placeholder={incomePlan} onLeave={(v) => save(INCOME.actual, v)} />
              </div>
            )}
          </section>

          {toSend.map((a, i) => (
            <div key={a.actual} className={cx("relative", TUCK)} style={{ zIndex: i + 1 }}>
              {card(a)}
            </div>
          ))}
        </div>

        {sent.length > 0 && (
          <Section title="Sent" note={`${sent.length} of ${ACCOUNTS.length}`}>
            <div className="flex flex-col">
              {sent.map((a, i) => (
                <div key={a.actual} className={cx("relative", i > 0 && TUCK)} style={{ zIndex: i + 1 }}>
                  {card(a)}
                </div>
              ))}
            </div>
          </Section>
        )}
      </LayoutGroup>

      <p role="status" className={cx("-mt-2 min-h-5 px-0.5 text-xs font-semibold", error ? "text-error-text" : "text-muted")}>
        {error ?? (pending ? "Saving to the sheet…" : "Tap a card to see what it pays for and send it. Everything is saved in the sheet.")}
      </p>

      <ListCard level="info" title="How we're doing">
        <div className="flex min-h-[54px] flex-col justify-center px-3.5 py-2">
          <span className="text-sm font-bold">{status || "Fill in this month to see"}</span>
          {vsPlan && vsPlan !== "-" && <span className={META}>Card debt vs plan: RM{vsPlan}</span>}
        </div>
        {summary.map((line) => (
          // Negative money is the warning (e.g. the shortfall after the house is ready): say it plainly.
          <p key={line} className={cx("px-3.5 py-2.5 text-sm", /RM-/.test(line) ? "font-bold text-error-text" : "font-medium")}>
            {line.charAt(0).toUpperCase() + line.slice(1)}
          </p>
        ))}
      </ListCard>

      {burst > 0 && <Confetti key={burst} />}
    </Page>
  );
}
