import { test } from "node:test";
import assert from "node:assert/strict";
import { AMOUNT, CHECK_ITEM, addMonths, daysToPayday, debtSeries, parseBreakdown, paydayMonth, plain, rateStatus, sheetMonth } from "./money.ts";

test("sheetMonth matches column A labels", () => {
  assert.equal(sheetMonth("2026-12"), "Dec 2026");
  assert.equal(sheetMonth("2027-09"), "Sep 2027");
});

test("addMonths crosses years both ways", () => {
  assert.equal(addMonths("2026-12", 1), "2027-01");
  assert.equal(addMonths("2027-01", -1), "2026-12");
});

test("paydayMonth: early in the month settles last payday, from the 20th looks at this one", () => {
  assert.equal(paydayMonth("2026-12-05"), "2026-11");
  assert.equal(paydayMonth("2027-01-19"), "2026-12");
  assert.equal(paydayMonth("2026-12-20"), "2026-12");
  assert.equal(paydayMonth("2026-12-31"), "2026-12");
});

test("daysToPayday counts to the next 28th", () => {
  assert.equal(daysToPayday("2026-12-28"), 0);
  assert.equal(daysToPayday("2026-12-05"), 23);
  assert.equal(daysToPayday("2026-12-29"), 30);
  assert.equal(daysToPayday("2027-02-27"), 1);
});

test("plain and AMOUNT", () => {
  assert.equal(plain("1,488.90"), "1488.90");
  assert.equal(plain("-"), "");
  assert.equal(plain(undefined), "");
  assert.ok(AMOUNT.test("1488.9"));
  assert.ok(!AMOUNT.test("1,488.90"));
  assert.ok(!AMOUNT.test("-5"));
  assert.ok(!AMOUNT.test("1.234"));
});

test("parseBreakdown groups the Bank breakdown tab by bank, without totals, checks or zero lines", () => {
  const rows = [
    ["AFFIN BANK — Visa Cashback card", "", "Pay to the card by JomPAY/IBG from CIMB on payday."],
    ["Takaful — Zurich A220136619", "229.27", "Auto-charged to the card"],
    ["Extra to pay off the card debt", "290.71", "From Payoff"],
    ["Total to Affin Bank", "1,499.99", ""],
    ["Check vs Bank transfers", "-", "Should be 0"],
    ["", "", ""],
    ["MAYBANK — Ikhwan card", "", "Pay the full amount."],
    ["Card payment", "78.23", "Minimum or paydown"],
    ["Balance transfer instalment", "-", "Maybank BT-i"],
    ["", "", ""],
    ["CIMB — stays here (debit, DuitNow, FPX)", "", ""],
    ["PTPTN", "161.25", "FPX / JomPAY"],
    ["Total stays in CIMB", "1,730.50", ""],
    ["", "", ""],
    ["Income this month", "5,200.00", ""],
  ];
  const b = parseBreakdown(rows);
  assert.deepEqual(Object.keys(b), ["AFFIN BANK", "MAYBANK", "CIMB"]);
  assert.deepEqual(b["AFFIN BANK"].map((c) => c.name), ["Takaful — Zurich A220136619", "Extra to pay off the card debt"]);
  assert.deepEqual(b.MAYBANK.map((c) => c.key), ["MAYBANK: Card payment"]);
  assert.equal(b.CIMB[0].amount, "161.25");
  assert.ok(b.CIMB.every((c) => CHECK_ITEM.test(c.key)));
  assert.ok(!CHECK_ITEM.test("=IMPORTXML()"));
});

test("debtSeries sums both cards, needs both actuals, and stops at zero", () => {
  const head = ["Month", "Affin revolving balance plan", "Affin revolving balance actual", "Maybank balance plan (incl. balance transfer)", "Maybank balance actual"];
  const s = debtSeries([
    head,
    ["Nov 2026", "5,523.41", "5,600.00", "4,865.44", "4,900.00"],
    ["Dec 2026", "5,312.83", "5,300.00", "4,667.98", ""],
    ["Jan 2027", "-", "", "-", ""],
    ["Feb 2027", "-", "", "-", ""],
  ]);
  assert.equal(s.length, 3);
  assert.equal(s[0].plan.toFixed(2), "10388.85");
  assert.equal(s[0].actual, 10500);
  assert.equal(s[1].actual, null);
  assert.equal(s[2].plan, 0);
  assert.deepEqual(debtSeries([["Month"]]), []);
});

test("rateStatus warns within 1.5% of the break rate", () => {
  assert.equal(rateStatus(2.75, 2.691), "ok");
  assert.equal(rateStatus(2.72, 2.691), "close");
  assert.equal(rateStatus(2.68, 2.691), "below");
  assert.equal(rateStatus(NaN, 2.691), "ok");
});
