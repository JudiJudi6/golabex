import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module.js';
import { AdminSecurityEventsController } from './admin-security-events.controller.js';
import { SecurityAlertsService } from './security-alerts.service.js';
import { SecurityLogService } from './security-log.service.js';

@Module({
  imports: [MailModule],
  controllers: [AdminSecurityEventsController],
  providers: [SecurityLogService, SecurityAlertsService],
  exports: [SecurityAlertsService],
})
export class SecurityLogModule {}
