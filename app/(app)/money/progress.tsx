"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { ListCard } from "@/components/kit/list";
import { StatusPill } from "@/components/kit/selection";
import { META, cx } from "@/components/kit/shared";
import {
  rateStatus,
  ringgit,
  type DebtPoint,
  type RatePoint,
} from "@/lib/money";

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

const W = 320;
const H = 120;
const PAD = 8; // room for the 5px marker and its ring
const day = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

/** AUD→MYR like a money-changer's board: the rate in ringgit, where it's heading, and the floor where the plan breaks.
 *  Tap or drag across the line to read any day. */
export function RateLine({
  rates,
  plan,
  breaks,
}: {
  rates: RatePoint[];
  plan: number;
  breaks: number;
}) {
  const last = rates.length - 1;
  const [at, setAt] = useState(last);
  const p = rates[at];
  const now = rates[last].rate;
  const fx = rateStatus(now, breaks);
  const known = breaks > 0;
  const room = now - breaks;
  const change = p.rate - rates[0].rate;

  const vals = rates.map((r) => r.rate);
  const lo0 = Math.min(...vals, known ? breaks : Infinity);
  const hi0 = Math.max(...vals);
  const pad = (hi0 - lo0) * 0.15 || 0.01;
  const [lo, hi] = [lo0 - pad, hi0 + pad];
  const x = (i: number) => PAD + (i / last) * (W - 2 * PAD);
  const y = (v: number) => PAD + (1 - (v - lo) / (hi - lo)) * (H - 2 * PAD);
  const Trend = change < 0 ? TrendingDown : TrendingUp;

  return (
    <ListCard
      level="info"
      title="AUD to ringgit"
      aside={
        fx !== "ok" && (
          <StatusPill tone="danger">
            {fx === "below" ? "Below the line" : "Close to the line"}
          </StatusPill>
        )
      }
    >
      <div className="flex flex-col gap-2 px-3.5 pt-3 pb-2">
        <div
          aria-live="polite"
          className="flex items-end justify-between gap-3"
        >
          <p className="flex flex-col">
            <span className={META}>1 AUD on {day(p.date)}</span>
            <span className="font-display text-[32px] leading-tight font-bold tracking-[-1px] tabular-nums">
              <span className="mr-0.5 text-lg tracking-normal">RM</span>
              {p.rate.toFixed(3)}
            </span>
          </p>
          {/* down is the bad direction: the same pay buys fewer ringgit */}
          <p className="flex flex-col items-end pb-1">
            <span
              className={cx(
                "flex items-center gap-1 text-sm font-bold tabular-nums",
                change < 0 ? "text-error-text" : "text-fg",
              )}
            >
              <Trend aria-hidden className="size-4" strokeWidth={2.6} />
              {change < 0 ? "Down" : "Up"} RM{Math.abs(change).toFixed(3)}
            </span>
            <span className={META}>since {day(rates[0].date)}</span>
          </p>
        </div>

        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full touch-none select-none"
          role="img"
          aria-label={`AUD to ringgit from ${rates[0].rate.toFixed(3)} on ${day(rates[0].date)} to ${now.toFixed(3)} on ${day(rates[last].date)}${known ? `. The plan breaks below ${breaks.toFixed(3)}.` : ""}`}
          onPointerDown={(e) => pickAt(e)}
          onPointerMove={(e) => pickAt(e)}
          onPointerLeave={() => setAt(last)}
        >
          {known && (
            <>
              {/* the floor: below this the plan's income doesn't add up */}
              <rect
                x="0"
                y={y(breaks)}
                width={W}
                height={H - y(breaks)}
                className="fill-error-bg"
              />
              <line
                x1="0"
                x2={W}
                y1={y(breaks)}
                y2={y(breaks)}
                className="stroke-danger"
                strokeWidth="2"
                strokeDasharray="5 4"
              />
              <text
                x={PAD}
                y={y(breaks) - 6}
                className="fill-error-text text-[11px] font-bold"
              >
                Plan breaks at {breaks.toFixed(3)}
              </text>
            </>
          )}
          <line
            x1={x(at)}
            x2={x(at)}
            y1={PAD}
            y2={H}
            className="stroke-divider"
            strokeWidth="1"
            strokeDasharray="2 3"
          />
          <polyline
            points={rates
              .map((r, i) => `${x(i).toFixed(1)},${y(r.rate).toFixed(1)}`)
              .join(" ")}
            fill="none"
            className="stroke-fg"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <circle
            cx={x(at)}
            cy={y(p.rate)}
            r="5"
            className="fill-money stroke-surface"
            strokeWidth="2.5"
          />
        </svg>
        <div className={cx(META, "flex justify-between")}>
          <span>{day(rates[0].date)}</span>
          <span>{day(rates[last].date)}</span>
        </div>
      </div>

      {known && (
        <div className="flex min-h-[54px] items-center justify-between gap-3 px-3.5 py-2">
          <span className="flex flex-col">
            <span className="text-sm font-bold">
              {room >= 0
                ? "Room before the plan breaks"
                : "Under the plan's line by"}
            </span>
            {plan > 0 && (
              <span className={META}>The plan assumes RM{plan.toFixed(3)}</span>
            )}
          </span>
          <span
            className={cx(
              "font-display text-lg font-bold tabular-nums",
              fx !== "ok" && "text-error-text",
            )}
          >
            RM{Math.abs(room).toFixed(3)}
          </span>
        </div>
      )}
    </ListCard>
  );

  function pickAt(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    setAt(
      Math.min(
        last,
        Math.max(0, Math.round(((e.clientX - r.left) / r.width) * last)),
      ),
    );
  }
}
