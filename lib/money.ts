// Money lives in the Google Sheet (Debt_Recovery_Plan); Hearth only reads it and fills in actuals.
// Column names below must match the sheet's header row exactly (row 4 of Bank transfers / Actual vs Plan).

export const PAYDAY = 28;
/** Inputs labels the script returns: the planning rate, and the rate below which the pay no longer covers the plan. */
export const PLAN_RATE = "AUD/MYR mid-market rate";
export const BREAKS = "AUD/MYR rate at which planning income breaks";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** CIMB: where pay lands and what stays behind. The first card in the wallet. */
export const INCOME = { section: "CIMB", logo: "/banks/cimb.png", product: "Salary account", plan: "Income into CIMB", actual: "Income actual", stays: "Stays in CIMB (daily spending + bills paid by FPX)" } as const;

export type Account = {
  bank: string;
  /** Heading of this bank's block in the Bank breakdown tab, up to the " — ". */
  section: string;
  purpose: string;
  tone: "affin" | "muamalat" | "maybank" | "bankislam";
  /** Bank transfers column (the plan) → Actual vs Plan column (what was really sent). */
  plan: string;
  actual: string;
  /** What's printed on the card face, like a real card's product name. */
  product: string;
  /** Logo in public/banks; none for Bank Muamalat (no clean copy of the Malaysian logo exists online). */
  logo?: string;
  /** Card network printed on the face: only real cards have one. */
  network?: "visa";
  /** Credit cards also carry their statement balance (both columns of Actual vs Plan). */
  balance?: { plan: string; actual: string };
};

/** Where the pay goes, in the order of the Bank transfers sheet. */
export const ACCOUNTS: readonly Account[] = [
  { bank: "Affin Visa", section: "AFFIN BANK", logo: "/banks/affin.png", network: "visa", product: "Visa Cashback", purpose: "Credit card, bills plus extra", tone: "affin", plan: "→ Affin Visa (bills charged + extra)", actual: "Affin Visa paid actual", balance: { plan: "Affin revolving balance plan", actual: "Affin revolving balance actual" } },
  { bank: "Affin Islamic", section: "AFFIN ISLAMIC", logo: "/banks/affin.png", product: "Car financing", purpose: "Car financing", tone: "affin", plan: "→ Affin Islamic (car financing)", actual: "Car financing paid actual" },
  { bank: "Bank Muamalat", section: "BANK MUAMALAT", product: "House financing", purpose: "House loan", tone: "muamalat", plan: "→ Bank Muamalat (house loan)", actual: "Muamalat paid actual" },
  { bank: "Maybank", section: "MAYBANK", logo: "/banks/maybank.svg", product: "Ikhwan card", purpose: "Card plus balance transfer", tone: "maybank", plan: "→ Maybank card (card payment + balance-transfer instalment)", actual: "Maybank paid actual", balance: { plan: "Maybank balance plan (incl. balance transfer)", actual: "Maybank balance actual" } },
  { bank: "Bank Islam", section: "BANK ISLAM", logo: "/banks/bankislam.jpg", product: "Savings", purpose: "Tax, car insurance, emergency fund", tone: "bankislam", plan: "→ Bank Islam (tax + car insurance + emergency fund)", actual: "Bank Islam actual" },
];

/** Every cell Hearth may write. The Apps Script checks the same list. */
export const WRITABLE: readonly string[] = [INCOME.actual, ...ACCOUNTS.flatMap((a) => [a.actual, ...(a.balance ? [a.balance.actual] : [])])];

export const AMOUNT = /^\d{1,7}(\.\d{1,2})?$/;
/** A ticked commitment is stored as "SECTION: item". Never starts with = + - @, so it can't become a formula in the sheet. */
export const CHECK_ITEM = /^[A-Za-z0-9][^\n]{0,119}$/;

export type Commitment = { key: string; name: string; amount: string; note: string };

/** Bank breakdown rows (A:C from row 6) → commitments per section. Totals, checks and zero lines are left out. */
export function parseBreakdown(rows: readonly string[][]): Record<string, Commitment[]> {
  const out: Record<string, Commitment[]> = {};
  let section: string | null = null;
  for (const [name = "", amount = "", note = ""] of rows) {
    const heading = /^[A-Z][A-Z ]+(\s—|$)/.test(name) && !amount;
    if (heading) section = name.split(" — ")[0].trim();
    else if (!name) section = null;
    else if (section && !/^(Total|Check)/.test(name) && plain(amount) && Number(plain(amount)) !== 0) {
      (out[section] ??= []).push({ key: `${section}: ${name}`, name, amount, note });
    }
  }
  return out;
}
export const SHEET_MONTH = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}$/;

/** "2026-12" → "Dec 2026", the label in column A of the sheet. */
export const sheetMonth = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

export function addMonths(ym: string, n: number): string {
  const i = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1 + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}

/** The sheet row a day belongs to: each payday (28th) funds that month's row, so from the 20th we
 *  look ahead to this month's payday; before that, last month's payday is the one still being settled. */
export const paydayMonth = (today: string) => (Number(today.slice(8, 10)) >= 20 ? today.slice(0, 7) : addMonths(today.slice(0, 7), -1));

/** Days until the next payday; 0 on the day itself. */
export function daysToPayday(today: string): number {
  const day = Number(today.slice(8, 10));
  const ym = day <= PAYDAY ? today.slice(0, 7) : addMonths(today.slice(0, 7), 1);
  return Math.round((Date.parse(`${ym}-${PAYDAY}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

/** Sheet display value ("1,488.90", "-", "") → plain input value ("1488.90" or ""). */
export const plain = (shown: string | undefined) => (shown ?? "").replace(/,/g, "").replace(/^-$/, "").trim();

/** 1488.9 → "1,488.90" */
export const ringgit = (n: number) => n.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export type DebtPoint = { month: string; plan: number; actual: number | null };

/** One ECB AUD→MYR rate; date is YYYY-MM-DD. */
export type RatePoint = { date: string; rate: number };

/** Actual vs Plan table (header row first) → card debt per month: Affin revolving + Maybank (incl. balance transfer).
 *  Actual only counts once both balances are typed in. Stops at the first month the plan reaches zero. */
export function debtSeries(table: readonly string[][]): DebtPoint[] {
  const [head = [], ...rows] = table;
  const col = (h: string) => head.indexOf(h);
  const [ap, aa, mp, ma] = ["Affin revolving balance plan", "Affin revolving balance actual", "Maybank balance plan (incl. balance transfer)", "Maybank balance actual"].map(col);
  if ([ap, aa, mp, ma].includes(-1)) return [];
  const out: DebtPoint[] = [];
  for (const r of rows) {
    const plan = Number(plain(r[ap])) + Number(plain(r[mp]));
    const actual = plain(r[aa]) && plain(r[ma]) ? Number(plain(r[aa])) + Number(plain(r[ma])) : null;
    out.push({ month: r[0], plan, actual });
    if (plan <= 0) break;
  }
  return out;
}

/** How close the AUD is to the rate where your pay no longer covers the plan (Inputs: "breaks" rate). */
export function rateStatus(rate: number, breaks: number): "ok" | "close" | "below" {
  if (!(rate > 0) || !(breaks > 0)) return "ok";
  return rate < breaks ? "below" : rate < breaks * 1.015 ? "close" : "ok";
}
