const Income = require("../models/incomeModel");
const Expense = require("../models/expenseModel");
const Wallet = require("../models/walletModel");
const { _classify: classify } = require("./smartController");
const { processCSV, matchCategory } = require("../lib/csvImport");

const MAX_CHARS = 1000000;
const MODELS = { income: Income, expense: Expense };
const keyOf = (kind, iso, amount, desc) => `${kind}|${iso}|${Number(amount).toFixed(2)}|${String(desc).toLowerCase().trim()}`;

// parse the file, pick categories and mark rows that already exist in the user's data
async function analyze(userId, body) {
  const text = body.text;
  if (typeof text !== "string" || !text.trim()) return { status: 400, message: "Choose a CSV file first" };
  if (text.length > MAX_CHARS) return { status: 400, message: "That file is too large (limit about 1 MB). Split it into smaller files." };

  const parsed = processCSV(text, { mapping: body.mapping, dateOrder: body.dateOrder, positiveMeans: body.positiveMeans });
  if (parsed.error && !parsed.rows) return { status: 400, message: parsed.error };
  if (parsed.error) return { parsed, rows: [], needsMapping: true };

  const rows = parsed.rows;
  rows.forEach((r) => {
    if (r.status !== "ok") return;
    r.category = matchCategory(r.kind, r.categoryRaw) || classify(r.kind, r.description) || "Other";
  });

  const ok = rows.filter((r) => r.status === "ok");
  if (ok.length) {
    const dates = ok.map((r) => r.date).sort();
    const range = { $gte: new Date(dates[0]), $lt: new Date(new Date(dates[dates.length - 1]).getTime() + 86400000) };
    const [exp, inc] = await Promise.all([
      Expense.find({ userId, date: range }).select("date amount description").lean(),
      Income.find({ userId, date: range }).select("date amount description").lean(),
    ]);
    // count what already exists, so two identical lines in the file only match two existing records
    const have = new Map();
    const add = (kind, list) => list.forEach((d) => { const k = keyOf(kind, d.date.toISOString().slice(0, 10), d.amount, d.description); have.set(k, (have.get(k) || 0) + 1); });
    add("expense", exp); add("income", inc);
    ok.forEach((r) => {
      const k = keyOf(r.kind, r.date, r.amount, r.description);
      if (have.get(k) > 0) { have.set(k, have.get(k) - 1); r.status = "duplicate"; r.reason = "Already in your records"; }
    });
  }
  return { parsed, rows };
}

const summary = (rows) => ({
  total: rows.length,
  ok: rows.filter((r) => r.status === "ok").length,
  duplicates: rows.filter((r) => r.status === "duplicate").length,
  invalid: rows.filter((r) => r.status === "invalid").length,
  income: Math.round(rows.filter((r) => r.status === "ok" && r.kind === "income").reduce((a, r) => a + r.amount, 0) * 100) / 100,
  expense: Math.round(rows.filter((r) => r.status === "ok" && r.kind === "expense").reduce((a, r) => a + r.amount, 0) * 100) / 100,
});

exports.preview = async (req, res) => {
  try {
    const a = await analyze(req.user._id, req.body);
    if (a.status) return res.status(a.status).json({ success: false, message: a.message });
    const { parsed, rows } = a;
    res.json({
      success: true,
      data: {
        headers: parsed.headers, mapping: parsed.mapping, dateOrder: parsed.dateOrder, positiveMeans: parsed.positiveMeans,
        error: a.needsMapping ? parsed.error : null,
        summary: summary(rows),
        rows: rows.slice(0, 200).map(({ categoryRaw, ...r }) => r),   // the table only needs the first 200
      },
    });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

exports.commit = async (req, res) => {
  try {
    const a = await analyze(req.user._id, req.body);
    if (a.status) return res.status(a.status).json({ success: false, message: a.message });
    if (a.needsMapping) return res.status(400).json({ success: false, message: a.parsed.error });

    let walletId = null;
    if (req.body.walletId) {
      if (!(await Wallet.exists({ _id: req.body.walletId, userId: req.user._id }))) return res.status(400).json({ success: false, message: "Wallet not found" });
      walletId = req.body.walletId;
    }
    const skipDuplicates = req.body.skipDuplicates !== false;
    const toSave = a.rows.filter((r) => r.status === "ok" || (!skipDuplicates && r.status === "duplicate"));
    if (!toSave.length) return res.status(400).json({ success: false, message: "There is nothing to import. Every row is a duplicate or has a problem." });

    const make = (kind) => toSave.filter((r) => r.kind === kind).map((r) => ({ userId: req.user._id, description: r.description, amount: r.amount, category: r.category, date: new Date(r.date), walletId }));
    const [inc, exp] = [make("income"), make("expense")];
    if (inc.length) await Income.insertMany(inc);
    if (exp.length) await Expense.insertMany(exp);

    const s = summary(a.rows);
    res.json({ success: true, message: `Imported ${toSave.length} transaction${toSave.length === 1 ? "" : "s"} (${inc.length} income, ${exp.length} expense)`, data: { imported: toSave.length, income: inc.length, expense: exp.length, duplicatesSkipped: skipDuplicates ? s.duplicates : 0, invalidSkipped: s.invalid } });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};
