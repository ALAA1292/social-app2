import mongoose from "mongoose";
import { OnModelEnum } from "../../Common/Types/enum.js";
import type { IComment } from "../../Common/Types/interfaces.types.js";

const commentSchema = new mongoose.Schema<IComment>(
  {
    content: { type: String, trim: true, maxlength: 2000 },
    attachments: { type: [String], default: [] },
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    // post id (a comment) or comment id (a reply), the model is chosen by onModel
    refId: { type: mongoose.Schema.Types.ObjectId, required: true, refPath: "onModel", index: true },
    onModel: { type: String, enum: OnModelEnum, required: true },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

// replies of the comment
commentSchema.virtual("replies", {
  ref: "Comment",
  localField: "_id",
  foreignField: "refId",
  match: { onModel: OnModelEnum.COMMENT },
});

const Comment = mongoose.model<IComment>("Comment", commentSchema);
export default Comment;
