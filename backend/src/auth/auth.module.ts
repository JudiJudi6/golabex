import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuctionsModule } from '../auctions/auctions.module.js';
import { AppConfig } from '../config/app-config.js';
import { MailModule } from '../mail/mail.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { AccountController } from './account.controller.js';
import { AccountService } from './account.service.js';
import { ACCESS_TOKEN_TTL_SECONDS, JWT_AUDIENCE, JWT_ISSUER } from './auth.constants.js';
import { AdminAccountsService } from './admin-accounts.service.js';
import { AdminUsersController } from './admin-users.controller.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { LockoutService } from './lockout.service.js';
import { MfaController } from './mfa.controller.js';
import { MfaService } from './mfa.service.js';
import { PasswordsService } from './passwords.service.js';
import { SessionsService } from './sessions.service.js';
import { StepUpService } from './step-up.service.js';

@Module({
  imports: [
    AuctionsModule,
    MailModule,
    PaymentsModule,
    JwtModule.registerAsync({
      global: true,
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        secret: config.jwtAccessSecret,
        signOptions: {
          algorithm: 'HS256',
          issuer: JWT_ISSUER,
          audience: JWT_AUDIENCE,
          expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        },
        verifyOptions: { algorithms: ['HS256'], issuer: JWT_ISSUER, audience: JWT_AUDIENCE },
      }),
    }),
  ],
  controllers: [AccountController, AdminUsersController, AuthController, MfaController],
  providers: [AccountService, AdminAccountsService, AuthService, LockoutService, MfaService, PasswordsService, SessionsService, StepUpService],
  exports: [AdminAccountsService],
})
export class AuthModule {}
