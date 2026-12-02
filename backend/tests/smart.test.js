const test = require("node:test");
const assert = require("node:assert/strict");
const { _parseText: parse, _classify: classify } = require("../controllers/smartController");

const TODAY = "2026-11-22";
const wallets = [{ _id: "W-cash", name: "Cash", type: "cash" }, { _id: "W-upi", name: "PhonePe", type: "upi" }, { _id: "W-hdfc", name: "HDFC Bank", type: "bank" }];
const p = (text) => parse(text, TODAY, wallets);

test("English and Hinglish expenses", () => {
  assert.deepEqual(pick(p("Aaj ₹250 ka lunch kiya")), { kind: "expense", amount: 250, description: "Lunch", category: "Food", date: TODAY });
  assert.deepEqual(pick(p("spent 500 on petrol yesterday")), { kind: "expense", amount: 500, description: "Petrol", category: "Transport", date: "2026-11-21" });
  assert.deepEqual(pick(p("kal 120 ka auto")), { kind: "expense", amount: 120, description: "Auto", category: "Transport", date: "2026-11-21" });
});

test("income is detected from words like salary / received / freelance", () => {
  assert.equal(p("Salary 50000 received").kind, "income");
  assert.equal(p("Salary 50000 received").category, "Salary");
  const f = p("got 2k from freelance project");
  assert.equal(f.kind, "income");
  assert.equal(f.amount, 2000);
  assert.equal(f.category, "Freelance");
  assert.equal(p("received 2 lakh business sales").amount, 200000);
});

test("amount formats: commas, k, lakh, decimals", () => {
  assert.equal(p("rent 8,500 paid").amount, 8500);
  assert.equal(p("Rs 1.5k ka kapde").amount, 1500);
  assert.equal(p("grocery 1200 cash").amount, 1200);
});

test("dates: explicit dd/mm, 'N days ago', yesterday", () => {
  assert.equal(p("rent 8,500 paid on 5/11").date, "2026-11-05");
  assert.equal(p("Rs 1.5k ka kapde 3 days ago").date, "2026-11-19");
  assert.equal(p("parso 90 chai").date, "2026-11-20");
});

test("wallet is picked from the text (name or hint word)", () => {
  assert.equal(p("Netflix 199 paid via gpay").walletId, "W-upi");
  assert.equal(p("grocery 1200 cash").walletId, "W-cash");
  assert.equal(p("pizza 400 hdfc bank").walletId, "W-hdfc");
  assert.equal(p("pizza 400 hdfc bank").description, "Pizza"); // wallet words are not left in the description
  assert.equal(p("lunch 100").walletId, null);
});

test("no amount gives a helpful error instead of guessing", () => {
  assert.match(p("lunch").error, /amount/i);
});

test("category rules", () => {
  assert.equal(classify("expense", "Swiggy order"), "Food");
  assert.equal(classify("expense", "Uber to airport"), "Transport");
  assert.equal(classify("income", "stipend"), "Salary");
  assert.equal(classify("expense", "something unknown"), null);
});

function pick(o) { return { kind: o.kind, amount: o.amount, description: o.description, category: o.category, date: o.date }; }
