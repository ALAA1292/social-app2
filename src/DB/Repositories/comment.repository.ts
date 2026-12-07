import type { PopulateOptions, Types } from "mongoose";
import { OnModelEnum } from "../../Common/Types/enum.js";
import type { IComment } from "../../Common/Types/interfaces.types.js";
import Comment from "../models/comment.model.js";
import BaseRepository from "./base.repository.js";

const person = { path: "authorId", select: "firstName lastName profilePicture" };

const populateComment: PopulateOptions[] = [
  person,
  { path: "replies", options: { sort: { createdAt: 1 } }, populate: person },
];

export default class CommentRepository extends BaseRepository<IComment> {
  constructor() {
    super(Comment);
  }

  findPostComments(postId: string | Types.ObjectId, page: number, limit: number) {
    return this.model
      .find({ refId: postId, onModel: OnModelEnum.POST })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate(populateComment);
  }

  findCommentWithReplies(commentId: string | Types.ObjectId) {
    return this.model.findById(commentId).populate(populateComment);
  }
}
