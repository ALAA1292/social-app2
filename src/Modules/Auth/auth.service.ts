import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import type { SignOptions } from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import type { TokenPayload } from 'google-auth-library';
import { v4 as uuidv4 } from 'uuid';
import type { SignInBody, SignUpBody } from './auth.dto.js';
import envConfig from '../../config/env.config.js';
import UserRepository from '../../DB/Repositories/user.repository.js';
import HttpAppError from '../../Common/Utils/Errors/app.error.js';
import { BadRequestException, ConflictException } from '../../Common/Utils/Errors/exceptions.error.js';
import TokenService from '../../Common/Services/token.service.js';
import RedisService from '../../Common/Services/redis.service.js';
import SecuirityService from '../../Common/Services/secuirty.service.js';
import { eventEmitter } from '../../Common/Services/email.service.js';
import type { SendEmailOptions } from '../../Common/Services/email.service.js';
import { emailOTPExpiration, ProvidersEnum, RoleEnum, TokenTypeEnum } from '../../Common/Types/enum.js';
import type {
  IUser,
  ITokens,
  ITwoStepRequired,
  IVerifyResponse,
  OtpPurpose,
} from '../../Common/Types/interfaces.types.js';


class AuthService {
  private UserRepo = new UserRepository();
  private tokenService = new TokenService();
  private redisService = new RedisService();
  private securityService = new SecuirityService();

  healthCheck(req: Request, res: Response) {
    return ({ message: "Auth service is healthy" });
  }


  //creating new user
  async signup(body: SignUpBody) {
    const { firstName, lastName, email, password, gender, age, phone } = body;

    const existingUser = await this.UserRepo.findUserByEmail(email);
    if (existingUser) {
      throw new ConflictException(
        "User with this email already exists",
        { duplicatedEmail: email },
        "EMAIL_CONFLICT"
      );
    }

    const encryptedPhone = phone
      ? this.securityService.encrypt(phone)
      : undefined;

    //hashing password
    const hashedPassword = await this.securityService.hash(password);

    const user = await this.UserRepo.createNewDocument({
      firstName,
      lastName,
      email,
      password: hashedPassword,
      gender,
      ...(age !== undefined && { age }),
      ...(encryptedPhone !== undefined && { phoneNumber: encryptedPhone }),
    });

    //sending email to user
    await this.handleSendingVerificationEmail(email);

    const { password: _password, ...result } = user.toObject();
    return result;
  }


  //signin
  async signin(data: SignInBody): Promise<ITokens | ITwoStepRequired> {
    const { email, password } = data;
    const user = await this.UserRepo.findOneDocument({ email, provider: ProvidersEnum.SYSTEM });
    if (!user) {
      throw new HttpAppError(
        "wrong email or password",
        400,
        {},
        "INVALID_CREDENTIALS"
      );
    }
    if (!user.isEmailVerified) {
      throw new HttpAppError(
        " email is not verified",
        400,
        {},
        "EMAIL_NOT_VERIFIED"
      );
    }
    const banKey = `login_ban:${email}`; // Redis key that says "this email is banned right now"
    const failKey = `login_fail:${email}`;  // Redis key that counts the wrong passwords for this email


    //checking if account is banned
    const banTtl = await this.redisService.TTL(banKey);
    if (banTtl > 0) {
      throw new HttpAppError(
        `too many failed attempts, try again in ${Math.ceil(banTtl / 60)} minute(s)`,
        429,
        { retryAfterSeconds: banTtl },
        'ACCOUNT_TEMP_BANNED'
      );
    }

    const isPasswordCorrect = await this.securityService.compareTwoHashes(user.password, password);
    if (!isPasswordCorrect) {
      const fails = await this.redisService.incr(failKey);
      await this.redisService.expire(failKey, 300);
      if (fails >= 5) {
        await this.redisService.set({ key: banKey, value: 'true', options: { EX: 300 } });
        await this.redisService.del(failKey);
      }
      throw new HttpAppError(
        "wrong email or password",
        400,
        {},
        "INVALID_CREDENTIALS"
      );
    }
    await this.redisService.del(failKey);


    //2 step verification login
    if (user.isTwoStepEnabled) {
      await this.handleSendingVerificationEmail(email, 'two_step_login', 'Your login code');
      return { twoStepRequired: true };
    }
    return this.buildTokens(user);
  }


