import mongoose from "mongoose";
import fileService from "../../Common/Services/file.service.js";
import visibilityService from "../../Common/Services/visibility.service.js";
import HttpAppError from "../../Common/Utils/Errors/app.error.js";
import { BadRequestException, ForbiddenException } from "../../Common/Utils/Errors/exceptions.error.js";
import { OnModelEnum } from "../../Common/Types/enum.js";
import type { IComment, IUser } from "../../Common/Types/interfaces.types.js";
import { assertId, getPagination } from "../../Common/Utils/request.utils.js";
import { withSignedUrls } from "../../Common/Utils/signed-urls.utils.js";
import CommentRepository from "../../DB/Repositories/comment.repository.js";
import PostRepository from "../../DB/Repositories/post.repository.js";
import type { CommentBody } from "./comment.dto.js";

export const MAX_COMMENT_ATTACHMENTS = 3;

class CommentService {
  private commentRepo = new CommentRepository();
  private postRepo = new PostRepository();

  // ------------------------------------------------------------ create

  // the post must be visible to the user and must allow comments
  async createComment(user: IUser, postId: string, body: CommentBody, files: Express.Multer.File[]) {
    try {
      assertId(postId, "post id");
      await this.getCommentablePost(String(user._id), postId);
      return await this.create(user, postId, OnModelEnum.POST, body, files);
    } catch (error) {
      await fileService.removeTempFiles(files);
      throw error;
    }
  }

  // a reply is a comment on a comment (top-level comments only)
  async replyToComment(user: IUser, commentId: string, body: CommentBody, files: Express.Multer.File[]) {
    try {
      const parent = await this.getCommentOrFail(commentId);
      if (parent.onModel !== OnModelEnum.POST) {
        throw new BadRequestException("you can only reply to a comment, not to a reply", null, "REPLY_TO_REPLY");
      }
      await this.getCommentablePost(String(user._id), String(parent.refId));
      return await this.create(user, commentId, OnModelEnum.COMMENT, body, files);
    } catch (error) {
      await fileService.removeTempFiles(files);
      throw error;
    }
  }

  // ------------------------------------------------------------ update / delete

  // comment owner only
  async updateComment(userId: string, commentId: string, body: CommentBody) {
    const comment = await this.getCommentOrFail(commentId);
    if (String(comment.authorId) !== userId) {
      throw new ForbiddenException("only the comment owner can edit it", null, "NOT_COMMENT_OWNER");
    }

    const content = (body.content ?? "").trim();
    if (!content && !comment.attachments.length) {
      throw new BadRequestException("content is required", null, "COMMENT_EMPTY");
    }

    comment.content = content;
    await comment.save();
    return withSignedUrls(comment.toObject());
  }

  // comment owner OR post owner. A comment takes its replies with it.
  async deleteComment(userId: string, commentId: string) {
    const comment = await this.getCommentOrFail(commentId);

    const post = await this.postRepo.findDocumentById({ _id: await this.resolvePostId(comment) });
    const isCommentOwner = String(comment.authorId) === userId;
    const isPostOwner = !!post && String(post.authorId) === userId;
    if (!isCommentOwner && !isPostOwner) {
      throw new ForbiddenException("only the comment owner or the post owner can delete it", null, "NOT_ALLOWED");
    }

    const replies =
      comment.onModel === OnModelEnum.POST
        ? await this.commentRepo.findAllDocument(
            { refId: commentId, onModel: OnModelEnum.COMMENT },
            { select: "attachments" }
          )
        : [];

    await this.commentRepo.deleteManyDocuments({ _id: { $in: [comment._id, ...replies.map((reply) => reply._id)] } });

    const keys = [...comment.attachments, ...replies.flatMap((reply) => reply.attachments)];
    if (keys.length) await fileService.deleteFiles(keys).catch((error) => console.error("S3 cleanup failed:", error));
  }

  // ------------------------------------------------------------ read

  async getPostComments(userId: string, postId: string, page: number, limit: number) {
    assertId(postId, "post id");
    const post = await visibilityService.findVisiblePost(userId, postId);
    if (!post) throw new HttpAppError("post not found", 404, {}, "POST_NOT_FOUND");

    const pagination = getPagination(page, limit);
    const comments = await this.commentRepo.findPostComments(postId, pagination.page, pagination.limit);
    return { ...pagination, results: await withSignedUrls(comments.map((comment) => comment.toObject())) };
  }

  async getComment(userId: string, commentId: string) {
    assertId(commentId, "comment id");
    const comment = await this.commentRepo.findCommentWithReplies(commentId);
    if (!comment) throw new HttpAppError("comment not found", 404, {}, "COMMENT_NOT_FOUND");

    // the user must be allowed to see the post of this comment
    const post = await visibilityService.findVisiblePost(userId, await this.resolvePostId(comment));
    if (!post) throw new HttpAppError("comment not found", 404, {}, "COMMENT_NOT_FOUND");

    return withSignedUrls(comment.toObject());
  }

  // ------------------------------------------------------------ helpers

  // shared by "comment" and "reply": refId is the post id or the comment id
  private async create(user: IUser, refId: string, onModel: OnModelEnum, body: CommentBody, files: Express.Multer.File[]) {
    const content = (body.content ?? "").trim();
    if (!content && !files.length) {
      throw new BadRequestException("a comment needs content or an attachment", null, "COMMENT_EMPTY");
    }
    if (files.length > MAX_COMMENT_ATTACHMENTS) {
      throw new BadRequestException(`at most ${MAX_COMMENT_ATTACHMENTS} attachments`, null, "TOO_MANY_FILES");
    }

    const commentId = new mongoose.Types.ObjectId();
    const attachments = await fileService.uploadFiles(files, `users/${user._id}/comments/${commentId}`);

    try {
      const comment = await this.commentRepo.createNewDocument({
        _id: commentId,
        ...(content && { content }),
        attachments,
        authorId: user._id,
        refId: new mongoose.Types.ObjectId(refId),
        onModel,
      });
      return await withSignedUrls(comment.toObject());
    } catch (error) {
      if (attachments.length) await fileService.deleteFiles(attachments).catch(() => {});
      throw error;
    }
  }

  private async getCommentOrFail(commentId: string) {
    assertId(commentId, "comment id");
    const comment = await this.commentRepo.findDocumentById({ _id: commentId });
    if (!comment) throw new HttpAppError("comment not found", 404, {}, "COMMENT_NOT_FOUND");
    return comment;
  }

  private async getCommentablePost(userId: string, postId: string) {
    const post = await visibilityService.findVisiblePost(userId, postId);
    if (!post) throw new HttpAppError("post not found", 404, {}, "POST_NOT_FOUND");
    if (!post.allowComments) {
      throw new ForbiddenException("comments are disabled for this post", null, "COMMENTS_DISABLED");
    }
    return post;
  }

  // the post of a comment, or of a reply (through its parent comment)
  private async resolvePostId(comment: IComment): Promise<string> {
    if (comment.onModel === OnModelEnum.POST) return String(comment.refId);

    const parent = await this.commentRepo.findDocumentById({ _id: comment.refId });
    if (!parent) throw new HttpAppError("comment not found", 404, {}, "COMMENT_NOT_FOUND");
    return String(parent.refId);
  }
}

export default new CommentService();
