import mongoose from "mongoose";
const schema = new mongoose.Schema({
  provider: String,
  model: String,
  operation: String,
  inputTokens: { type: Number, default: 0 },
  outputTokens: { type: Number, default: 0 },
  totalTokens: { type: Number, default: 0 },
  estimatedCostUsd: { type: Number, default: 0 },
  latencyMs: Number,
  success: { type: Boolean, default: true },
  errorType: String,
  createdAt: { type: Date, default: Date.now },
});
schema.index({ createdAt: -1 });
schema.index({ model: 1, createdAt: -1 });
export default mongoose.model("AIUsage", schema);
