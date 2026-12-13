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
  },
  { timestamps: true },
);

export const Service = mongoose.models.Service || mongoose.model("Service", serviceSchema);