  //refresh token
  async refreshToken(userRefeshToken: string) {
    const { user } = await this.tokenService.decodeToken({ token: userRefeshToken, tokenType: TokenTypeEnum.REFRESH_TOKEN });
    const currentRole = user.role;
    const { accessSecret, accessExpiresIn } = this.getRoleJwtSettings(currentRole);

    const accessToken = this.tokenService.generateToken({
      payload: { _id: String(user._id), role: currentRole },
      secret: accessSecret,
      options: { expiresIn: accessExpiresIn },
    });
    return {
      message: 'Token refreshed successfully',
      accessToken,
    };
  }


  //google-register
  async googleRegister(idToken: string): Promise<ITokens> {
    const googleTokenPayload = await this.verifyIdToken(idToken);
    if (!googleTokenPayload || !googleTokenPayload.email_verified) {
      throw new BadRequestException('not verified email', null, 'NOT-VERIFIED-EMAIL');
    }
    const user = await this.UserRepo.findOneDocument({ googleSub: googleTokenPayload.sub, provider: ProvidersEnum.GOOGLE });
    const handleUser = await this.updateOrCreate(user, googleTokenPayload);
    if (!handleUser) {
      throw new BadRequestException('user not found', null, 'USER_NOT_FOUND');
    }
    return this.buildTokens(handleUser);
  }


  //google-login
  async googleLogin(idToken: string): Promise<ITokens> {
    const googleTokenPayload = await this.verifyIdToken(idToken);
    if (!googleTokenPayload || !googleTokenPayload.email_verified) {
      throw new BadRequestException("Google email is not verified", null, 'GOOGLE_EMAIL_NOT_VERIFIED');
    }

    const user = await this.UserRepo.findOneDocument({ googleSub: googleTokenPayload.sub, provider: ProvidersEnum.GOOGLE });

    if (!user) {
      throw new BadRequestException("User not found. Please register first.", null, 'USER_NOT_FOUND');
    }

    return this.buildTokens(user);
  }


  //logout
  async logout(accessTokenData: IVerifyResponse, refreshTokenData: IVerifyResponse) {
    const { exp: accessExpiration, jti: accessId } = accessTokenData;
    const { exp: refreshExpiration, jti: refreshId } = refreshTokenData;

    if (accessExpiration === undefined || accessId === undefined || refreshExpiration === undefined || refreshId === undefined) {
      throw new BadRequestException('token has no expiration or id', null, 'INVALID_TOKEN');
    }

    const accessTTL = this.redisService.calculateTTL(accessExpiration);
    const refreshTTL = this.redisService.calculateTTL(refreshExpiration);

    await Promise.all([
      this.redisService.set({ key: `bl_${TokenTypeEnum.ACCESS_TOKEN}_${accessId}`, value: "true", options: { EX: accessTTL } }),
      this.redisService.set({ key: `bl_${TokenTypeEnum.REFRESH_TOKEN}_${refreshId}`, value: "true", options: { EX: refreshTTL } }),
    ]);

    return { accessTTL, refreshTTL };
  }


  //confirm email
  async confirmEmail(mail: string, otp: string | number): Promise<boolean> {
    await this.verifyOtp('email_verification', mail, otp);
    await this.UserRepo.updateOneDocument({ email: mail }, { isEmailVerified: true });
    return true;
  }


  //Request the code when the user is already logged in
  async requestEnableTwoStep(userId: string): Promise<boolean> {
    // userId comes from the access token, not from the request body
    const user = await this.UserRepo.findOneDocument({ _id: userId });
    if (!user) throw new BadRequestException('user not found', null, 'USER_NOT_FOUND');

    // nothing to do if it's already on
    if (user.isTwoStepEnabled) {
      throw new BadRequestException('2-step verification is already enabled', null, 'TWO_STEP_ALREADY_ENABLED');
    }

    if (!user.isEmailVerified) {
      throw new BadRequestException('verify your email first', null, 'EMAIL_NOT_VERIFIED');
    }

    await this.handleSendingVerificationEmail(user.email, 'two_step_enable', 'Enable 2-step verification');
    return true;
  }


