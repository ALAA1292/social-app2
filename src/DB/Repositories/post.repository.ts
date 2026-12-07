import type { QueryFilter as FilterQuery, PopulateOptions, Types } from "mongoose";
import { PrivacyEnum } from "../../Common/Types/enum.js";
import type { IPost, IViewerAccess } from "../../Common/Types/interfaces.types.js";
import Post from "../models/post.model.js";
import BaseRepository from "./base.repository.js";

const person = { path: "authorId", select: "firstName lastName profilePicture" };

// author + tags + comments (newest first) with their replies (oldest first)
const populatePost: PopulateOptions[] = [
  person,
  { path: "tags", select: "firstName lastName" },
  {
    path: "comments",
    options: { sort: { createdAt: -1 } },
    populate: [person, { path: "replies", options: { sort: { createdAt: 1 } }, populate: person }],
  },
];

export default class PostRepository extends BaseRepository<IPost> {
  constructor() {
    super(Post);
  }

  // my posts, public posts (except private accounts I do not follow),
  // private posts of people I follow, and private posts I am tagged in
  visibleTo({ viewerId, followingIds, hiddenAuthorIds }: IViewerAccess): FilterQuery<IPost> {
    return {
      $or: [
        { authorId: viewerId },
        { privacy: PrivacyEnum.PUBLIC, authorId: { $nin: hiddenAuthorIds } },
        { privacy: PrivacyEnum.PRIVATE, authorId: { $in: followingIds } },
        { privacy: PrivacyEnum.PRIVATE, tags: viewerId },
      ],
    };
  }

  findPosts(filters: FilterQuery<IPost>, page: number, limit: number) {
    return this.model
      .find(filters)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate(populatePost);
  }

  findVisiblePost(access: IViewerAccess, postId: string | Types.ObjectId) {
    return this.model.findOne({ $and: [{ _id: postId }, this.visibleTo(access)] }).populate(populatePost);
  }

  // same check without populate (used when only the post itself is needed)
  findVisiblePostLight(access: IViewerAccess, postId: string | Types.ObjectId) {
    return this.model.findOne({ $and: [{ _id: postId }, this.visibleTo(access)] });
  }
}
