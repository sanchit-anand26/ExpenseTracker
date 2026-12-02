const mongoose = require("mongoose");
// A bill photo attached to one income/expense. The (already shrunk) image is stored right in MongoDB.
const schema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
    kind: { type: String, enum: ["income", "expense"], required: true },
    txId: { type: mongoose.Schema.Types.ObjectId, required: true },
    contentType: { type: String, required: true },
    data: { type: Buffer, required: true },
    size: { type: Number, required: true },
  },
  { timestamps: true }
);
schema.index({ userId: 1, kind: 1, txId: 1 }, { unique: true }); // one receipt per transaction
module.exports = mongoose.models.Receipt || mongoose.model("Receipt", schema);
