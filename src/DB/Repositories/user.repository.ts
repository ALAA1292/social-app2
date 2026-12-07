
import type { IUser } from "../../Common/Types/interfaces.types.js";
import User from "../models/user.medel.js";
import BaseRepository from "./base.repository.js";

export default class UserRepository extends BaseRepository<IUser> {
  constructor() {
    super(User);
  }

  findUserByEmail(email: string) {
    return this.findOneDocument({ email });
  }
}