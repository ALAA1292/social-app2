import mongoose from "mongoose";
import { FollowStatusEnum } from "../../Common/Types/enum.js";
import type { IFollow } from "../../Common/Types/interfaces.types.js";

const followSchema = new mongoose.Schema<IFollow>(
  {
    followerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    followingId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    status: { type: String, enum: FollowStatusEnum, default: FollowStatusEnum.PENDING },
  },
  { timestamps: true }
);

// one relation per pair, and fast lookups from both sides
followSchema.index({ followerId: 1, followingId: 1 }, { name: "idx_follow_pair_unique", unique: true });
followSchema.index({ followingId: 1, status: 1 }, { name: "idx_follow_following_status" });

const Follow = mongoose.model<IFollow>("Follow", followSchema);
export default Follow;
