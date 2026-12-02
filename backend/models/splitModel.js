const mongoose = require("mongoose");
const participantSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    share: { type: Number, required: true, min: 0 },
    paid: { type: Number, default: 0, min: 0 }, // how much this person has already paid back to whoever paid the bill
  },
  { _id: false }
);
const schema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true, index: true },
    description: { type: String, required: true, trim: true },
    total: { type: Number, required: true, min: 0.01 },
    date: { type: Date, required: true },
    paidBy: { type: String, required: true, trim: true }, // "You" or a participant's name
    participants: { type: [participantSchema], default: [] },
    expenseId: { type: mongoose.Schema.Types.ObjectId, ref: "Expense", default: null }, // the expense created for your own share
  },
  { timestamps: true }
);
module.exports = mongoose.models.Split || mongoose.model("Split", schema);
