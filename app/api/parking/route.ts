import { timingSafeEqual } from "node:crypto";
import { klToday } from "@/lib/date";
import { parseShortcut } from "@/lib/parking";
import { createAdminClient } from "@/lib/supabase/admin";

/** Whose phone this is: PARKING_TOKENS is "<user id>:<token>,…", checked in constant time. */
function whoSent(req: Request): string | null {
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  for (const pair of (process.env.PARKING_TOKENS ?? "").split(",")) {
    const [user, token] = pair.trim().split(":");
    if (!user || !token || token.length < 32) continue; // a short or missing token never matches
    const want = Buffer.from(`Bearer ${token}`);
    if (got.length === want.length && timingSafeEqual(got, want)) return user;
  }
  return null;
}

/** Called by an iOS Shortcut: an Apple Pay tap ({amount, merchant}) or one typed in ({amount, method}).
 *  Answers with a line the Shortcut can show as a notification. */
export async function POST(req: Request) {
  const user = whoSent(req);
  if (!user) return Response.json({ logged: false, message: "Not allowed." }, { status: 401 });

  const parsed = parseShortcut(await req.json().catch(() => null));
  // Not parking (or a bad amount) is a normal answer, not an error: the Shortcut runs on every tap.
  if ("skip" in parsed) return Response.json({ logged: false, message: parsed.skip });

  const sb = createAdminClient();
  const { data: me } = await sb.from("members").select("household_id").eq("user_id", user).maybeSingle();
  if (!me) return Response.json({ logged: false, message: "Not a household member." }, { status: 403 });

  const { error } = await sb.from("parking").insert({ household_id: me.household_id, member: user, day: klToday(), amount: parsed.amount, method: parsed.method });
  if (error) {
    console.error("parking insert failed", error);
    return Response.json({ logged: false, message: "Couldn't save. Log it in the app." }, { status: 500 });
  }
  return Response.json({ logged: true, message: `Parking RM${parsed.amount.toFixed(2)} logged (${parsed.method === "tng" ? "TNG" : "Maybank"}).` });
}
