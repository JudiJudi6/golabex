import { Body, Controller, Get, type INestApplication, Post, type Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { IsString, MaxLength } from 'class-validator';
import type { Response } from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { Public } from '../src/common/auth/public.decorator.js';
import { type AppConfig, parseConfig } from '../src/config/app-config.js';
import { testDatabaseUrls } from './database.js';

export const TEST_ORIGIN = 'http://localhost:8080';
export const STRIPE_WEBHOOK_SECRET = `whsec_${'e'.repeat(24)}`;

export function testEnvironment(): Record<string, string> {
  return {
    NODE_ENV: 'test',
    APP_ORIGIN: TEST_ORIGIN,
    DATABASE_URL: testDatabaseUrls().appUrl,
    JWT_ACCESS_SECRET: 'e2e-'.repeat(16),
    MFA_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
    MAIL_TRANSPORT: 'mailpit',
    MAIL_DAILY_BUDGET: '500',
    SUPABASE_URL: 'https://storage.example.test',
    SUPABASE_SERVICE_ROLE_KEY: 'e2e-storage-key-'.repeat(3),
    SUPABASE_BUCKET: 'pigeon-photos',
    STRIPE_SECRET_KEY: `sk_test_${'e'.repeat(24)}`,
    STRIPE_WEBHOOK_SECRET,
  };
}

export function testConfig(overrides: Record<string, string> = {}): AppConfig {
  const result = parseConfig({ ...testEnvironment(), ...overrides });
  if (!result.ok) {
    throw new Error(result.errors.join('\n'));
  }
  return result.config;
}

class EchoDto {
  @IsString()
  @MaxLength(20)
  name!: string;
}

@Controller('e2e-probe')
export class ProbeController {
  @Public()
  @Post('echo')
  echo(@Body() body: EchoDto): { name: string } {
    return { name: body.name };
  }

  @Public()
  @Get('ping')
  ping(): { pong: true } {
    return { pong: true };
  }

  @Public()
  @Get('crash')
  crash(): never {
    throw new Error('database password=hunter2 leaked in message');
  }

  @Get('private')
  privateRoute(): { ok: true } {
    return { ok: true };
  }
}

export async function createApp(
  config: AppConfig = testConfig(),
  controllers: Type[] = [ProbeController],
  customize: (builder: TestingModuleBuilder) => TestingModuleBuilder = (builder) => builder,
): Promise<INestApplication> {
  const moduleRef = await customize(
    Test.createTestingModule({
      imports: [AppModule.register(config)],
      controllers,
    }),
  ).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false, rawBody: true, logger: false });
  configureApp(app, config);
  await app.init();
  return app;
}

export type ErrorPayload = {
  code: string;
  message: string;
  requestId: string;
  fields?: { field: string; code: string }[];
  details?: Record<string, unknown>;
};

export function httpServer(app: INestApplication): App {
  return app.getHttpServer() as App;
}

export function errorOf(response: Response): ErrorPayload {
  return (response.body as { error: ErrorPayload }).error;
}
