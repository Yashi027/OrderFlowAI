import mongoose from "mongoose";
const schema = new mongoose.Schema({
    provider: {
        type: String,
        enum: ["google_sheets", "whatsapp"],
        required: true,
    },
    eventType: String,
    externalId: String,
    orderId: String,
    status: {
        type: String,
        enum: ["pending", "success", "failed", "duplicate"],
        default: "pending",
    },
    attempts: { type: Number, default: 0 },
    lastError: String,
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
});
schema.index(
    {
        provider: 1,
        externalId: 1
    },
    {
        unique: true,
        partialFilterExpression: { externalId: { $type: "string" } },
    },
);
schema.index({ orderId: 1, provider: 1 });
export default mongoose.model("IntegrationEvent", schema);
