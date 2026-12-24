import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { type AuthUser, CurrentUser } from '../common/auth/auth-user.js';
import { Roles } from '../common/auth/roles.decorator.js';
import { IdParamDto, ReasonDto } from '../common/http/admin.dto.js';
import type { Page } from '../common/http/pagination.js';
import { requestContext } from '../common/http/request-context.js';
import { AdminAccountsService, type AdminUserView } from './admin-accounts.service.js';
import { UsersQueryDto } from './auth.dto.js';

@Roles('ADMIN')
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly accounts: AdminAccountsService) {}

  @Get()
  list(@Query() query: UsersQueryDto): Promise<Page<AdminUserView>> {
    return this.accounts.list(query);
  }

  @Post(':id/block')
  @HttpCode(200)
  block(
    @CurrentUser() admin: AuthUser,
    @Param() params: IdParamDto,
    @Body() dto: ReasonDto,
    @Req() request: Request,
  ): Promise<AdminUserView> {
    return this.accounts.block(admin, params.id, dto.reason, requestContext(request));
  }

  @Post(':id/unblock')
  @HttpCode(200)
  unblock(@CurrentUser() admin: AuthUser, @Param() params: IdParamDto, @Req() request: Request): Promise<AdminUserView> {
    return this.accounts.unblock(admin, params.id, requestContext(request));
  }
}
