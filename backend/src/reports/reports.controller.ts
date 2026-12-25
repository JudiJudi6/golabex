import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { type AuthUser, CurrentUser } from '../common/auth/auth-user.js';
import { Roles } from '../common/auth/roles.decorator.js';
import { UserThrottlerGuard } from '../common/auth/user-throttler.guard.js';
import { IdParamDto } from '../common/http/admin.dto.js';
import { USER_THROTTLER } from '../common/security.constants.js';
import { REPORT_THROTTLE } from './reports.constants.js';
import { CreateReportDto } from './reports.dto.js';
import { type CreatedReportView, ReportsService } from './reports.service.js';

@Controller('auctions/:id/reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Roles('BUYER', 'BREEDER')
  @Throttle({ [USER_THROTTLER]: { limit: REPORT_THROTTLE.limit, ttl: REPORT_THROTTLE.ttlMs } })
  @UseGuards(UserThrottlerGuard)
  @Post()
  create(@CurrentUser() user: AuthUser, @Param() params: IdParamDto, @Body() dto: CreateReportDto): Promise<CreatedReportView> {
    return this.reports.create(user, params.id, dto);
  }
}
