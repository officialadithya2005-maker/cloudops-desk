import mongoose from "mongoose";

const serviceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      minlength: 2,
      maxlength: 120,
      unique: true,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },
    status: {
      type: String,
      enum: ["Operational", "Degraded", "Maintenance"],
      default: "Operational",
      required: true,
    },
  },
  { timestamps: true },
);

export const Service = mongoose.models.Service || mongoose.model("Service", serviceSchema);
