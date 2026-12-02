const mongoose = require("mongoose");
const Split = require("../models/splitModel");
const Expense = require("../models/expenseModel");

const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

function present(s) {
  const people = s.participants.map((p) => {
    const isPayer = same(p.name, s.paidBy);
    const owes = isPayer ? 0 : p.share;
    const paid = isPayer ? 0 : Math.min(p.paid || 0, p.share);
    return { name: p.name, share: p.share, isPayer, owes, paid, remaining: r2(Math.max(owes - paid, 0)) };
  });
  const remaining = r2(people.reduce((a, p) => a + p.remaining, 0));
  return { _id: s._id, description: s.description, total: s.total, date: s.date, paidBy: s.paidBy, people, remaining, settled: remaining <= 0.005, hasExpense: !!s.expenseId };
}

function check(b) {
  if (!b.description || !b.description.trim()) return "Description is required";
  const total = Number(b.total);
  if (!(total > 0)) return "Total must be greater than 0";
  if (!b.date || Number.isNaN(new Date(b.date))) return "Date is required";
  const ps = Array.isArray(b.participants) ? b.participants : [];
  if (ps.length < 2) return "Add at least 2 people";
  if (ps.length > 20) return "Up to 20 people";
  const names = ps.map((p) => String(p.name || "").trim());
  if (names.some((n) => !n)) return "Every person needs a name";
  if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) return "Each name must be different";
  if (ps.some((p) => !(Number(p.share) >= 0))) return "Shares can't be negative";
  if (Math.abs(ps.reduce((a, p) => a + Number(p.share), 0) - total) > 0.01) return "The shares must add up to the total";
  if (!b.paidBy || !names.some((n) => same(n, b.paidBy))) return "Choose who paid from the people in the split";
  return null;
}

exports.list = async (req, res) => {
  try {
    const splits = (await Split.find({ userId: req.user._id }).sort({ date: -1, createdAt: -1 }).lean()).map(present);
    let youAreOwed = 0, youOwe = 0;
    const map = {};
    splits.filter((s) => !s.settled).forEach((s) => {
      s.people.forEach((p) => {
        if (same(s.paidBy, "You") && !same(p.name, "You") && p.remaining > 0) {            // you paid, they owe you
          youAreOwed += p.remaining;
          const k = p.name.toLowerCase(); map[k] = map[k] || { name: p.name, net: 0 }; map[k].net += p.remaining;
        } else if (!same(s.paidBy, "You") && same(p.name, "You") && p.remaining > 0) {     // they paid, you owe them
          youOwe += p.remaining;
          const k = s.paidBy.toLowerCase(); map[k] = map[k] || { name: s.paidBy, net: 0 }; map[k].net -= p.remaining;
        }
      });
    });
    res.json({ success: true, data: { splits, people: Object.values(map).map((x) => ({ ...x, net: r2(x.net) })).sort((a, b) => Math.abs(b.net) - Math.abs(a.net)), summary: { youAreOwed: r2(youAreOwed), youOwe: r2(youOwe), net: r2(youAreOwed - youOwe) } } });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

exports.create = async (req, res) => {
  try {
    const err = check(req.body);
    if (err) return res.status(400).json({ success: false, message: err });
    const { description, total, date, paidBy, participants, addExpense, category } = req.body;
    const clean = participants.map((p) => ({ name: String(p.name).trim(), share: r2(Number(p.share)), paid: 0 }));
    const me = clean.find((p) => same(p.name, "You"));
    let expenseId = null;
    if (addExpense && me && me.share > 0) {   // your own share becomes a normal expense
      const exp = await Expense.create({ userId: req.user._id, description: `${description.trim()} (my share)`, amount: me.share, category: category || "Other", date });
      expenseId = exp._id;
    }
    const doc = await Split.create({ userId: req.user._id, description, total: Number(total), date, paidBy: String(paidBy).trim(), participants: clean, expenseId });
    res.status(201).json({ success: true, message: expenseId ? "Split saved and your share added to expenses" : "Split saved", data: present(doc.toObject()) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

// someone pays back (part of) what they owe for this bill
exports.settle = async (req, res) => {
  try {
    const amount = Number(req.body.amount);
    if (!(amount > 0)) return res.status(400).json({ success: false, message: "Enter an amount greater than 0" });
    const split = await Split.findOne({ _id: req.params.id, userId: req.user._id });
    if (!split) return res.status(404).json({ success: false, message: "Split not found" });
    const p = split.participants.find((x) => same(x.name, String(req.body.name || "")));
    if (!p) return res.status(404).json({ success: false, message: "Person not found" });
    if (same(p.name, split.paidBy)) return res.status(400).json({ success: false, message: "This person paid the bill, so they don't owe anything" });
    const left = r2(p.share - (p.paid || 0));
    if (amount > left + 1e-9) return res.status(400).json({ success: false, message: `${p.name} only owes ${left} on this bill` });
    p.paid = r2((p.paid || 0) + amount);
    await split.save();
    const out = present(split.toObject());
    res.json({ success: true, message: out.settled ? "Everything settled 🎉" : "Payment recorded", data: out });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

exports.remove = async (req, res) => {
  try {
    const doc = await Split.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    if (!doc) return res.status(404).json({ success: false, message: "Split not found" });
    if (doc.expenseId && mongoose.isValidObjectId(doc.expenseId)) await Expense.deleteOne({ _id: doc.expenseId, userId: req.user._id });
    res.json({ success: true, message: "Split deleted" });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

exports._present = present;
exports._check = check;
