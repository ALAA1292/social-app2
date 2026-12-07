import mongoose from "mongoose";
import fileService from "../../Common/Services/file.service.js";
import visibilityService from "../../Common/Services/visibility.service.js";
import { eventEmitter } from "../../Common/Services/email.service.js";
import HttpAppError from "../../Common/Utils/Errors/app.error.js";
import { BadRequestException, ConflictException, ForbiddenException } from "../../Common/Utils/Errors/exceptions.error.js";
import { OnModelEnum, PrivacyEnum, ReportReasonEnum } from "../../Common/Types/enum.js";
import type { IUser } from "../../Common/Types/interfaces.types.js";
import { assertId, escapeHtml, getPagination, toBoolean, toEnum, toStringList } from "../../Common/Utils/request.utils.js";
import { withSignedUrls } from "../../Common/Utils/signed-urls.utils.js";
import CommentRepository from "../../DB/Repositories/comment.repository.js";
import PostRepository from "../../DB/Repositories/post.repository.js";
import ReportRepository from "../../DB/Repositories/report.repository.js";
import UserRepository from "../../DB/Repositories/user.repository.js";
import type { PostBody, ReportBody } from "./post.dto.js";

export const MAX_POST_MEDIA = 5;

class PostService {
  private postRepo = new PostRepository();
  private commentRepo = new CommentRepository();
  private userRepo = new UserRepository();
  private reportRepo = new ReportRepository();

  // ------------------------------------------------------------ create / update / delete

  async createPost(author: IUser, body: PostBody, files: Express.Multer.File[]) {
    const authorId = String(author._id);

    try {
      const content = (body.content ?? "").trim();
      if (!content && !files.length) {
        throw new BadRequestException("a post needs content or media", null, "POST_EMPTY");
      }
      const privacy = toEnum(PrivacyEnum, body.privacy, PrivacyEnum.PUBLIC, "privacy");
      const allowComments = toBoolean(body.allowComments, true);
      const taggedUsers = await this.findTaggedUsers(toStringList(body.tags), authorId);

      const postId = new mongoose.Types.ObjectId();
      const media = await fileService.uploadFiles(files, `users/${authorId}/posts/${postId}`);

      let post;
      try {
        post = await this.postRepo.createNewDocument({
          _id: postId,
          ...(content && { content }),
          authorId: author._id,
          privacy,
          media,
          allowComments,
          tags: taggedUsers.map((user) => user._id),
        });
      } catch (error) {
        if (media.length) await fileService.deleteFiles(media).catch(() => {});   // no orphan files
        throw error;
      }

      this.emailTaggedUsers(author, String(postId), taggedUsers);
      return withSignedUrls(post.toObject());
    } catch (error) {
      await fileService.removeTempFiles(files);
      throw error;
    }
  }

  // owner only. tags = the full new list (only newly tagged users get an email),
  // removeMedia = keys to remove, new files are added
  async updatePost(author: IUser, postId: string, body: PostBody, files: Express.Multer.File[]) {
    const authorId = String(author._id);

    try {
      const post = await this.getOwnedPost(authorId, postId);

      if (body.content !== undefined) post.content = body.content.trim();
      if (body.privacy !== undefined) post.privacy = toEnum(PrivacyEnum, body.privacy, post.privacy, "privacy");
      if (body.allowComments !== undefined) post.allowComments = toBoolean(body.allowComments, post.allowComments);

      let newlyTagged: IUser[] = [];
      if (body.tags !== undefined) {
        const users = await this.findTaggedUsers(toStringList(body.tags), authorId);
        const oldTags = post.tags.map(String);
        newlyTagged = users.filter((user) => !oldTags.includes(String(user._id)));
        post.tags = users.map((user) => user._id);
      }

      const remove = toStringList(body.removeMedia);
      const unknownKeys = remove.filter((key) => !post.media.includes(key));
      if (unknownKeys.length) {
        throw new BadRequestException("some media keys do not belong to this post", { unknownKeys }, "INVALID_MEDIA_KEY");
      }
      const remaining = post.media.filter((key) => !remove.includes(key));
      if (remaining.length + files.length > MAX_POST_MEDIA) {
        throw new BadRequestException(`a post can have at most ${MAX_POST_MEDIA} media files`, null, "TOO_MANY_FILES");
      }
      if (!post.content && !remaining.length && !files.length) {
        throw new BadRequestException("a post needs content or media", null, "POST_EMPTY");
      }

      const uploaded = await fileService.uploadFiles(files, `users/${authorId}/posts/${postId}`);
      post.media = [...remaining, ...uploaded];

      try {
        await post.save();
      } catch (error) {
        if (uploaded.length) await fileService.deleteFiles(uploaded).catch(() => {});
        throw error;
      }

      if (remove.length) await fileService.deleteFiles(remove).catch(() => {});
      this.emailTaggedUsers(author, postId, newlyTagged);

      return this.getPost(authorId, postId);
    } catch (error) {
      await fileService.removeTempFiles(files);
      throw error;
    }
  }

