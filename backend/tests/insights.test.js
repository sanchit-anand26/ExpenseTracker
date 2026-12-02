const test = require("node:test");
const assert = require("node:assert/strict");
const { _buildInsights: build } = require("../controllers/insightsController");

const D = (s) => new Date(s + "T00:00:00Z");
const e = (amount, category, date, description) => ({ amount, category, date: D(date), description: description || category });
const start = D("2026-11-01");

const baseline = Array.from({ length: 8 }, (_, i) => e(200 + i * 10, "Food", `2026-09-1${i}`));
const common = {
  start, baseline, budgets: [{ category: "Shopping", limit: 5000 }],
  recurring: [{ kind: "expense", isSubscription: true, amount: 199, frequency: "monthly" }],
};

test("builds totals, report text and suggestions from real numbers", () => {
  const out = build({
    ...common,
    expenses: [e(250, "Food", "2026-11-03"), e(9000, "Shopping", "2026-11-12", "Shoes"), e(8000, "Rent", "2026-11-05")],
    incomes: [{ amount: 30000, date: D("2026-11-01") }],
    prevExpenses: [e(3000, "Food", "2026-10-05"), e(2000, "Shopping", "2026-10-09")], prevIncomes: [],
  });
  assert.equal(out.stats.totalExpense, 17250);
  assert.equal(out.stats.totalIncome, 30000);
  assert.equal(out.stats.savings, 12750);
  assert.equal(out.stats.savingsRate, 43);
  assert.match(out.report, /earned/);
  assert.ok(out.suggestions.some((s) => /budget exceeded/i.test(s.title)), "shopping budget is exceeded");
  assert.ok(out.suggestions.some((s) => /subscription/i.test(s.title)));
  assert.equal(out.categories[0].category, "Shopping");
});

test("flags an expense far above the usual amount in its category", () => {
  const out = build({ ...common, expenses: [e(250, "Food", "2026-11-03"), e(4200, "Food", "2026-11-09", "Party dinner")], incomes: [], prevExpenses: [], prevIncomes: [] });
  assert.equal(out.unusual.length, 1);
  assert.equal(out.unusual[0].description, "Party dinner");
  assert.ok(out.unusual[0].times > 10);
});

test("does not flag anything when there is too little history", () => {
  const out = build({ ...common, baseline: baseline.slice(0, 3), expenses: [e(4200, "Food", "2026-11-09")], incomes: [], prevExpenses: [], prevIncomes: [] });
  assert.equal(out.unusual.length, 0);
});

test("handles a month with no data", () => {
  const out = build({ ...common, expenses: [], incomes: [], prevExpenses: [], prevIncomes: [] });
  assert.equal(out.hasData, false);
  assert.match(out.report, /No transactions/);
});
