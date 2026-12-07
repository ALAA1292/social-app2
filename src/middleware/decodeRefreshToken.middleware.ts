import type { NextFunction, Request, Response } from "express";
import { TokenTypeEnum } from "../Common/Types/enum.js";
import HttpAppError from "../Common/Utils/Errors/app.error.js";
import TokenService from "../Common/Services/token.service.js";

const tokenService = new TokenService();



export const decodeRefreshToken = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const { refreshtoken } = req.headers

    if (!refreshtoken || Array.isArray(refreshtoken)) {
        throw new HttpAppError(
            "refreshtoken header is missing",
            401,
            {},
            "MISSING_REFRESHTOKEN_HEADER"
        );
    }
    const [prefix, token] = refreshtoken.split(' ')
    if (prefix != 'Bearer' || !token) {
        throw new HttpAppError(
            "invalid refreshtoken header format",
            401,
            {},
            "INVAID_REFRESHTOKEN_HEADER"
        );
    }

    const { TokenData } = await tokenService.decodeToken({ token, tokenType: TokenTypeEnum.REFRESH_TOKEN })
    req.refreshTokenData = TokenData

    next()
}
