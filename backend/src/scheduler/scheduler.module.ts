import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module.js';
import { SchedulerService } from './scheduler.service.js';

@Module({
  imports: [PaymentsModule],
  providers: [SchedulerService],
})
export class SchedulerModule {}
