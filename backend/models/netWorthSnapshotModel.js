const mongoose = require("mongoose");
// one row per user per month, updated whenever the Net Worth page is opened
const schema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
    month: { type: String, required: true }, // YYYY-MM
    assets: { type: Number, default: 0 },
    liabilities: { type: Number, default: 0 },
    netWorth: { type: Number, default: 0 },
  },
  { timestamps: true }
);
schema.index({ userId: 1, month: 1 }, { unique: true });
module.exports = mongoose.models.NetWorthSnapshot || mongoose.model("NetWorthSnapshot", schema);
