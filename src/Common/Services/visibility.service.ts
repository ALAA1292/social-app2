import { FollowStatusEnum } from "../Types/enum.js";
import type { IViewerAccess } from "../Types/interfaces.types.js";
import FollowRepository from "../../DB/Repositories/follow.repository.js";
import PostRepository from "../../DB/Repositories/post.repository.js";
import UserRepository from "../../DB/Repositories/user.repository.js";

// works out what a viewer may see, using the follow system
class VisibilityService {
  private followRepo = new FollowRepository();
  private userRepo = new UserRepository();
  private postRepo = new PostRepository();

  async forViewer(viewerId: string): Promise<IViewerAccess> {
    // accounts I follow (request accepted)
    const rows = await this.followRepo.findAllDocument(
      { followerId: viewerId, status: FollowStatusEnum.ACCEPTED },
      { select: "followingId" }
    );
    const followingIds = rows.map((row) => row.followingId);

    // private accounts I do not follow: none of their posts may reach me
    const hidden = await this.userRepo.findAllDocument(
      { isPrivate: true, _id: { $nin: [viewerId, ...followingIds] } },
      { select: "_id" }
    );

    return { viewerId, followingIds, hiddenAuthorIds: hidden.map((user) => user._id) };
  }

  // the post (without populate) only if the viewer may see it
  async findVisiblePost(viewerId: string, postId: string) {
    return this.postRepo.findVisiblePostLight(await this.forViewer(viewerId), postId);
  }
}

export default new VisibilityService();
