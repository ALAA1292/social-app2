    import jwt, { type JwtPayload, type Secret, type SignOptions } from "jsonwebtoken";
import envConfig from "../../config/env.config.js";
import UserRepository from "../../DB/Repositories/user.repository.js";
import RedisService from "./redis.service.js";
import type { IGenerateTokenPayload,IVerifyTokenPayload,IVerifyResponse,IDecodeTokenPayload,ISignatures, ISignaturePayload } from "../Types/interfaces.types.js";
import { RoleEnum, TokenTypeEnum } from "../Types/enum.js";
import { BadRequestException, UnauthorizedException } from "../Utils/Errors/exceptions.error.js";


    const jwtConfig = envConfig.jwt;

class   TokenService {

    
    private userRepo = new UserRepository();
    private radisService = new RedisService();

    

    
 generateToken = ({ payload = {}, secret = '', options = {} }: IGenerateTokenPayload): string => {
      return jwt.sign(payload, secret, options);
    };
    
  verifyToken = ({ token, secret, options }: IVerifyTokenPayload): IVerifyResponse => {
  return jwt.verify(token, secret, options) as IVerifyResponse;
};
    
    
    
detectRoleSecrets = (role: string): ISignatures => {
  const map: Record<string, typeof jwtConfig.user> = {
    [RoleEnum.USER]: jwtConfig.user,
    [RoleEnum.ADMIN]: jwtConfig.admin,
  };

  const signatures = map[role?.trim()];
  if (!signatures) {
    throw new BadRequestException(`Invalid role in token: ${role}`, null, "INVALID_ROLE");
  }

  // envConfig uses snake_case names, ISignatures uses camelCase -> map them
  return {
    accessTokenSecret: signatures.access_token_secret,
    refreshTokenSecret: signatures.refresh_token_secret,
    accessTokenExpiresIn: signatures.access_token_expires_in,
    refreshTokenExpiresIn: signatures.refresh_token_expires_in,
  };
};


 getSignatureByRoleAndType = ({role,tokenType}: ISignaturePayload) => {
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
    
 decodeToken = async ({token, tokenType}: IDecodeTokenPayload) => {
      const data = jwt.decode(token);
      const role = (data as {role: string})?.role;
      if (!role) {
        throw new BadRequestException("role is missing in token", null, "ROLE_MISSING");
      }
    
      const signature: string = this.getSignatureByRoleAndType({ role, tokenType }) as string;
    
      const decodedData = this.verifyToken({ token, secret: signature });
    
      const isTokenBlacklisted = await this.radisService.get(`bl_${tokenType}_${decodedData.jti}`);
      if (isTokenBlacklisted) {
        throw new UnauthorizedException(
          "Token is revoked try logging in again",
          null,
          "TOKEN_BLACKLISTED"
        );
      }
    
const user = await this.userRepo.findDocumentById({
  _id: decodedData._id,
  projection: { password: 0 }
});      if (!user) {
        throw new BadRequestException("User not found", null, "UNAUTHORIZED");
      }
    
      return {user ,TokenData: decodedData };
    };

}


export default TokenService;