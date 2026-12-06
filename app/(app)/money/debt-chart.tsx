"use client";

import { useState } from "react";
import { ListCard } from "@/components/kit/list";
import { META, cx } from "@/components/kit/shared";
import { ringgit, type DebtPoint } from "@/lib/money";

const W = 320;
const H = 132;
const PAD = 6; // room for the 4px markers and their ring at the edges

/** Card debt, plan vs actual, month by month down to zero. Plan = dashed muted line, actual = ink line with dots.
 *  Tap or drag across it to read a month; the numbers are also in a table under it. */
export function DebtChart({ points, current }: { points: DebtPoint[]; current: string }) {
  const lastActual = points.findLastIndex((p) => p.actual !== null);
  const start = lastActual >= 0 ? lastActual : Math.max(0, points.findIndex((p) => p.month === current));
  const [at, setAt] = useState(start);
  if (points.length < 2) return null;

  const max = Math.max(...points.map((p) => Math.max(p.plan, p.actual ?? 0)));
  const x = (i: number) => PAD + (i / (points.length - 1)) * (W - 2 * PAD);
  const y = (v: number) => PAD + (1 - v / max) * (H - 2 * PAD);
  const line = (vals: [number, number][]) => vals.map(([i, v]) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const actuals = points.flatMap((p, i) => (p.actual === null ? [] : [[i, p.actual] as [number, number]]));
  const p = points[at];
  const cleared = points[points.length - 1].month;

  return (
    <ListCard level="info" title="Card debt">
      <div className="flex flex-col gap-2 px-3.5 py-3">
        <div className="flex items-center gap-4 text-xs font-semibold text-muted">
          <span className="flex items-center gap-1.5">
            <svg aria-hidden width="18" height="4" className="text-muted">
              <line x1="0" y1="2" x2="18" y2="2" stroke="currentColor" strokeWidth="2" strokeDasharray="4 3" />
            </svg>
            Plan
          </span>
          <span className="flex items-center gap-1.5">
            <svg aria-hidden width="18" height="8" className="text-fg">
              <line x1="0" y1="4" x2="18" y2="4" stroke="currentColor" strokeWidth="2" />
              <circle cx="9" cy="4" r="3" fill="currentColor" />
            </svg>
            Actual
          </span>
        </div>

        {/* readout for the picked month */}
        <p aria-live="polite" className="min-h-10 text-sm">
          <span className="font-bold">{p.month}</span>
          <span className="block text-xs font-semibold text-muted">
            Plan RM{ringgit(p.plan)}
            {p.actual !== null && `, actual RM${ringgit(p.actual)} (${p.actual <= p.plan ? "on track" : `RM${ringgit(p.actual - p.plan)} behind`})`}
          </span>
        </p>

        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full touch-none select-none"
          role="img"
          aria-label={`Card debt from RM${ringgit(points[0].plan)} in ${points[0].month} to zero in ${cleared}`}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const i = Math.round(((e.clientX - r.left) / r.width) * (points.length - 1));
            setAt(Math.min(points.length - 1, Math.max(0, i)));
          }}
        >
          <line x1={PAD} x2={W - PAD} y1={y(0)} y2={y(0)} className="stroke-divider" strokeWidth="1" />
          <line x1={x(at)} x2={x(at)} y1={PAD} y2={y(0)} className="stroke-divider" strokeWidth="1" strokeDasharray="2 3" />
          <polyline points={line(points.map((pt, i) => [i, pt.plan]))} fill="none" className="stroke-muted" strokeWidth="2" strokeDasharray="5 4" strokeLinejoin="round" />
          {actuals.length > 1 && <polyline points={line(actuals)} fill="none" className="stroke-fg" strokeWidth="2" strokeLinejoin="round" />}
          {actuals.map(([i, v]) => (
            <circle key={i} cx={x(i)} cy={y(v)} r="4" className="fill-fg stroke-surface" strokeWidth="2" />
          ))}
          <circle cx={x(at)} cy={y(p.plan)} r="4" className="fill-surface stroke-muted" strokeWidth="2" />
        </svg>

        <div className={cx(META, "flex justify-between")}>
          <span>{points[0].month}</span>
          <span>{cleared}</span>
        </div>

        <details className="text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-muted">See the numbers</summary>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-muted">
                <th className="py-1 font-semibold">Month</th>
                <th className="py-1 text-right font-semibold">Plan</th>
                <th className="py-1 text-right font-semibold">Actual</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {points.map((pt) => (
                <tr key={pt.month} className="border-t border-dashed border-divider">
                  <td className="py-1">{pt.month}</td>
                  <td className="py-1 text-right">{ringgit(pt.plan)}</td>
                  <td className="py-1 text-right">{pt.actual === null ? "" : ringgit(pt.actual)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </div>
    </ListCard>
  );
}
