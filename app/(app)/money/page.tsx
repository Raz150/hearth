import { klToday } from "@/lib/date";
import { paydayMonth, sheetMonth } from "@/lib/money";
import { readMonth } from "@/lib/money-server";
import { MoneyView } from "./money-view";

/** Payday checklist + progress, read live from the Google Sheet. ?m=YYYY-MM picks another month. */
export default async function MoneyPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  const today = klToday();
  const ym = m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : paydayMonth(today);
  const month = sheetMonth(ym);
  return <MoneyView key={ym} ym={ym} month={month} today={today} data={await readMonth(month)} />;
}
