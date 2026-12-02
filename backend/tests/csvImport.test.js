const test = require("node:test");
const assert = require("node:assert/strict");
const csv = require("../lib/csvImport");

test("parser handles quotes, commas inside quotes, multi-line cells, BOM and Windows line endings", () => {
  const rows = csv.parseCSV('\uFEFFDate,Description,Amount\r\n05/11/2026,"Dinner, with ""team""",-500\r\n06/11/2026,"Two\nlines",10\r\n\r\n');
  assert.deepEqual(rows, [["Date", "Description", "Amount"], ["05/11/2026", 'Dinner, with "team"', "-500"], ["06/11/2026", "Two\nlines", "10"]]);
});

test("parser detects semicolon and tab files", () => {
  assert.deepEqual(csv.parseCSV("Date;Description;Amount\n05/11/2026;Tea;-20")[1], ["05/11/2026", "Tea", "-20"]);
  assert.deepEqual(csv.parseCSV("Date\tDescription\tAmount\n05/11/2026\tTea\t-20")[1], ["05/11/2026", "Tea", "-20"]);
});

test("dates in the formats banks use", () => {
  assert.equal(csv.parseDate("05/11/2026"), "2026-11-05");
  assert.equal(csv.parseDate("05/11/2026", "MDY"), "2026-05-11");
  assert.equal(csv.parseDate("5-11-26"), "2026-11-05");
  assert.equal(csv.parseDate("2026-11-05"), "2026-11-05");
  assert.equal(csv.parseDate("2026-11-05 14:30:00"), "2026-11-05");
  assert.equal(csv.parseDate("5-Nov-26"), "2026-11-05");
  assert.equal(csv.parseDate("05 Nov 2026"), "2026-11-05");
  assert.equal(csv.parseDate("5 November 2026"), "2026-11-05");
  assert.equal(csv.parseDate("Nov 5, 2026"), "2026-11-05");
  assert.equal(csv.parseDate("29/02/2028"), "2028-02-29");   // leap year is fine
});

test("impossible or unknown dates are rejected, not guessed", () => {
  assert.equal(csv.parseDate("31/02/2026"), null);
  assert.equal(csv.parseDate("32/01/2026"), null);
  assert.equal(csv.parseDate("29/02/2027"), null);
  assert.equal(csv.parseDate("garbage"), null);
  assert.equal(csv.parseDate(""), null);
});

test("day/month order is worked out from the data (India default)", () => {
  assert.equal(csv.detectDateOrder(["05/06/2026", "13/06/2026"]), "DMY");
  assert.equal(csv.detectDateOrder(["06/13/2026"]), "MDY");
  assert.equal(csv.detectDateOrder(["05/06/2026"]), "DMY");
});

test("amounts: commas, brackets, minus on either side, Dr/Cr, currency symbols", () => {
  assert.deepEqual(csv.parseAmount("1,234.50"), { value: 1234.5, neg: false, hint: null });
  assert.deepEqual(csv.parseAmount("(500)"), { value: 500, neg: true, hint: null });
  assert.deepEqual(csv.parseAmount("-250"), { value: 250, neg: true, hint: null });
  assert.deepEqual(csv.parseAmount("250-"), { value: 250, neg: true, hint: null });
  assert.deepEqual(csv.parseAmount("₹ 1,20,000.00 Dr"), { value: 120000, neg: false, hint: "dr" });
  assert.deepEqual(csv.parseAmount("500 CR"), { value: 500, neg: false, hint: "cr" });
  assert.equal(csv.parseAmount("abc"), null);
  assert.equal(csv.parseAmount(""), null);
  assert.equal(csv.parseAmount("12abc"), null);
});

