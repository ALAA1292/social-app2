import { Router } from "express";
import type { Request, Response } from "express";
import type { IAuth } from "../../Common/Types/interfaces.types.js";
import commentService, { MAX_COMMENT_ATTACHMENTS } from "./comment.service.js";
import { authenticate } from "../../middleware/authentication.middleware.js";
import { multerUpload } from "../../middleware/multer.middleware.js";

const commentController = Router();
const me = (req: IAuth) => String(req.authUser._id);
const param = (req: Request, name: string) => String(req.params[name]);
const files = (req: Request) => (Array.isArray(req.files) ? req.files : []);

// (add comment and get post comments are in post.controller: /post/:postId/comments)

commentController.get("/:commentId", authenticate, async (req: IAuth, res: Response): Promise<void> => {
  res.json({ data: await commentService.getComment(me(req), param(req, "commentId")) });
});

commentController.patch("/:commentId", authenticate, async (req: IAuth, res: Response): Promise<void> => {
  const data = await commentService.updateComment(me(req), param(req, "commentId"), req.body ?? {});
  res.json({ message: "Comment updated", data });
});

commentController.delete("/:commentId", authenticate, async (req: IAuth, res: Response): Promise<void> => {
  await commentService.deleteComment(me(req), param(req, "commentId"));
  res.json({ message: "Comment deleted" });
});

// reply on a comment
commentController.post("/:commentId/replies", authenticate, multerUpload.array("attachments", MAX_COMMENT_ATTACHMENTS), async (req: IAuth, res: Response): Promise<void> => {
  const data = await commentService.replyToComment(req.authUser, param(req, "commentId"), req.body ?? {}, files(req));
  res.status(201).json({ message: "Reply added", data });
});

export default commentController;
