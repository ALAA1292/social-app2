import express from "express";
import type { Request, Response } from "express";
import UserRepository from "../../DB/Repositories/user.repository.js";
import fileService from "../../Common/Services/file.service.js";
import mongoose from "mongoose";
import type { UpdateQuery } from "mongoose";
import HttpAppError from "../../Common/Utils/Errors/app.error.js";
import { BadRequestException, ConflictException, ForbiddenException } from "../../Common/Utils/Errors/exceptions.error.js";
import FollowRepository, { toObjectId } from "../../DB/Repositories/follow.repository.js";
import SecuirityService from "../../Common/Services/secuirty.service.js";
import { FollowStatusEnum, ProvidersEnum } from "../../Common/Types/enum.js";
import type { IUser } from "../../Common/Types/interfaces.types.js";
import type { ChangePasswordBody, UpdateProfileBody } from "./user.dto.js";
import NotificationService from "../../Common/Services/notification.service.js";

const PUBLIC_FIELDS = "firstName lastName profilePicture bio isPrivate";

class UserService {
  // User service implementation
 private userRepo = new UserRepository();
  private followRepo = new FollowRepository();
  private securityService = new SecuirityService();
   private notificationService = new NotificationService();

  healthCheck(req: express.Request, res: express.Response) {
    res.json({ message: "User service is healthy" });
  } 



  async uploadProfilePicture(req: Request, res: Response) {
    const user = req.authUser;
    const userId = String(user._id);
    const oldKey = user.profilePicture;

    const key = await fileService.uploadFile(req.file, `users/${userId}/profile`);

    try {
      await this.userRepo.updateDocumentById(userId, { profilePicture: key });
    } catch (error) {
      await fileService.deleteFile(key).catch(() => {});   // no orphan file
      throw error;
    }

    if (oldKey) await fileService.deleteFile(oldKey).catch(() => {});

    const { url } = await fileService.getFileUrl(key);
    return res.status(200).json({ message: "Profile picture uploaded", data: { key, url } });
  }

  async getProfilePicture(req: Request, res: Response) {
    const key = req.authUser.profilePicture;
    if (!key) throw new HttpAppError("no profile picture", 404, {}, "PROFILE_PICTURE_NOT_FOUND");

    const { url } = await fileService.getFileUrl(key);
    return res.status(200).json({ data: { key, url } });
  }

  async deleteProfilePicture(req: Request, res: Response) {
    const userId = String(req.authUser._id);
    const key = req.authUser.profilePicture;
    if (!key) throw new HttpAppError("no profile picture", 404, {}, "PROFILE_PICTURE_NOT_FOUND");

    await fileService.deleteFile(key);
    await this.userRepo.updateDocumentById(userId, { $unset: { profilePicture: 1 } });
    return res.status(200).json({ message: "Profile picture deleted" });
  }

  // ------------------------------------------------------------ profile

  async getMyProfile(user: IUser) {
    const [followers, following] = await Promise.all([
      this.followRepo.countFollowers(String(user._id)),
      this.followRepo.countFollowing(String(user._id)),
    ]);
    const { password: _password, googleSub: _googleSub, phoneNumber, ...rest } = user.toObject();
    return {
      ...rest,
      ...(phoneNumber && { phoneNumber: this.securityService.decrypt(phoneNumber) }),
      profilePictureUrl: await this.safeUrl(user.profilePicture),
      followersCount: followers,
      followingCount: following,
    };
  }

  async getProfileById(viewer: IUser, targetId: string) {
    const target = await this.findVisibleUser(targetId);
    const viewerId = String(viewer._id);

    if (viewerId === targetId) return this.getMyProfile(viewer);

    const relation = await this.followRepo.findRelation(viewerId, targetId);
    const followStatus = relation?.status ?? null;
    const canView = !target.isPrivate || followStatus === FollowStatusEnum.ACCEPTED;

    const [followersCount, followingCount] = await Promise.all([
      this.followRepo.countFollowers(targetId),
      this.followRepo.countFollowing(targetId),
    ]);

    // private + not an accepted follower => basic card only
    return {
      _id: target._id,
      firstName: target.firstName,
      lastName: target.lastName,
      isPrivate: target.isPrivate,
      profilePictureUrl: await this.safeUrl(target.profilePicture),
      followersCount,
      followingCount,
      followStatus,
      ...(canView && { bio: target.bio, gender: target.gender, age: target.age }),
    };
  }