  // owner only: also removes the comments, the replies and every file
  async deletePost(userId: string, postId: string) {
    const post = await this.getOwnedPost(userId, postId);

    const comments = await this.commentRepo.findAllDocument(
      { refId: postId, onModel: OnModelEnum.POST },
      { select: "attachments" }
    );
    const commentIds = comments.map((comment) => comment._id);
    const replies = commentIds.length
      ? await this.commentRepo.findAllDocument(
          { refId: { $in: commentIds }, onModel: OnModelEnum.COMMENT },
          { select: "attachments" }
        )
      : [];

    await this.commentRepo.deleteManyDocuments({ _id: { $in: [...commentIds, ...replies.map((reply) => reply._id)] } });
    await this.postRepo.findByIdAndDeleteDocument(postId);

    const keys = [...post.media, ...comments.flatMap((c) => c.attachments), ...replies.flatMap((r) => r.attachments)];
    if (keys.length) await fileService.deleteFiles(keys).catch((error) => console.error("S3 cleanup failed:", error));
  }

  // ------------------------------------------------------------ read

  // home page: every post I may see, except the ones I hid
  async getHomePosts(userId: string, page: number, limit: number) {
    const access = await visibilityService.forViewer(userId);
    return this.list({ $and: [this.postRepo.visibleTo(access), { hiddenBy: { $ne: userId } }] }, page, limit);
  }

  getMyPosts(userId: string, page: number, limit: number) {
    return this.list({ authorId: userId }, page, limit);
  }

  // someone else's profile: only what I may see
  async getUserPosts(viewerId: string, targetId: string, page: number, limit: number) {
    assertId(targetId, "user id");
    const target = await this.userRepo.findDocumentById({ _id: targetId, projection: "_id" });
    if (!target) throw new HttpAppError("user not found", 404, {}, "USER_NOT_FOUND");

    const access = await visibilityService.forViewer(viewerId);
    return this.list({ $and: [{ authorId: targetId }, this.postRepo.visibleTo(access)] }, page, limit);
  }

  async getPost(userId: string, postId: string) {
    assertId(postId, "post id");
    const access = await visibilityService.forViewer(userId);
    const post = await this.postRepo.findVisiblePost(access, postId);
    if (!post) throw new HttpAppError("post not found", 404, {}, "POST_NOT_FOUND");
    return withSignedUrls(post.toObject());
  }

  // ------------------------------------------------------------ hide / report (optional)

  async setHidden(userId: string, postId: string, hidden: boolean) {
    assertId(postId, "post id");
    const post = await visibilityService.findVisiblePost(userId, postId);
    if (!post) throw new HttpAppError("post not found", 404, {}, "POST_NOT_FOUND");

    await this.postRepo.findOneAndUpdateDocument(
      { _id: postId },
      hidden ? { $addToSet: { hiddenBy: userId } } : { $pull: { hiddenBy: userId } }
    );
  }

  async reportPost(userId: string, postId: string, body: ReportBody) {
    assertId(postId, "post id");
    const post = await visibilityService.findVisiblePost(userId, postId);
    if (!post) throw new HttpAppError("post not found", 404, {}, "POST_NOT_FOUND");
    if (String(post.authorId) === userId) {
      throw new BadRequestException("you cannot report your own post", null, "CANNOT_REPORT_OWN_POST");
    }

    const reason = toEnum(ReportReasonEnum, body.reason, ReportReasonEnum.OTHER, "reason");
    const details = (body.details ?? "").trim();

    try {
      await this.reportRepo.createNewDocument({
        postId: post._id,
        reporterId: new mongoose.Types.ObjectId(userId),
        reason,
        ...(details && { details }),
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw new ConflictException("you already reported this post", null, "ALREADY_REPORTED");
      }
      throw error;
    }
  }

  // ------------------------------------------------------------ helpers

  private async list(filters: object, page: number, limit: number) {
    const pagination = getPagination(page, limit);
    const posts = await this.postRepo.findPosts(filters, pagination.page, pagination.limit);
    return {
      ...pagination,
      results: await withSignedUrls(posts.map((post) => post.toObject())),
    };
  }

  private async getOwnedPost(userId: string, postId: string) {
    assertId(postId, "post id");
    const post = await this.postRepo.findDocumentById({ _id: postId });
    if (!post) throw new HttpAppError("post not found", 404, {}, "POST_NOT_FOUND");
    if (String(post.authorId) !== userId) {
      throw new ForbiddenException("only the post owner can do this", null, "NOT_POST_OWNER");
    }
    return post;
  }

  // every tagged user must exist and be verified (you cannot tag yourself)
  private async findTaggedUsers(tagIds: string[], authorId: string) {
    const ids = tagIds.filter((id) => id !== authorId).map((id) => assertId(id, "tag id"));
    if (!ids.length) return [];

    const users = await this.userRepo.findAllDocument(
      { _id: { $in: ids }, isEmailVerified: true },
      { select: "email firstName" }
    );
    if (users.length !== ids.length) {
      throw new BadRequestException("one or more tagged users do not exist", null, "TAGGED_USER_NOT_FOUND");
    }
    return users;
  }

  // tagged users get an email (not a push notification)
  private emailTaggedUsers(author: IUser, postId: string, users: IUser[]) {
    for (const user of users) {
      eventEmitter.emit("sendMailEvent", {
        to: user.email,
        subject: `${author.firstName} tagged you in a post`,
        message: `<p>Hi ${escapeHtml(user.firstName)},</p>
                  <p><b>${escapeHtml(author.firstName)}</b> tagged you in a post.</p>
                  <p>Post id: ${postId}</p>`,
      });
    }
  }
}

export default new PostService();
