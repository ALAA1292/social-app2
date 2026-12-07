import mongoose from "mongoose";
import { ReportReasonEnum } from "../../Common/Types/enum.js";
import type { IReport } from "../../Common/Types/interfaces.types.js";

const reportSchema = new mongoose.Schema<IReport>(
  {
    postId: { type: mongoose.Schema.Types.ObjectId, ref: "Post", required: true },
    reporterId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    reason: { type: String, enum: ReportReasonEnum, required: true },
    details: { type: String, trim: true, maxlength: 500 },
  },
  { timestamps: true }
);

// one report per user per post
reportSchema.index({ postId: 1, reporterId: 1 }, { name: "idx_report_pair_unique", unique: true });

const Report = mongoose.model<IReport>("Report", reportSchema);
export default Report;
