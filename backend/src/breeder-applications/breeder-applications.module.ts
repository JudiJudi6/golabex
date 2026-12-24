import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module.js';
import { AdminBreederApplicationsController } from './admin-breeder-applications.controller.js';
import { BreederApplicationsController } from './breeder-applications.controller.js';
import { BreederApplicationsService } from './breeder-applications.service.js';

@Module({
  imports: [MailModule],
  controllers: [AdminBreederApplicationsController, BreederApplicationsController],
  providers: [BreederApplicationsService],
})
export class BreederApplicationsModule {}
