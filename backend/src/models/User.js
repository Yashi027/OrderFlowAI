import mongoose from "mongoose";
const schema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: { 
        type: String, 
        required: true, 
        select: false 
    },
    role: {
      type: String,
      enum: ["admin", "reviewer", "operator"],
      default: "operator",
    },
    active: { type: Boolean, default: true },
    tokenVersion: { type: Number, default: 0 }
  },
  { timestamps: true },
);
schema.index({ email: 1 }, { unique: true });
export default mongoose.model("User", schema);
