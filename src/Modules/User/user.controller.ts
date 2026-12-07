import { Router } from "express";
import type { Request, Response } from "express";
import userService from "./user.service.js";
import { authenticate } from "../../middleware/authentication.middleware.js";
import { multerUpload } from "../../middleware/multer.middleware.js";
import type { IAuth } from "../../Common/Types/interfaces.types.js";
import { responseFormatter } from "../../middleware/response-formatter.middleware.js";

const userController = Router();
const me = (req: IAuth) => String(req.authUser._id);
const param = (req: Request, name: string) => String(req.params[name]);
const num = (value: unknown, fallback: number) => (Number.isFinite(Number(value)) && value ? Number(value) : fallback);

userController.get("/health", (req: Request, res: Response) => {
  res.json(userService.healthCheck(req, res));
});

// ---- profile picture
userController.post("/profile-picture", authenticate, multerUpload.single("file"),
  (req: IAuth, res: Response) => userService.uploadProfilePicture(req, res));

userController.get("/profile-picture", authenticate,
  (req: IAuth, res: Response) => userService.getProfilePicture(req, res));

userController.delete("/profile-picture", authenticate,
  (req: IAuth, res: Response) => userService.deleteProfilePicture(req, res));

// ---- profile retrieval & updates
userController.get("/profile", authenticate, async (req: IAuth, res: Response) => {
  res.json({ data: await userService.getMyProfile(req.authUser) });
});

userController.patch("/profile", authenticate, async (req: IAuth, res: Response) => {
  res.json({ message: "Profile updated", data: await userService.updateProfile(me(req), req.body) });
});

// ---- search & suggestions
userController.get("/search", authenticate, async (req: IAuth, res: Response) => {
  const { q, page, limit } = req.query;
  res.json({ data: await userService.searchUsers(me(req), String(q ?? ""), num(page, 1), num(limit, 10)) });
});

userController.get("/suggestions", authenticate, async (req: IAuth, res: Response) => {
  res.json({ data: await userService.getSuggestions(me(req), num(req.query.limit, 10)) });
});

// ---- account settings & privacy
userController.get("/settings", authenticate, (req: IAuth, res: Response) => {
  res.json({ data: userService.getSettings(req.authUser) });
});

userController.patch("/settings/privacy", authenticate, async (req: IAuth, res: Response) => {
  res.json({ message: "Privacy updated", data: await userService.updatePrivacy(me(req), req.body.isPrivate) });
});

userController.patch("/settings/password", authenticate, async (req: IAuth, res: Response) => {
  await userService.changePassword(req.authUser, req.body);
  res.json({ message: "Password changed successfully" });
});

// ---- follow system (own lists + requests)
userController.get("/followers", authenticate, async (req: IAuth, res: Response) => {
  res.json({ data: await userService.getFollowers(me(req)) });
});

userController.get("/following", authenticate, async (req: IAuth, res: Response) => {
  res.json({ data: await userService.getFollowing(me(req)) });
});

userController.get("/follow-requests", authenticate, async (req: IAuth, res: Response) => {
  res.json({ data: await userService.getFollowRequests(me(req)) });
});

userController.patch("/follow-requests/:followerId/accept", authenticate, async (req: IAuth, res: Response) => {
  await userService.acceptFollowRequest(me(req), param(req, "followerId"));
  res.json({ message: "Follow request accepted" });
});

userController.delete("/follow-requests/:followerId", authenticate, async (req: IAuth, res: Response) => {
  await userService.rejectFollowRequest(me(req), param(req, "followerId"));
  res.json({ message: "Follow request rejected" });
});

userController.post("/:id/follow", authenticate, async (req: IAuth, res: Response) => {
  const result = await userService.follow(me(req), param(req, "id"));
  res.status(201).json({ message: result.status === "pending" ? "Follow request sent" : "Followed", data: result });
});

userController.delete("/:id/follow", authenticate, async (req: IAuth, res: Response) => {
  await userService.unfollow(me(req), param(req, "id"));
  res.json({ message: "Unfollowed" });
});

// keep last: "/:id" would swallow the fixed paths above
userController.get("/:id", authenticate, async (req: IAuth, res: Response) => {
  res.json({ data: await userService.getProfileById(req.authUser, param(req, "id")) });
});




///notification

userController.post('/save-token', authenticate, responseFormatter(
    async (req: IAuth, res: Response) => {
        const { fcmToken } = req.body
        const { _id } = req.authUser
        const result = await userService.saveFcmToken(fcmToken, _id)
        return { message: 'FCM Token saved Successfully' }
    }
  ))


  userController.post('/send-notification', authenticate, responseFormatter(
    async (req: IAuth, res: Response) => {
        const { fcmToken } = req.authUser
        const { title, body } = req.body
        const result = await userService.sendNotification(fcmToken as string, title, body)
        return { message: 'Notification sent Successfully' }
    }
))






export default userController;
