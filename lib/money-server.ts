import "server-only";
import type { RatePoint } from "./money";

// Talks to the Apps Script web app inside the sheet (scripts/finance-sheet.gs). The token stays on the server.

export type SheetRow = Record<string, string>;
export type MonthData = { transfers: SheetRow; actual: SheetRow; summary: string; breakdown: string[][]; checks: string[]; history?: string[][]; inputs?: SheetRow };

function config() {
  const url = process.env.SHEET_SCRIPT_URL;
  const token = process.env.SHEET_SCRIPT_TOKEN;
  return url && token ? { url, token } : null;
}

/** One month's rows. The script takes ~3.5 s, so the answer is cached and served stale-while-revalidate:
 *  opening Money is instant and refreshes in the background. Our own saves call updateTag("money") (actions.ts).
 *  shortcut: an edit made by hand in the sheet shows on the visit after next once 60 s have passed. */
export const MONEY_TAG = "money";

export async function readMonth(month: string): Promise<MonthData | { error: string }> {
  const c = config();
  if (!c) return { error: "The sheet isn't connected yet (SHEET_SCRIPT_URL / SHEET_SCRIPT_TOKEN)." };
  try {
    const res = await fetch(`${c.url}?${new URLSearchParams({ token: c.token, month })}`, { next: { revalidate: 60, tags: [MONEY_TAG] } });
    return await res.json(); // { error } from the script comes through as is
  } catch {
    return { error: "Couldn't reach the sheet. Try again in a minute." };
  }
}

/** Tick or untick one commitment in the Paid checklist tab. */
export async function writeCheck(month: string, item: string, done: boolean): Promise<string | null> {
  return post({ month, item, done });
}

/** Write one actual. Apps Script answers POST with a redirect; fetch follows it as GET, which is what Google expects. */
export async function writeActual(month: string, field: string, value: string): Promise<string | null> {
  return post({ month, field, value });
}

async function post(body: Record<string, unknown>): Promise<string | null> {
  const c = config();
  if (!c) return "The sheet isn't connected yet.";
  try {
    const res = await fetch(c.url, { method: "POST", body: JSON.stringify({ token: c.token, ...body }), cache: "no-store" });
    const out = await res.json();
    return out.error ? `The sheet said: ${out.error}` : null;
  } catch {
    return "Couldn't reach the sheet. Try again.";
  }
}

/** Today's AUD→MYR (European Central Bank reference rate via Frankfurter: free, no key, weekdays). null if unreachable. */
export async function audRate(): Promise<number | null> {
  return (await audRates()).at(-1)?.rate ?? null;
}

/** AUD→MYR, one ECB rate per working day for the last ~3 months, oldest first. Empty if Frankfurter is down. */
export async function audRates(): Promise<RatePoint[]> {
  const from = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  try {
    const res = await fetch(`https://api.frankfurter.dev/v1/${from}..?base=AUD&symbols=MYR`, { next: { revalidate: 3600 } });
    const rates: Record<string, { MYR?: number }> = (await res.json())?.rates ?? {};
    return Object.entries(rates)
      .map(([date, r]) => ({ date, rate: Number(r.MYR) }))
      .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.date) && p.rate > 0)
      .sort((a, b) => a.date.localeCompare(b.date));
  } catch {
    return [];
  }
}
