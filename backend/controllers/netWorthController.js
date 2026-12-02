const Wallet = require("../models/walletModel");
const Debt = require("../models/debtModel");
const Loan = require("../models/loanModel");
const Goal = require("../models/goalModel");
const Item = require("../models/netWorthItemModel");
const Snapshot = require("../models/netWorthSnapshotModel");
const { _computeBalances } = require("./walletController");
const { _present: presentDebt } = require("./debtController");
const { summarize } = require("../lib/loanMath");

const ASSET_CATEGORIES = ["Fixed deposit", "Stocks & mutual funds", "Gold", "Property", "Vehicle", "Provident fund", "Other"];
const LIABILITY_CATEGORIES = ["Credit card", "Other"];
const sum = (a) => a.reduce((s, x) => s + x.value, 0);
const group = (label, items) => ({ label, total: sum(items), items });

// Pure function: turns raw data into the net worth breakdown
function buildNetWorth({ wallets, debts, loans, items, goalsSaved }) {
  const assetGroups = [], liabilityGroups = [];

  const w = wallets.map((x) => ({ name: x.name, value: x.balance, sub: x.type }));
  if (w.length) assetGroups.push(group("Wallets", w));

  const owed = debts.filter((d) => d.direction === "lent" && !d.settled).map((d) => ({ name: d.person, value: d.remaining, sub: "owes you" }));
  if (owed.length) assetGroups.push(group("Money others owe you", owed));

  const manualAssets = items.filter((i) => i.kind === "asset");
  const cats = [...new Set(manualAssets.map((i) => i.category))];
  cats.forEach((c) => assetGroups.push(group(c, manualAssets.filter((i) => i.category === c).map((i) => ({ id: i._id, name: i.name, value: i.value, sub: i.note, manual: true, category: i.category })))));

  const loanItems = loans.map((l) => ({ l, s: summarize(l) })).filter(({ s }) => !s.closed).map(({ l, s }) => ({ name: l.name, value: s.outstanding, sub: "loan outstanding" }));
  if (loanItems.length) liabilityGroups.push(group("Loans", loanItems));

  const owe = debts.filter((d) => d.direction === "borrowed" && !d.settled).map((d) => ({ name: d.person, value: d.remaining, sub: "you owe" }));
  if (owe.length) liabilityGroups.push(group("Money you owe others", owe));

  const manualLiab = items.filter((i) => i.kind === "liability").map((i) => ({ id: i._id, name: i.name, value: i.value, sub: i.note, manual: true, category: i.category }));
  if (manualLiab.length) liabilityGroups.push(group("Other liabilities", manualLiab));

  const assets = assetGroups.reduce((a, g) => a + g.total, 0);
  const liabilities = liabilityGroups.reduce((a, g) => a + g.total, 0);
  return { assets: { total: assets, groups: assetGroups }, liabilities: { total: liabilities, groups: liabilityGroups }, netWorth: assets - liabilities, goalsSaved };
}

const monthKey = (d = new Date()) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

exports.get = async (req, res) => {
  try {
    const uid = req.user._id;
    const [wallets, debts, loans, items, goals] = await Promise.all([
      Wallet.find({ userId: uid }).lean(), Debt.find({ userId: uid }).lean(), Loan.find({ userId: uid }).lean(),
      Item.find({ userId: uid }).sort({ createdAt: 1 }).lean(), Goal.find({ userId: uid }).lean(),
    ]);
    const balances = await _computeBalances(uid, wallets);
    const goalsSaved = goals.reduce((a, g) => a + (g.contributions || []).reduce((s, c) => s + c.amount, 0), 0);
    const data = buildNetWorth({ wallets: balances, debts: debts.map(presentDebt), loans, items, goalsSaved });

    // remember this month's figures so a trend builds up over time
    const key = monthKey();
    await Snapshot.findOneAndUpdate({ userId: uid, month: key }, { $set: { assets: data.assets.total, liabilities: data.liabilities.total, netWorth: data.netWorth } }, { upsert: true, setDefaultsOnInsert: true });
    const trend = (await Snapshot.find({ userId: uid }).sort({ month: -1 }).limit(12).lean()).reverse().map((s) => ({ month: s.month, assets: s.assets, liabilities: s.liabilities, netWorth: s.netWorth }));
    const prev = trend.filter((t) => t.month < key).pop();

    res.json({ success: true, data: { ...data, trend, changeFromLastMonth: prev ? data.netWorth - prev.netWorth : null, categories: { asset: ASSET_CATEGORIES, liability: LIABILITY_CATEGORIES } } });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

const check = (b) => {
  if (!["asset", "liability"].includes(b.kind)) return "Choose asset or liability";
  if (!b.name || !b.name.trim()) return "Name is required";
  if (b.value === "" || b.value === undefined || !(Number(b.value) >= 0)) return "Value must be 0 or more";
  return null;
};

exports.addItem = async (req, res) => {
  try {
    const err = check(req.body);
    if (err) return res.status(400).json({ success: false, message: err });
    const { kind, name, category, value, note } = req.body;
    const doc = await Item.create({ userId: req.user._id, kind, name, category: category || "Other", value: Number(value), note });
    res.status(201).json({ success: true, message: "Saved", data: doc });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

exports.updateItem = async (req, res) => {
  try {
    const err = check(req.body);
    if (err) return res.status(400).json({ success: false, message: err });
    const { name, category, value, note } = req.body;
    const doc = await Item.findOneAndUpdate({ _id: req.params.id, userId: req.user._id }, { name, category: category || "Other", value: Number(value), note }, { new: true });
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });
    res.json({ success: true, message: "Updated", data: doc });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

exports.removeItem = async (req, res) => {
  try {
    const doc = await Item.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });
    res.json({ success: true, message: "Deleted" });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

exports._buildNetWorth = buildNetWorth;
