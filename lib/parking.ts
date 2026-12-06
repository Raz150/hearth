/** How parking was paid: the Maybank Ikhwan card, or Touch 'n Go (card, tag or eWallet). */
export type ParkingMethod = "maybank" | "tng";
export type Parking = { id: string; by: string; day: string; amount: number; method: ParkingMethod; at: string };

export const METHODS: readonly { id: ParkingMethod; label: string }[] = [
  { id: "maybank", label: "Maybank" },
  { id: "tng", label: "TNG" },
];

/** "3", "3.5", "RM 3.50", "MYR3.50" (as Shortcuts gives it) → 3.5; anything else (0, over 500, 3 decimals) → null. Same limits as the table. */
export function parseAmount(raw: string): number | null {
  const m = raw.replace(/^\s*(rm|myr)\s*/i, "").trim().match(/^(\d{1,3})(?:\.(\d{1,2}))?$/);
  if (!m) return null;
  const n = Number(`${m[1]}.${m[2] ?? 0}`);
  return n > 0 && n <= 500 ? n : null;
}

/** Sum in sen, so 0.1 + 0.2 stays 0.30. */
export const total = (rows: readonly Pick<Parking, "amount">[]) => rows.reduce((s, r) => s + Math.round(r.amount * 100), 0) / 100;

export const rm = (n: number) => `RM${n.toFixed(2)}`;

/** The amounts this person pays most (ties: most recent first), for one-tap chips. Rows newest first. */
export function usualAmounts(rows: readonly Pick<Parking, "amount">[], n = 4): number[] {
  const seen = new Map<number, number>();
  for (const r of rows) seen.set(r.amount, (seen.get(r.amount) ?? 0) + 1);
  return [...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([a]) => a);
}

// shortcut: a guess at how parking operators name themselves on a card slip; add names as real taps show up.
// Whole words, so PARKSON (the store) doesn't count.
const PARKING_MERCHANT = /\b(car ?park|parking|park|parkir|letak kereta|smart ?parking|secure ?parking|wilson|icps|parkeasy|park ?eezy)\b/i;
export const isParkingMerchant = (merchant: string) => PARKING_MERCHANT.test(merchant);

/** What a Shortcut sends: `{amount, merchant}` from an Apple Pay tap (Maybank; logged only if it's parking),
 *  or `{amount, method}` typed in by hand. Returns what to log, or why not. */
export function parseShortcut(body: unknown): { amount: number; method: ParkingMethod } | { skip: string } {
  if (!body || typeof body !== "object") return { skip: "Send JSON." };
  const b = body as Record<string, unknown>;
  const amount = parseAmount(String(b.amount ?? ""));
  if (amount === null) return { skip: "Amount should be like 3.50 (up to RM500)." };
  if (b.merchant !== undefined) {
    const merchant = String(b.merchant).slice(0, 200);
    return isParkingMerchant(merchant) ? { amount, method: "maybank" } : { skip: `Not parking: ${merchant}` };
  }
  return b.method === "maybank" || b.method === "tng" ? { amount, method: b.method } : { skip: "Method should be maybank or tng." };
}
