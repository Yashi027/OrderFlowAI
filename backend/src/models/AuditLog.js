import mongoose from "mongoose";
const schema = new mongoose.Schema(
  {
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    actorEmail: String,
    action: { type: String, required: true },
    entityType: String,
    entityId: String,
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    requestId: String,
    ip: String,
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
schema.index({ createdAt: -1 });
schema.index({ entityType: 1, entityId: 1, createdAt: -1 });
export default mongoose.model("AuditLog", schema);
