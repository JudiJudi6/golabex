import { type DynamicModule, type MiddlewareConsumer, Module, type NestModule, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AuctionsModule } from './auctions/auctions.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BidsModule } from './bids/bids.module.js';
import { BreederApplicationsModule } from './breeder-applications/breeder-applications.module.js';
import { IpThrottlerGuard } from './common/auth/ip-throttler.guard.js';
import { JwtAuthGuard } from './common/auth/jwt-auth.guard.js';
import { OriginGuard } from './common/auth/origin.guard.js';
import { RolesGuard } from './common/auth/roles.guard.js';
import { AllExceptionsFilter } from './common/errors/all-exceptions.filter.js';
import { validationExceptionFactory } from './common/errors/validation-exception.factory.js';
import { JsonOnlyMiddleware } from './common/http/json-only.middleware.js';
import { loggerOptions } from './common/logging/logger.options.js';
import { GLOBAL_THROTTLE } from './common/security.constants.js';
import { AppConfig } from './config/app-config.js';
import { ConfigModule } from './config/config.module.js';
import { HealthController } from './health/health.controller.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { SchedulerModule } from './scheduler/scheduler.module.js';
import { SecurityEventsModule } from './security-events/security-events.module.js';
import { SecurityLogModule } from './security-events/security-log.module.js';

@Module({})
export class AppModule implements NestModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.register(config),
        PrismaModule,
        SecurityEventsModule,
        AuthModule,
        BreederApplicationsModule,
        AuctionsModule,
        BidsModule,
        ReportsModule,
        SecurityLogModule,
        SchedulerModule,
        LoggerModule.forRoot(loggerOptions),
        ThrottlerModule.forRoot({
          throttlers: [{ name: 'default', ttl: GLOBAL_THROTTLE.ttlMs, limit: GLOBAL_THROTTLE.limit }],
        }),
      ],
      controllers: [HealthController],
      providers: [
        { provide: APP_GUARD, useClass: IpThrottlerGuard },
        { provide: APP_GUARD, useClass: OriginGuard },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
        {
          provide: APP_PIPE,
          useValue: new ValidationPipe({
            whitelist: true,
            forbidNonWhitelisted: true,
            forbidUnknownValues: true,
            transform: true,
            exceptionFactory: validationExceptionFactory,
          }),
        },
      ],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(JsonOnlyMiddleware).forRoutes('*path');
  }
}
