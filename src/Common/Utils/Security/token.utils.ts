import jwt from "jsonwebtoken";


import type { IDecodeTokenPayload, IGenerateTokenPayload, ISignaturePayload, ISignatures, IVerifyResponse, IVerifyTokenPayload } from "../../Types/interfaces.types.js";
import envConfig from "../../../config/env.config.js";
import { RoleEnum, TokenTypeEnum } from "../../Types/enum.js";
import { BadRequestException, UnauthorizedException } from "../Errors/exceptions.error.js";
import RedisService from "../../Services/redis.service.js";
import UserRepository from "../../../DB/Repositories/user.repository.js";


const jwtConfig = envConfig.jwt;

class TokenService {


  private userRepo = new UserRepository();
  private redisService = new RedisService();




  generateToken = ({ payload, secret, options }: IGenerateTokenPayload): string => {
    return jwt.sign(payload, secret, options);
  };

  verifyToken = ({ token, secret, options }: IVerifyTokenPayload): IVerifyResponse => {
    return jwt.verify(token, secret, options) as IVerifyResponse;
  };



  detectRoleSecrets = (role: string): ISignatures => {
    let signatures;

    if (role === RoleEnum.USER) {
      signatures = jwtConfig.user;
    } else if (role === RoleEnum.ADMIN) {
      signatures = jwtConfig.admin;
    } else {
      throw new BadRequestException("Invalid role in token", null, "INVALID_ROLE");
    }

    // envConfig uses snake_case names, ISignatures uses camelCase -> map them
    return {
      accessTokenSecret: signatures.access_token_secret,
      refreshTokenSecret: signatures.refresh_token_secret,
      accessTokenExpiresIn: signatures.access_token_expires_in,
      refreshTokenExpiresIn: signatures.refresh_token_expires_in,
    };

  }
  getSignatureByRoleAndType = ({ role, tokenType }: ISignaturePayload) => {
    const roleSignatures = this.detectRoleSecrets(role);
    if (!roleSignatures) {
      throw new BadRequestException("Invalid role in token", null, "INVALID_ROLE");
    }

    switch (tokenType) {
      case TokenTypeEnum.ACCESS_TOKEN:
        return roleSignatures.accessTokenSecret;
      case TokenTypeEnum.REFRESH_TOKEN:
        return roleSignatures.refreshTokenSecret;
      default:
        throw new BadRequestException("Invalid token type", null, "INVALID_TOKEN_TYPE");
    }
  };

  decodeToken = async ({ token, tokenType }: IDecodeTokenPayload) => {
    const data = jwt.decode(token);
    const role = (data as { role: string })?.role;
    if (!role) {
      throw new BadRequestException("role is missing in token", null, "ROLE_MISSING");
    }

    const signature = this.getSignatureByRoleAndType({ role, tokenType });
    if (!signature) {
      throw new Error(`Missing token secret for role "${role}" and type "${tokenType}"`);
    }

    const decodedData = this.verifyToken({ token, secret: signature });

    const isTokenBlacklisted = await this.redisService.get(`bl_${tokenType}_${decodedData.jti}`);
    if (isTokenBlacklisted) {
      throw new UnauthorizedException(
        "Token is revoked try logging in again",
        null,
        "TOKEN_BLACKLISTED"
      );
    }

    const user = await this.userRepo.findDocumentById({ _id: decodedData._id, projection: { password: 0 } })
    if (!user) {
      throw new BadRequestException("User not found", null, "UNAUTHORIZED");
    }

    return { user, TokenData: decodedData };
  };

}


export default TokenService;