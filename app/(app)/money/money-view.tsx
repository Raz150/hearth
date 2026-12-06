"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AnimatePresence,
  LayoutGroup,
  animate,
  motion,
  useReducedMotion,
} from "motion/react";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Nfc,
  RotateCcw,
} from "lucide-react";
import { buttonClass, iconButtonClass } from "@/components/kit/button";
import { cardClass } from "@/components/kit/card";
import { ListCard, ListRow } from "@/components/kit/list";
import { Segmented } from "@/components/kit/selection";
import { cx, META } from "@/components/kit/shared";
import { Confetti, Page, PageHeader, Quiet, Section } from "@/components/ui";
import {
  ACCOUNTS,
  BREAKS,
  INCOME,
  PAYDAY,
  PLAN_RATE,
  addMonths,
  daysToPayday,
  debtSeries,
  parseBreakdown,
  plain,
  ringgit,
  type Account,
  type Commitment,
} from "@/lib/money";
import type { MonthData } from "@/lib/money-server";
import type { RatePoint } from "@/lib/money";
import { useStore } from "@/lib/store";
import { DebtChart } from "./debt-chart";
import { DebtFree, RateLine } from "./progress";
import { saveActual, saveCheck } from "./actions";

// Each bank in its own brand colour, with the text colour that brand needs.
const TONE: Record<Account["tone"], string> = {
  affin: "bg-acct-affin text-acct-affin-fg",
  muamalat: "bg-acct-muamalat text-acct-muamalat-fg",
  maybank: "bg-acct-maybank text-acct-maybank-fg",
  bankislam: "bg-acct-bankislam text-acct-bankislam-fg",
};
// A card face is 1.586 : 1 like a real bank card, so its height is 63.05% of its width. Margins in % are of the
// width too, so this pulls a card up until only the 62px top strip (logo + amount) of the one before it shows.
const TUCK = "mt-[calc(62px-63.05%)]";
const num = (v: string) => Number(v.replace(/,/g, "")) || 0;
const paydayIn = (n: number) =>
  n === 0
    ? "Payday today"
    : n === 1
      ? "Payday tomorrow"
      : `Payday in ${n} days`;

/** The money left in CIMB, rolling down to its new value as transfers go out. */
function Countdown({ value }: { value: number }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const c = animate(from.current, value, {
      duration: reduce ? 0 : 0.9,
      ease: [0.2, 0.8, 0.2, 1],
      onUpdate: (v) => {
        from.current = v;
        setShown(v);
      },
    });
    return () => c.stop();
  }, [value, reduce]);
  return (
    <>
      <span aria-hidden>RM{ringgit(shown)}</span>
      <span className="sr-only">RM{ringgit(value)}</span>
    </>
  );
}

/** "RM [____]" amount input; hands its value over when you leave it. */
function AmountField({
  label,
  value,
  placeholder,
  onLeave,
}: {
  label: string;
  value: string;
  placeholder: string;
  onLeave: (v: string) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-semibold">
        {label}
      </label>
      <div className="flex h-12 items-center rounded-control border-2 border-edge-control bg-surface px-3.5 text-fg transition-shadow focus-within:shadow-focus">
        <span aria-hidden className="text-sm font-semibold text-muted">
          RM
        </span>
        <input
          id={id}
          inputMode="decimal"
          enterKeyHint="done"
          value={draft}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => onLeave(draft.trim())}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="min-w-0 flex-1 bg-transparent pl-1.5 font-display text-lg font-bold placeholder:font-medium placeholder:text-subtle focus:outline-none"
        />
      </div>
    </div>
  );
}

