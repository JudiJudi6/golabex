import { Global, Module } from '@nestjs/common';
import { AfterCommit } from '../common/after-commit.js';
import { SecurityEventsService } from './security-events.service.js';

@Global()
@Module({
  providers: [SecurityEventsService, AfterCommit],
  exports: [SecurityEventsService, AfterCommit],
})
export class SecurityEventsModule {}