test("bank statement with account details on top and separate debit/credit columns", () => {
  const text = [
    "Account Statement,,,,,", "Account No,12345,,,,", ",,,,,",
    "Txn Date,Value Date,Narration,Withdrawal Amt,Deposit Amt,Balance",
    '05/11/2026,05/11/2026,"SWIGGY, BANGALORE",250.00,,10000',
    "01/11/2026,01/11/2026,SALARY NOV,,50000,60000",
    "13/11/2026,13/11/2026,UBER TRIP,180,,59820",
  ].join("\n");
  const r = csv.processCSV(text);
  assert.equal(r.error, undefined);
  assert.deepEqual([r.mapping.date, r.mapping.description, r.mapping.debit, r.mapping.credit], [0, 2, 3, 4]);
  assert.deepEqual(r.rows.map((x) => [x.date, x.kind, x.amount]), [["2026-11-05", "expense", 250], ["2026-11-01", "income", 50000], ["2026-11-13", "expense", 180]]);
  assert.equal(r.rows[0].description, "SWIGGY, BANGALORE");
  assert.equal(r.rows[0].line, 5);
});

test("single signed amount column, and the credit-card style where positive means expense", () => {
  const bank = csv.processCSV("Date,Description,Amount\n05/11/2026,Coffee,-120\n01/11/2026,Salary,50000");
  assert.deepEqual(bank.rows.map((x) => [x.kind, x.amount]), [["expense", 120], ["income", 50000]]);
  const card = csv.processCSV("Date,Description,Amount\n05/11/2026,Amazon,1299\n06/11/2026,Refund,-500", { positiveMeans: "expense" });
  assert.deepEqual(card.rows.map((x) => [x.kind, x.amount]), [["expense", 1299], ["income", 500]]);
});

test("a Type column (DR/CR) decides the direction", () => {
  const r = csv.processCSV("Date,Description,Amount,Type\n05/11/2026,Rent,8000,DR\n06/11/2026,Refund,300,CR");
  assert.deepEqual(r.rows.map((x) => x.kind), ["expense", "income"]);
});

test("bad rows are marked invalid with a reason, good rows still import", () => {
  const r = csv.processCSV("Date,Description,Amount\n99/99/2026,Bad date,100\n05/11/2026,Bad amount,abc\n05/11/2026,Zero,0\n05/11/2026,Fine,-50");
  assert.deepEqual(r.rows.map((x) => x.status), ["invalid", "invalid", "invalid", "ok"]);
  assert.match(r.rows[0].reason, /Date/);
  assert.match(r.rows[1].reason, /Amount/);
  assert.match(r.rows[2].reason, /zero/);
});

test("the user's own column choice overrides the guess", () => {
  const r = csv.processCSV("When,What,How much\n05/11/2026,Tea,-20", { mapping: { date: 0, description: 1, amount: 2 } });
  assert.equal(r.error, undefined);
  assert.equal(r.rows[0].amount, 20);
  const noMap = csv.processCSV("When,What,How much\n05/11/2026,Tea,-20");
  assert.match(noMap.error, /Date column/);   // asks the user instead of guessing
});

test("MM/DD files are read correctly once a 13+ appears in the second position", () => {
  const r = csv.processCSV("Date,Description,Amount\n11/13/2026,Tea,-20\n11/14/2026,Tea,-20");
  assert.equal(r.dateOrder, "MDY");
  assert.deepEqual(r.rows.map((x) => x.date), ["2026-11-13", "2026-11-14"]);
});

test("empty files and oversized files give clear errors", () => {
  assert.match(csv.processCSV("").error, /empty/);
  assert.match(csv.processCSV("Date,Description,Amount").error, /empty/);
  const big = "Date,Description,Amount\n" + Array(2001).fill("05/11/2026,Tea,-20").join("\n");
  assert.match(csv.processCSV(big).error, /2000/);
});

test("category from the file is only used if it is one of the app's categories", () => {
  assert.equal(csv.matchCategory("expense", "food"), "Food");
  assert.equal(csv.matchCategory("income", "SALARY"), "Salary");
  assert.equal(csv.matchCategory("expense", "Salary"), null);   // a Salary expense makes no sense
  assert.equal(csv.matchCategory("expense", ""), null);
});

test("rows report their real line number in the file, even with blank lines and multi-line cells", () => {
  const text = 'Date,Description,Amount\n\n05/11/2026,"Two\nlines",-10\n\n06/11/2026,Tea,-20';
  const r = csv.processCSV(text);
  assert.deepEqual(r.rows.map((x) => x.line), [3, 6]);
});
