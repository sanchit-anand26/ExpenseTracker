const test = require("node:test");
const assert = require("node:assert/strict");
const sanitize = require("../middleware/sanitize");
const { validateEnv } = require("../config/env");

test("sanitize removes $-operators and dotted keys (NoSQL injection)", () => {
  const req = { body: { email: { $gt: "" }, password: "x", nested: { ok: 1, "a.b": 2, list: [{ $ne: 1, keep: 2 }] } }, query: { "$where": "1" }, params: {} };
  let called = false;
  sanitize(req, {}, () => { called = true; });
  assert.equal(called, true);
  assert.deepEqual(req.body.email, {});          // the operator is gone, so the query can't match everyone
  assert.equal(req.body.password, "x");
  assert.deepEqual(req.body.nested, { ok: 1, list: [{ keep: 2 }] });
  assert.deepEqual(req.query, {});
  assert.equal(req.sanitized, 4);
});

test("sanitize leaves normal data alone", () => {
  const req = { body: { description: "Lunch", amount: 250, date: "2026-11-23", price: "1.5" }, query: {}, params: { id: "abc" } };
  sanitize(req, {}, () => {});
  assert.deepEqual(req.body, { description: "Lunch", amount: 250, date: "2026-11-23", price: "1.5" });
  assert.equal(req.sanitized, undefined);
});

test("env check catches missing or placeholder settings", () => {
  assert.deepEqual(validateEnv({ MONGO_URI: "mongodb+srv://u:p@c.mongodb.net/db", JWT_SECRET: "a-long-random-secret-value", CLIENT_URL: "http://localhost:5173" }), { errors: [], warnings: [] });
  assert.ok(validateEnv({}).errors.length >= 2);
  assert.ok(validateEnv({ MONGO_URI: "mongodb+srv://u:<db_password>@c.mongodb.net/db", JWT_SECRET: "a-long-random-secret-value" }).errors.some((e) => /placeholder/.test(e)));
  assert.ok(validateEnv({ MONGO_URI: "mongodb://localhost/x", JWT_SECRET: "change_this_to_a_long_random_string" }).errors.some((e) => /example value/.test(e)));
  assert.ok(validateEnv({ MONGO_URI: "mongodb://localhost/x", JWT_SECRET: "short" }).warnings.some((w) => /short/.test(w)));
  assert.ok(validateEnv({ MONGO_URI: "http://wrong", JWT_SECRET: "a-long-random-secret-value" }).errors.some((e) => /mongodb/.test(e)));
});
