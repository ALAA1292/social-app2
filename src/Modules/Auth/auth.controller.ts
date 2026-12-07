import { Router } from "express";
import type { Request, Response } from "express";
import type { IAuth } from "../../Common/Types/interfaces.types.js";
import authService from "./auth.service.js";
import HttpAppError from "../../Common/Utils/Errors/app.error.js";
import { authenticate } from "../../middleware/authentication.middleware.js";
import { decodeRefreshToken } from "../../middleware/decodeRefreshToken.middleware.js";

const authController = Router();

authController.get("/health", (req: Request, res: Response) => {
    const result = authService.healthCheck(req, res);
    res.json(result);
});


//signup
authController.post("/signup", async (req: Request, res: Response): Promise<void> => {
    const result = await authService.signup(req.body);
    res.status(201).json({ message: "User created successfully", data: result });
});

//signin
authController.post("/signin", async (req: Request, res: Response): Promise<void> => {
    const result = await authService.signin(req.body);
    res.json(result);
});

//refresh token (refreshtoken header: Bearer <token>)
authController.post("/refresh-token", async (req: Request, res: Response): Promise<void> => {
    const { refreshtoken } = req.headers;
    const [prefix, token] = typeof refreshtoken === "string" ? refreshtoken.split(" ") : [];
    if (prefix !== "Bearer" || !token) {
        throw new HttpAppError(
            "invalid refreshtoken header format",
            401,
            {},
            "INVAID_REFRESHTOKEN_HEADER"
        );
    }
    const result = await authService.refreshToken(token);
    res.json(result);
});

//google
authController.post("/google/register", async (req: Request, res: Response): Promise<void> => {
    const result = await authService.googleRegister(req.body.idToken);
    res.json(result);
});

authController.post("/google/login", async (req: Request, res: Response): Promise<void> => {
    const result = await authService.googleLogin(req.body.idToken);
    res.json(result);
});

//logout
authController.post("/logout", authenticate, decodeRefreshToken, async (req: IAuth, res: Response): Promise<void> => {
    const result = await authService.logout(req.accessTokenData, req.refreshTokenData);
    res.json({ message: "Logged out successfully", data: result });
});

//email verification
authController.post("/confirm-email", async (req: Request, res: Response): Promise<void> => {
    const { email, otp } = req.body;
    await authService.confirmEmail(email, otp);
    res.json({ message: "Email confirmed successfully" });
});

authController.post("/resend-verification-email", async (req: Request, res: Response): Promise<void> => {
    await authService.resendVerificationEmail(req.body.email);
    res.json({ message: "Verification code sent" });
});

//2 step verification
authController.post("/two-step/request", authenticate, async (req: IAuth, res: Response): Promise<void> => {
    await authService.requestEnableTwoStep(String(req.authUser._id));
    res.json({ message: "Verification code sent" });
});

authController.post("/two-step/confirm", authenticate, async (req: IAuth, res: Response): Promise<void> => {
    await authService.confirmEnableTwoStep(String(req.authUser._id), req.body.otp);
    res.json({ message: "2-step verification enabled" });
});

authController.post("/two-step/login", async (req: Request, res: Response): Promise<void> => {
    const { email, otp } = req.body;
    const result = await authService.confirmLogin(email, otp);
    res.json(result);
});

//password reset
authController.post("/forgot-password", async (req: Request, res: Response): Promise<void> => {
    await authService.forgotPassword(req.body.email);
    res.json({ message: "If the email exists, a reset code was sent" });
});

authController.post("/reset-password", async (req: Request, res: Response): Promise<void> => {
    const { email, otp, newPassword } = req.body;
    await authService.resetPassword(email, otp, newPassword);
    res.json({ message: "Password reset successfully" });
});


export default authController;
