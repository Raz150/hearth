import { test } from "node:test";
import assert from "node:assert/strict";
import { isParkingMerchant, parseAmount, parseShortcut, total, usualAmounts } from "./parking.ts";

test("parseAmount: ringgit with up to 2 decimals, within the table's limits", () => {
  assert.equal(parseAmount("3"), 3);
  assert.equal(parseAmount("3.5"), 3.5);
  assert.equal(parseAmount(" RM 4.20 "), 4.2);
  assert.equal(parseAmount("MYR3.00"), 3);
  assert.equal(parseAmount("500"), 500);
  for (const bad of ["", "0", "0.00", "500.01", "1.234", "-3", "abc", "3,50"]) assert.equal(parseAmount(bad), null, bad);
});

test("total adds in sen", () => {
  assert.equal(total([{ amount: 0.1 }, { amount: 0.2 }]), 0.3);
  assert.equal(total([]), 0);
});

test("usualAmounts: most often first, ties keep the newest", () => {
  assert.deepEqual(usualAmounts([{ amount: 5 }, { amount: 3 }, { amount: 3 }, { amount: 4 }, { amount: 2 }, { amount: 1 }]), [3, 5, 4, 2]);
});

test("isParkingMerchant: parking operators yes, Parkson and shops no", () => {
  for (const m of ["SMART PARKING SDN BHD", "Secure Parking KLCC", "PAVILION KL CARPARK", "Car Park Mid Valley", "WILSON PARKING", "Park Eezy"]) assert.ok(isParkingMerchant(m), m);
  for (const m of ["PARKSON PAVILION", "TESCO", "SPARKLE CAFE", "Parkway Pantai"]) assert.ok(!isParkingMerchant(m), m);
});

test("parseShortcut: an Apple Pay tap is Maybank and must be parking; typed in needs a method", () => {
  assert.deepEqual(parseShortcut({ amount: "RM4.00", merchant: "SMART PARKING" }), { amount: 4, method: "maybank" });
  assert.ok("skip" in parseShortcut({ amount: "RM4.00", merchant: "PARKSON" }));
  assert.deepEqual(parseShortcut({ amount: "3", method: "tng" }), { amount: 3, method: "tng" });
  assert.ok("skip" in parseShortcut({ amount: "3", method: "cash" }));
  assert.ok("skip" in parseShortcut({ amount: "0", method: "tng" }));
  assert.ok("skip" in parseShortcut(null));
});
