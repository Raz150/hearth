"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CircleParking, Trash2 } from "lucide-react";
import { Button } from "@/components/kit/button";
import { cardClass, EmptyState } from "@/components/kit/card";
import { ListCard } from "@/components/kit/list";
import { Chip } from "@/components/kit/selection";
import { HIT_44, PRESS, cx } from "@/components/kit/shared";
import { Face, Page, PageHeader, Section } from "@/components/ui";
import { formatDay, klToday } from "@/lib/date";
import { METHODS, rm, total, usualAmounts } from "@/lib/parking";
import { useStore, type ParkingMethod } from "@/lib/store";

// Each way of paying wears its brand colour, like the cards on the Money page.
const BRAND: Record<ParkingMethod, string> = { maybank: "bg-acct-maybank text-acct-maybank-fg", tng: "bg-acct-tng text-acct-tng-fg" };
const STARTERS = [2, 3, 4, 5]; // until there's history to learn from

export default function ParkingPage() {
  const s = useStore();
  const today = klToday();
  const month = today.slice(0, 7);
  const mine = s.parking.filter((p) => p.by === s.me);
  const [method, setMethod] = useState<ParkingMethod>(mine[0]?.method ?? "maybank");
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);

  const thisMonth = s.parking.filter((p) => p.day.startsWith(month));
  const lastMonth = s.parking.filter((p) => !p.day.startsWith(month));
  const usual = mine.length ? usualAmounts(mine) : STARTERS;

  function log(amount: string) {
    const ok = s.addParking(amount, method);
    setBad(!ok);
    if (ok) setText("");
  }

  return (
    <Page>
      <PageHeader kicker={formatDay(today, { month: "long", year: "numeric" })} title="Parking" />

      {/* Paid with: the big choice first, remembered from my last entry. */}
      <div role="group" aria-label="Paid with" className="grid grid-cols-2 gap-3">
        {METHODS.map((m) => {
          const on = m.id === method;
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={on}
              onClick={() => setMethod(m.id)}
              className={cx(
                "h-14 rounded-control border-2 font-display text-base font-bold transition-colors",
                on ? cx(BRAND[m.id], "border-edge-on-fill shadow-hard", PRESS) : "border-edge-control bg-surface text-fg",
              )}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      <Section title="How much" note="One tap logs it for today">
        <div className="flex flex-wrap gap-2">
          {usual.map((a) => (
            <Chip key={a} selected={false} onClick={() => log(String(a))} aria-label={`Log ${rm(a)} by ${method === "tng" ? "TNG" : "Maybank"}`}>
              {rm(a)}
            </Chip>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            log(text);
          }}
          className="flex gap-2"
        >
          <label className="sr-only" htmlFor="parking-amount">
            Other amount
          </label>
          <input
            id="parking-amount"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setBad(false);
            }}
            inputMode="decimal"
            enterKeyHint="done"
            autoComplete="off"
            placeholder="Other amount, e.g. 6.50"
            aria-invalid={bad}
            aria-describedby={bad ? "parking-error" : undefined}
            className={cx(
              "h-12 min-w-0 flex-1 rounded-control border-2 bg-surface px-3.5 text-base font-semibold text-fg placeholder:text-subtle focus:shadow-focus focus:outline-none",
              bad ? "border-danger bg-error-bg" : "border-edge-control",
            )}
          />
          <Button type="submit" disabled={!text.trim()}>
            Log
          </Button>
        </form>
        {bad && (
          <p id="parking-error" className="text-xs font-semibold text-error-text">
            Use an amount like 3.50 (up to RM500).
          </p>
        )}
      </Section>

      <div className={cx(cardClass("info"), "flex flex-col gap-3 p-4")}>
        <div className="flex items-baseline justify-between">
          <span className="font-display text-[15px] font-bold">This month</span>
          <span className="font-display text-[24px] font-bold tabular-nums">{rm(total(thisMonth))}</span>
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm font-semibold">
          {METHODS.map((m) => (
            <div key={m.id} className="flex items-center justify-between rounded-control bg-surface-sunken px-3 py-2">
              <span>{m.label}</span>
              <span className="tabular-nums">{rm(total(thisMonth.filter((p) => p.method === m.id)))}</span>
            </div>
          ))}
        </div>
        <p className="text-xs font-semibold text-muted">
          {lastMonth.length ? `Last month: ${rm(total(lastMonth))}. ` : ""}Maybank parking adds to the card balance on the Money page.
        </p>
      </div>

      {thisMonth.length === 0 ? (
        <EmptyState icon={<CircleParking strokeWidth={2} />} title="No parking logged this month yet. Pick how you paid, then tap the amount." />
      ) : (
        <ListCard title="Logged this month" level="info">
          <ul className="divide-y-[1.5px] divide-dashed divide-divider">
            <AnimatePresence initial={false}>
              {thisMonth.map((p) => (
                <motion.li key={p.id} layout="position" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, height: 0 }} className="flex min-h-[54px] items-center gap-3 bg-surface pl-3.5 pr-1.5">
                  <Face member={s.member(p.by)} size={18} />
                  <span className="flex-1 text-sm font-semibold">{p.day === today ? "Today" : formatDay(p.day, { weekday: "short", day: "numeric", month: "short" })}</span>
                  <span className={cx("rounded-full border-[1.5px] border-edge-on-fill px-2 text-xs font-bold", BRAND[p.method])}>{p.method === "tng" ? "TNG" : "Maybank"}</span>
                  <span className="w-[72px] text-right text-sm font-bold tabular-nums">{rm(p.amount)}</span>
                  {p.by === s.me ? (
                    <button type="button" onClick={() => s.removeParking(p.id)} aria-label={`Delete ${rm(p.amount)} on ${p.day}`} className={cx("grid size-11 place-items-center text-muted", HIT_44)}>
                      <Trash2 aria-hidden className="size-4" strokeWidth={2.2} />
                    </button>
                  ) : (
                    <span className="size-11" />
                  )}
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </ListCard>
      )}
    </Page>
  );
}
