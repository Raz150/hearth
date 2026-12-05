import { test } from "node:test";
import assert from "node:assert/strict";
import { AMOUNT, CHECK_ITEM, addMonths, daysToPayday, parseBreakdown, paydayMonth, plain, sheetMonth } from "./money.ts";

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
