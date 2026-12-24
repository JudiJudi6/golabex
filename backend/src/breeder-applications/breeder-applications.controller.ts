import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { limitPerMinute as limit } from '../auth/auth.throttle.js';
import { type AuthUser, CurrentUser } from '../common/auth/auth-user.js';
import { ALL_ROLES, Roles } from '../common/auth/roles.decorator.js';
import { requestContext } from '../common/http/request-context.js';
import { APPLICATION_SUBMIT_LIMIT_PER_MINUTE } from './breeder-applications.constants.js';
import { BreederApplicationDto } from './breeder-applications.dto.js';
import { type ApplicationView, BreederApplicationsService } from './breeder-applications.service.js';

@Controller('account/breeder-application')
export class BreederApplicationsController {
  constructor(private readonly applications: BreederApplicationsService) {}

  @Roles('BUYER')
  @limit(APPLICATION_SUBMIT_LIMIT_PER_MINUTE)
  @Post()
  async submit(
    @CurrentUser() user: AuthUser,
    @Body() dto: BreederApplicationDto,
    @Req() request: Request,
  ): Promise<{ application: ApplicationView }> {
    return { application: await this.applications.submit(user, dto, requestContext(request)) };
  }

  @Roles(...ALL_ROLES)
  @Get()
  async latest(@CurrentUser() user: AuthUser): Promise<{ application: ApplicationView | null }> {
    return { application: await this.applications.latest(user) };
  }
}
