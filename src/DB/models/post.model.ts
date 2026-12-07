import mongoose from "mongoose";
import { OnModelEnum, PrivacyEnum } from "../../Common/Types/enum.js";
import type { IPost } from "../../Common/Types/interfaces.types.js";

const postSchema = new mongoose.Schema<IPost>(
  {
    content: { type: String, trim: true, maxlength: 5000 },
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    privacy: { type: String, enum: PrivacyEnum, default: PrivacyEnum.PUBLIC },
    media: { type: [String], default: [] },
    allowComments: { type: Boolean, default: true },
    tags: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    hiddenBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

// comments of the post (virtual populate: nothing is stored on the post)
postSchema.virtual("comments", {
  ref: "Comment",
  localField: "_id",
  foreignField: "refId",
  match: { onModel: OnModelEnum.POST },
});

const Post = mongoose.model<IPost>("Post", postSchema);
export default Post;
