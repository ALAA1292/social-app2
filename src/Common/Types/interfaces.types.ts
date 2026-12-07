import type { JwtPayload, PrivateKey, PublicKey, Secret, SignOptions, VerifyOptions } from "jsonwebtoken";
import {FollowStatusEnum, GenderEnum, ProvidersEnum, RoleEnum, TokenTypeEnum } from './enum.js';
import type { OnModelEnum, PrivacyEnum, ReportReasonEnum } from "./enum.js";
import type { Document, HydratedDocument, Types } from "mongoose";
import type { Request } from "express";

export interface IGenerateTokenPayload {

 payload: string | Buffer | object;
 secret: Secret | PrivateKey;
 options?: SignOptions;
}


export interface IVerifyTokenPayload {
  token: string;
  secret: Secret | PublicKey;
  options?: VerifyOptions;
}


// export type IVerifyResponse = string | JwtPayload | Jwt;


export interface IVerifyResponse extends JwtPayload {
  _id: string;
  email: string;
  role: RoleEnum;
}



export interface IDecodeTokenPayload {
  token: string;
  tokenType: TokenTypeEnum;
}


export interface ISignaturePayload {
  role: string;
  tokenType: TokenTypeEnum;
}

export interface ISignatures{
    accessTokenSecret: string | undefined;
    refreshTokenSecret: string | undefined;
    accessTokenExpiresIn: string | undefined;
    refreshTokenExpiresIn: string | undefined;
}

export interface IUser extends Document {
  firstName: string;
  lastName?: string;
  fullName?: string;
  email: string;
  password: string;
  gender: GenderEnum;
  age?: number;
  profilePicture?: string;
  coverPictures?: [string];
  phoneNumber?: string;
  role: RoleEnum;
  googleSub?: string;
  provider: ProvidersEnum;
  isEmailVerified: boolean;
  isTwoStepEnabled: boolean;
  bio?: string;
  isPrivate: boolean;
  fcmToken?: String
}

declare global {
  namespace Express {
    interface Request {
      authUser: IUser;
      accessTokenData: IVerifyResponse;
      refreshTokenData: IVerifyResponse;
      validate?: any;
    }
  }
}

export interface IAuth extends Request {
    authUser: IUser
    accessTokenData: IVerifyResponse
}




export interface IFollow extends Document {
  followerId: Types.ObjectId;
  followingId: Types.ObjectId;
  status: FollowStatusEnum;
}
export type UserDocument = HydratedDocument<IUser>;

export interface ISignUpBody {
  firstName: string;
  lastName?: string;
  email: string;
  password: string;
  gender: GenderEnum;
  age?: number;
  phoneNumber?: string;
  role?: RoleEnum;
}

export interface ISignInBody {
  email: string;
  password: string;
}

export interface ITokens {
  accessToken: string;
  refreshToken: string;
}

export interface ITwoStepRequired {
  twoStepRequired: true;
}

export type OtpPurpose = "email_verification" | "two_step_login" | "two_step_enable" | "reset_password";

export interface IPost extends Document {
  content?: string;
  authorId: Types.ObjectId;
  privacy: PrivacyEnum;
  media: string[];
  allowComments: boolean;
  tags: Types.ObjectId[];
  hiddenBy: Types.ObjectId[];
}

export interface IComment extends Document {
  content?: string;
  attachments: string[];
  authorId: Types.ObjectId;
  refId: Types.ObjectId;      // post id (comment) or comment id (reply)
  onModel: OnModelEnum;
}

export interface IReport extends Document {
  postId: Types.ObjectId;
  reporterId: Types.ObjectId;
  reason: ReportReasonEnum;
  details?: string;
}

// what a viewer is allowed to see (built by visibility.service.ts)
export interface IViewerAccess {
  viewerId: string;
  followingIds: Types.ObjectId[];      // accounts I follow (accepted)
  hiddenAuthorIds: Types.ObjectId[];   // private accounts I do not follow
}
