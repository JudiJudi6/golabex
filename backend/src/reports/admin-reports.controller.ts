import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { type AuthUser, CurrentUser } from '../common/auth/auth-user.js';
import { Roles } from '../common/auth/roles.decorator.js';
import { IdParamDto } from '../common/http/admin.dto.js';
import type { Page } from '../common/http/pagination.js';
import { requestContext } from '../common/http/request-context.js';
import { ReportsQueryDto, ResolveReportDto } from './reports.dto.js';
import { type AdminReportView, ReportsService } from './reports.service.js';

@Roles('ADMIN')
@Controller('admin/reports')
export class AdminReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  list(@Query() query: ReportsQueryDto): Promise<Page<AdminReportView>> {
    return this.reports.list(query);
  }

  @Post(':id/resolve')
  @HttpCode(200)
  resolve(
    @CurrentUser() admin: AuthUser,
    @Param() params: IdParamDto,
    @Body() dto: ResolveReportDto,
    @Req() request: Request,
  ): Promise<AdminReportView> {
    return this.reports.resolve(admin, params.id, dto, requestContext(request));
  }
}