/** What a bank's money pays for this month, from the Bank breakdown tab. Ticks are shared and saved per month. */
function Commitments({
  items,
  ticked,
  onTick,
  startOpen = false,
}: {
  items: Commitment[];
  ticked: (key: string) => boolean;
  onTick: (key: string, on: boolean) => void;
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(startOpen); // closed until asked for: opening a card is usually about sending
  const list = useId();
  if (!items.length) return null;
  const paid = items.filter((c) => ticked(c.key)).length;
  return (
    <div className="overflow-hidden rounded-control border-2 border-edge-control bg-surface">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={list}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-12 w-full items-center gap-2 px-3.5 text-left"
      >
        <span className="flex-1 text-sm font-bold">What it pays for</span>
        <span className={META}>
          {paid} of {items.length} paid
        </span>
        <ChevronDown
          aria-hidden
          className={cx(
            "size-5 shrink-0 transition-transform",
            open && "rotate-180",
          )}
          strokeWidth={2.4}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={list}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
            className="overflow-hidden"
          >
            <div className="divide-y-[1.5px] divide-dashed divide-divider border-t-2 border-edge-card">
              {items.map((c) => (
                <ListRow
                  key={c.key}
                  title={c.name}
                  meta={[`RM${c.amount}`, c.note].filter(Boolean).join(", ")}
                  checkLabel={`Paid: ${c.name}`}
                  checked={ticked(c.key)}
                  onChange={(e) => onTick(c.key, e.currentTarget.checked)}
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The lower half of a card front, laid out like a real card: chip and contactless (real cards only), this payday's
 *  amount where the card number goes, then the product name and the payday where "valid thru" goes. */
function CardFace({
  card,
  amount,
  product,
  payday,
  visa,
}: {
  card: boolean;
  amount: string;
  product: string;
  payday: string;
  visa?: boolean;
}) {
  return (
    <span className="flex w-full flex-col gap-2">
      {card && (
        <span aria-hidden className="flex items-center gap-2">
          <span className="h-7 w-10 rounded-[6px] border-2 border-edge-on-fill bg-money" />
          <Nfc className="size-6" strokeWidth={2} />
        </span>
      )}
      <span className="font-display text-[22px] font-bold leading-none tracking-[1.5px] tabular-nums">
        {amount}
      </span>
      <span className="flex items-end justify-between gap-3">
        <span className="truncate font-display text-[15px] font-bold">
          {product}
        </span>
        <span className="flex shrink-0 items-end gap-3">
          <span className="flex flex-col text-right leading-tight">
            <span className="text-[10px] font-semibold">Payday</span>
            <span className="font-display text-sm font-bold tabular-nums">
              {payday}
            </span>
          </span>
          {/* the network mark prints white on the card, like the real one */}
          {visa && (
            <Image
              unoptimized
              src="/banks/visa.svg"
              alt="Visa"
              width={62}
              height={20}
              className="h-5 w-auto brightness-0 invert"
            />
          )}
        </span>
      </span>
    </span>
  );
}

/** The first thing under an opened card: the amount, big, with what it's for. */
function CardInfo({
  label,
  amount,
  lines,
}: {
  label: string;
  amount: string;
  lines: string[];
}) {
  return (
    <div className="flex items-end justify-between gap-3 pt-1">
      <span className="flex flex-col">
        <span className="text-xs font-semibold">{label}</span>
        <span className="font-display text-2xl font-bold leading-tight tabular-nums">
          {amount}
        </span>
      </span>
      <span className="flex flex-col text-right text-xs font-semibold">
        {lines.filter(Boolean).map((l) => (
          <span key={l}>{l}</span>
        ))}
      </span>
    </div>
  );
}

/** The bank's logo on a white plate, as it's printed; the name in type when we have no logo. */
function LogoPlate({ src, name }: { src?: string; name: string }) {
  return (
    <span className="flex h-9 shrink-0 items-center rounded-[8px] border-2 border-edge-on-fill bg-logo-plate px-2 text-on-fill">
      {src ? (
        <Image
          unoptimized
          src={src}
          alt={name}
          width={128}
          height={20}
          className="h-5 w-auto max-w-32 object-contain"
        />
      ) : (
        <span className="font-display text-sm font-bold">{name}</span>
      )}
    </span>
  );
}

// Flip: the side going away turns edge-on (90°), then the other side turns in from the far edge. The back is taller
// than a card, and the height changes while the card is edge-on, so you never see it stretch.
const FLIP = {
  initial: { rotateY: -90 },
  animate: { rotateY: 0 },
  exit: { rotateY: 90 },
  transition: { duration: 0.16, ease: [0.4, 0, 0.2, 1] as const },
};

/** One card in the wallet. Front: only what a real card shows. Back (second tap): the details, like a card's back. */
function WalletCard({
  id,
  fill,
  logo,
  name,
  face,
  info,
  sent,
  open,
  shown,
  onToggle,
  children,
}: {
  id: string;
  fill: string;
  logo?: string;
  name: string;
  face: ReactNode;
  info: ReactNode;
  sent?: boolean;
  open: boolean;
  shown: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const back = `${id}-back`;
  const edge = cx(
    "rounded-card border-2 border-edge-on-fill",
    fill,
    sent && !open ? "shadow-none" : "shadow-hard",
  ); // sent cards go flat: done with
  return (
    <motion.section
      layoutId={id}
      layout="position"
      transition={{ type: "spring", stiffness: 420, damping: 36 }}
      style={{ perspective: 1200 }}
    >
      <AnimatePresence mode="wait" initial={false}>
        {open ? (
          <motion.div
            key="back"
            id={back}
            {...FLIP}
            className={cx(edge, "overflow-hidden")}
          >
            {/* the magnetic stripe: tap it to turn the card back over */}
            <button
              type="button"
              onClick={onToggle}
              aria-label={`Turn ${name} back over`}
              className="mt-4 flex h-11 w-full items-center justify-end bg-edge-on-fill px-3.5 text-logo-plate"
            >
              <RotateCcw aria-hidden className="size-5" strokeWidth={2.4} />
            </button>
            <div className="flex flex-col gap-3 p-3.5">
              {info}
              {/* the signature panel */}
              <div className="flex flex-col gap-3 rounded-control border-2 border-edge-on-fill bg-surface p-3 text-fg">
                {children}
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.button
            key="front"
            {...FLIP}
            type="button"
            aria-expanded={false}
            aria-controls={back}
            aria-label={sent ? `${name}, sent` : name}
            onClick={onToggle}
            className={cx(
              edge,
              "flex aspect-[1.586] w-full flex-col p-3.5 text-left",
            )}
          >
            {/* top strip = what shows when the card is tucked in the stack */}
            <span className="flex w-full items-center justify-between gap-3">
              <LogoPlate src={logo} name={name} />
              {sent && (
                <span className="flex size-7 items-center justify-center rounded-full border-2 border-edge-on-fill bg-done text-on-fill">
                  <Check aria-hidden className="size-4" strokeWidth={3.2} />
                </span>
              )}
            </span>
            <span className="mt-auto flex w-full items-end justify-between gap-3">
              {face}
            </span>
          </motion.button>
        )}
      </AnimatePresence>
      {shown && !open && (
        <p className="px-1 pt-2 text-xs font-semibold text-muted">
          Tap the card again to turn it over.
        </p>
      )}
    </motion.section>
  );
}

type View = "payday" | "progress";

export function MoneyView({
  ym,
  month,
  today,
  data,
  rates,
  view,
}: {
  ym: string;
  month: string;
  today: string;
  data: MonthData | { error: string };
  rates: RatePoint[];
  view: View;
}) {
  const s = useStore();
  // Payday = the wallet you act on once a month; Progress = the numbers you check now and then.
  const [tab, setTab] = useState<View>(view);
  const pick = (v: View) => {
    setTab(v);
    // keep the URL in step (month links, reloads) without asking the server again
    const url = new URL(location.href);
    if (v === "progress") url.searchParams.set("v", v);
    else url.searchParams.delete("v");
    history.replaceState(history.state, "", url);
  };
  const monthHref = (n: number) =>
    `/money?m=${addMonths(ym, n)}${tab === "progress" ? "&v=progress" : ""}`;
  // Amounts saved this visit, shown before the sheet re-reads. Handlers read the ref so a blur and a tap in one go see each other.
  const [saved, setSaved] = useState<Record<string, string>>({});
  const savedRef = useRef(saved);
  // Amounts typed into a card that isn't sent yet: used by "Mark as sent" (the field blurs before the button's click).
  const drafts = useRef<Record<string, string>>({});
  const [ticks, setTicks] = useState<Record<string, boolean>>({}); // ticked/unticked this visit, before the sheet re-reads
  // Like a wallet: the first tap brings a card out in full, the second opens its details, a third puts them away.
  const [shown, setShown] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [burst, setBurst] = useState(0);

  const header = (
    <>
      <PageHeader
        kicker={paydayIn(daysToPayday(today))}
        title="Money"
        aside={
          <nav aria-label="Month" className="flex items-center">
            <Link
              replace
              href={monthHref(-1)}
              aria-label="Previous month"
              className={cx(
                iconButtonClass,
                "border-transparent bg-transparent",
              )}
            >
              <ChevronLeft aria-hidden strokeWidth={2.4} />
            </Link>
            <span className="font-display text-sm font-bold tabular-nums">
              {month}
            </span>
            <Link
              replace
              href={monthHref(1)}
              aria-label="Next month"
              className={cx(
                iconButtonClass,
                "border-transparent bg-transparent",
              )}
            >
              <ChevronRight aria-hidden strokeWidth={2.4} />
            </Link>
          </nav>
        }
      />
      <Segmented
        label="Money view"
        options={[
          { value: "payday", label: "Payday" },
          { value: "progress", label: "Progress" },
        ]}
        value={tab}
        onChange={pick}
      />
    </>
  );

  if ("error" in data) {
    return (
      <Page>
        {header}
        <div className={cardClass("info")}>
          <Quiet>
            {data.error.startsWith("no row")
              ? `${month} isn't in the sheet.`
              : data.error}
          </Quiet>
        </div>
      </Page>
    );
  }

  const actual = (field: string) => saved[field] ?? plain(data.actual[field]);
  const latest = (field: string) =>
    savedRef.current[field] ?? plain(data.actual[field]);
  const save = (field: string, raw: string) => {
    const value = raw.replace(/,/g, "");
    const before = latest(field);
    if (value === before) return;
    const set = (v: string) => {
      savedRef.current = { ...savedRef.current, [field]: v };
      setSaved(savedRef.current);
    };
    set(value);
    setError(null);
    if (
      value &&
      ACCOUNTS.some((a) => a.actual === field) &&
      ACCOUNTS.every((a) => latest(a.actual) !== "")
    )
      setBurst((b) => b + 1); // last transfer sent
    start(async () => {
      const err = await saveActual(month, field, value);
      if (err) {
        set(before);
        setError(err);
      }
    });
  };
  // `whole`: the card is already fully in view (CIMB, the bottom card of a pile), so there's nothing to bring out first.
  const tap = (id: string, whole = false) => {
    if (open === id) {
      setOpen(null);
      if (whole) setShown(null); // turned back over: no "tap again" hint on a card that never needed two taps
    } else if (shown === id || whole) {
      setShown(id);
      setOpen(id);
    } else {
      setShown(id);
      setOpen(null);
    }
  };

  const breakdown = parseBreakdown(data.breakdown ?? []);
  const sheetTicks = new Set(data.checks ?? []);
  const ticked = (key: string) => ticks[key] ?? sheetTicks.has(key);
  const tick = (key: string, on: boolean) => {
    setTicks((t) => ({ ...t, [key]: on }));
    setError(null);
    start(async () => {
      const err = await saveCheck(month, key, on);
      if (err) {
        setTicks((t) => ({ ...t, [key]: !on }));
        setError(err);
      }
    });
  };

  const payday = `${PAYDAY}/${ym.slice(5, 7)}`; // printed like a card's expiry: 28/12
  const income = actual(INCOME.actual);
  const incomePlan = plain(data.transfers[INCOME.plan]);
  const toSend = ACCOUNTS.filter((a) => actual(a.actual) === "");
  const sent = ACCOUNTS.filter((a) => actual(a.actual) !== "");
  const inCimb =
    num(income || incomePlan) -
    sent.reduce((t, a) => t + num(actual(a.actual)), 0);

  const card = (a: Account, whole: boolean) => {
    const value = actual(a.actual);
    const planned = plain(data.transfers[a.plan]);
    const isSent = value !== "";
    return (
      <WalletCard
        id={a.actual}
        fill={TONE[a.tone]}
        logo={a.logo}
        name={a.bank}
        // credit cards (the ones with a statement balance) are the real cards: chip and contactless
        face={
          <CardFace
            card={!!a.balance}
            amount={`RM ${ringgit(num(value || planned))}`}
            product={a.product}
            payday={payday}
            visa={a.network === "visa"}
          />
        }
        info={
          <CardInfo
            label={isSent ? "Sent" : "To send"}
            amount={`RM${ringgit(num(value || planned))}`}
            lines={[a.purpose]}
          />
        }
        sent={isSent}
        open={open === a.actual}
        shown={shown === a.actual}
        onToggle={() => tap(a.actual, whole)}
      >
        <Commitments
          items={breakdown[a.section] ?? []}
          ticked={ticked}
          onTick={tick}
        />
        <AmountField
          key={value}
          label={
            isSent
              ? "Amount sent"
              : `Amount to send (plan RM${ringgit(num(planned))})`
          }
          value={value || planned}
          placeholder="0.00"
          onLeave={(v) =>
            isSent ? save(a.actual, v) : (drafts.current[a.actual] = v)
          }
        />
        {a.balance && (
          <AmountField
            key={`b:${actual(a.balance.actual)}`}
            label={`Statement balance (plan RM${ringgit(num(plain(data.actual[a.balance.plan])))})`}
            value={actual(a.balance.actual)}
            placeholder="From the statement"
            onLeave={(v) => save(a.balance!.actual, v)}
          />
        )}
        {isSent ? (
          <button
            type="button"
            onClick={() => save(a.actual, "")}
            className={cx(buttonClass({ variant: "secondary" }), "w-full")}
          >
            Not sent yet
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              save(a.actual, drafts.current[a.actual] || planned || "0");
              setOpen(null);
            }}
            className={cx(buttonClass(), "w-full")}
          >
            Mark as sent
          </button>
        )}
      </WalletCard>
    );
  };

  const summary = data.summary
    .replace(/^RESULT:\s*/, "")
    .split(" · ")
    .filter(Boolean);
  // The two that matter most: when all card debt is gone, and what's left each month once the house is ready.
  const isKey = (l: string) => /^all card debt|left each month/i.test(l);
  const keyLines = summary.filter(isKey);
  const otherLines = summary.filter((l) => !isKey(l));
  const summaryLine = (line: string) => (
    // Negative money is the warning (e.g. the shortfall after the house is ready): say it plainly.
    <p
      key={line}
      className={cx(
        "px-3.5 py-2.5 text-sm",
        /RM-/.test(line) ? "font-bold text-error-text" : "font-medium",
      )}
    >
      {line.charAt(0).toUpperCase() + line.slice(1)}
    </p>
  );
  const status = data.actual["Status"];
  const vsPlan = data.actual["Card debt vs plan (actual − plan)"];
  const stays = plain(data.transfers[INCOME.stays]);
  const breaks = Number(data.inputs?.[BREAKS]);
  const points = debtSeries(data.history ?? []);
  const her = s.members.find((m) => s.person(m.id) === "w");
  const herBills = breakdown.WIFE ?? [];
  const herTotal = herBills.reduce((t, c) => t + num(c.amount), 0);

  return (
    <Page>
      {header}

      {tab === "payday" && (
        <LayoutGroup>
          <div className="flex flex-col">
            {/* What's left in CIMB sits above the wallet, so the cards can stay plain: it drops as each transfer goes out. */}
            <div className="mb-3 flex flex-col gap-0.5 px-0.5">
              <span
                className="font-display text-[34px] font-bold leading-none tracking-[-1px] tabular-nums"
                aria-live="polite"
              >
                <Countdown value={inCimb} />
              </span>
              <span className="text-xs font-semibold text-muted">
                {toSend.length === 0
                  ? "Left in CIMB. Everything is sent."
                  : `Left in CIMB with ${toSend.length} of ${ACCOUNTS.length} transfers to send. The plan leaves RM${ringgit(num(stays))}.`}
              </span>
            </div>
            <WalletCard
              id="cimb"
              fill="bg-acct-cimb text-acct-cimb-fg"
              logo={INCOME.logo}
              name="CIMB"
              face={
                <CardFace
                  card={false}
                  amount={`RM ${ringgit(num(income || incomePlan))}`}
                  product={INCOME.product}
                  payday={payday}
                />
              }
              info={
                <CardInfo
                  label={income ? "Pay came in" : "Pay expected"}
                  amount={`RM${ringgit(num(income || incomePlan))}`}
                  lines={["Stays for daily spending and FPX bills"]}
                />
              }
              open={open === "cimb"}
              shown={shown === "cimb"}
              onToggle={() => tap("cimb", true)}
            >
              <Commitments
                items={breakdown[INCOME.section] ?? []}
                ticked={ticked}
                onTick={tick}
              />
              <AmountField
                key={income}
                label={`Pay received (plan RM${ringgit(num(incomePlan))})`}
                value={income}
                placeholder={incomePlan}
                onLeave={(v) => save(INCOME.actual, v)}
              />
            </WalletCard>

            {toSend.map((a, i, pile) => (
              <div
                key={a.actual}
                className={cx(
                  "relative",
                  i === 0
                    ? "mt-4"
                    : shown === pile[i - 1].actual
                      ? "mt-3"
                      : TUCK,
                )}
                style={{ zIndex: i + 1 }}
              >
                {card(a, i === pile.length - 1)}
              </div>
            ))}
          </div>

          {sent.length > 0 && (
            <Section title="Sent" note={`${sent.length} of ${ACCOUNTS.length}`}>
              <div className="flex flex-col">
                {sent.map((a, i, pile) => (
                  <div
                    key={a.actual}
                    className={cx(
                      "relative",
                      i > 0 && (shown === pile[i - 1].actual ? "mt-3" : TUCK),
                    )}
                    style={{ zIndex: i + 1 }}
                  >
                    {card(a, i === pile.length - 1)}
                  </div>
                ))}
              </div>
            </Section>
          )}

          {/* Her bills: not part of the payday transfers, paid from her own account, ticked off here by either of us. */}
          {her && herBills.length > 0 && (
            <Section
              title={her.id === s.me ? "Your bills" : `${her.name}'s bills`}
              note={
                her.id === s.me
                  ? "From your own account"
                  : "From her own account"
              }
            >
              <WalletCard
                id="wife"
                fill="bg-person-w text-on-fill"
                name={her.name}
                face={
                  <CardFace
                    card={false}
                    amount={`RM ${ringgit(herTotal)}`}
                    product="Shared bills"
                    payday={payday}
                  />
                }
                info={
                  <CardInfo
                    label="This month"
                    amount={`RM${ringgit(herTotal)}`}
                    lines={["Rent, utilities and groceries"]}
                  />
                }
                open={open === "wife"}
                shown={shown === "wife"}
                onToggle={() => tap("wife", true)}
              >
                <Commitments
                  startOpen
                  items={herBills}
                  ticked={ticked}
                  onTick={tick}
                />
              </WalletCard>
            </Section>
          )}
        </LayoutGroup>
      )}

      {/* only when there's something to say: saving, or what went wrong */}
      {(pending || error) && (
        <p
          role="status"
          className={cx(
            "-mt-2 px-0.5 text-xs font-semibold",
            error ? "text-error-text" : "text-muted",
          )}
        >
          {error ?? "Saving to the sheet…"}
        </p>
      )}

      {tab === "progress" && (
        <>
          <DebtFree
            points={points}
            current={month}
            status={status}
            vsPlan={vsPlan}
            onAddBalances={() => pick("payday")}
          />
          <DebtChart points={points} current={month} />
          {rates.length > 1 && (
            <RateLine
              rates={rates}
              plan={Number(data.inputs?.[PLAN_RATE])}
              breaks={breaks}
            />
          )}

          <ListCard level="info" title="The plan">
            {keyLines.map(summaryLine)}
            {otherLines.length > 0 && (
              <details className="group">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3.5 text-sm font-semibold text-muted [&::-webkit-details-marker]:hidden">
                  See all
                  <ChevronDown
                    aria-hidden
                    className="size-4 transition-transform group-open:rotate-180"
                    strokeWidth={2.4}
                  />
                </summary>
                {otherLines.map(summaryLine)}
              </details>
            )}
          </ListCard>
        </>
      )}

      {burst > 0 && <Confetti key={burst} />}
    </Page>
  );
}
