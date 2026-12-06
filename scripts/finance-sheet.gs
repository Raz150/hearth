// Paste into the Debt_Recovery_Plan sheet: Extensions → Apps Script. Hearth calls it server-side only.
// Script property TOKEN must match SHEET_SCRIPT_TOKEN in Vercel. Rows are found by month name ("Dec 2026")
// and columns by header text (row 4), so moving columns is safe; renaming headers or tabs is not.

const HEADER_ROW = 4;
// The only cells Hearth may write: "actual" columns of Actual vs Plan.
const WRITABLE = [
  'Income actual',
  'Affin Visa paid actual',
  'Maybank paid actual',
  'Bank Islam actual',
  'Affin revolving balance actual',
  'Maybank balance actual',
  'Car financing paid actual',
  'Muamalat paid actual',
];

function doGet(e) {
  return respond(() => {
    checkToken(e.parameter.token);
    const month = e.parameter.month;
    return {
      transfers: readRow('Bank transfers', month),
      actual: readRow('Actual vs Plan', month),
      summary: tab('Payoff').getRange('A3').getDisplayValue(),
      breakdown: readBreakdown(month),
      checks: readChecks(month),
      history: readTable('Actual vs Plan'),
      inputs: readInputs(['AUD/MYR mid-market rate', 'AUD/MYR rate at which planning income breaks']),
    };
  });
}

function doPost(e) {
  return respond(() => {
    const body = JSON.parse(e.postData.contents);
    checkToken(body.token);
    if (body.item !== undefined) return setCheck(body.month, String(body.item), body.done === true);
    if (!WRITABLE.includes(body.field)) throw new Error('field not writable');
    const value = String(body.value);
    if (value !== '' && !/^\d{1,7}(\.\d{1,2})?$/.test(value)) throw new Error('bad amount');
    const sheet = tab('Actual vs Plan');
    sheet.getRange(findRow(sheet, body.month), findCol(sheet, body.field)).setValue(value === '' ? '' : Number(value));
    return { ok: true };
  });
}

// Bank breakdown shows one month at a time (the dropdown in B3), so pick the month, then read the tab.
// The lock stops two phones switching B3 under each other. B3 is left on the month read last.
// Switching B3 recalculates the sheet (~4 s), so each month is cached for 10 minutes:
// shortcut: edits to Budget/Payoff show in the app up to 10 minutes late; lower BREAKDOWN_TTL if that bites.
const BREAKDOWN_TTL = 600;

function readBreakdown(month) {
  if (!/^[A-Z][a-z]{2} \d{4}$/.test(month)) throw new Error('bad month');
  const cache = CacheService.getScriptCache();
  const hit = cache.get('breakdown:' + month);
  if (hit) return JSON.parse(hit);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = tab('Bank breakdown');
    sheet.getRange('B3').setValue(month);
    SpreadsheetApp.flush();
    const rows = sheet.getRange(6, 1, sheet.getLastRow() - 5, 3).getDisplayValues();
    cache.put('breakdown:' + month, JSON.stringify(rows), BREAKDOWN_TTL);
    return rows;
  } finally {
    lock.releaseLock();
  }
}

// Ticked commitments: one row per tick in the "Paid checklist" tab (Month | Item | Ticked on). Created on first tick.
const CHECKS = 'Paid checklist';

function readChecks(month) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(CHECKS);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getDisplayValues().filter(([m]) => m === month).map(([, item]) => item);
}

function setCheck(month, item, done) {
  if (!/^[A-Z][a-z]{2} \d{4}$/.test(month)) throw new Error('bad month');
  // No leading = + - @: the item is written into a cell and must never become a formula.
  if (!/^[A-Za-z0-9][^\n]{0,119}$/.test(item)) throw new Error('bad item');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ss = SpreadsheetApp.getActive();
    let sheet = ss.getSheetByName(CHECKS);
    if (!sheet) {
      sheet = ss.insertSheet(CHECKS);
      sheet.appendRow(['Month', 'Item', 'Ticked on']);
      sheet.setFrozenRows(1);
      sheet.getRange('A:B').setNumberFormat('@'); // keep "Dec 2026" as text, not a date
    }
    const rows = sheet.getLastRow() < 2 ? [] : sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getDisplayValues();
    const at = rows.findIndex(([m, i]) => m === month && i === item);
    if (done && at < 0) sheet.appendRow([month, item, new Date()]);
    if (!done && at >= 0) sheet.deleteRow(at + 2);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

// Every month of a tab from the header row down (display values), for the debt chart.
function readTable(name) {
  const sheet = tab(name);
  return sheet.getRange(HEADER_ROW, 1, sheet.getLastRow() - HEADER_ROW + 1, sheet.getLastColumn()).getDisplayValues().filter(([m], i) => i === 0 || m);
}

// Inputs is label (A) → value (B); look values up by label so moving rows is safe.
function readInputs(labels) {
  const rows = tab('Inputs').getRange('A:B').getDisplayValues();
  return Object.fromEntries(labels.map((l) => [l, (rows.find(([a]) => a === l) || [])[1] || '']));
}

function readRow(name, month) {
  const sheet = tab(name);
  const width = sheet.getLastColumn();
  const headers = sheet.getRange(HEADER_ROW, 1, 1, width).getDisplayValues()[0];
  const values = sheet.getRange(findRow(sheet, month), 1, 1, width).getDisplayValues()[0];
  return Object.fromEntries(headers.map((h, i) => [h, values[i]]).filter(([h]) => h));
}

function findRow(sheet, month) {
  const col = sheet.getRange(1, 1, sheet.getLastRow(), 1).getDisplayValues();
  const i = col.findIndex(([v], i) => i >= HEADER_ROW && v === month);
  if (i < 0) throw new Error('no row for ' + month);
  return i + 1;
}

function findCol(sheet, header) {
  const i = sheet.getRange(HEADER_ROW, 1, 1, sheet.getLastColumn()).getDisplayValues()[0].indexOf(header);
  if (i < 0) throw new Error('no column ' + header);
  return i + 1;
}

function tab(name) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sheet) throw new Error('no tab ' + name);
  return sheet;
}

function checkToken(token) {
  const expected = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!expected || token !== expected) throw new Error('unauthorized');
}

// Apps Script web apps can't set HTTP status codes, so errors come back as { error }.
function respond(fn) {
  let out;
  try { out = fn(); } catch (err) { out = { error: String(err.message || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
