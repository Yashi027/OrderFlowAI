import mongoose from "mongoose";
const itemSchema = new mongoose.Schema(
  {
    productName: { type: String, required: true },
    company: String,
    brand: String,
    quantity: { type: Number, min: 0 },
    unit: String,
    confidence: { type: Number, min: 0, max: 1 },
    catalogueMatch: { type: Boolean, default: false },
  },
  { _id: false },
);
const schema = new mongoose.Schema({
  customerId: { type: String, default: "DEMO-RETAILER" },
  customerName: { type: String, default: "Demo retailer" },
  sourceMessage: { type: String, required: true },
  externalMessageId: { type: String, unique: true, sparse: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  items: [itemSchema],
  status: {
    type: String,
    enum: ["pending_review", "approved", "dispatched", "cancelled"],
    default: "pending_review",
  },
  confidence: { type: Number, default: 0 },
  needsReview: { type: Boolean, default: true },
  flags: [String],
  extractionLatencyMs: Number,
  sourceType: {
    type: String,
    enum: ["synthetic_demo", "pilot_real_anonymised", "whatsapp_live"],
    default: "synthetic_demo",
  },
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  approvedAt: Date,
  dispatchedAt: Date,
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});
schema.index({ status: 1, createdAt: -1 });
schema.index({ customerId: 1, createdAt: -1 });
export default mongoose.model("Order", schema);
