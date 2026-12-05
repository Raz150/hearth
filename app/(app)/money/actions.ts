"use server";

import { updateTag } from "next/cache";
import { AMOUNT, CHECK_ITEM, SHEET_MONTH, WRITABLE } from "@/lib/money";
import { MONEY_TAG, writeActual, writeCheck } from "@/lib/money-server";
import { createClient } from "@/lib/supabase/server";

/** Fill in (or clear, with "") one actual amount in the sheet's Actual vs Plan tab. */
export async function saveActual(month: string, field: string, value: string): Promise<string | null> {
  const v = String(value).replace(/,/g, "").trim();
  if (!SHEET_MONTH.test(String(month))) return "Unknown month.";
  if (!WRITABLE.includes(String(field))) return "That cell can't be edited from here.";
  if (v !== "" && !AMOUNT.test(v)) return "Use an amount like 1488.90.";

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return "Not signed in.";

  const error = await writeActual(month, field, v);
  if (!error) updateTag(MONEY_TAG); // re-read: status and debt-vs-plan are formulas over what we just wrote
  return error;
}

/** Tick (or untick) one commitment for a month, so neither of us misses a payment. */
export async function saveCheck(month: string, item: string, done: boolean): Promise<string | null> {
  if (!SHEET_MONTH.test(String(month))) return "Unknown month.";
  if (!CHECK_ITEM.test(String(item))) return "That item can't be ticked.";

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return "Not signed in.";

  const error = await writeCheck(month, String(item), done === true);
  if (!error) updateTag(MONEY_TAG); // so the cached page doesn't bring back the old tick
  return error;
}
