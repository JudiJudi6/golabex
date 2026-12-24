import { Body, Controller, HttpCode, Patch, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { type AuthUser, CurrentUser } from '../common/auth/auth-user.js';
import { ALL_ROLES, Roles } from '../common/auth/roles.decorator.js';
import { requestContext } from '../common/http/request-context.js';
import { AccountService } from './account.service.js';
import { AUTH_THROTTLE_LIMITS } from './auth.constants.js';
import { PasswordChangeDto, ProfileDto } from './auth.dto.js';
import type { MeResponse } from './auth.service.js';
import { limitPerMinute as limit } from './auth.throttle.js';

@Roles(...ALL_ROLES)
@Controller('account')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Patch('profile')
  updateProfile(@CurrentUser() user: AuthUser, @Body() dto: ProfileDto): Promise<MeResponse> {
    return this.account.updateProfile(user, dto);
  }

  @limit(AUTH_THROTTLE_LIMITS.passwordChange)
  @Post('password')
  @HttpCode(204)
  async changePassword(@CurrentUser() user: AuthUser, @Body() dto: PasswordChangeDto, @Req() request: Request): Promise<void> {
    await this.account.changePassword(user, dto, requestContext(request));
  }
}
