import mongoose, { type Types } from "mongoose";
import { FollowStatusEnum } from "../../Common/Types/enum.js";
import type { IFollow } from "../../Common/Types/interfaces.types.js";
import Follow from "../models/follow.model.js";
import BaseRepository from "./base.repository.js";

export default class FollowRepository extends BaseRepository<IFollow> {
  constructor() {
    super(Follow);
  }

  findRelation(followerId: string | Types.ObjectId, followingId: string | Types.ObjectId) {
    return this.findOneDocument({ followerId, followingId });
  }

  findOneAndDeleteRelation(
    followerId: string | Types.ObjectId,
    followingId: string | Types.ObjectId,
    status?: FollowStatusEnum
  ) {
    return this.model.findOneAndDelete({ followerId, followingId, ...(status && { status }) });
  }

  countFollowers(userId: string | Types.ObjectId) {
    return this.model.countDocuments({ followingId: userId, status: FollowStatusEnum.ACCEPTED });
  }

  countFollowing(userId: string | Types.ObjectId) {
    return this.model.countDocuments({ followerId: userId, status: FollowStatusEnum.ACCEPTED });
  }

  // used when an account becomes public: every waiting request is accepted
  acceptAllPending(userId: string | Types.ObjectId) {
    return this.model.updateMany(
      { followingId: userId, status: FollowStatusEnum.PENDING },
      { status: FollowStatusEnum.ACCEPTED }
    );
  }

  // "people followed by the people I follow", ranked by how many of them follow the person
  suggestFriendsOfFriends(followingIds: Types.ObjectId[], excludedIds: Types.ObjectId[], limit: number) {
    return this.model.aggregate<{ _id: Types.ObjectId; mutuals: number }>([
      {
        $match: {
          followerId: { $in: followingIds },
          followingId: { $nin: excludedIds },
          status: FollowStatusEnum.ACCEPTED,
        },
      },
      { $group: { _id: "$followingId", mutuals: { $sum: 1 } } },
      { $sort: { mutuals: -1 } },
      { $limit: limit },
    ]);
  }
}

export const toObjectId = (id: string | Types.ObjectId) => new mongoose.Types.ObjectId(String(id));
