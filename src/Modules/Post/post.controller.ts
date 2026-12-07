import { Router } from "express";
import type { Request, Response } from "express";
import type { IAuth } from "../../Common/Types/interfaces.types.js";
import postService, { MAX_POST_MEDIA } from "./post.service.js";
import commentService, { MAX_COMMENT_ATTACHMENTS } from "../Comment/comment.service.js";
import { authenticate } from "../../middleware/authentication.middleware.js";
import { multerUpload } from "../../middleware/multer.middleware.js";

const postController = Router();
const me = (req: IAuth) => String(req.authUser._id);
const param = (req: Request, name: string) => String(req.params[name]);
const num = (value: unknown, fallback: number) => (Number.isFinite(Number(value)) && value ? Number(value) : fallback);
const files = (req: Request) => (Array.isArray(req.files) ? req.files : []);

const uploadMedia = multerUpload.array("media", MAX_POST_MEDIA);
const uploadAttachments = multerUpload.array("attachments", MAX_COMMENT_ATTACHMENTS);

// ---- posts
postController.post("/", authenticate, uploadMedia, async (req: IAuth, res: Response): Promise<void> => {
  const data = await postService.createPost(req.authUser, req.body ?? {}, files(req));
  res.status(201).json({ message: "Post created", data });
});

// home page: all posts I may see, with comments
postController.get("/", authenticate, async (req: IAuth, res: Response): Promise<void> => {
  res.json({ data: await postService.getHomePosts(me(req), num(req.query.page, 1), num(req.query.limit, 10)) });
});

postController.get("/me", authenticate, async (req: IAuth, res: Response): Promise<void> => {
  res.json({ data: await postService.getMyPosts(me(req), num(req.query.page, 1), num(req.query.limit, 10)) });
});

postController.get("/user/:userId", authenticate, async (req: IAuth, res: Response): Promise<void> => {
  const data = await postService.getUserPosts(me(req), param(req, "userId"), num(req.query.page, 1), num(req.query.limit, 10));
  res.json({ data });
});

// ---- comments of a post
postController.post("/:postId/comments", authenticate, uploadAttachments, async (req: IAuth, res: Response): Promise<void> => {
  const data = await commentService.createComment(req.authUser, param(req, "postId"), req.body ?? {}, files(req));
  res.status(201).json({ message: "Comment added", data });
});

postController.get("/:postId/comments", authenticate, async (req: IAuth, res: Response): Promise<void> => {
  const data = await commentService.getPostComments(me(req), param(req, "postId"), num(req.query.page, 1), num(req.query.limit, 10));
  res.json({ data });
});

// ---- hide / report (optional)
postController.patch("/:postId/hide", authenticate, async (req: IAuth, res: Response): Promise<void> => {
  await postService.setHidden(me(req), param(req, "postId"), true);
  res.json({ message: "Post hidden" });
});

postController.patch("/:postId/unhide", authenticate, async (req: IAuth, res: Response): Promise<void> => {
  await postService.setHidden(me(req), param(req, "postId"), false);
  res.json({ message: "Post visible again" });
});

postController.post("/:postId/report", authenticate, async (req: IAuth, res: Response): Promise<void> => {
  await postService.reportPost(me(req), param(req, "postId"), req.body ?? {});
  res.status(201).json({ message: "Post reported" });
});

// ---- single post (keep after the fixed paths above)
postController.get("/:postId", authenticate, async (req: IAuth, res: Response): Promise<void> => {
  res.json({ data: await postService.getPost(me(req), param(req, "postId")) });
});

postController.patch("/:postId", authenticate, uploadMedia, async (req: IAuth, res: Response): Promise<void> => {
  const data = await postService.updatePost(req.authUser, param(req, "postId"), req.body ?? {}, files(req));
  res.json({ message: "Post updated", data });
});

postController.delete("/:postId", authenticate, async (req: IAuth, res: Response): Promise<void> => {
  await postService.deletePost(me(req), param(req, "postId"));
  res.json({ message: "Post deleted" });
});

export default postController;
