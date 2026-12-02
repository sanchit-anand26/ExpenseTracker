const mongoose = require("mongoose");
const Receipt = require("../models/receiptModel");
const Income = require("../models/incomeModel");
const Expense = require("../models/expenseModel");

const MAX_BYTES = 700 * 1024;     // the app shrinks photos to about 150-400 KB first
const MAX_PER_USER = 150;
const MODELS = { income: Income, expense: Expense };

// Accepts only a base64 data URL of a real jpeg/png/webp (checks the file's first bytes, not just the label)
function parseImage(dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(dataUrl || ""));
  if (!m) return { error: "Please choose a JPEG, PNG or WebP image" };
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > MAX_BYTES) return { error: `Image is too big (${Math.round(buf.length / 1024)} KB). Try a smaller photo.` };
  const sig = {
    "image/jpeg": buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
    "image/png": buf.length > 4 && buf[0] === 0x89 && buf.toString("ascii", 1, 4) === "PNG",
    "image/webp": buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP",
  }[m[1]];
  if (!sig) return { error: "That file isn't a valid image" };
  return { contentType: m[1], buffer: buf };
}

const target = async (req) => {
  const Model = MODELS[req.params.kind];
  if (!Model) return { status: 400, message: "Invalid type" };
  if (!mongoose.isValidObjectId(req.params.id)) return { status: 400, message: "Invalid id" };
  if (!(await Model.exists({ _id: req.params.id, userId: req.user._id }))) return { status: 404, message: "Transaction not found" };
  return { ok: true };
};

// which transactions of this kind have a receipt (so the list can show a paperclip)
exports.ids = async (req, res) => {
  try {
    if (!MODELS[req.query.kind]) return res.status(400).json({ success: false, message: "Invalid type" });
    const rows = await Receipt.find({ userId: req.user._id, kind: req.query.kind }).select("txId").lean();
    res.json({ success: true, data: rows.map((r) => String(r.txId)) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

exports.get = async (req, res) => {
  try {
    const t = await target(req);
    if (!t.ok) return res.status(t.status).json({ success: false, message: t.message });
    const r = await Receipt.findOne({ userId: req.user._id, kind: req.params.kind, txId: req.params.id });
    if (!r) return res.status(404).json({ success: false, message: "No receipt attached" });
    res.set("Content-Type", r.contentType);
    res.set("Cache-Control", "private, max-age=300");
    res.send(r.data);
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

exports.save = async (req, res) => {
  try {
    const t = await target(req);
    if (!t.ok) return res.status(t.status).json({ success: false, message: t.message });
    const img = parseImage(req.body.image);
    if (img.error) return res.status(400).json({ success: false, message: img.error });
    const filter = { userId: req.user._id, kind: req.params.kind, txId: req.params.id };
    if (!(await Receipt.exists(filter)) && (await Receipt.countDocuments({ userId: req.user._id })) >= MAX_PER_USER)
      return res.status(400).json({ success: false, message: `You can keep up to ${MAX_PER_USER} receipts. Delete some old ones first.` });
    await Receipt.findOneAndUpdate(filter, { $set: { contentType: img.contentType, data: img.buffer, size: img.buffer.length } }, { upsert: true, setDefaultsOnInsert: true });
    res.json({ success: true, message: "Receipt saved" });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

exports.remove = async (req, res) => {
  try {
    const t = await target(req);
    if (!t.ok) return res.status(t.status).json({ success: false, message: t.message });
    await Receipt.deleteOne({ userId: req.user._id, kind: req.params.kind, txId: req.params.id });
    res.json({ success: true, message: "Receipt removed" });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

exports._parseImage = parseImage;
