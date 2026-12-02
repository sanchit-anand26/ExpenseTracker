const test = require("node:test");
const assert = require("node:assert/strict");
const { computeEmi, buildSchedule, summarize, emisInRange, round2 } = require("../lib/loanMath");

const D = (s) => new Date(s + "T00:00:00Z");
const iso = (d) => d.toISOString().slice(0, 10);

test("EMI matches well-known textbook values", () => {
  assert.equal(computeEmi(100000, 12, 12), 8884.88);
  assert.equal(computeEmi(1000000, 8.5, 240), 8678.23);
  assert.equal(computeEmi(60000, 0, 12), 5000); // 0% interest = simple division
});

test("schedule always repays exactly the principal and ends at zero", () => {
  for (const [principal, annualRate, tenureMonths] of [[100000, 12, 12], [1000000, 8.5, 240], [250000, 10.49, 36], [60000, 0, 12], [5000, 18, 7]]) {
    const { rows } = buildSchedule({ principal, annualRate, tenureMonths, firstEmiDate: D("2026-01-31") });
    assert.equal(rows.length, tenureMonths);
    assert.equal(round2(rows.reduce((a, r) => a + r.principal, 0)), principal);
    assert.equal(rows[rows.length - 1].balance, 0);
    assert.equal(round2(rows.reduce((a, r) => a + r.principal + r.interest, 0)), round2(rows.reduce((a, r) => a + r.emi, 0)));
  }
});

test("EMI dates keep the day of month, clamped for short months", () => {
  const { rows } = buildSchedule({ principal: 100000, annualRate: 12, tenureMonths: 4, firstEmiDate: D("2026-01-31") });
  assert.deepEqual(rows.map((r) => iso(r.date)), ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
});

test("summary tracks paid EMIs, outstanding balance and overdue EMIs", () => {
  const loan = { principal: 100000, annualRate: 12, tenureMonths: 12, firstEmiDate: D("2026-01-15"), paid: [{ installment: 1 }, { installment: 2 }] };
  const s = summarize(loan, new Date("2026-05-20T10:00:00Z"));
  assert.equal(s.paidCount, 2);
  assert.equal(s.nextEmi.installment, 3);
  assert.equal(s.nextEmi.overdue, true);
  assert.equal(s.overdueCount, 3); // Mar, Apr, May are unpaid and in the past
  assert.ok(s.outstanding < 100000 && s.outstanding > 0);
  assert.equal(s.closed, false);
});

test("a fully paid loan is closed with nothing outstanding", () => {
  const paid = Array.from({ length: 3 }, (_, i) => ({ installment: i + 1 }));
  const s = summarize({ principal: 3000, annualRate: 0, tenureMonths: 3, firstEmiDate: D("2026-01-01"), paid });
  assert.equal(s.closed, true);
  assert.equal(s.outstanding, 0);
  assert.equal(s.nextEmi, null);
});

test("emisInRange returns only unpaid EMIs inside the window", () => {
  const loan = { principal: 100000, annualRate: 12, tenureMonths: 12, firstEmiDate: D("2026-01-15"), paid: [{ installment: 1 }, { installment: 2 }] };
  const may = emisInRange(loan, D("2026-05-01"), D("2026-06-01"));
  assert.deepEqual(may.map((r) => r.installment), [5]);
  assert.deepEqual(emisInRange(loan, D("2026-02-01"), D("2026-03-01")), []); // EMI 2 is already paid
});
