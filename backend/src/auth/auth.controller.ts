import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { type AuthUser, CurrentUser } from '../common/auth/auth-user.js';
import { Public } from '../common/auth/public.decorator.js';
import { ALL_ROLES, AllowWithoutMfa, Roles } from '../common/auth/roles.decorator.js';
import { ApiError } from '../common/errors/api-error.js';
import { requestContext } from '../common/http/request-context.js';
import { withFailureFloor, withResponseFloor } from '../common/http/response-floor.js';
import {
  AUTH_THROTTLE_LIMITS,
  EMAIL_ACCEPTED_MESSAGE,
  MFA_CHALLENGE_COOKIE,
  REFRESH_COOKIE,
  REGISTER_ACCEPTED_MESSAGE,
} from './auth.constants.js';
import { clearMfaChallengeCookie, clearSessionCookies, setMfaChallengeCookie, setSessionCookies } from './auth.cookies.js';
import { EmailDto, LoginDto, MfaVerifyDto, RegisterDto, ResetPasswordDto, TokenDto } from './auth.dto.js';
import { AuthService, type MeResponse } from './auth.service.js';
import { limitPerMinute as limit } from './auth.throttle.js';
import { SessionsService } from './sessions.service.js';

type Accepted = { message: string };

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
  ) {}

  @Public()
  @limit(AUTH_THROTTLE_LIMITS.register)
  @Post('register')
  @HttpCode(202)
  async register(@Body() dto: RegisterDto, @Req() request: Request): Promise<Accepted> {
    await withResponseFloor(() => this.auth.register(dto, requestContext(request)));
    return { message: REGISTER_ACCEPTED_MESSAGE };
  }

  @Public()
  @limit(AUTH_THROTTLE_LIMITS.verifyEmail)
  @Post('verify-email')
  @HttpCode(204)
  async verifyEmail(@Body() dto: TokenDto, @Req() request: Request): Promise<void> {
    await this.auth.verifyEmail(dto.token, requestContext(request));
  }

  @Public()
  @limit(AUTH_THROTTLE_LIMITS.resendVerification)
  @Post('resend-verification')
  @HttpCode(202)
  async resendVerification(@Body() dto: EmailDto): Promise<Accepted> {
    await withResponseFloor(() => this.auth.resendVerification(dto.email));
    return { message: EMAIL_ACCEPTED_MESSAGE };
  }

  @Public()
  @limit(AUTH_THROTTLE_LIMITS.login)
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ mfaRequired: boolean }> {
    const result = await withFailureFloor(() => this.auth.login(dto, requestContext(request)));
    if (result.mfaRequired) {
      setMfaChallengeCookie(response, result.challenge);
      return { mfaRequired: true };
    }
    setSessionCookies(response, result.session);
    return { mfaRequired: false };
  }

  @Public()
  @limit(AUTH_THROTTLE_LIMITS.mfaVerify)
  @Post('mfa/verify')
  @HttpCode(200)
  async verifyMfa(
    @Body() dto: MfaVerifyDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ user: MeResponse }> {
    const challenge = (request.cookies as Record<string, unknown> | undefined)?.[MFA_CHALLENGE_COOKIE];
    if (typeof challenge !== 'string') {
      throw new ApiError('UNAUTHENTICATED');
    }
    const { session, user } = await this.auth.verifyMfa(challenge, dto.code, requestContext(request));
    setSessionCookies(response, session);
    clearMfaChallengeCookie(response);
    return { user };
  }

  @Public()
  @limit(AUTH_THROTTLE_LIMITS.refresh)
  @Post('refresh')
  @HttpCode(204)
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response): Promise<void> {
    const token = (request.cookies as Record<string, unknown> | undefined)?.[REFRESH_COOKIE];
    try {
      if (typeof token !== 'string') {
        throw new ApiError('UNAUTHENTICATED');
      }
      setSessionCookies(response, await this.sessions.refresh(token, requestContext(request)));
    } catch (error) {
      clearSessionCookies(response);
      throw error;
    }
  }

  @Roles(...ALL_ROLES)
  @AllowWithoutMfa()
  @Post('logout')
  @HttpCode(204)
  async logout(
    @CurrentUser() user: AuthUser,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logout(user, requestContext(request));
    clearSessionCookies(response);
  }

  @Public()
  @limit(AUTH_THROTTLE_LIMITS.forgotPassword)
  @Post('forgot-password')
  @HttpCode(202)
  async forgotPassword(@Body() dto: EmailDto, @Req() request: Request): Promise<Accepted> {
    await withResponseFloor(() => this.auth.forgotPassword(dto.email, requestContext(request)));
    return { message: EMAIL_ACCEPTED_MESSAGE };
  }

  @Public()
  @limit(AUTH_THROTTLE_LIMITS.resetPassword)
  @Post('reset-password')
  @HttpCode(204)
  async resetPassword(@Body() dto: ResetPasswordDto, @Req() request: Request): Promise<void> {
    await this.auth.resetPassword(dto, requestContext(request));
  }

  @Roles(...ALL_ROLES)
  @AllowWithoutMfa()
  @Get('me')
  me(@CurrentUser() user: AuthUser): Promise<MeResponse> {
    return this.auth.me(user);
  }
}