  //confirm the code and turn it on
  async confirmEnableTwoStep(userId: string, otp: string | number): Promise<boolean> {
    const user = await this.UserRepo.findOneDocument({ _id: userId });
    if (!user) throw new BadRequestException('user not found', null, 'USER_NOT_FOUND');

    await this.verifyOtp('two_step_enable', user.email, otp);

    await this.UserRepo.updateDocumentById(userId, { isTwoStepEnabled: true });
    return true;
  }


  //  check the code from the email, then give the tokens(login)
  async confirmLogin(email: string, otp: string | number): Promise<ITokens> {
    await this.verifyOtp('two_step_login', email, otp);

    const user = await this.UserRepo.findOneDocument({ email, provider: ProvidersEnum.SYSTEM });
    if (!user) throw new BadRequestException('user not found', null, 'USER_NOT_FOUND');

    return this.buildTokens(user);
  }


  //resending email
  // send a new verification code when the first one expired or got lost
  async resendVerificationEmail(email: string): Promise<boolean> {
    const cooldownKey = `resend_cooldown:email_verification:${email}`;

    const wait = await this.redisService.TTL(cooldownKey);
    if (wait > 0) {
      throw new HttpAppError(
        `wait ${wait} seconds before requesting another code`,
        429,
        { retryAfterSeconds: wait },
        'RESEND_COOLDOWN'
      );
    }

    //checking user existance
    const user = await this.UserRepo.findOneDocument({ email, provider: ProvidersEnum.SYSTEM });
    if (!user) throw new BadRequestException('user not found', null, 'USER_NOT_FOUND');

    // if the email is already verified
    if (user.isEmailVerified) {
      throw new BadRequestException('email is already verified', null, 'EMAIL_ALREADY_VERIFIED');
    }

    //sending code
    await this.handleSendingVerificationEmail(email);

    //  60 second wait after the code was sent
    await this.redisService.set({ key: cooldownKey, value: 'true', options: { EX: 60 } });
    return true;
  }


  //  password reset=> email a code to the user
  async forgotPassword(email: string): Promise<boolean> {
    const cooldownKey = `resend_cooldown:reset_password:${email}`;

    const wait = await this.redisService.TTL(cooldownKey);
    if (wait > 0) {
      throw new HttpAppError(
        `wait ${wait} seconds before requesting another code`,
        429,
        { retryAfterSeconds: wait },
        'RESEND_COOLDOWN'
      );
    }

    await this.redisService.set({ key: cooldownKey, value: 'true', options: { EX: 60 } });

    const user = await this.UserRepo.findOneDocument({ email, provider: ProvidersEnum.SYSTEM });

    if (user) {
      await this.handleSendingVerificationEmail(email, 'reset_password', 'Reset your password');
    }
    return true;
  }


  // step 2 of password reset: check the code and save the new password
  async resetPassword(email: string, otp: string | number, newPassword: string): Promise<boolean> {
    await this.verifyOtp('reset_password', email, otp);

    // find the user
    const user = await this.UserRepo.findOneDocument({ email, provider: ProvidersEnum.SYSTEM });
    if (!user) throw new BadRequestException('user not found', null, 'USER_NOT_FOUND');

    // hashing password
    const hashedPassword = await this.securityService.hash(newPassword);
    await this.UserRepo.updateDocumentById(user._id, { password: hashedPassword });

    await this.redisService.del(`login_fail:${email}`);
    await this.redisService.del(`login_ban:${email}`);
    return true;
  }


  // ------------------------------------------------------------ private helpers

