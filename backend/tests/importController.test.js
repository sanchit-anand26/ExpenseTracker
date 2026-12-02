const test = require("node:test");
const assert = require("node:assert/strict");
const Income = require("../models/incomeModel");
const Expense = require("../models/expenseModel");
const Wallet = require("../models/walletModel");
const importer = require("../controllers/importController");

const CSV = [
  "Date,Description,Amount",
  "05/11/2026,SWIGGY ORDER,-250",
  "01/11/2026,SALARY NOV,50000",
  "13/11/2026,UBER TRIP,-180",
  "99/99/2026,Broken row,-10",
].join("\n");
const D = (s) => new Date(s + "T00:00:00Z");

function fakeDb({ existingExpenses = [], existingIncomes = [], walletOk = true } = {}) {
  const saved = { income: [], expense: [] };
  const finder = (list) => () => ({ select: () => ({ lean: async () => list }) });
  Expense.find = finder(existingExpenses); Income.find = finder(existingIncomes);
  Expense.insertMany = async (d) => { saved.expense.push(...d); };
  Income.insertMany = async (d) => { saved.income.push(...d); };
  Wallet.exists = async () => (walletOk ? { _id: 1 } : null);
  return saved;
}
const run = async (fn, body) => { let out; await fn({ user: { _id: "u1" }, body }, { status(n) { this.code = n; return this; }, json(x) { out = { code: this.code || 200, ...x }; } }); return out; };

test("preview picks categories and counts valid / invalid rows", async () => {
  fakeDb();
  const r = await run(importer.preview, { text: CSV });
  assert.equal(r.success, true);
  assert.deepEqual(r.data.summary, { total: 4, ok: 3, duplicates: 0, invalid: 1, income: 50000, expense: 430 });
  const byDesc = Object.fromEntries(r.data.rows.map((x) => [x.description, x.category]));
  assert.equal(byDesc["SWIGGY ORDER"], "Food");
  assert.equal(byDesc["SALARY NOV"], "Salary");
  assert.equal(byDesc["UBER TRIP"], "Transport");
});

test("rows that already exist are marked duplicates (each existing record matches only once)", async () => {
  fakeDb({ existingExpenses: [{ date: D("2026-11-05"), amount: 250, description: "swiggy order" }] });
  const r = await run(importer.preview, { text: CSV + "\n05/11/2026,SWIGGY ORDER,-250" });
  assert.equal(r.data.summary.duplicates, 1);   // the second identical line is a genuine new purchase
  assert.equal(r.data.summary.ok, 3);
});

test("commit saves only good rows, skipping duplicates and broken lines", async () => {
  const saved = fakeDb({ existingExpenses: [{ date: D("2026-11-13"), amount: 180, description: "UBER TRIP" }] });
  const r = await run(importer.commit, { text: CSV });
  assert.equal(r.success, true);
  assert.equal(r.data.imported, 2);
  assert.equal(saved.income.length, 1);
  assert.equal(saved.expense.length, 1);
  assert.equal(saved.expense[0].userId, "u1");
  assert.equal(saved.expense[0].category, "Food");
  assert.equal(saved.expense[0].date.toISOString().slice(0, 10), "2026-11-05");
  assert.equal(r.data.duplicatesSkipped, 1);
  assert.equal(r.data.invalidSkipped, 1);
});

test("commit refuses a wallet that isn't the user's, and an empty import", async () => {
  fakeDb({ walletOk: false });
  const bad = await run(importer.commit, { text: CSV, walletId: "someone-elses" });
  assert.equal(bad.code, 400);
  assert.match(bad.message, /Wallet/);
  fakeDb();
  const nothing = await run(importer.commit, { text: "Date,Description,Amount\n99/99/2026,x,1" });
  assert.equal(nothing.code, 400);
});

test("preview rejects a missing or oversized file", async () => {
  fakeDb();
  assert.equal((await run(importer.preview, {})).code, 400);
  assert.equal((await run(importer.preview, { text: "x".repeat(1000001) })).code, 400);
});
