import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../common/auth/roles.decorator.js';
import type { Page } from '../common/http/pagination.js';
import { SecurityEventsQueryDto } from './security-log.dto.js';
import { type SecurityEventView, SecurityLogService } from './security-log.service.js';

@Roles('ADMIN')
@Controller('admin/security-events')
export class AdminSecurityEventsController {
  constructor(private readonly log: SecurityLogService) {}

  @Get()
  list(@Query() query: SecurityEventsQueryDto): Promise<Page<SecurityEventView>> {
    return this.log.list(query);
  }
}
