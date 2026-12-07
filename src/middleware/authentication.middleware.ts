import type { NextFunction, Request, Response } from "express";
import { TokenTypeEnum } from "../Common/Types/enum.js";
import HttpAppError from "../Common/Utils/Errors/app.error.js";
import TokenService from "../Common/Services/token.service.js";

const tokenService = new TokenService();



export const authenticate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const { authorization } = req.headers

    if (!authorization) {
        throw new HttpAppError(
            "authorization header is missing",
            401,
            {},
            "MISSING_AUTHORIZATION_HEADER"
        );
    }
    const [prefix, token] = authorization.split(' ')
    if (prefix != 'Bearer' || !token) {
        throw new HttpAppError(
            "invalid authorization header format",
            401,
            {},
            "INVAID_AUTHORIZATION_HEADER"
        );
    }

    const { user, TokenData } = await tokenService.decodeToken({ token, tokenType: TokenTypeEnum.ACCESS_TOKEN })
    req.authUser = user
    req.accessTokenData = TokenData

    next()
}
