"use client";

import { motion } from "motion/react";
import { ListCard } from "@/components/kit/list";
import { StatusPill } from "@/components/kit/selection";
import { cx } from "@/components/kit/shared";
import { rateStatus, ringgit, type DebtPoint } from "@/lib/money";

/** The Progress hero: when card debt is gone, as a stamp card. One stamp per month of the plan;
 *  a month is stamped once both card balances are in (ink = on plan, red = behind). */
export function DebtFree({
  points,
  current,
  status,
  vsPlan,
  onAddBalances,
}: {
  points: DebtPoint[];
  current: string;
  status: string;
  vsPlan: string;
  onAddBalances: () => void;
}) {
  if (points.length < 2) return null;
  const now = Math.max(
    0,
    points.findIndex((p) => p.month === current),
  );
  const cleared = points[points.length - 1].month;
  const togo = points.length - 1 - now;
  const lastActual = points.findLastIndex((p) => p.actual !== null);
  const left =
    lastActual >= 0
      ? `RM${ringgit(points[lastActual].actual!)} left on the cards in ${points[lastActual].month}`
      : `RM${ringgit(points[now].plan)} left on the plan for ${points[now].month}`;
  const stamped = points.filter((p) => p.actual !== null).length;

  return (
    <section
      aria-label="Card debt"
      className="rounded-card border-2 border-edge-hero bg-money text-on-fill shadow-hero"
    >
      <div className="flex flex-col gap-1 px-4 pt-4">
        <p className="text-sm font-bold">All card debt gone by</p>
        <p className="font-display text-[44px] leading-none font-bold tracking-[-1.5px]">
          {cleared}
        </p>
        <p className="text-sm font-semibold">
          {togo > 0
            ? `${togo} ${togo === 1 ? "month" : "months"} to go. `
            : "This is the month. "}
          {left}
        </p>
      </div>

      {/* the stamp card: one cell per month, Nov 2026 → cleared */}
      <div className="px-4 pt-4 pb-3">
        <p className="sr-only">
          {stamped} of {points.length} months have their balances in.
        </p>
        <div
          aria-hidden
          className="grid gap-[3px]"
          style={{
            gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))`,
          }}
        >
          {points.map((p, i) => {
            const behind = p.actual !== null && p.actual > p.plan;
            return (
              <motion.span
                key={p.month}
                initial={p.actual !== null ? { scale: 1.6, opacity: 0 } : false}
                animate={{ scale: 1, opacity: 1 }}
                transition={{
                  delay: 0.15 + i * 0.03,
                  type: "spring",
                  stiffness: 500,
                  damping: 22,
                }}
                className={cx(
                  "h-7 rounded-[4px] border-[1.5px]",
                  p.actual !== null
                    ? cx(
                        "border-edge-on-fill",
                        behind ? "bg-danger" : "bg-on-fill",
                      )
                    : i === now
                      ? "border-dashed border-edge-on-fill"
                      : "border-edge-on-fill/35",
                )}
              />
            );
          })}
        </div>
        <div className="mt-1.5 flex justify-between text-xs font-semibold">
          <span>{points[0].month}</span>
          <span>{cleared}</span>
        </div>
      </div>

      {/* this month against the plan, or what to do to see it */}
      <div className="flex min-h-[54px] items-center justify-between gap-3 border-t-2 border-dashed border-edge-on-fill/40 px-4 py-2">
        {status ? (
          <>
            <span className="text-sm font-bold">{status}</span>
            {vsPlan && vsPlan !== "-" && (
              <span className="text-xs font-semibold">RM{vsPlan} vs plan</span>
            )}
          </>
        ) : (
          <>
            <span className="text-sm font-medium">
              Add this month&apos;s Affin and Maybank balances to stamp{" "}
              {current}.
            </span>
            <button
              type="button"
              onClick={onAddBalances}
              className="min-h-11 shrink-0 text-sm font-bold underline underline-offset-2"
            >
              Add them
            </button>
          </>
        )}
      </div>
    </section>
  );
}

/** Today's AUD/MYR against the two rates the plan cares about. Plain rows on purpose:
 *  a dot on a line read as a slider you could drag. */
export function RateLine({
  rate,
  plan,
  breaks,
}: {
  rate: number;
  plan: number;
  breaks: number;
}) {
  const fx = rateStatus(rate, breaks);
  const room = rate - breaks;
  const rows: [string, string, boolean?][] = [
    ...(plan > 0
      ? [["The plan assumes", plan.toFixed(3)] as [string, string]]
      : []),
    ...(breaks > 0
      ? [
          ["The plan breaks below", breaks.toFixed(3)] as [string, string],
          [
            room >= 0 ? "Room before it breaks" : "Under the line by",
            `${Math.abs(room).toFixed(3)} (${Math.abs((room / breaks) * 100).toFixed(1)}%)`,
            fx !== "ok",
          ] as [string, string, boolean],
        ]
      : []),
  ];

  return (
    <ListCard
      level="info"
      title="AUD/MYR today"
      aside={
        fx !== "ok" && (
          <StatusPill tone="danger">
            {fx === "below" ? "Below the line" : "Close to the line"}
          </StatusPill>
        )
      }
    >
      <p className="px-3.5 pt-3 pb-1 font-display text-2xl font-bold tabular-nums">
        {rate.toFixed(3)}
      </p>
      {rows.map(([label, value, warn]) => (
        <p
          key={label}
          className="flex min-h-11 items-center justify-between gap-3 px-3.5 text-sm"
        >
          <span className="font-medium">{label}</span>
          <span
            className={cx("font-bold tabular-nums", warn && "text-error-text")}
          >
            {value}
          </span>
        </p>
      ))}
    </ListCard>
  );
}