  private async handleSendingVerificationEmail(
    email: string,
    purpose: OtpPurpose = 'email_verification',
    subject: string = 'Email Verification'
  ): Promise<void> {
    const otp = crypto.randomInt(10000, 100000).toString();
    const hashedOtp = await this.securityService.hash(otp);
    console.log(otp);

    const mail: SendEmailOptions = {
      to: email,
      subject,
      message: `<h2>Your OTP Code: ${otp}</h2><p>This code is valid for 5 minutes. Do not share it with anyone.</p>`,
    };
    eventEmitter.emit('sendMailEvent', mail);

    await this.redisService.set({ key: `${purpose}:${email}`, value: hashedOtp, options: { EX: emailOTPExpiration } });
  }


  // reads the secrets + expiry for this role from the environment (throws if one is missing)
  private getRoleJwtSettings(role: RoleEnum) {
    const signatures = this.tokenService.detectRoleSecrets(role);
    const { accessTokenSecret, refreshTokenSecret, accessTokenExpiresIn, refreshTokenExpiresIn } = signatures;

    if (!accessTokenSecret || !refreshTokenSecret || !accessTokenExpiresIn || !refreshTokenExpiresIn) {
      throw new Error(`Missing JWT settings for role "${role}" in the environment variables`);
    }

    return {
      accessSecret: accessTokenSecret,
      refreshSecret: refreshTokenSecret,
      accessExpiresIn: accessTokenExpiresIn as NonNullable<SignOptions['expiresIn']>,
      refreshExpiresIn: refreshTokenExpiresIn as NonNullable<SignOptions['expiresIn']>,
    };
  }


  //build tokens
  private buildTokens(user: IUser): ITokens {
    const currentRole = user.role;
    const { accessSecret, refreshSecret, accessExpiresIn, refreshExpiresIn } = this.getRoleJwtSettings(currentRole);
    const payload = { _id: String(user._id), role: currentRole };

    const accessToken = this.tokenService.generateToken({
      payload,
      secret: accessSecret,
      options: { expiresIn: accessExpiresIn, jwtid: uuidv4() },
    });

    //generate refresh token
    const refreshToken = this.tokenService.generateToken({
      payload,
      secret: refreshSecret,
      options: { expiresIn: refreshExpiresIn, jwtid: uuidv4() },
    });

    return { accessToken, refreshToken };
  }


  //verify idToken
  private async verifyIdToken(token: string): Promise<TokenPayload | undefined> {
    const clientId = envConfig.GCP.client_id;
    if (!clientId) {
      throw new Error("Missing required environment variable: GCP");
    }

    const client = new OAuth2Client();

    const ticket = await client.verifyIdToken({
      idToken: token,
      audience: clientId,
    });
    return ticket.getPayload();
  }


  //update or create google-signup
  private async updateOrCreate(user: IUser | null, googleTokenPayload: TokenPayload): Promise<IUser | null> {
    const { sub, email, given_name, family_name } = googleTokenPayload;
    if (!email) {
      throw new BadRequestException('not verified email', null, 'NOT-VERIFIED-EMAIL');
    }

    if (user) {
      const update: Partial<IUser> = { email };
      if (given_name !== undefined) update.firstName = given_name;
      if (family_name !== undefined) update.lastName = family_name;
      return this.UserRepo.updateDocumentById(user._id, update, { new: true });
    }

    const hashedPassword = await this.securityService.hash(crypto.randomBytes(12).toString('hex'));
    return this.UserRepo.createNewDocument({
      googleSub: sub,
      provider: ProvidersEnum.GOOGLE,
      firstName: given_name ?? '',
      lastName: family_name || '',
      email,
      password: hashedPassword,
    });
  }


  //verify otp
  private async verifyOtp(purpose: OtpPurpose, email: string, otp: string | number): Promise<void> {
    const hashedOtp = await this.redisService.get(`${purpose}:${email}`);
    if (!hashedOtp) throw new BadRequestException('invalid email or otp is expired', null, 'OTP-INVALID');

    const isValidOtp = await this.securityService.compareTwoHashes(hashedOtp, String(otp));
    if (!isValidOtp) throw new BadRequestException('invalid otp', null, 'invalid-OTP');

    await this.redisService.del(`${purpose}:${email}`);    // one-time use
  }
}

export default new AuthService();