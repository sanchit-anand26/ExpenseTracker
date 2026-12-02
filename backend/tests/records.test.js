const test = require("node:test");
const assert = require("node:assert/strict");
const goals = require("../controllers/goalController");
const debts = require("../controllers/debtController");
const splits = require("../controllers/splitController");
const receipts = require("../controllers/receiptController");
const assistant = require("../controllers/assistantController");
const recurring = require("../controllers/recurringController");

const day = (n) => new Date(Date.now() + n * 86400000);
const D = (s) => new Date(s + "T00:00:00Z");
const iso = (d) => d.toISOString().slice(0, 10);

test("goal progress, monthly amount needed and completion", () => {
  const g = goals._present({ _id: 1, name: "Trip", targetAmount: 30000, targetDate: day(90), contributions: [{ amount: 3000, date: day(-1) }] });
  assert.equal(g.saved, 3000);
  assert.equal(g.percent, 10);
  assert.equal(g.perMonth, 9000); // 27,000 left over 3 months
  const done = goals._present({ _id: 2, name: "Done", targetAmount: 1000, targetDate: day(10), contributions: [{ amount: 1200 }, { amount: -100 }] });
  assert.equal(done.completed, true);
  assert.equal(done.perMonth, null);
});

test("debt balances: partial repayment, overdue, settled", () => {
  const overdue = debts._present({ _id: 1, person: "Rohit", direction: "lent", amount: 5000, date: day(-20), dueDate: day(-3), payments: [{ amount: 2000, date: day(-5) }] });
  assert.equal(overdue.remaining, 3000);
  assert.equal(overdue.overdue, true);
  const settled = debts._present({ _id: 2, person: "Amit", direction: "borrowed", amount: 3000, date: day(-30), dueDate: day(-1), payments: [{ amount: 3000, date: day(-2) }] });
  assert.equal(settled.settled, true);
  assert.equal(settled.overdue, false); // settled debts are never overdue
});

test("split validation rejects bad input", () => {
  const ok = { description: "Dinner", total: 1200, date: "2026-11-23", paidBy: "You", participants: [{ name: "You", share: 400 }, { name: "Rohit", share: 400 }, { name: "Neha", share: 400 }] };
  assert.equal(splits._check(ok), null);
  assert.match(splits._check({ ...ok, participants: [{ name: "You", share: 400 }, { name: "Rohit", share: 400 }, { name: "Neha", share: 300 }] }), /add up/);
  assert.match(splits._check({ ...ok, participants: [{ name: "You", share: 1200 }] }), /at least 2/);
  assert.match(splits._check({ ...ok, participants: [{ name: "You", share: 600 }, { name: "you", share: 600 }] }), /different/);
  assert.match(splits._check({ ...ok, paidBy: "Amit" }), /who paid/i);
});

test("split balances: who still owes what", () => {
  const s = splits._present({ _id: 1, description: "Dinner", total: 1200, date: day(0), paidBy: "You", participants: [{ name: "You", share: 400, paid: 0 }, { name: "Rohit", share: 400, paid: 150 }, { name: "Neha", share: 400, paid: 400 }] });
  assert.equal(s.remaining, 250);
  assert.equal(s.settled, false);
  assert.equal(s.people.find((p) => p.name === "You").remaining, 0); // the payer owes nothing
});

test("receipt upload only accepts real jpeg/png/webp images", () => {
  const url = (type, buf) => `data:${type};base64,${buf.toString("base64")}`;
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)]);
  assert.equal(receipts._parseImage(url("image/jpeg", jpeg)).contentType, "image/jpeg");
  assert.ok(receipts._parseImage(url("image/jpeg", Buffer.from("not an image at all"))).error);       // wrong content
  assert.ok(receipts._parseImage(url("image/svg+xml", Buffer.from("<svg onload=alert(1)>"))).error);   // SVG can carry scripts
  assert.ok(receipts._parseImage(url("image/jpeg", Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(800 * 1024)]))).error); // too big
  assert.ok(receipts._parseImage("garbage").error);
});

test("assistant: history is cleaned and users are rate limited", () => {
  const msgs = assistant._cleanHistory([{ role: "assistant", content: "hi" }, { role: "user", content: "a" }, { role: "user", content: "b" }, { role: "assistant", content: "c" }, { role: "user", content: "old" }], "new");
  assert.deepEqual(msgs.map((m) => m.role), ["user", "assistant", "user"]);
  assert.equal(msgs[msgs.length - 1].content, "new");
  let allowed = 0;
  for (let i = 0; i < 25; i++) if (assistant._allowed("test-user", 1000)) allowed++;
  assert.equal(allowed, 20);
  assert.equal(assistant._allowed("someone-else", 1000), true);
  assert.equal(assistant._allowed("test-user", 1000 + 3600001), true); // window passed
});

test("recurring dates keep the day of month and handle leap years", () => {
  assert.equal(iso(recurring._nextDate(D("2026-01-31"), "monthly", 31)), "2026-02-28");
  assert.equal(iso(recurring._nextDate(D("2026-02-28"), "monthly", 31)), "2026-03-31");
  assert.equal(iso(recurring._nextDate(D("2026-12-15"), "monthly", 15)), "2027-01-15");
  assert.equal(iso(recurring._nextDate(D("2026-11-21"), "weekly", 21)), "2026-11-28");
  assert.equal(iso(recurring._nextDate(D("2028-02-29"), "yearly", 29)), "2029-02-28");
});
