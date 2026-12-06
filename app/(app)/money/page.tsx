import { klToday } from "@/lib/date";
import { paydayMonth, sheetMonth } from "@/lib/money";
import { audRates, readMonth } from "@/lib/money-server";
import { MoneyView } from "./money-view";

/** Payday checklist + progress, read live from the Google Sheet. ?m=YYYY-MM picks another month, ?v=progress opens the Progress view. */
export default async function MoneyPage({ searchParams }: { searchParams: Promise<{ m?: string; v?: string }> }) {
  const { m, v } = await searchParams;
  const today = klToday();
  const ym = m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : paydayMonth(today);
  const month = sheetMonth(ym);
  const [data, rates] = await Promise.all([readMonth(month), audRates()]);
  return <MoneyView key={ym} ym={ym} month={month} today={today} data={data} rates={rates} view={v === "progress" ? "progress" : "payday"} />;
}
