"use client";

import { motion } from "motion/react";
import { ListCard } from "@/components/kit/list";
import { StatusPill } from "@/components/kit/selection";
import { META, cx } from "@/components/kit/shared";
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

/** Today's AUD/MYR on a number line with the two numbers the plan cares about: the rate it assumes and the rate where it breaks. */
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
  const known = breaks > 0;
  const lo0 = known ? Math.min(rate, breaks) : rate;
  const hi0 = known ? Math.max(rate, plan || breaks) : rate;
  const pad = Math.max(0.02, (hi0 - lo0) * 0.3);
  const [lo, hi] = [lo0 - pad, hi0 + pad];
  const at = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  const gap = known ? ((rate - breaks) / breaks) * 100 : 0;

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
      <div className="flex flex-col gap-3 px-3.5 pt-3 pb-4">
        <p className="flex items-baseline justify-between gap-3">
          <span className="font-display text-xl font-bold tabular-nums">
            {rate.toFixed(3)}
          </span>
          {known && (
            <span
              className={cx(
                "text-xs font-semibold",
                fx === "ok" ? "text-muted" : "text-error-text",
              )}
            >
              {gap >= 0
                ? `${gap.toFixed(1)}% above where the plan breaks`
                : `${(-gap).toFixed(1)}% below where the plan breaks`}
            </span>
          )}
        </p>

        {known && (
          <div aria-hidden className="relative mx-1 h-[72px]">
            {/* the line, red where the plan breaks */}
            <div className="absolute inset-x-0 top-[30px] h-3.5 overflow-hidden rounded-full border-2 border-edge-card bg-surface-sunken">
              <div
                className="absolute inset-y-0 left-0 bg-danger"
                style={{ width: at(breaks) }}
              />
            </div>
            <span
              className="absolute top-[26px] h-[22px] w-0.5 -translate-x-1/2 bg-fg"
              style={{ left: at(breaks) }}
            />
            <span
              className={cx(
                META,
                "absolute top-[52px] -translate-x-full pr-1 whitespace-nowrap",
              )}
              style={{ left: at(breaks) }}
            >
              Breaks {breaks.toFixed(3)}
            </span>
            {plan > 0 && (
              <>
                <span
                  className="absolute top-[26px] h-[22px] w-0.5 -translate-x-1/2 bg-muted"
                  style={{ left: at(plan) }}
                />
                <span
                  className={cx(
                    META,
                    "absolute top-[52px] pl-1 whitespace-nowrap",
                  )}
                  style={{ left: at(plan) }}
                >
                  Plan {plan.toFixed(3)}
                </span>
              </>
            )}
            {/* today */}
            <motion.span
              initial={{ left: at(plan || breaks) }}
              animate={{ left: at(rate) }}
              transition={{ type: "spring", stiffness: 140, damping: 18 }}
              className="absolute top-0 flex -translate-x-1/2 flex-col items-center"
            >
              <span className="text-xs font-bold">Today</span>
              <span className="mt-0.5 size-[22px] rounded-full border-2 border-edge-on-fill bg-money" />
            </motion.span>
          </div>
        )}
      </div>
    </ListCard>
  );
}
