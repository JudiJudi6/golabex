import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { type AuthUser, CurrentUser } from '../common/auth/auth-user.js';
import { ALL_ROLES, AllowWithoutMfa, Roles } from '../common/auth/roles.decorator.js';
import { requestContext } from '../common/http/request-context.js';
import { AUTH_THROTTLE_LIMITS } from './auth.constants.js';
import { CurrentPasswordDto, MfaDisableDto, MfaEnableDto } from './auth.dto.js';
import { limitPerMinute as limit } from './auth.throttle.js';
import { MfaService, type MfaSetupResponse } from './mfa.service.js';

@Roles(...ALL_ROLES)
@Controller('account/mfa')
export class MfaController {
  constructor(private readonly mfa: MfaService) {}

  @AllowWithoutMfa()
  @limit(AUTH_THROTTLE_LIMITS.mfaSetup)
  @Post('setup')
  @HttpCode(200)
  setup(@CurrentUser() user: AuthUser, @Body() dto: CurrentPasswordDto, @Req() request: Request): Promise<MfaSetupResponse> {
    return this.mfa.setup(user, dto, requestContext(request));
  }

  @AllowWithoutMfa()
  @limit(AUTH_THROTTLE_LIMITS.mfaEnable)
  @Post('enable')
  @HttpCode(200)
  enable(
    @CurrentUser() user: AuthUser,
    @Body() dto: MfaEnableDto,
    @Req() request: Request,
  ): Promise<{ recoveryCodes: string[] }> {
    return this.mfa.enable(user, dto, requestContext(request));
  }

  @limit(AUTH_THROTTLE_LIMITS.mfaDisable)
  @Post('disable')
  @HttpCode(204)
  async disable(@CurrentUser() user: AuthUser, @Body() dto: MfaDisableDto, @Req() request: Request): Promise<void> {
    await this.mfa.disable(user, dto, requestContext(request));
  }
}