  async updateProfile(userId: string, body: UpdateProfileBody) {
    const { firstName, lastName, age, gender, phone, bio } = body;
    const update: UpdateQuery<IUser> = {};
    if (firstName !== undefined) update.firstName = firstName;
    if (lastName !== undefined) update.lastName = lastName;
    if (age !== undefined) update.age = age;
    if (gender !== undefined) update.gender = gender;
    if (bio !== undefined) update.bio = bio;
    if (phone !== undefined) update.phoneNumber = this.securityService.encrypt(phone);

    if (Object.keys(update).length === 0) {
      throw new BadRequestException("no valid fields to update", null, "NO_FIELDS_TO_UPDATE");
    }

    try {
      const updated = await this.userRepo.updateDocumentById(userId, update, { new: true, runValidators: true });
      if (!updated) throw new BadRequestException("user not found", null, "USER_NOT_FOUND");
      return this.getMyProfile(updated);
    } catch (error) {
      if (error instanceof mongoose.Error.ValidationError) {
        throw new BadRequestException("validation failed", error.errors, "VALIDATION_ERROR");
      }
      throw error;
    }
  }

  // ------------------------------------------------------------ follow / unfollow

  async follow(userId: string, targetId: string) {
    if (userId === targetId) {
      throw new BadRequestException("you cannot follow yourself", null, "CANNOT_FOLLOW_SELF");
    }
    const target = await this.findVisibleUser(targetId);

    const existing = await this.followRepo.findRelation(userId, targetId);
    if (existing) {
      throw new ConflictException(
        existing.status === FollowStatusEnum.PENDING ? "follow request already sent" : "you already follow this user",
        { status: existing.status },
        "FOLLOW_CONFLICT"
      );
    }

    // public account => followed right away, private account => waits for approval
    const status = target.isPrivate ? FollowStatusEnum.PENDING : FollowStatusEnum.ACCEPTED;
    await this.followRepo.createNewDocument({
      followerId: toObjectId(userId),
      followingId: toObjectId(targetId),
      status,
    });
    return { status };
  }

  // also cancels a pending request
  async unfollow(userId: string, targetId: string) {
    const deleted = await this.followRepo.findOneAndDeleteRelation(userId, targetId);
    if (!deleted) throw new BadRequestException("you are not following this user", null, "NOT_FOLLOWING");
    return true;
  }

  async getFollowRequests(userId: string) {
    return this.followRepo
      .findAllDocument({ followingId: userId, status: FollowStatusEnum.PENDING }, { sort: { createdAt: -1 } })
      .populate("followerId", PUBLIC_FIELDS);
  }

  async acceptFollowRequest(userId: string, followerId: string) {
    const request = await this.followRepo.findOneAndUpdateDocument(
      { followerId, followingId: userId, status: FollowStatusEnum.PENDING },
      { status: FollowStatusEnum.ACCEPTED },
      { new: true }
    );
    if (!request) throw new BadRequestException("follow request not found", null, "REQUEST_NOT_FOUND");
    return true;
  }

  async rejectFollowRequest(userId: string, followerId: string) {
    const request = await this.followRepo.findOneAndDeleteRelation(followerId, userId, FollowStatusEnum.PENDING);
    if (!request) throw new BadRequestException("follow request not found", null, "REQUEST_NOT_FOUND");
    return true;
  }

  async getFollowers(userId: string) {
    return this.followRepo
      .findAllDocument({ followingId: userId, status: FollowStatusEnum.ACCEPTED }, { sort: { createdAt: -1 } })
      .populate("followerId", PUBLIC_FIELDS);
  }

  async getFollowing(userId: string) {
    return this.followRepo
      .findAllDocument({ followerId: userId, status: FollowStatusEnum.ACCEPTED }, { sort: { createdAt: -1 } })
      .populate("followingId", PUBLIC_FIELDS);
  }

  // ------------------------------------------------------------ search & suggestions

  async searchUsers(userId: string, q: string, page: number, limit: number) {
    const term = q.trim();
    if (term.length < 2) {
      throw new BadRequestException("search text must be at least 2 characters", null, "SEARCH_TOO_SHORT");
    }
    page = Math.max(1, page);
    limit = Math.min(Math.max(1, limit), 20);

    // names are stored lowercase; every word must match the first or the last name
    const words = term.toLowerCase().split(/\s+/).slice(0, 3);
    const wordFilters = words.map((word) => {
      const regex = new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
      return { $or: [{ firstName: regex }, { lastName: regex }] };
    });

    const users = await this.userRepo.findAllDocument(
      { isEmailVerified: true, _id: { $ne: userId }, $and: wordFilters },
      { select: PUBLIC_FIELDS, sort: { firstName: 1, _id: 1 }, skip: (page - 1) * limit, limit }
    );
    return { page, limit, results: users };
  }

