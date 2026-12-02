const mongoose = require("mongoose");
// things you add by hand: gold, fixed deposits, stocks, property... (assets) or credit card dues (liabilities)
const schema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true, index: true },
    kind: { type: String, enum: ["asset", "liability"], required: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, trim: true, default: "Other" },
    value: { type: Number, required: true, min: 0 },
    note: { type: String, trim: true, default: "" },
  },
  { timestamps: true }
);
module.exports = mongoose.models.NetWorthItem || mongoose.model("NetWorthItem", schema);
