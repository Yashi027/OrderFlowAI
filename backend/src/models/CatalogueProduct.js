import mongoose from "mongoose";
const schema = new mongoose.Schema(
  {
    sku: { type: String, trim: true },
    company: { type: String, required: true },
    brand: { type: String, required: true },
    productName: { type: String, required: true },
    aliases: [String],
    orderUnit: String,
    packSize: String,
    mrp: Number,
    tradePrice: Number,
    active: { type: Boolean, default: true },
    verified: { type: Boolean, default: false },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    verifiedAt: Date,
    sourceNote: String,
  },
  { timestamps: true },
);
schema.index({ productName: 1, company: 1 });
schema.index({ sku: 1 }, { unique: true, sparse: true });
export default mongoose.model("CatalogueProduct", schema);