  async getSuggestions(userId: string, limit = 10) {
    limit = Math.min(Math.max(1, limit), 20);

    const mine = await this.followRepo.findAllDocument({ followerId: userId }, { select: "followingId" });
    const followingIds = mine.map((f) => f.followingId);
    const excluded = [toObjectId(userId), ...followingIds];   // me + everyone I follow / requested

    const mutual = followingIds.length
      ? await this.followRepo.suggestFriendsOfFriends(followingIds, excluded, limit)
      : [];
    const mutualIds = mutual.map((m) => m._id);

    const users = await this.userRepo.findAllDocument(
      { _id: { $in: mutualIds }, isEmailVerified: true },
      { select: PUBLIC_FIELDS }
    );
    const mutualCount = new Map(mutual.map((m) => [String(m._id), m.mutuals]));
    const result = users
      .map((u) => ({ user: u, mutualFollowers: mutualCount.get(String(u._id)) ?? 0 }))
      .sort((a, b) => b.mutualFollowers - a.mutualFollowers);

    // not enough mutual suggestions => fill with the newest verified users
    if (result.length < limit) {
      const fill = await this.userRepo.findAllDocument(
        { _id: { $nin: [...excluded, ...mutualIds] }, isEmailVerified: true },
        { select: PUBLIC_FIELDS, sort: { createdAt: -1 }, limit: limit - result.length }
      );
      result.push(...fill.map((u) => ({ user: u, mutualFollowers: 0 })));
    }
    return result;
  }

  // ------------------------------------------------------------ account settings & privacy

  getSettings(user: IUser) {
    return {
      isPrivate: user.isPrivate,
      isTwoStepEnabled: user.isTwoStepEnabled,
      isEmailVerified: user.isEmailVerified,
      provider: user.provider,
    };
  }

  async updatePrivacy(userId: string, isPrivate: unknown) {
    if (typeof isPrivate !== "boolean") {
      throw new BadRequestException("isPrivate must be true or false", null, "INVALID_PRIVACY_VALUE");
    }
    await this.userRepo.updateDocumentById(userId, { isPrivate });
    // going public means nobody needs approval anymore
    if (!isPrivate) await this.followRepo.acceptAllPending(userId);
    return { isPrivate };
  }

  async changePassword(user: IUser, body: ChangePasswordBody) {
    const { oldPassword, newPassword } = body;
    if (!oldPassword || !newPassword) {
      throw new BadRequestException("oldPassword and newPassword are required", null, "MISSING_FIELDS");
    }
    if (user.provider !== ProvidersEnum.SYSTEM) {
      throw new ForbiddenException("google accounts have no password to change", null, "GOOGLE_ACCOUNT");
    }
    if (!(await this.securityService.compareTwoHashes(user.password, oldPassword))) {
      throw new BadRequestException("wrong old password", null, "WRONG_PASSWORD");
    }
    if (oldPassword === newPassword) {
      throw new BadRequestException("new password must be different", null, "SAME_PASSWORD");
    }
    await this.userRepo.updateDocumentById(String(user._id), { password: await this.securityService.hash(newPassword) });
    return true;
  }

  // ------------------------------------------------------------ helpers

  private async findVisibleUser(id: string) {
    if (!mongoose.isValidObjectId(id)) {
      throw new BadRequestException("invalid user id", null, "INVALID_USER_ID");
    }
    const user = await this.userRepo.findOneDocument({ _id: id, isEmailVerified: true });
    if (!user) throw new HttpAppError("user not found", 404, {}, "USER_NOT_FOUND");
    return user;
  }

  // signed url, or undefined when there is no picture / S3 is not configured
  private async safeUrl(key?: string) {
    if (!key) return undefined;
    return (await fileService.getFileUrl(key).catch(() => null))?.url;
  }
  //notification
 async saveFcmToken(fcmToken: string, _id: mongoose.Types.ObjectId) {
  return this.userRepo.updateDocumentById(_id, { fcmToken }, { new: true });
}
async sendNotification(fcmToken: string, title: string, body: string) {
    return await this.notificationService.sendToDevice({ token: fcmToken, data: { title, body } })
}
}








export default new UserService;