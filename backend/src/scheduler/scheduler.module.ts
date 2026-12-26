import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module.js';
import { SecurityLogModule } from '../security-events/security-log.module.js';
import { SchedulerService } from './scheduler.service.js';

@Module({
  imports: [PaymentsModule, SecurityLogModule],
  providers: [SchedulerService],
})
export class SchedulerModule {}
