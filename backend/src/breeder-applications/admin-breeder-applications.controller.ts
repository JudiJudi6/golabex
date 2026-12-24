import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { type AuthUser, CurrentUser } from '../common/auth/auth-user.js';
import { Roles } from '../common/auth/roles.decorator.js';
import { IdParamDto, ReasonDto } from '../common/http/admin.dto.js';
import type { Page } from '../common/http/pagination.js';
import { requestContext } from '../common/http/request-context.js';
import { ApplicationsQueryDto } from './breeder-applications.dto.js';
import { type AdminApplicationView, BreederApplicationsService } from './breeder-applications.service.js';

@Roles('ADMIN')
@Controller('admin/breeder-applications')
export class AdminBreederApplicationsController {
  constructor(private readonly applications: BreederApplicationsService) {}

  @Get()
  list(@Query() query: ApplicationsQueryDto): Promise<Page<AdminApplicationView>> {
    return this.applications.list(query);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(@CurrentUser() admin: AuthUser, @Param() params: IdParamDto, @Req() request: Request): Promise<AdminApplicationView> {
    return this.applications.decide(admin, params.id, { approve: true }, requestContext(request));
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(
    @CurrentUser() admin: AuthUser,
    @Param() params: IdParamDto,
    @Body() dto: ReasonDto,
    @Req() request: Request,
  ): Promise<AdminApplicationView> {
    return this.applications.decide(admin, params.id, { approve: false, reason: dto.reason }, requestContext(request));
  }
}
